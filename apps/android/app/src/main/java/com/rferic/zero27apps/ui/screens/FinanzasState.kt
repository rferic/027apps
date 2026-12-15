package com.rferic.zero27apps.ui.screens

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.FinanzasAccountDto
import com.rferic.zero27apps.data.FinanzasCatalogueDto
import com.rferic.zero27apps.data.FinanzasChecksumDto
import com.rferic.zero27apps.data.FinanzasConfirmBody
import com.rferic.zero27apps.data.FinanzasConfirmResponse
import com.rferic.zero27apps.data.FinanzasConfirmRowBody
import com.rferic.zero27apps.data.FinanzasEnvelopeDto
import com.rferic.zero27apps.data.FinanzasImportDto
import com.rferic.zero27apps.data.FinanzasMemberDto
import com.rferic.zero27apps.data.FinanzasReportDto
import com.rferic.zero27apps.data.FinanzasReviewDto
import com.rferic.zero27apps.data.FinanzasReviewRowDto
import com.rferic.zero27apps.ui.i18n.Strings
import java.time.LocalDate

/** One row of the in-memory review; owned by the ViewModel, never persisted. */
data class FinanzasReviewRow(
    val rowId: String,
    val occurredOn: String,
    val amountMinor: Long,
    val concept: String,
    val categoryKey: String?,
    val nature: String?,
    val recurring: String?,
    val costType: String?,
    val beneficiary: String?,
    val reimbursable: String?,
    val envelopeId: String?,
    val matchedRuleId: String?,
    val confidence: String,
    val confidenceReasons: List<String>,
    val identicalInBatch: Boolean,
    val categoryVariable: Boolean,
    val categoryVariableEdited: Boolean = false,
    val modelEstimate: Double?,
    val learnRule: Boolean,
)

/** The client-side review (spec §6.2): a statement review lives only in memory. */
data class FinanzasReviewState(
    val accountId: String,
    val bankAccountId: String,
    val periodStart: String,
    val periodEnd: String,
    val currency: String,
    val reviewToken: String,
    val checksum: FinanzasChecksumDto,
    val checksumOk: Boolean?,
    val checksumAckRequired: Boolean,
    val rows: List<FinanzasReviewRow>,
    val acknowledged: Boolean = false,
    val submitting: Boolean = false,
    val idempotencyKey: String,
    val result: FinanzasConfirmResponse? = null,
    val expired: Boolean = false,
)

data class FinanzasReviewBlockers(
    val noRows: Boolean,
    val missingCategory: Int,
    val missingAttributes: Int,
    val ackMissing: Boolean,
    val ackRequired: Boolean,
)

private const val EMPTY_NATURE = "one_off"
private const val EMPTY_RECURRING = "no"
private const val EMPTY_COST = "variable"
private const val EMPTY_BENEFICIARY = "household"
private const val EMPTY_REIMBURSABLE = "no"

internal fun finanzasIdentityKey(row: FinanzasReviewRow): String =
    "${row.occurredOn}|${row.amountMinor}|${row.concept.trim().lowercase().replace(Regex("\\s+"), " ")}"

internal fun finanzasRecomputeIdentical(rows: List<FinanzasReviewRow>): List<FinanzasReviewRow> {
    val counts = rows.groupingBy(::finanzasIdentityKey).eachCount()
    return rows.map { row -> row.copy(identicalInBatch = (counts[finanzasIdentityKey(row)] ?: 0) > 1) }
}

internal fun finanzasRowFromDto(dto: FinanzasReviewRowDto): FinanzasReviewRow =
    FinanzasReviewRow(
        rowId = dto.rowId,
        occurredOn = dto.occurredOn,
        amountMinor = dto.amountMinor,
        concept = dto.concept,
        categoryKey = dto.categoryKey,
        nature = dto.nature,
        recurring = dto.recurring,
        costType = dto.costType,
        beneficiary = dto.beneficiary,
        reimbursable = dto.reimbursable,
        envelopeId = dto.envelopeId,
        matchedRuleId = dto.matchedRuleId,
        confidence = dto.confidence,
        confidenceReasons = dto.confidenceReasons,
        identicalInBatch = dto.identicalInBatch,
        categoryVariable = dto.categoryVariable,
        categoryVariableEdited = false,
        modelEstimate = dto.modelEstimate,
        learnRule = dto.matchedRuleId == null && !dto.categoryVariable,
    )

