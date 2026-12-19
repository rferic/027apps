package com.rferic.zero27apps.data

import android.content.Context
import com.rferic.zero27apps.FinancesExtractionService
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.screens.FinancesPickedFile
import com.rferic.zero27apps.ui.screens.financesErrorText
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch

/** Bounded concurrency for the stateless chunk calls of one statement. */
internal const val FINANCES_EXTRACTION_CONCURRENCY = 3

/** Process-scoped status of the AI statement extraction. */
sealed interface FinancesExtractionStatus {
    data object Idle : FinancesExtractionStatus

    /**
     * Extraction is running. While a chunked statement runs, [completed]
     * counts finished chunks out of [total] (0/0 for the single-call path).
     */
    data class Running(val completed: Int = 0, val total: Int = 0) : FinancesExtractionStatus
    data class Success(val review: FinancesReviewDto) : FinancesExtractionStatus
    data class Failed(val message: String, val code: String? = null) : FinancesExtractionStatus
}

/** A terminal result, handed to exactly one consumer through [FinancesExtractionRunner.consumeResult]. */
sealed interface FinancesExtractionResult {
    data class Success(val review: FinancesReviewDto) : FinancesExtractionResult
    data class Failed(val message: String, val code: String? = null) : FinancesExtractionResult
}

private fun isPdfBytes(bytes: ByteArray): Boolean {
    val signature = "%PDF-"
    if (bytes.size < signature.length) return false
    return signature.indices.all { bytes[it] == signature[it].code.toByte() }
}

private fun isPdfFile(file: FinancesPickedFile): Boolean =
    isPdfBytes(file.bytes) ||
        file.mime.equals("application/pdf", ignoreCase = true) ||
        file.name.lowercase().endsWith(".pdf")

private fun transientPartFailure(error: Throwable): Boolean {
    val api = error as? ApiException ?: return false
    return api.network ||
        api.code == "network_error" ||
        api.code == "internal" ||
        api.code == "rate_limited" ||
        api.status >= 500 ||
        api.reason == "ai_unavailable"
}

private suspend fun requestPartWithRetry(
    api: ApiClient,
    planToken: String,
    chunk: FinancesExtractionPlanChunkDto,
): FinancesExtractionPartResponse =
    try {
        api.financesExtractionPart(planToken, chunk.index, chunk.text)
    } catch (cancellation: CancellationException) {
        throw cancellation
    } catch (first: Throwable) {
        if (!transientPartFailure(first)) throw first
        api.financesExtractionPart(planToken, chunk.index, chunk.text)
    }

private suspend fun runChunksBounded(
    api: ApiClient,
    planToken: String,
    chunks: List<FinancesExtractionPlanChunkDto>,
    onProgress: (completed: Int, total: Int) -> Unit,
): List<FinancesExtractionPartResultDto> = coroutineScope {
    val results = arrayOfNulls<FinancesExtractionPartResultDto>(chunks.size)
    val failure = AtomicReference<Throwable?>(null)
    val next = AtomicInteger(0)
    val completed = AtomicInteger(0)
    val workers = List(minOf(FINANCES_EXTRACTION_CONCURRENCY, chunks.size)) {
        launch {
            while (true) {
                if (failure.get() != null) return@launch
                val position = next.getAndIncrement()
                if (position >= chunks.size) return@launch
                val chunk = chunks[position]
                try {
                    val part = requestPartWithRetry(api, planToken, chunk)
                    results[position] = FinancesExtractionPartResultDto(
                        index = chunk.index,
                        outcome = part.outcome,
                        partToken = part.partToken,
                    )
                    onProgress(completed.incrementAndGet(), chunks.size)
                } catch (cancellation: CancellationException) {
                    throw cancellation
                } catch (error: Throwable) {
                    failure.compareAndSet(null, error)
                    return@launch
                }
            }
        }
    }
    workers.joinAll()
    failure.get()?.let { throw it }
    results.mapIndexed { position, result ->
        result ?: throw ApiException("internal", 0, "missing extraction part $position")
    }.sortedBy { it.index }
}

