package com.rferic.zero27apps.data

import android.content.Context
import java.time.Instant
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/**
 * Sanitised snapshot of an unfinished statement review saved on the device so
 * a long import can be resumed later (spec §6.2). It stays in app-private
 * SharedPreferences, is read only by the signed-in user's ViewModel, and is
 * deleted when the review is confirmed, discarded or the signed review token
 * expires (24 h). The statement file and extraction answers are never stored.
 */
@Serializable
data class FinancesReviewDraftRowDto(
    val rowId: String,
    val occurredOn: String,
    val amountMinor: Long,
    val direction: String,
    val concept: String,
    val normalizedConcept: String,
    val categoryKey: String?,
    val nature: String?,
    val recurring: String?,
    val costType: String?,
    val beneficiary: String?,
    val reimbursable: String?,
    val envelopeId: String?,
    val matchedRuleId: String?,
    val confidence: String,
    val confidenceReasons: List<String> = emptyList(),
    val identicalInBatch: Boolean,
    val occurrence: Int,
    val categoryVariable: Boolean,
    val categoryVariableEdited: Boolean,
    val modelEstimate: Double?,
    val learnRule: Boolean,
    val selected: Boolean,
)

@Serializable
data class FinancesReviewDraftDto(
    val version: Int = 1,
    @SerialName("saved_at") val savedAt: Long,
    @SerialName("token_expires_at") val tokenExpiresAt: String,
    val accountId: String,
    val bankAccountId: String,
    val periodStart: String,
    val periodEnd: String,
    val currency: String,
    val reviewToken: String,
    val checksum: FinancesChecksumDto = FinancesChecksumDto(),
    val checksumOk: Boolean? = null,
    val checksumAckRequired: Boolean = false,
    val rows: List<FinancesReviewDraftRowDto> = emptyList(),
    val acknowledged: Boolean = false,
    val warnings: List<String> = emptyList(),
    val droppedRows: Int = 0,
    val initialRowCount: Int = 0,
    val alreadyImportedCount: Int = 0,
    val alreadyImportedAll: Boolean = false,
    val step: Int = 1,
    val blockedNotice: Boolean = false,
    val individualConcepts: List<String> = emptyList(),
    val idempotencyKey: String,
)

class FinancesReviewDraftStore(context: Context, userId: String) {
    private val prefs = context.applicationContext
        .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val key = "draft_$userId"
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = false
    }

    fun save(draft: FinancesReviewDraftDto) {
        runCatching { prefs.edit().putString(key, json.encodeToString(draft)).apply() }
    }

    fun load(nowMillis: Long = System.currentTimeMillis()): FinancesReviewDraftDto? {
        val raw = prefs.getString(key, null) ?: return null
        val draft = runCatching { json.decodeFromString<FinancesReviewDraftDto>(raw) }.getOrNull()
        if (draft == null || draft.version != 1 || draft.accountId.isBlank() || draft.reviewToken.isBlank()) {
            clear()
            return null
        }
        val expiresAt = runCatching { Instant.parse(draft.tokenExpiresAt).toEpochMilli() }.getOrNull()
        if (expiresAt == null || expiresAt <= nowMillis) {
            clear()
            return null
        }
        return draft
    }

    fun clear() {
        runCatching { prefs.edit().remove(key).apply() }
    }

    private companion object {
        const val PREFS_NAME = "finances_review_draft"
    }
}