internal fun createReviewState(
    review: FinanzasReviewDto,
    idempotencyKey: String,
): FinanzasReviewState =
    FinanzasReviewState(
        accountId = review.accountId,
        bankAccountId = review.bankAccountId,
        periodStart = review.periodStart,
        periodEnd = review.periodEnd,
        currency = review.currency,
        reviewToken = review.reviewToken,
        checksum = review.checksum,
        checksumOk = review.checksumOk,
        checksumAckRequired = review.checksumAckRequired,
        rows = finanzasRecomputeIdentical(review.rows.map(::finanzasRowFromDto)),
        idempotencyKey = idempotencyKey,
    )

/** A checksum that is not `ok` always needs the explicit acknowledgement. */
internal fun FinanzasReviewState.needsChecksumAck(): Boolean =
    checksumAckRequired || checksum.status != "ok"

internal fun FinanzasReviewState.blockers(): FinanzasReviewBlockers {
    val ackRequired = needsChecksumAck()
    return FinanzasReviewBlockers(
        noRows = rows.isEmpty(),
        missingCategory = rows.count { it.categoryKey.isNullOrBlank() },
        missingAttributes = rows.count { row ->
            row.categoryKey != null && (
                row.nature == null || row.recurring == null || row.costType == null ||
                    row.beneficiary == null || row.reimbursable == null
                )
        },
        ackMissing = ackRequired && !acknowledged,
        ackRequired = ackRequired,
    )
}

internal fun FinanzasReviewState.canConfirm(): Boolean {
    if (submitting || result != null || expired) return false
    val blockers = blockers()
    return !blockers.noRows &&
        blockers.missingCategory == 0 &&
        blockers.missingAttributes == 0 &&
        !blockers.ackMissing
}

internal fun FinanzasReviewRow.withCategory(categoryKey: String): FinanzasReviewRow {
    val work = categoryKey.startsWith("trabajo.")
    val currentReimbursable = reimbursable
    return copy(
        categoryKey = categoryKey,
        nature = if (categoryKey == "internal.transfer") "transfer" else (nature ?: EMPTY_NATURE),
        recurring = recurring ?: EMPTY_RECURRING,
        costType = costType ?: EMPTY_COST,
        beneficiary = beneficiary ?: EMPTY_BENEFICIARY,
        reimbursable = when {
            work -> currentReimbursable ?: EMPTY_REIMBURSABLE
            currentReimbursable == "yes" || currentReimbursable == "pending" -> "no"
            else -> currentReimbursable ?: EMPTY_REIMBURSABLE
        },
    )
}

internal fun FinanzasReviewState.withUpdatedRow(
    rowId: String,
    transform: (FinanzasReviewRow) -> FinanzasReviewRow,
): FinanzasReviewState =
    copy(rows = rows.map { row -> if (row.rowId == rowId) transform(row) else row })

internal fun FinanzasReviewState.withCategory(rowId: String, categoryKey: String): FinanzasReviewState =
    withUpdatedRow(rowId) { it.withCategory(categoryKey) }

internal fun FinanzasReviewState.withRemovedRow(rowId: String): FinanzasReviewState =
    copy(rows = finanzasRecomputeIdentical(rows.filterNot { it.rowId == rowId }))

internal fun FinanzasReviewState.withLearnRule(rowId: String, value: Boolean): FinanzasReviewState =
    withUpdatedRow(rowId) { it.copy(learnRule = value) }

/**
 * Marks or unmarks a concept as a variable category. Marking it variable
 * disables the concept rule; unmarking it ("this concept is always X") lets the
 * confirmation remember the category as a rule.
 */
internal fun FinanzasReviewState.withCategoryVariable(
    rowId: String,
    variable: Boolean,
): FinanzasReviewState =
    withUpdatedRow(rowId) { row ->
        row.copy(
            categoryVariable = variable,
            categoryVariableEdited = true,
            learnRule = if (variable) false else true,
        )
    }

internal fun FinanzasReviewState.withAcknowledged(value: Boolean): FinanzasReviewState =
    copy(acknowledged = value)