/**
 * Stateless multi-call extraction for CSV/XLSX statements: plan, bounded
 * chunk calls (three in flight, one retry on a transient failure) and
 * complete. PDFs and `mode: single` plans use the legacy single call. When a
 * chunk still fails after its retry the deterministic fallback route returns
 * the review with its `deterministic_fallback` warning. Nothing is stored on
 * the server or on disk.
 */
internal suspend fun extractFinancesStatement(
    api: ApiClient,
    accountId: String,
    bankAccountId: String,
    file: FinancesPickedFile,
    onProgress: (completed: Int, total: Int) -> Unit = { _, _ -> },
): FinancesReviewDto {
    if (isPdfFile(file)) {
        return api.financesExtract(accountId, bankAccountId, file.name, file.mime, file.bytes)
    }
    val plan = try {
        api.financesExtractionPlan(accountId, bankAccountId, file.name, file.mime, file.bytes)
    } catch (error: ApiException) {
        if (error.reason == "ai_invalid_output") {
            return api.financesExtract(
                accountId,
                bankAccountId,
                file.name,
                file.mime,
                file.bytes,
                deterministic = true,
            )
        }
        throw error
    }
    if (plan.mode != "chunked") {
        return api.financesExtract(accountId, bankAccountId, file.name, file.mime, file.bytes)
    }
    val planToken = plan.planToken
    val chunks = plan.chunks.sortedBy { it.index }
    if (planToken.isNullOrEmpty() || chunks.isEmpty() || chunks.size != plan.chunkCount) {
        throw ApiException("internal", 0, "extraction plan invalid")
    }
    onProgress(0, chunks.size)
    val parts = try {
        runChunksBounded(api, planToken, chunks, onProgress)
    } catch (cancellation: CancellationException) {
        throw cancellation
    } catch (_: Throwable) {
        return api.financesExtract(
            accountId,
            bankAccountId,
            file.name,
            file.mime,
            file.bytes,
            deterministic = true,
        )
    }
    return api.financesExtractionComplete(planToken, parts)
}

/**
 * Application-scoped coordinator for the AI statement extraction. It owns an
 * application [CoroutineScope] that outlives any ViewModel/Activity, keeps the
 * file bytes and the review only in memory, and raises a foreground service so
 * Android keeps the process and network alive while the phone is locked or the
 * app is in the background. CSV/XLSX statements run as short stateless phases
 * (plan, bounded chunk parts, complete); the server never stores the file.
 *
 * If the process is killed mid-call, there is no persisted state to resume:
 * the system does not restart the [FinancesExtractionService] (`START_NOT_STICKY`)
 * and the user picks the file and retries once the app reopens.
 */
