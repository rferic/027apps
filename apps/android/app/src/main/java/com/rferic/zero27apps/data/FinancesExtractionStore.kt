package com.rferic.zero27apps.data

import android.content.Context
import java.io.File
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/** Saved metadata of an in-progress import; the statement bytes live beside it. */
@Serializable
data class FinancesExtractionJobMeta(
    val version: Int = 1,
    val accountId: String,
    val bankAccountId: String,
    val fileName: String,
    val mime: String,
    val updatedAt: Long,
)

@Serializable
private data class FinancesExtractionPartsFile(
    val parts: List<FinancesExtractionPartResultDto> = emptyList(),
)

/** Everything needed to resume an extraction after process death or a long pause. */
data class FinancesPendingExtraction(
    val meta: FinancesExtractionJobMeta,
    val fileBytes: ByteArray,
    val plan: FinancesExtractionPlanDto?,
    val parts: List<FinancesExtractionPartResultDto>,
)

/** Sink the phase runner writes checkpoints to after the plan and every finished chunk. */
interface FinancesExtractionCheckpoint {
    fun savePlan(plan: FinancesExtractionPlanDto)
    fun saveParts(parts: List<FinancesExtractionPartResultDto>)
    /** Drops the plan/parts while keeping the file, e.g. before a deterministic fallback. */
    fun resetProgress()
}

/**
 * App-private storage for the single unfinished import per signed-in user.
 * It keeps the statement bytes (up to 4 MB), the signed chunk plan and the
 * completed chunk outcomes, so a large CSV/XLSX analysis can continue after
 * the app is backgrounded, killed by the OS or reopened later. It is cleared
 * once the review opens (after the review draft is saved), on explicit cancel
 * or when the files are corrupt/expired.
 */
class FinancesExtractionStore(context: Context, userId: String) : FinancesExtractionCheckpoint {
    private val lock = Any()
    private val dir = File(
        context.applicationContext.filesDir,
        "finances_extraction_${userId.filter { it.isLetterOrDigit() || it == '_' || it == '-' }.ifBlank { "anon" }}",
    )
    private val statementFile = File(dir, "statement.bin")
    private val metaFile = File(dir, "job.json")
    private val planFile = File(dir, "plan.json")
    private val partsFile = File(dir, "parts.json")
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = false
    }

    /** Starts a fresh job: saves the statement and clears any previous plan/parts. */
    fun begin(accountId: String, bankAccountId: String, fileName: String, mime: String, bytes: ByteArray) {
        synchronized(lock) {
            dir.mkdirs()
            planFile.delete()
            partsFile.delete()
            writeAtomic(statementFile, bytes)
            writeAtomic(
                metaFile,
                json.encodeToString(
                    FinancesExtractionJobMeta(
                        accountId = accountId,
                        bankAccountId = bankAccountId,
                        fileName = fileName,
                        mime = mime,
                        updatedAt = System.currentTimeMillis(),
                    ),
                ),
            )
        }
    }

    override fun savePlan(plan: FinancesExtractionPlanDto) {
        synchronized(lock) {
            dir.mkdirs()
            runCatching { writeAtomic(planFile, json.encodeToString(plan)) }
        }
    }

    override fun saveParts(parts: List<FinancesExtractionPartResultDto>) {
        synchronized(lock) {
            dir.mkdirs()
            runCatching {
                writeAtomic(partsFile, json.encodeToString(FinancesExtractionPartsFile(parts)))
            }
        }
    }

    override fun resetProgress() {
        synchronized(lock) {
            planFile.delete()
            partsFile.delete()
        }
    }

    fun load(nowMillis: Long = System.currentTimeMillis()): FinancesPendingExtraction? {
        synchronized(lock) {
            if (!metaFile.isFile || !statementFile.isFile) return null
            val meta = runCatching {
                json.decodeFromString<FinancesExtractionJobMeta>(metaFile.readText())
            }.getOrNull()
            if (meta == null || meta.version != 1 || meta.accountId.isBlank() || meta.bankAccountId.isBlank()) {
                clear()
                return null
            }
            // F-05: the persisted statement is sensitive; it is dropped after a
            // short TTL so an abandoned import never lingers on the device.
            if (nowMillis - meta.updatedAt > MAX_AGE_MS) {
                clear()
                return null
            }
            val bytes = runCatching { statementFile.readBytes() }.getOrNull()
            if (bytes == null || bytes.isEmpty()) {
                clear()
                return null
            }
            val plan = if (planFile.isFile) {
                runCatching { json.decodeFromString<FinancesExtractionPlanDto>(planFile.readText()) }
                    .getOrNull()
                    ?.takeIf(::validPlan)
            } else {
                null
            }
            val parts = if (plan != null && partsFile.isFile) {
                runCatching {
                    json.decodeFromString<FinancesExtractionPartsFile>(partsFile.readText()).parts
                }.getOrDefault(emptyList())
                    .filter { it.index in 0 until plan.chunkCount }
                    .distinctBy { it.index }
            } else {
                emptyList()
            }
            return FinancesPendingExtraction(meta = meta, fileBytes = bytes, plan = plan, parts = parts)
        }
    }

    fun clear() {
        synchronized(lock) {
            runCatching { dir.deleteRecursively() }
        }
    }

    private fun validPlan(plan: FinancesExtractionPlanDto): Boolean =
        plan.mode == "chunked" &&
            !plan.planToken.isNullOrBlank() &&
            plan.chunkCount > 0 &&
            plan.chunks.size == plan.chunkCount &&
            plan.chunks.map { it.index }.distinct().size == plan.chunkCount

    private fun writeAtomic(file: File, bytes: ByteArray) {
        val temp = File(file.parentFile, "${file.name}.tmp")
        temp.writeBytes(bytes)
        if (!temp.renameTo(file)) {
            file.writeBytes(bytes)
            temp.delete()
        }
    }

    private fun writeAtomic(file: File, text: String) {
        writeAtomic(file, text.toByteArray(Charsets.UTF_8))
    }

    companion object {
        /** A persisted statement is discarded after 24 hours at rest (F-05). */
        const val MAX_AGE_MS = 24 * 60 * 60 * 1000L
    }
}