internal fun buildConfirmBody(state: FinanzasReviewState): FinanzasConfirmBody {
    val ackRequired = state.needsChecksumAck()
    val reason = when {
        !ackRequired -> null
        state.checksum.status == "mismatch" -> "mismatch"
        else -> "unverifiable"
    }
    return FinanzasConfirmBody(
        reviewToken = state.reviewToken,
        rows = state.rows.map { row ->
            FinanzasConfirmRowBody(
                rowId = row.rowId,
                occurredOn = row.occurredOn,
                amountMinor = row.amountMinor,
                concept = row.concept,
                categoryKey = row.categoryKey,
                nature = row.nature,
                recurring = row.recurring,
                costType = row.costType,
                beneficiary = row.beneficiary,
                reimbursable = row.reimbursable,
                envelopeId = row.envelopeId,
                learnRule = row.learnRule,
                categoryVariable = if (row.categoryVariableEdited) row.categoryVariable else null,
            )
        },
        acknowledgeChecksum = if (ackRequired) state.acknowledged else null,
        reason = reason,
    )
}

/**
 * The module's in-memory state: accounts, catalogue, review and members.
 * The review is created here and lost when the screen/process goes away;
 * nothing about the statement is written to the server before confirmation.
 */
class FinanzasViewModel : ViewModel() {
    var accounts by mutableStateOf<List<FinanzasAccountDto>>(emptyList())
    var envelopes by mutableStateOf<List<FinanzasEnvelopeDto>>(emptyList())
    var catalogue by mutableStateOf(FinanzasCatalogueDto())
    var imports by mutableStateOf<List<FinanzasImportDto>>(emptyList())
    var members by mutableStateOf<List<FinanzasMemberDto>>(emptyList())
    var loading by mutableStateOf(false)
    var membersLoading by mutableStateOf(false)
    var error by mutableStateOf<String?>(null)
    var notice by mutableStateOf<String?>(null)

    /** The statement review lives only in this ViewModel, never on disk. */
    var review by mutableStateOf<FinanzasReviewState?>(null)
        private set

    fun openReview(review: FinanzasReviewDto, idempotencyKey: String) {
        this.review = createReviewState(review, idempotencyKey)
        notice = null
    }

    fun updateReview(transform: (FinanzasReviewState) -> FinanzasReviewState) {
        val current = review ?: return
        review = transform(current)
    }

    fun setReviewSubmitting() {
        val current = review ?: return
        review = current.copy(submitting = true)
    }

    fun reviewFailed(message: String, expired: Boolean = false) {
        val current = review ?: return
        review = if (expired) null else current.copy(submitting = false)
        error = message
    }

    fun reviewConfirmed(result: FinanzasConfirmResponse) {
        val current = review ?: return
        review = current.copy(submitting = false, result = result)
    }

    fun clearReview() {
        review = null
    }

    fun discardReview() {
        review = null
        error = null
    }

    fun selectAccount(accountId: String) {
        selectedAccountId = accountId
    }

    var selectedAccountId by mutableStateOf<String?>(null)

    val selectedAccount: FinanzasAccountDto?
        get() = accounts.firstOrNull { it.id == selectedAccountId } ?: accounts.firstOrNull()

    fun accountEnvelopes(accountId: String): List<FinanzasEnvelopeDto> =
        envelopes.filter { it.accountId == accountId }

    fun bankAccount(bankAccountId: String): String? =
        accounts.flatMap { it.bankAccounts }.firstOrNull { it.id == bankAccountId }?.name

    fun clear() {
        accounts = emptyList()
        envelopes = emptyList()
        catalogue = FinanzasCatalogueDto()
        imports = emptyList()
        members = emptyList()
        selectedAccountId = null
        review = null
        error = null
        notice = null
    }
}

/** Filters shared by the movements list and the report (spec §6.7, owner decisions). */
data class FinanzasMovementFilters(
    val from: String = "",
    val to: String = "",
    val categories: Set<String> = emptySet(),
    val nature: String? = null,
    val recurring: String? = null,
    val costType: String? = null,
    val beneficiary: String? = null,
    val reimbursable: String? = null,
    val envelopeId: String? = null,
) {
    val activeCount: Int
        get() = (if (from.isNotBlank() || to.isNotBlank()) 1 else 0) +
            (if (categories.isNotEmpty()) 1 else 0) +
            listOf(nature, recurring, costType, beneficiary, reimbursable).count { it != null } +
            (if (envelopeId != null) 1 else 0)

    fun isEmpty(): Boolean = activeCount == 0

    fun toggleCategory(key: String): FinanzasMovementFilters =
        copy(categories = if (key in categories) categories - key else categories + key)

    fun clearCategory(key: String): FinanzasMovementFilters = copy(categories = categories - key)

    fun clearAll(): FinanzasMovementFilters = FinanzasMovementFilters()
}