class FinancesExtractionRunner(
    private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO),
    private val extractor: (suspend (
        api: ApiClient,
        accountId: String,
        bankAccountId: String,
        file: FinancesPickedFile,
    ) -> FinancesReviewDto)? = null,
    private val startForegroundService: (Context) -> Unit = { context ->
        FinancesExtractionService.start(context)
    },
) {
    private val lock = Any()
    private val _status = MutableStateFlow<FinancesExtractionStatus>(FinancesExtractionStatus.Idle)
    val status: StateFlow<FinancesExtractionStatus> = _status.asStateFlow()

    private var job: Job? = null
    private var nextRunId = 1L
    private var activeRunId = 0L
    private var pendingRunId = 0L
    private var consumedRunId = 0L

    /**
     * Starts one extraction. Returns false when a run is already in flight, so
     * repeated taps cannot send a second request. The account, bank account and
     * file are captured at start; the API client and bytes stay in memory only.
     * [context] is the application context used to raise the foreground service
     * when the caller has one.
     */
    fun start(
        api: ApiClient,
        accountId: String,
        bankAccountId: String,
        file: FinancesPickedFile,
        strings: Strings,
        context: Context? = null,
    ): Boolean {
        val runId: Long
        val appContext = context?.applicationContext
        val newJob: Job
        synchronized(lock) {
            if (activeRunId != 0L || _status.value is FinancesExtractionStatus.Running) return false
            runId = nextRunId++
            activeRunId = runId
            pendingRunId = 0L
            consumedRunId = 0L
            _status.value = FinancesExtractionStatus.Running()
            newJob = scope.launch(start = CoroutineStart.LAZY) {
                try {
                    val custom = extractor
                    val review = if (custom != null) {
                        custom(api, accountId, bankAccountId, file)
                    } else {
                        extractFinancesStatement(api, accountId, bankAccountId, file) { completed, total ->
                            updateProgress(runId, completed, total)
                        }
                    }
                    finish(runId, FinancesExtractionStatus.Success(review))
                } catch (cancellation: CancellationException) {
                    cancelRun(runId)
                    throw cancellation
                } catch (failure: Throwable) {
                    val message = financesErrorText(failure, strings)
                    val code = (failure as? ApiException)?.let { it.reason ?: it.detailsCode ?: it.code }
                    finish(runId, FinancesExtractionStatus.Failed(message, code))
                }
            }
            job = newJob
        }
        // Only raise the foreground service once the run is accepted and the
        // app is still in the foreground (the user just tapped Analyze).
        if (appContext != null) {
            runCatching { startForegroundService(appContext) }
        }
        newJob.start()
        return true
    }

    private fun updateProgress(runId: Long, completed: Int, total: Int) {
        synchronized(lock) {
            if (activeRunId != runId) return
            val current = _status.value
            if (current is FinancesExtractionStatus.Running) {
                _status.value = FinancesExtractionStatus.Running(completed, total)
            }
        }
    }

    private fun finish(runId: Long, status: FinancesExtractionStatus) {
        synchronized(lock) {
            if (activeRunId != runId) return
            activeRunId = 0L
            pendingRunId = runId
            consumedRunId = 0L
            job = null
            _status.value = status
        }
    }

    private fun cancelRun(runId: Long) {
        synchronized(lock) {
            if (activeRunId != runId) return
            activeRunId = 0L
            pendingRunId = 0L
            consumedRunId = 0L
            job = null
            _status.value = FinancesExtractionStatus.Idle
        }
    }

    /**
     * Delivers the current terminal result to exactly one consumer. Idempotent:
     * a second call after the result was consumed returns null, so a recreated
     * ViewModel or two observers never apply the same review or error twice.
     */
    fun consumeResult(): FinancesExtractionResult? {
        synchronized(lock) {
            val current = _status.value
            if (current !is FinancesExtractionStatus.Success &&
                current !is FinancesExtractionStatus.Failed
            ) {
                return null
            }
            if (pendingRunId == 0L || pendingRunId == consumedRunId) return null
            consumedRunId = pendingRunId
            return when (current) {
                is FinancesExtractionStatus.Success -> FinancesExtractionResult.Success(current.review)
                is FinancesExtractionStatus.Failed -> FinancesExtractionResult.Failed(current.message, current.code)
            }
        }
    }

    /**
     * Explicit user discard or session end (logout / instance change): cancels
     * any in-flight call, clears the pending result and returns to Idle so the
     * foreground service stops itself.
     */
    fun reset() {
        val activeJob: Job?
        synchronized(lock) {
            activeRunId = 0L
            pendingRunId = 0L
            consumedRunId = 0L
            activeJob = job
            job = null
            _status.value = FinancesExtractionStatus.Idle
        }
        activeJob?.cancel()
    }

    companion object {
        /** The single coordinator shared by the process while it lives. */
        val shared: FinancesExtractionRunner = FinancesExtractionRunner()
    }
}
