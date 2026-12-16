package com.rferic.zero27apps.data

import android.content.Context
import com.rferic.zero27apps.FinancesExtractionService
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.screens.FinancesPickedFile
import com.rferic.zero27apps.ui.screens.financesErrorText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** Process-scoped status of the AI statement extraction. */
sealed interface FinancesExtractionStatus {
    data object Idle : FinancesExtractionStatus
    data object Running : FinancesExtractionStatus
    data class Success(val review: FinancesReviewDto) : FinancesExtractionStatus
    data class Failed(val message: String, val code: String? = null) : FinancesExtractionStatus
}

/** A terminal result, handed to exactly one consumer through [FinancesExtractionRunner.consumeResult]. */
sealed interface FinancesExtractionResult {
    data class Success(val review: FinancesReviewDto) : FinancesExtractionResult
    data class Failed(val message: String, val code: String? = null) : FinancesExtractionResult
}

/**
 * Application-scoped coordinator for the long AI statement extraction
 * (60–100 s). It owns an application [CoroutineScope] that outlives any
 * ViewModel/Activity, keeps the file bytes and the review only in memory, and
 * raises a foreground service so Android keeps the process and network alive
 * while the phone is locked or the app is in the background.
 *
 * If the process is killed mid-call, there is no persisted state to resume:
 * the system does not restart the [FinancesExtractionService] (`START_NOT_STICKY`)
 * and the user picks the file and retries once the app reopens.
 */
class FinancesExtractionRunner(
    private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO),
    private val extractor: suspend (
        api: ApiClient,
        accountId: String,
        bankAccountId: String,
        file: FinancesPickedFile,
    ) -> FinancesReviewDto = { api, accountId, bankAccountId, file ->
        api.financesExtract(
            accountId = accountId,
            bankAccountId = bankAccountId,
            fileName = file.name,
            mime = file.mime,
            bytes = file.bytes,
        )
    },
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
     * repeated taps cannot send a second multipart request. The account, bank
     * account and file are captured at start; the API client and bytes stay in
     * memory only. [context] is the application context used to raise the
     * foreground service when the caller has one.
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
            _status.value = FinancesExtractionStatus.Running
            newJob = scope.launch(start = CoroutineStart.LAZY) {
                try {
                    val review = extractor(api, accountId, bankAccountId, file)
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