internal fun isValidIsoDate(value: String): Boolean {
    if (value.isBlank()) return true
    if (!Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(value)) return false
    return runCatching { LocalDate.parse(value) }.isSuccess
}

internal fun finanzasFiltersValid(filters: FinanzasMovementFilters): Boolean =
    isValidIsoDate(filters.from) &&
        isValidIsoDate(filters.to) &&
        (filters.from.isBlank() || filters.to.isBlank() || filters.to >= filters.from)

internal fun finanzasCategoryLabel(key: String?, catalogue: FinanzasCatalogueDto, strings: Strings): String =
    when {
        key == null -> strings.finanzasUncategorised
        else -> catalogue.allLeaves.firstOrNull { it.key == key }?.label ?: key
    }

internal fun finanzasEnvelopeLabel(id: String?, envelopes: List<FinanzasEnvelopeDto>, strings: Strings): String =
    if (id == null) strings.finanzasNoEnvelope else envelopes.firstOrNull { it.id == id }?.name ?: id

internal fun finanzasNatureLabel(value: String?, strings: Strings): String = when (value) {
    "one_off" -> strings.finanzasNatureOneOff
    "subscription" -> strings.finanzasNatureSubscription
    "refund" -> strings.finanzasNatureRefund
    "fee" -> strings.finanzasNatureFee
    "transfer" -> strings.finanzasNatureTransfer
    else -> strings.finanzasNotSet
}

internal fun finanzasRecurringLabel(value: String?, strings: Strings): String = when (value) {
    "yes" -> strings.finanzasYes
    "no" -> strings.finanzasNo
    else -> strings.finanzasNotSet
}

internal fun finanzasCostTypeLabel(value: String?, strings: Strings): String = when (value) {
    "fixed" -> strings.finanzasFixed
    "variable" -> strings.finanzasVariable
    else -> strings.finanzasNotSet
}

internal fun finanzasBeneficiaryLabel(value: String?, strings: Strings): String = when (value) {
    "me" -> strings.finanzasBeneficiaryMe
    "partner" -> strings.finanzasBeneficiaryPartner
    "children" -> strings.finanzasBeneficiaryChildren
    "household" -> strings.finanzasBeneficiaryHousehold
    "others" -> strings.finanzasBeneficiaryOthers
    else -> strings.finanzasNotSet
}

internal fun finanzasReimbursableLabel(value: String?, strings: Strings): String = when (value) {
    "yes" -> strings.finanzasYes
    "no" -> strings.finanzasNo
    "pending" -> strings.finanzasPending
    else -> strings.finanzasNotSet
}

internal fun finanzasConfidenceLabel(value: String, strings: Strings): String = when (value) {
    "high" -> strings.finanzasConfidenceHigh
    "medium" -> strings.finanzasConfidenceMedium
    else -> strings.finanzasConfidenceLow
}

internal fun finanzasRoleLabel(value: String, strings: Strings): String = when (value) {
    "owner" -> strings.finanzasRoleOwner
    "viewer" -> strings.finanzasRoleViewer
    else -> strings.finanzasRoleMember
}

/** One leaf inside a category group, with its share of the category's spend. */
data class FinanzasCategoryLeafSummary(
    val key: String,
    val label: String,
    val amountMinor: Long,
    val share: Double,
)

/** A first-level catalogue group and its leaf breakdown (spec §5.1, owner feedback). */
data class FinanzasCategoryGroupSummary(
    val key: String,
    val label: String,
    val totalMinor: Long,
    val share: Double,
    val leaves: List<FinanzasCategoryLeafSummary>,
)

private fun reportCategoryAmounts(report: FinanzasReportDto): Map<String, Long> =
    report.byCategory.mapNotNull { entry ->
        entry.key?.let { key -> key to entry.totalMinor }
    }.toMap()

/**
 * Builds the two-level category breakdown from the localized closed catalogue
 * and the report's leaf totals. The app never bundles category labels: every
 * group and leaf label comes from the localized catalogue returned by the API.
 */
internal fun finanzasCategoryGroups(
    catalogue: FinanzasCatalogueDto,
    report: FinanzasReportDto,
): List<FinanzasCategoryGroupSummary> {
    val amounts = reportCategoryAmounts(report)
    val leafToGroup = catalogue.allLeaves.associate { it.key to it.groupKey }
    val groupKeys = amounts.keys
        .map { key -> leafToGroup[key] ?: key.substringBefore('.') }
        .toSet()
    return groupKeys.mapNotNull { groupKey ->
        finanzasCategoryGroup(catalogue, groupKey, report, personalTotal = report.personalTotalMinor)
    }
        .filter { it.totalMinor != 0L }
        .sortedWith(compareByDescending<FinanzasCategoryGroupSummary> { it.totalMinor }.thenBy { it.label })
}

/**
 * The leaves of one catalogue group with their amounts and share within the
 * category. [allowedLeafKeys] narrows the leaves to the active category filters
 * (or to a category group's leaves) while preserving the other report filters.
 */
internal fun finanzasCategoryGroup(
    catalogue: FinanzasCatalogueDto,
    groupKey: String,
    report: FinanzasReportDto,
    allowedLeafKeys: Set<String>? = null,
    personalTotal: Long = report.personalTotalMinor,
): FinanzasCategoryGroupSummary? {
    val group = catalogue.groups.firstOrNull { it.key == groupKey } ?: return null
    val leaves = catalogue.allLeaves.filter { leaf ->
        leaf.groupKey == groupKey && (allowedLeafKeys == null || leaf.key in allowedLeafKeys)
    }
    if (leaves.isEmpty()) return null
    val amounts = reportCategoryAmounts(report)
    val rows = leaves.map { leaf ->
        FinanzasCategoryLeafSummary(
            key = leaf.key,
            label = leaf.label,
            amountMinor = amounts[leaf.key] ?: 0L,
            share = 0.0,
        )
    }
    val total = rows.sumOf { it.amountMinor }
    val withShares = rows.map { row ->
        row.copy(share = if (total != 0L) row.amountMinor.toDouble() / total else 0.0)
    }
    return FinanzasCategoryGroupSummary(
        key = group.key,
        label = group.label,
        totalMinor = total,
        share = if (personalTotal != 0L) total.toDouble() / personalTotal else 0.0,
        leaves = withShares,
    )
}

/** Maps the Finanzas errors (ADR 0007 envelope + details.reason) to actionable copy. */
internal fun finanzasErrorText(error: Throwable, strings: Strings): String {
    val api = error as? ApiException
    if (api?.network == true || api?.code == "network_error") return strings.failureNetwork
    if (api == null) return strings.finanzasErrorGeneric
    return when (api.reason ?: api.detailsCode ?: api.code) {
        "pdf_encrypted" -> strings.finanzasErrorPdfEncrypted
        "pdf_requires_vision" -> strings.finanzasErrorPdfRequiresVision
        "ocr_failed" -> strings.finanzasErrorOcrFailed
        "parser_error" -> strings.finanzasErrorParser
        "unsupported_format" -> strings.finanzasErrorUnsupported
        "file_corrupt" -> strings.finanzasErrorCorrupt
        "file_too_large", "payload_too_large" -> strings.finanzasFileTooBig
        "currency_mismatch" -> strings.finanzasErrorCurrency
        "no_movements" -> strings.finanzasErrorNoMovements
        "ai_unavailable" -> strings.finanzasErrorAiUnavailable
        "ai_key_unavailable" -> strings.finanzasErrorAiKey
        "ai_cap_exceeded" -> strings.finanzasErrorAiCap
        "ai_invalid_output" -> strings.finanzasErrorAiInvalid
        "statement_too_large_for_connector" -> strings.finanzasErrorTooLargeConnector
        "review_expired" -> strings.finanzasErrorReviewExpired
        "forbidden" -> strings.finanzasErrorForbidden
        "last_owner" -> strings.finanzasErrorLastOwner
        "cannot_remove_self" -> strings.finanzasErrorCannotRemoveSelf
        "uncategorised_movements" -> strings.finanzasErrorUncategorised
        "checksum_ack_required" -> strings.finanzasErrorAckRequired
        "invalid_rows" -> strings.finanzasErrorInvalidRows
        "invalid_category" -> strings.finanzasErrorInvalidCategory
        "invalid_nature_for_category" -> strings.finanzasErrorInvalidNature
        "reimbursable_requires_work_category" -> strings.finanzasErrorReimbursableWork
        "invalid_envelope" -> strings.finanzasErrorInvalidEnvelope
        "rate_limited" -> strings.finanzasErrorRateLimited
        "not_found" -> strings.finanzasErrorNotFound
        "validation_failed" -> strings.finanzasCheckValues
        "conflict" -> strings.finanzasErrorConflict
        "insufficient_scope" -> strings.finanzasErrorForbidden
        else -> strings.finanzasErrorGeneric
    }
}
