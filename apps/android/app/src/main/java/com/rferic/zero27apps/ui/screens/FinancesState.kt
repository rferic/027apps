package com.rferic.zero27apps.ui.screens

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.FinancesExtractionResult
import com.rferic.zero27apps.data.FinancesExtractionResume
import com.rferic.zero27apps.data.FinancesExtractionStore
import com.rferic.zero27apps.data.FinancesExtractionRunner
import com.rferic.zero27apps.data.FinancesExtractionStatus
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesBankAccountDto
import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesCatalogueGroupDto
import com.rferic.zero27apps.data.FinancesCatalogueLeafDto
import com.rferic.zero27apps.data.FinancesChecksumDto
import com.rferic.zero27apps.data.FinancesConfirmBody
import com.rferic.zero27apps.data.FinancesConfirmResponse
import com.rferic.zero27apps.data.FinancesConfirmRowBody
import com.rferic.zero27apps.data.FinancesEnvelopeDto
import com.rferic.zero27apps.data.FinancesImportDto
import com.rferic.zero27apps.data.FinancesMemberDto
import com.rferic.zero27apps.data.FinancesMovementBulkResultDto
import com.rferic.zero27apps.data.FinancesBudgetAlertDto
import com.rferic.zero27apps.data.FinancesBudgetProgressDto
import com.rferic.zero27apps.data.FinancesBudgetsResponse
import com.rferic.zero27apps.data.FinancesRecurringSeriesDto
import com.rferic.zero27apps.data.FinancesReportDto
import com.rferic.zero27apps.data.FinancesResetAccountResponse
import com.rferic.zero27apps.data.FinancesReportMonthlyCategoryDto
import com.rferic.zero27apps.data.FinancesReviewDto
import com.rferic.zero27apps.data.FinancesReviewDraftDto
import com.rferic.zero27apps.data.FinancesReviewDraftRowDto
import com.rferic.zero27apps.data.FinancesReviewDraftStore
import com.rferic.zero27apps.data.FinancesReviewRowDto
import com.rferic.zero27apps.ui.i18n.Strings
import java.time.LocalDate
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.longOrNull

/** One row of the in-memory review; owned by the ViewModel, never persisted. */
data class FinancesReviewRow(
    val rowId: String,
    val occurredOn: String,
    val amountMinor: Long,
    val direction: String = "debit",
    val concept: String,
    val normalizedConcept: String = "",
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
    val occurrence: Int = 1,
    val categoryVariable: Boolean,
    val categoryVariableEdited: Boolean = false,
    val modelEstimate: Double?,
    val learnRule: Boolean,
    val selected: Boolean = true,
) {
    /** Cached normalized concept key; body properties are not part of copy/equals. */
    internal val conceptKey: String by lazy { computeFinancesConceptKey(this) }
}

internal const val FINANCES_REVIEW_STEP_BLOCKERS = 1
internal const val FINANCES_REVIEW_STEP_CONFIRM = 2
internal const val FINANCES_REVIEW_STEP_INDIVIDUAL = 3

/** The client-side review (spec §6.2): a statement review lives only in memory. */
data class FinancesReviewState(
    val accountId: String,
    val bankAccountId: String,
    val periodStart: String,
    val periodEnd: String,
    val currency: String,
    val reviewToken: String,
    /** ISO instant of the signed review token expiry; bounds the local draft lifetime. */
    val tokenExpiresAt: String = "",
    val checksum: FinancesChecksumDto,
    val checksumOk: Boolean?,
    val checksumAckRequired: Boolean,
    val rows: List<FinancesReviewRow>,
    val acknowledged: Boolean = false,
    val submitting: Boolean = false,
    val idempotencyKey: String,
    val result: FinancesConfirmResponse? = null,
    val expired: Boolean = false,
    val warnings: List<String> = emptyList(),
    val droppedRows: Int = 0,
    val initialRowCount: Int = 0,
    val alreadyImportedCount: Int = 0,
    val alreadyImportedAll: Boolean = false,
    /** Review UX step: 1 = blocking issues, 2 = confirmations, 3 = individual movements. */
    val step: Int = FINANCES_REVIEW_STEP_BLOCKERS,
    /** True when the review was returned to step 1 because blockers remained. */
    val blockedNotice: Boolean = false,
    /** Concept groups explicitly sent to individual resolution in step 3. */
    val individualConcepts: Set<String> = emptySet(),
) {
    /** Memoized derived review snapshot; every copy creates a new instance. */
    internal val derived: FinancesReviewDerived by lazy { FinancesReviewDerived(this) }
}

data class FinancesReviewBlockers(
    val noRows: Boolean,
    val missingCategory: Int,
    val missingAttributes: Int,
    val mixedProposal: Int = 0,
    val ackMissing: Boolean,
    val ackRequired: Boolean,
)

data class FinancesReviewSummary(
    val selectedCount: Int,
    val totalCount: Int,
    val omittedCount: Int,
    val alreadyImportedCount: Int,
    val learnRuleCount: Int,
    val newRowCount: Int,
    val matchedRuleCount: Int,
    val identicalCount: Int,
    val highCount: Int,
    val mediumCount: Int,
    val lowCount: Int,
    val conceptCount: Int = 0,
    val selectedTotalMinor: Long = 0,
    val individualCount: Int = 0,
    val individualConceptCount: Int = 0,
)

internal data class FinancesConceptStatus(
    val key: String,
    val rows: List<FinancesReviewRow>,
    val selectedRows: List<FinancesReviewRow>,
    val categoryVariable: Boolean,
    val hasMatchedRule: Boolean,
    val learnRule: Boolean,
    val individuallyChosen: Boolean,
    val noRecord: Boolean,
    val inIndividualStep: Boolean,
    val mixed: Boolean,
    val invalidRows: List<FinancesReviewRow>,
)

internal data class FinancesReviewConceptGroup(
    val key: String,
    val concept: String,
    val direction: String,
    val rows: List<FinancesReviewRow>,
    val selectedRows: List<FinancesReviewRow>,
    val allRows: List<FinancesReviewRow>,
    val count: Int,
    val selectedCount: Int,
    val totalMinor: Long,
    val worstConfidence: String,
    val highCount: Int,
    val mediumCount: Int,
    val lowCount: Int,
    val categoryVariable: Boolean,
    val hasMatchedRule: Boolean,
    val learnRule: Boolean,
    val inIndividualStep: Boolean,
    val noRecord: Boolean,
    val individuallyChosen: Boolean,
    val mixed: Boolean,
    val invalidRows: List<FinancesReviewRow>,
    val blocking: Boolean,
    val representative: FinancesReviewRow?,
)

/**
 * UI mirror of the application-scoped extraction owned by
 * [FinancesExtractionRunner]. The running HTTP request and the file bytes live
 * only in memory (never saved state or disk) and a foreground service keeps the
 * process alive while the phone is locked or the app is backgrounded. The
 * ViewModel only mirrors progress and consumes the terminal result once.
 */
sealed interface FinancesExtractionState {
    data object Idle : FinancesExtractionState
    /** Running; [total] > 0 with [completed] finished chunks when chunked. */
    data class Extracting(val completed: Int = 0, val total: Int = 0) : FinancesExtractionState
    data class Failed(val message: String) : FinancesExtractionState
}

/** 0..1 chunk progress for the modal bar, -1f while indeterminate, null when not extracting. */
internal fun financesExtractionProgress(state: FinancesExtractionState): Float? {
    val extracting = state as? FinancesExtractionState.Extracting ?: return null
    if (extracting.total <= 0) return -1f
    return (extracting.completed.toFloat() / extracting.total.toFloat()).coerceIn(0f, 1f)
}

/** Modal title: batch progress while chunks run, the generic copy otherwise. */
internal fun financesExtractionTitle(state: FinancesExtractionState, strings: Strings): String {
    val extracting = state as? FinancesExtractionState.Extracting
        ?: return strings.financesExtracting
    if (extracting.total <= 0) return strings.financesExtracting
    val current = minOf(extracting.completed + 1, extracting.total)
    return strings.financesExtractingBatch
        .replace("{current}", current.toString())
        .replace("{total}", extracting.total.toString())
}

private const val EMPTY_NATURE = "one_off"
private const val EMPTY_RECURRING = "no"
private const val EMPTY_COST = "variable"
private const val EMPTY_BENEFICIARY = "household"
private const val EMPTY_REIMBURSABLE = "no"

private val financesWhitespaceRegex = Regex("\\s+")

internal fun financesIdentityKey(row: FinancesReviewRow): String =
    "${row.occurredOn}|${row.amountMinor}|${row.concept.trim().lowercase().replace(financesWhitespaceRegex, " ")}"

internal fun financesRecomputeIdentical(rows: List<FinancesReviewRow>): List<FinancesReviewRow> {
    val counts = rows.groupingBy(::financesIdentityKey).eachCount()
    return rows.map { row -> row.copy(identicalInBatch = (counts[financesIdentityKey(row)] ?: 0) > 1) }
}

/**
 * Classification coherence (spec §5.2): a subscription is always recurring
 * (`yes`) and fixed cost (`fixed`). The stored domains stay unchanged; review
 * rows, edits, copies and confirm payloads pass through this pure helper so a
 * contradictory "subscription + no + variable" state can never exist.
 */
internal fun financesNormalizeCoherence(row: FinancesReviewRow): FinancesReviewRow {
    var next = row
    if (next.nature == "subscription" && (next.recurring != "yes" || next.costType != "fixed")) {
        next = next.copy(recurring = "yes", costType = "fixed")
    }
    if (next.categoryKey == "internal.transfer" && next.nature != "transfer") {
        next = next.copy(nature = "transfer")
    }
    return next
}

/** Snapshot of an unfinished review for the on-device resumable draft. */
internal fun FinancesReviewState.toDraft(
    savedAt: Long = System.currentTimeMillis(),
): FinancesReviewDraftDto = FinancesReviewDraftDto(
    savedAt = savedAt,
    tokenExpiresAt = tokenExpiresAt,
    accountId = accountId,
    bankAccountId = bankAccountId,
    periodStart = periodStart,
    periodEnd = periodEnd,
    currency = currency,
    reviewToken = reviewToken,
    checksum = checksum,
    checksumOk = checksumOk,
    checksumAckRequired = checksumAckRequired,
    rows = rows.map { row ->
        FinancesReviewDraftRowDto(
            rowId = row.rowId,
            occurredOn = row.occurredOn,
            amountMinor = row.amountMinor,
            direction = row.direction,
            concept = row.concept,
            normalizedConcept = row.normalizedConcept,
            categoryKey = row.categoryKey,
            nature = row.nature,
            recurring = row.recurring,
            costType = row.costType,
            beneficiary = row.beneficiary,
            reimbursable = row.reimbursable,
            envelopeId = row.envelopeId,
            matchedRuleId = row.matchedRuleId,
            confidence = row.confidence,
            confidenceReasons = row.confidenceReasons,
            identicalInBatch = row.identicalInBatch,
            occurrence = row.occurrence,
            categoryVariable = row.categoryVariable,
            categoryVariableEdited = row.categoryVariableEdited,
            modelEstimate = row.modelEstimate,
            learnRule = row.learnRule,
            selected = row.selected,
        )
    },
    acknowledged = acknowledged,
    warnings = warnings,
    droppedRows = droppedRows,
    initialRowCount = initialRowCount,
    alreadyImportedCount = alreadyImportedCount,
    alreadyImportedAll = alreadyImportedAll,
    step = step,
    blockedNotice = blockedNotice,
    individualConcepts = individualConcepts.toList(),
    idempotencyKey = idempotencyKey,
)

/** Rebuilds the review from its saved draft; the token expiry is checked by the store. */
internal fun FinancesReviewDraftDto.toReviewState(): FinancesReviewState =
    FinancesReviewState(
        accountId = accountId,
        bankAccountId = bankAccountId,
        periodStart = periodStart,
        periodEnd = periodEnd,
        currency = currency,
        reviewToken = reviewToken,
        tokenExpiresAt = tokenExpiresAt,
        checksum = checksum,
        checksumOk = checksumOk,
        checksumAckRequired = checksumAckRequired,
        rows = financesRecomputeIdentical(
            rows.map { row ->
                financesNormalizeCoherence(
                    FinancesReviewRow(
                        rowId = row.rowId,
                        occurredOn = row.occurredOn,
                        amountMinor = row.amountMinor,
                        direction = row.direction,
                        concept = row.concept,
                        normalizedConcept = row.normalizedConcept,
                        categoryKey = row.categoryKey,
                        nature = row.nature,
                        recurring = row.recurring,
                        costType = row.costType,
                        beneficiary = row.beneficiary,
                        reimbursable = row.reimbursable,
                        envelopeId = row.envelopeId,
                        matchedRuleId = row.matchedRuleId,
                        confidence = row.confidence,
                        confidenceReasons = row.confidenceReasons,
                        identicalInBatch = row.identicalInBatch,
                        occurrence = row.occurrence,
                        categoryVariable = row.categoryVariable,
                        categoryVariableEdited = row.categoryVariableEdited,
                        modelEstimate = row.modelEstimate,
                        learnRule = row.learnRule,
                        selected = row.selected,
                    ),
                )
            },
        ),
        acknowledged = acknowledged,
        submitting = false,
        idempotencyKey = idempotencyKey,
        result = null,
        expired = false,
        warnings = warnings,
        droppedRows = droppedRows,
        initialRowCount = initialRowCount,
        alreadyImportedCount = alreadyImportedCount,
        alreadyImportedAll = alreadyImportedAll,
        step = step.coerceIn(FINANCES_REVIEW_STEP_BLOCKERS, FINANCES_REVIEW_STEP_INDIVIDUAL),
        blockedNotice = blockedNotice,
        individualConcepts = individualConcepts.toSet(),
    )

internal fun financesRowFromDto(dto: FinancesReviewRowDto): FinancesReviewRow =
    financesNormalizeCoherence(
        FinancesReviewRow(
            rowId = dto.rowId,
            occurredOn = dto.occurredOn,
            amountMinor = dto.amountMinor,
            direction = dto.direction,
            concept = dto.concept,
            normalizedConcept = dto.normalizedConcept,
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
            occurrence = dto.occurrence,
            categoryVariable = dto.categoryVariable,
            categoryVariableEdited = false,
            modelEstimate = dto.modelEstimate,
            learnRule = dto.matchedRuleId == null && !dto.categoryVariable,
        ),
    )

internal fun createReviewState(
    review: FinancesReviewDto,
    idempotencyKey: String,
): FinancesReviewState =
    FinancesReviewState(
        accountId = review.accountId,
        bankAccountId = review.bankAccountId,
        periodStart = review.periodStart,
        periodEnd = review.periodEnd,
        currency = review.currency,
        reviewToken = review.reviewToken,
        tokenExpiresAt = review.tokenExpiresAt,
        checksum = review.checksum,
        checksumOk = review.checksumOk,
        checksumAckRequired = review.checksumAckRequired,
        rows = financesRecomputeIdentical(review.rows.map(::financesRowFromDto)),
        idempotencyKey = idempotencyKey,
        warnings = review.warnings,
        droppedRows = review.droppedRows,
        initialRowCount = review.rows.size,
        alreadyImportedCount = review.alreadyImportedCount,
        alreadyImportedAll = review.alreadyImportedAll,
        step = FINANCES_REVIEW_STEP_BLOCKERS,
        blockedNotice = false,
    )

/** A checksum that is not `ok` always needs the explicit acknowledgement. */
internal fun FinancesReviewState.needsChecksumAck(): Boolean =
    checksumAckRequired || checksum.status != "ok"

/** True when the row has no category and therefore blocks confirmation. */
internal fun FinancesReviewRow.missingCategory(): Boolean = categoryKey.isNullOrBlank()

/** True when the categorised row is missing one of the required attributes. */
internal fun FinancesReviewRow.missingAttributes(): Boolean =
    !missingCategory() && (
        nature == null || recurring == null || costType == null ||
            beneficiary == null || reimbursable == null
        )

/** A row that blocks confirmation: missing category or missing required attributes. */
internal fun FinancesReviewRow.isBlocking(): Boolean = missingCategory() || missingAttributes()

internal fun financesHasCompleteClassification(row: FinancesReviewRow): Boolean =
    !row.missingCategory() && !row.missingAttributes()

/** Stable concept group key: normalised concept + direction (debit and credit stay separate). */
internal fun financesConceptKey(row: FinancesReviewRow): String = row.conceptKey

private fun computeFinancesConceptKey(row: FinancesReviewRow): String {
    val normalized = row.normalizedConcept.trim().lowercase().ifEmpty {
        row.concept.trim().lowercase().replace(financesWhitespaceRegex, " ")
    }
    return "${row.direction}:$normalized"
}

internal fun financesClassificationSignature(row: FinancesReviewRow): String =
    listOf(
        row.categoryKey ?: "",
        row.nature ?: "",
        row.recurring ?: "",
        row.costType ?: "",
        row.beneficiary ?: "",
        row.reimbursable ?: "",
        row.envelopeId ?: "",
    ).joinToString("|")

private fun financesRepresentativeConcept(rows: List<FinancesReviewRow>): String {
    val counts = LinkedHashMap<String, Int>()
    for (row in rows) {
        val label = row.concept.trim().ifEmpty { row.concept }
        counts[label] = (counts[label] ?: 0) + 1
    }
    var best: String? = null
    var bestCount = -1
    for ((label, count) in counts) {
        if (count > bestCount) {
            best = label
            bestCount = count
        }
    }
    return best ?: rows.firstOrNull()?.concept ?: ""
}

/**
 * Pure derived snapshot for one immutable [FinancesReviewState]. Every helper
 * delegates here so statuses, groups, blockers, summary and step totals are
 * computed once per state instead of on every recomposition; copies create a
 * new state and therefore a new snapshot.
 */
internal class FinancesReviewDerived(private val state: FinancesReviewState) {
    val statuses: Map<String, FinancesConceptStatus> by lazy {
        val statuses = LinkedHashMap<String, FinancesConceptStatus>()
        for ((key, groupRows) in state.rows.groupBy { it.conceptKey }) {
            val selected = groupRows.filter { it.selected }
            val categoryVariable = groupRows.any { it.categoryVariable }
            val hasMatchedRule = groupRows.any { it.matchedRuleId != null }
            val learnRule = groupRows.any { it.learnRule }
            val individuallyChosen = key in state.individualConcepts
            val noRecord = !categoryVariable && !hasMatchedRule && groupRows.isNotEmpty() && !learnRule
            val inIndividualStep = categoryVariable || noRecord || individuallyChosen
            val mixed = selected.isNotEmpty() &&
                selected.map { financesClassificationSignature(it) }.toSet().size > 1
            val invalidRows = selected.filter { !financesHasCompleteClassification(it) }
            statuses[key] = FinancesConceptStatus(
                key = key,
                rows = groupRows,
                selectedRows = selected,
                categoryVariable = categoryVariable,
                hasMatchedRule = hasMatchedRule,
                learnRule = learnRule,
                individuallyChosen = individuallyChosen,
                noRecord = noRecord,
                inIndividualStep = inIndividualStep,
                mixed = mixed,
                invalidRows = invalidRows,
            )
        }
        statuses
    }

    private fun groupsFor(visible: List<FinancesReviewRow>): List<FinancesReviewConceptGroup> {
        val statusMap = statuses
        val grouped = LinkedHashMap<String, MutableList<FinancesReviewRow>>()
        for (row in visible) {
            grouped.getOrPut(row.conceptKey) { mutableListOf() }.add(row)
        }
        val groups = ArrayList<FinancesReviewConceptGroup>()
        for ((key, groupRows) in grouped) {
            val status = statusMap[key] ?: continue
            val selected = groupRows.filter { it.selected }
            val all = status.rows
            val worst = when {
                all.any { it.confidence == "low" } -> "low"
                all.any { it.confidence == "medium" } -> "medium"
                else -> "high"
            }
            val representative = status.selectedRows.firstOrNull { financesHasCompleteClassification(it) }
                ?: status.selectedRows.firstOrNull()
                ?: all.firstOrNull()
                ?: groupRows.firstOrNull()
            groups.add(
                FinancesReviewConceptGroup(
                    key = key,
                    concept = financesRepresentativeConcept(all),
                    direction = all.firstOrNull()?.direction ?: "debit",
                    rows = groupRows,
                    selectedRows = selected,
                    allRows = all,
                    count = groupRows.size,
                    selectedCount = selected.size,
                    totalMinor = selected.sumOf { it.amountMinor },
                    worstConfidence = worst,
                    highCount = all.count { it.confidence == "high" },
                    mediumCount = all.count { it.confidence == "medium" },
                    lowCount = all.count { it.confidence == "low" },
                    categoryVariable = status.categoryVariable,
                    hasMatchedRule = status.hasMatchedRule,
                    learnRule = status.learnRule,
                    inIndividualStep = status.inIndividualStep,
                    noRecord = status.noRecord,
                    individuallyChosen = status.individuallyChosen,
                    mixed = status.mixed,
                    invalidRows = status.invalidRows,
                    blocking = !status.inIndividualStep && (status.mixed || status.invalidRows.isNotEmpty()),
                    representative = representative,
                ),
            )
        }
        return groups
    }

    val groups: List<FinancesReviewConceptGroup> by lazy { groupsFor(state.rows) }

    val blockingGroups: List<FinancesReviewConceptGroup> by lazy {
        groups.filter { it.blocking }
    }

    val confirmableGroups: List<FinancesReviewConceptGroup> by lazy {
        groups.filter { !it.inIndividualStep && !it.blocking }
    }

    val selectedGroups: List<FinancesReviewConceptGroup> by lazy {
        groupsFor(state.rows.filter { it.selected })
    }

    val individualStepGroups: List<FinancesReviewConceptGroup> by lazy {
        selectedGroups.filter { it.inIndividualStep && it.rows.isNotEmpty() }
    }

    val individualStepRows: List<FinancesReviewRow> by lazy {
        state.rows.filter { row ->
            row.selected && statuses[row.conceptKey]?.inIndividualStep == true
        }
    }

    val invalidIndividualRows: List<FinancesReviewRow> by lazy {
        individualStepRows.filter { !financesHasCompleteClassification(it) }
    }

    val blockingRows: List<FinancesReviewRow> by lazy {
        val statusMap = statuses
        state.rows.filter { row ->
            val status = statusMap[row.conceptKey]
            row.selected && status?.inIndividualStep != true &&
                (!financesHasCompleteClassification(row) || status?.mixed == true)
        }
    }

    val nonBlockingRows: List<FinancesReviewRow> by lazy {
        val statusMap = statuses
        state.rows.filter { row ->
            val status = statusMap[row.conceptKey]
            row.selected && status?.inIndividualStep != true &&
                financesHasCompleteClassification(row) && status?.mixed != true
        }
    }

    val blockers: FinancesReviewBlockers by lazy {
        val statusMap = statuses
        val selected = state.rows.filter { it.selected }
        var missingCategory = 0
        var missingAttributes = 0
        var mixedProposal = 0
        for (status in statusMap.values) {
            if (status.inIndividualStep) continue
            for (row in status.selectedRows) {
                if (row.missingCategory()) missingCategory += 1
                else if (row.missingAttributes()) missingAttributes += 1
            }
            if (status.mixed) mixedProposal += 1
        }
        val ackRequired = state.needsChecksumAck()
        FinancesReviewBlockers(
            noRows = selected.isEmpty(),
            missingCategory = missingCategory,
            missingAttributes = missingAttributes,
            mixedProposal = mixedProposal,
            ackMissing = ackRequired && !state.acknowledged,
            ackRequired = ackRequired,
        )
    }

    val summary: FinancesReviewSummary by lazy {
        val selected = state.rows.filter { it.selected }
        val total = if (state.initialRowCount > 0) state.initialRowCount else state.rows.size
        val statusMap = statuses
        val selectedKeys = selected.map { it.conceptKey }.toSet()
        var learnRuleCount = 0
        var matchedRuleCount = 0
        var individualConceptCount = 0
        for (key in selectedKeys) {
            val status = statusMap[key] ?: continue
            if (status.hasMatchedRule) matchedRuleCount += 1
            if (status.inIndividualStep) individualConceptCount += 1
            else if (status.learnRule) learnRuleCount += 1
        }
        FinancesReviewSummary(
            selectedCount = selected.size,
            totalCount = total,
            omittedCount = maxOf(0, state.initialRowCount - selected.size) + maxOf(0, state.droppedRows),
            alreadyImportedCount = state.alreadyImportedCount,
            learnRuleCount = learnRuleCount,
            newRowCount = selected.count { it.matchedRuleId == null },
            matchedRuleCount = matchedRuleCount,
            identicalCount = selected.count { it.identicalInBatch },
            highCount = selected.count { it.confidence == "high" },
            mediumCount = selected.count { it.confidence == "medium" },
            lowCount = selected.count { it.confidence == "low" },
            conceptCount = selectedKeys.size,
            selectedTotalMinor = selected.sumOf { it.amountMinor },
            individualCount = individualStepRows.size,
            individualConceptCount = individualConceptCount,
        )
    }

    fun groupsForFilter(rowFilter: ((FinancesReviewRow) -> Boolean)?): List<FinancesReviewConceptGroup> =
        if (rowFilter == null) groups else groupsFor(state.rows.filter(rowFilter))
}

internal fun FinancesReviewState.conceptStatuses(): Map<String, FinancesConceptStatus> = derived.statuses

internal fun FinancesReviewState.conceptGroups(
    rowFilter: ((FinancesReviewRow) -> Boolean)? = null,
): List<FinancesReviewConceptGroup> = derived.groupsForFilter(rowFilter)

internal fun FinancesReviewState.blockingConcepts(): List<FinancesReviewConceptGroup> =
    derived.blockingGroups

internal fun FinancesReviewState.confirmableConcepts(
    rowFilter: ((FinancesReviewRow) -> Boolean)? = null,
): List<FinancesReviewConceptGroup> =
    if (rowFilter == null) {
        derived.confirmableGroups
    } else {
        derived.groupsForFilter(rowFilter).filter { !it.inIndividualStep && !it.blocking }
    }

internal fun FinancesReviewState.selectedConceptGroups(): List<FinancesReviewConceptGroup> =
    derived.selectedGroups

internal fun FinancesReviewState.individualStepGroups(): List<FinancesReviewConceptGroup> =
    derived.individualStepGroups

internal fun FinancesReviewState.individualStepRows(): List<FinancesReviewRow> =
    derived.individualStepRows

internal fun FinancesReviewState.invalidIndividualRows(): List<FinancesReviewRow> =
    derived.invalidIndividualRows

internal fun FinancesReviewState.needsIndividualStep(): Boolean =
    derived.individualStepRows.isNotEmpty()

/** Total number of steps currently shown: 2, or 3 when step 3 is needed. */
internal fun FinancesReviewState.reviewStepTotal(): Int =
    if (needsIndividualStep()) 3 else 2

internal data class FinancesReviewProgress(
    val completed: Int,
    val total: Int,
    val percent: Int,
)

/**
 * Verification progress across the three review steps: checksum
 * acknowledgement when required, one item per selected concept group (pending
 * while blocking, complete once valid) and one item per selected movement in
 * the individual step. Returns a percentage for the review bar.
 */
internal fun FinancesReviewState.reviewProgress(): FinancesReviewProgress {
    if (submitting || result != null) return FinancesReviewProgress(1, 1, 100)
    var total = 0
    var completed = 0
    if (needsChecksumAck()) {
        total += 1
        if (acknowledged) completed += 1
    }
    for (group in selectedConceptGroups()) {
        if (group.inIndividualStep) {
            for (row in group.rows) {
                total += 1
                if (financesHasCompleteClassification(row)) completed += 1
            }
        } else {
            total += 1
            if (!group.blocking) completed += 1
        }
    }
    val percent = if (total == 0) 0 else Math.round(completed * 100.0 / total).toInt()
    return FinancesReviewProgress(completed, total, percent)
}

/** Rows shown in step 1: only the selected rows that block confirmation. */
internal fun FinancesReviewState.blockingRows(): List<FinancesReviewRow> = derived.blockingRows

/** Rows shown in step 2: every selected row that no longer blocks confirmation. */
internal fun FinancesReviewState.nonBlockingRows(): List<FinancesReviewRow> =
    derived.nonBlockingRows

internal fun FinancesReviewState.blockers(): FinancesReviewBlockers = derived.blockers

internal fun FinancesReviewState.hasBlockers(): Boolean {
    val blockers = derived.blockers
    return blockers.noRows ||
        blockers.missingCategory > 0 ||
        blockers.missingAttributes > 0 ||
        blockers.mixedProposal > 0 ||
        blockers.ackMissing
}

internal fun FinancesReviewState.canConfirm(): Boolean {
    if (submitting || result != null || expired) return false
    if (hasBlockers()) return false
    return invalidIndividualRows().isEmpty()
}

/** Step 1's primary action: available once no conceptual blocking issue remains. */
internal fun FinancesReviewState.canContinue(): Boolean {
    if (submitting || result != null || expired) return false
    return !hasBlockers()
}

/** Step 2's action when step 3 is needed: advance only with no blockers. */
internal fun FinancesReviewState.canContinueToIndividual(): Boolean =
    needsIndividualStep() && canContinue()

internal fun FinancesReviewState.normalizedStep(): FinancesReviewState {
    if (step != FINANCES_REVIEW_STEP_INDIVIDUAL) return this
    if (needsIndividualStep()) return this
    return if (hasBlockers()) {
        copy(step = FINANCES_REVIEW_STEP_BLOCKERS, blockedNotice = true)
    } else {
        copy(step = FINANCES_REVIEW_STEP_CONFIRM, blockedNotice = false)
    }
}

internal fun FinancesReviewState.withStep(step: Int): FinancesReviewState = when (step) {
    FINANCES_REVIEW_STEP_INDIVIDUAL -> when {
        hasBlockers() -> copy(step = FINANCES_REVIEW_STEP_BLOCKERS, blockedNotice = true)
        !needsIndividualStep() -> copy(step = FINANCES_REVIEW_STEP_CONFIRM, blockedNotice = false)
        else -> copy(step = FINANCES_REVIEW_STEP_INDIVIDUAL, blockedNotice = false)
    }
    FINANCES_REVIEW_STEP_CONFIRM -> when {
        hasBlockers() -> copy(step = FINANCES_REVIEW_STEP_BLOCKERS, blockedNotice = true)
        else -> copy(step = FINANCES_REVIEW_STEP_CONFIRM, blockedNotice = false)
    }
    FINANCES_REVIEW_STEP_BLOCKERS ->
        copy(step = FINANCES_REVIEW_STEP_BLOCKERS, blockedNotice = false)
    else -> this
}

internal fun FinancesReviewState.hasDeterministicFallbackWarning(): Boolean =
    warnings.contains("deterministic_fallback")

/** Maps extraction warning codes to localised copy; unknown notes stay verbatim. */
internal fun financesReviewWarningText(warning: String, strings: Strings): String {
    val droppedPrefix = "ai_rows_dropped:"
    return when {
        warning == "deterministic_fallback" -> strings.financesReviewWarningFallback
        warning == "row_errors_skipped" -> strings.financesReviewWarningRowsSkipped
        warning == "ambiguous_date_format" -> strings.financesReviewWarningAmbiguousDate
        warning == "ambiguous_amount_format" -> strings.financesReviewWarningAmbiguousAmount
        warning.startsWith(droppedPrefix) -> strings.financesReviewWarningAiRowsDropped
            .replace("{count}", warning.removePrefix(droppedPrefix))
        else -> warning
    }
}

internal fun FinancesReviewState.summary(): FinancesReviewSummary = derived.summary

internal fun FinancesReviewRow.withCategory(categoryKey: String): FinancesReviewRow {
    val work = categoryKey.startsWith("trabajo.")
    val currentReimbursable = reimbursable
    return financesNormalizeCoherence(
        copy(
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
        ),
    )
}

internal fun FinancesReviewRow.copyClassificationFrom(source: FinancesReviewRow): FinancesReviewRow {
    var next = financesNormalizeCoherence(
        copy(
            categoryKey = source.categoryKey,
            nature = source.nature,
            recurring = source.recurring,
            costType = source.costType,
            beneficiary = source.beneficiary,
            reimbursable = source.reimbursable,
            envelopeId = source.envelopeId,
        ),
    )
    if (source.categoryKey != null) next = next.withCategory(source.categoryKey)
    return next
}

internal fun FinancesReviewState.withUpdatedRow(
    rowId: String,
    transform: (FinancesReviewRow) -> FinancesReviewRow,
): FinancesReviewState =
    copy(
        rows = rows.map { row ->
            if (row.rowId == rowId) financesNormalizeCoherence(transform(row)) else row
        },
    ).normalizedStep()

internal fun FinancesReviewState.withSelected(rowId: String, selected: Boolean): FinancesReviewState =
    withUpdatedRow(rowId) { it.copy(selected = selected) }

internal fun FinancesReviewState.withCategory(rowId: String, categoryKey: String): FinancesReviewState =
    withUpdatedRow(rowId) { it.withCategory(categoryKey) }

internal fun FinancesReviewState.withRemovedRow(rowId: String): FinancesReviewState =
    copy(rows = financesRecomputeIdentical(rows.filterNot { it.rowId == rowId }))
        .normalizedStep()

internal fun FinancesReviewState.withLearnRule(rowId: String, value: Boolean): FinancesReviewState =
    withUpdatedRow(rowId) { it.copy(learnRule = value) }

/**
 * Marks or unmarks a concept as a variable category. Marking it variable
 * disables the concept rule; unmarking it ("this concept is always X") lets the
 * confirmation remember the category as a rule.
 */
internal fun FinancesReviewState.withCategoryVariable(
    rowId: String,
    variable: Boolean,
): FinancesReviewState =
    withUpdatedRow(rowId) { row ->
        row.copy(
            categoryVariable = variable,
            categoryVariableEdited = true,
            learnRule = !variable,
        )
    }

internal fun FinancesReviewState.withUpdatedConcept(
    conceptKey: String,
    transform: (FinancesReviewRow) -> FinancesReviewRow,
): FinancesReviewState =
    copy(
        rows = rows.map { row ->
            if (financesConceptKey(row) == conceptKey) financesNormalizeCoherence(transform(row)) else row
        },
    ).normalizedStep()

internal fun FinancesReviewState.withConceptCategory(
    conceptKey: String,
    categoryKey: String,
): FinancesReviewState =
    withUpdatedConcept(conceptKey) { it.withCategory(categoryKey) }

internal fun FinancesReviewState.withAppliedConceptClassification(
    conceptKey: String,
    sourceRowId: String? = null,
): FinancesReviewState {
    val group = rows.filter { financesConceptKey(it) == conceptKey }
    val source = group.firstOrNull { it.rowId == sourceRowId }
        ?: group.firstOrNull { it.selected && financesHasCompleteClassification(it) }
        ?: group.firstOrNull { it.selected }
        ?: group.firstOrNull()
        ?: return this
    return withUpdatedConcept(conceptKey) { it.copyClassificationFrom(source) }
}

internal fun FinancesReviewState.withConceptLearnRule(
    conceptKey: String,
    value: Boolean,
): FinancesReviewState = copy(
    rows = rows.map { row ->
        if (financesConceptKey(row) == conceptKey) row.copy(learnRule = value) else row
    },
    individualConcepts = if (value) individualConcepts - conceptKey else individualConcepts,
).normalizedStep()

internal fun FinancesReviewState.toggleConceptLearnRule(conceptKey: String): FinancesReviewState {
    val group = rows.filter { financesConceptKey(it) == conceptKey }
    if (group.isEmpty()) return this
    return withConceptLearnRule(conceptKey, !group.any { it.learnRule })
}

internal fun FinancesReviewState.withConceptVariable(
    conceptKey: String,
    variable: Boolean,
): FinancesReviewState = copy(
    rows = rows.map { row ->
        if (financesConceptKey(row) == conceptKey) {
            row.copy(
                categoryVariable = variable,
                categoryVariableEdited = true,
                learnRule = !variable,
            )
        } else {
            row
        }
    },
    individualConcepts = if (variable) individualConcepts else individualConcepts - conceptKey,
).normalizedStep()

internal fun FinancesReviewState.withIndividualConcept(conceptKey: String): FinancesReviewState = copy(
    rows = rows.map { row ->
        if (financesConceptKey(row) == conceptKey) row.copy(learnRule = false) else row
    },
    individualConcepts = individualConcepts + conceptKey,
).normalizedStep()

internal fun FinancesReviewState.withReturnedConcept(conceptKey: String): FinancesReviewState = copy(
    rows = rows.map { row ->
        if (financesConceptKey(row) == conceptKey && !row.categoryVariable) {
            row.copy(learnRule = true)
        } else {
            row
        }
    },
    individualConcepts = individualConcepts - conceptKey,
).normalizedStep()

internal fun FinancesReviewState.withAcknowledged(value: Boolean): FinancesReviewState =
    copy(acknowledged = value)

internal fun buildConfirmBody(state: FinancesReviewState): FinancesConfirmBody {
    val ackRequired = state.needsChecksumAck()
    val reason = when {
        !ackRequired -> null
        state.checksum.status == "mismatch" -> "mismatch"
        else -> "unverifiable"
    }
    val statuses = state.conceptStatuses()
    return FinancesConfirmBody(
        reviewToken = state.reviewToken,
        rows = state.rows.filter { it.selected }.map { row ->
            val status = statuses[financesConceptKey(row)]
            val coherent = financesNormalizeCoherence(row)
            FinancesConfirmRowBody(
                rowId = row.rowId,
                occurredOn = row.occurredOn,
                amountMinor = row.amountMinor,
                concept = row.concept,
                categoryKey = row.categoryKey,
                nature = coherent.nature,
                recurring = coherent.recurring,
                costType = coherent.costType,
                beneficiary = row.beneficiary,
                reimbursable = row.reimbursable,
                envelopeId = row.envelopeId,
                occurrence = row.occurrence,
                learnRule = if (status?.inIndividualStep == true) false else row.learnRule,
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
class FinancesViewModel(
    private val extractionRunner: FinancesExtractionRunner,
) : ViewModel() {
    constructor() : this(FinancesExtractionRunner.shared)

    var accounts by mutableStateOf<List<FinancesAccountDto>>(emptyList())
    var envelopes by mutableStateOf<List<FinancesEnvelopeDto>>(emptyList())
    /** Instance default currency, loaded from `/api/v1/currencies` for the account form. */
    var defaultCurrency by mutableStateOf("EUR")
    var catalogue by mutableStateOf(FinancesCatalogueDto())
    var imports by mutableStateOf<List<FinancesImportDto>>(emptyList())
    var members by mutableStateOf<List<FinancesMemberDto>>(emptyList())
    var loading by mutableStateOf(false)
    var membersLoading by mutableStateOf(false)
    var error by mutableStateOf<String?>(null)
    var notice by mutableStateOf<String?>(null)

    /** Latest monthly budgets read for the report tab; null before the first load. */
    var budgets by mutableStateOf<FinancesBudgetsResponse?>(null)
    /** Bank-account scope the cached budgets were loaded for; null means all. */
    var budgetsBankAccountId by mutableStateOf<String?>(null)
    /** Bumped after a confirmed import so the report's budget section reloads. */
    var budgetRefreshTick by mutableStateOf(0)

    /** The in-memory review; an unfinished one is also saved as a local draft to resume later. */
    var review by mutableStateOf<FinancesReviewState?>(null)
        private set

    private var draftStore: FinancesReviewDraftStore? = null
    private var extractionStore: FinancesExtractionStore? = null

    /** Extraction progress and error, retained across composition recreation. */
    var extractionState by mutableStateOf<FinancesExtractionState>(FinancesExtractionState.Idle)
        private set

    /** Statement bytes picked for extraction; memory-only, never saved state. */
    internal var pickedFile by mutableStateOf<FinancesPickedFile?>(null)
        private set

    /** Set when extraction found every movement already imported; no review opens. */
    var alreadyImportedAllCount by mutableStateOf<Int?>(null)

    init {
        // A new ViewModel/Activity picks up a run already in progress or a
        // pending terminal result/error; the result is consumed exactly once.
        viewModelScope.launch {
            extractionRunner.status.collect { status -> mirrorExtractionStatus(status) }
        }
    }

    val extracting: Boolean
        get() = extractionState is FinancesExtractionState.Extracting

    val extractError: String?
        get() = (extractionState as? FinancesExtractionState.Failed)?.message

    internal fun setPickedFile(file: FinancesPickedFile?) {
        pickedFile = file
        if (file != null) alreadyImportedAllCount = null
        if (extractionState is FinancesExtractionState.Failed) {
            extractionState = FinancesExtractionState.Idle
        }
    }

    fun clearExtractionError() {
        if (extractionState is FinancesExtractionState.Failed) {
            extractionState = FinancesExtractionState.Idle
        }
    }

    private fun mirrorExtractionStatus(status: FinancesExtractionStatus) {
        when (status) {
            FinancesExtractionStatus.Idle -> {
                extractionState = FinancesExtractionState.Idle
            }
            is FinancesExtractionStatus.Running -> {
                extractionState = FinancesExtractionState.Extracting(status.completed, status.total)
            }
            is FinancesExtractionStatus.Success,
            is FinancesExtractionStatus.Failed,
            -> {
                when (val result = extractionRunner.consumeResult()) {
                    is FinancesExtractionResult.Success -> {
                        openReview(result.review, UUID.randomUUID().toString())
                        pickedFile = null
                        extractionState = FinancesExtractionState.Idle
                    }
                    is FinancesExtractionResult.Failed -> {
                        extractionState = FinancesExtractionState.Failed(result.message)
                    }
                    null -> {
                        // Another observer already consumed this terminal result;
                        // this ViewModel must not stay stuck on its spinner.
                        if (extractionState is FinancesExtractionState.Extracting) {
                            extractionState = FinancesExtractionState.Idle
                        }
                    }
                }
            }
        }
    }

    /**
     * Delegates the statement extraction to the application-scoped
     * [FinancesExtractionRunner], which raises the foreground service when
     * [context] is supplied. Repeated calls while one is in flight are ignored;
     * the account and bank account are captured at start so later picker
     * changes cannot alter the request or its review.
     */
    fun startExtraction(
        api: ApiClient,
        accountId: String,
        bankAccountId: String,
        strings: Strings,
        context: Context? = null,
    ) {
        val file = pickedFile ?: return
        if (extracting) return
        val started = extractionRunner.start(
            api = api,
            accountId = accountId,
            bankAccountId = bankAccountId,
            file = file,
            strings = strings,
            context = context,
            store = extractionStore,
        )
        if (!started) return
        error = null
        alreadyImportedAllCount = null
        val running = extractionRunner.status.value
        if (running is FinancesExtractionStatus.Running) {
            extractionState = FinancesExtractionState.Extracting(running.completed, running.total)
        }
    }

    /** Binds the per-user on-device draft storage once the screen knows the user. */
    fun attachDraftStore(context: Context, userId: String?) {
        if (userId.isNullOrBlank()) return
        val application = context.applicationContext ?: context
        draftStore = FinancesReviewDraftStore(application, userId)
        extractionStore = FinancesExtractionStore(application, userId)
    }

    /** Restores a saved unfinished review, optionally only for one account. */
    fun restoreReviewDraft(expectedAccountId: String? = null): Boolean {
        if (review != null) return false
        val draft = draftStore?.load() ?: return false
        if (expectedAccountId != null && draft.accountId != expectedAccountId) return false
        review = draft.toReviewState()
        pickedFile = null
        extractionStore?.clear()
        extractionState = FinancesExtractionState.Idle
        error = null
        return true
    }

    /**
     * Loads a persisted extraction job (file, plan and completed chunks) and
     * resumes it. Returns the account id that owns the job, or null when there
     * is nothing to resume (or another group was explicitly requested).
     */
    suspend fun restorePendingExtraction(
        api: ApiClient,
        strings: Strings,
        context: Context,
        expectedAccountId: String? = null,
    ): String? {
        if (review != null || extracting) return null
        val store = extractionStore ?: return null
        val pending = withContext(Dispatchers.IO) { store.load() } ?: return null
        if (expectedAccountId != null && pending.meta.accountId != expectedAccountId) return null
        val file = FinancesPickedFile(
            name = pending.meta.fileName,
            mime = pending.meta.mime,
            bytes = pending.fileBytes,
        )
        pickedFile = file
        val started = extractionRunner.start(
            api = api,
            accountId = pending.meta.accountId,
            bankAccountId = pending.meta.bankAccountId,
            file = file,
            strings = strings,
            context = context,
            store = store,
            resume = FinancesExtractionResume(pending.plan, pending.parts),
        )
        if (!started) return null
        error = null
        alreadyImportedAllCount = null
        extractionState = FinancesExtractionState.Extracting(
            completed = pending.parts.size,
            total = pending.plan?.chunkCount ?: 0,
        )
        return pending.meta.accountId
    }

    /** Explicit cancel: aborts the running extraction and deletes its saved job/file. */
    fun cancelExtraction() {
        extractionRunner.reset()
        extractionStore?.clear()
        extractionState = FinancesExtractionState.Idle
        pickedFile = null
        error = null
        alreadyImportedAllCount = null
    }

    /** Leaves the import screen keeping the saved review draft for a later visit. */
    fun leaveReviewKeepingDraft() {
        val current = review ?: return
        if (current.result != null) {
            clearReview()
            return
        }
        persistDraft()
        review = null
        error = null
    }

    private fun persistDraft() {
        val current = review ?: return
        if (current.result != null || current.expired) return
        draftStore?.save(current.copy(submitting = false).toDraft())
    }

    private fun clearDraft() {
        draftStore?.clear()
    }

    fun openReview(review: FinancesReviewDto, idempotencyKey: String) {
        if (review.alreadyImportedAll) {
            this.review = null
            clearDraft()
            extractionStore?.clear()
            pickedFile = null
            alreadyImportedAllCount = review.alreadyImportedCount
            notice = null
            return
        }
        alreadyImportedAllCount = null
        this.review = createReviewState(review, idempotencyKey)
        notice = null
        persistDraft()
        extractionStore?.clear()
    }

    fun updateReview(transform: (FinancesReviewState) -> FinancesReviewState) {
        val current = review ?: return
        review = transform(current)
        persistDraft()
    }

    /**
     * Marks the review as submitting synchronously. Returns false when a
     * confirmation is already in flight so a double tap never sends twice.
     */
    fun setReviewSubmitting(): Boolean {
        val current = review ?: return false
        if (current.submitting) return false
        review = current.copy(submitting = true)
        persistDraft()
        return true
    }

    fun reviewFailed(
        message: String,
        expired: Boolean = false,
        returnToBlockers: Boolean = false,
    ) {
        val current = review ?: return
        val next = when {
            expired -> null
            returnToBlockers || current.hasBlockers() -> {
                val failed = current.copy(submitting = false, blockedNotice = true)
                val stayInIndividual = failed.step == FINANCES_REVIEW_STEP_INDIVIDUAL &&
                    failed.needsIndividualStep() && failed.invalidIndividualRows().isNotEmpty()
                if (stayInIndividual) failed else failed.copy(step = FINANCES_REVIEW_STEP_BLOCKERS)
            }
            else -> current.copy(submitting = false)
        }
        review = next
        if (next == null) clearDraft() else persistDraft()
        error = message
    }

    fun reviewConfirmed(result: FinancesConfirmResponse) {
        val current = review ?: return
        review = current.copy(submitting = false, result = result)
        clearDraft()
        budgetRefreshTick += 1
    }

    fun clearReview() {
        review = null
        clearDraft()
    }

    fun discardReview() {
        review = null
        error = null
        clearDraft()
    }

    fun selectAccount(accountId: String) {
        if (selectedAccountId != accountId) selectedBankAccountId = null
        selectedAccountId = accountId
    }

    /** Leaves the group workspace back to the module root group list. */
    fun leaveGroup() {
        selectedAccountId = null
        selectedBankAccountId = null
        imports = emptyList()
        members = emptyList()
    }

    /** Selects a bank-account filter inside the current group, or null for all. */
    fun selectBankAccount(bankAccountId: String?) {
        val account = selectedAccount ?: return
        if (account.bankAccounts.size <= 1) {
            selectedBankAccountId = null
            return
        }
        selectedBankAccountId = account.bankAccounts
            .firstOrNull { it.id == bankAccountId }
            ?.id
    }

    /** Adds or replaces an account right after creating it and selects it. */
    fun applyCreatedAccount(account: FinancesAccountDto) {
        val owned = if (account.role == null) account.copy(role = "owner") else account
        accounts = mergeFinancesAccount(accounts, owned)
        selectedAccountId = owned.id
        selectedBankAccountId = null
    }

    /** Adds or replaces a bank account in the cached account list. */
    fun applyCreatedBankAccount(accountId: String, bankAccount: FinancesBankAccountDto) {
        accounts = mergeFinancesBankAccount(accounts, accountId, bankAccount)
    }

    /**
     * After a successful reset the group keeps its accounts, members and bank
     * accounts, while the cached imports of that group are no longer valid.
     */
    fun applyImportedDataCleared(accountId: String) {
        if (selectedAccountId == accountId || selectedAccountId == null) {
            imports = emptyList()
        }
    }

    /** Reloads accounts, bank lists and envelopes, keeping or selecting [selectAccountId]. */
    suspend fun refreshAccounts(api: ApiClient, selectAccountId: String? = null) {
        val response = api.financesAccounts()
        accounts = response.accounts
        envelopes = response.envelopes
        val current = selectedAccountId
        selectedAccountId = when {
            selectAccountId != null && accounts.any { it.id == selectAccountId } -> selectAccountId
            current != null && accounts.any { it.id == current } -> current
            else -> null
        }
        val active = selectedAccount
        if (
            active == null ||
            active.bankAccounts.size <= 1 ||
            active.bankAccounts.none { it.id == selectedBankAccountId }
        ) {
            selectedBankAccountId = null
        }
    }

    /** Loads the instance default currency; keeps the current default when unavailable. */
    suspend fun refreshDefaultCurrency(api: ApiClient) {
        val response = runCatching { api.currencies() }.getOrNull() ?: return
        val code = response.default?.takeIf { financesValidCurrency(it) }
            ?: response.currencies.firstOrNull { it.enabled && financesValidCurrency(it.code) }?.code
        if (code != null) defaultCurrency = code.trim().uppercase()
    }

    var selectedAccountId by mutableStateOf<String?>(null)
    /** Selected bank-account filter of the entered group; null means all banks. */
    var selectedBankAccountId by mutableStateOf<String?>(null)

    val selectedAccount: FinancesAccountDto?
        get() = accounts.firstOrNull { it.id == selectedAccountId }

    /** Selected bank account only while the current group has more than one bank. */
    val selectedBankAccount: FinancesBankAccountDto?
        get() {
            val account = selectedAccount ?: return null
            if (account.bankAccounts.size <= 1) return null
            return account.bankAccounts.firstOrNull { it.id == selectedBankAccountId }
        }

    fun accountEnvelopes(accountId: String): List<FinancesEnvelopeDto> =
        envelopes.filter { it.accountId == accountId }

    fun bankAccount(bankAccountId: String): String? =
        accounts.flatMap { it.bankAccounts }.firstOrNull { it.id == bankAccountId }?.name

    fun clear() {
        extractionRunner.reset()
        extractionState = FinancesExtractionState.Idle
        pickedFile = null
        alreadyImportedAllCount = null
        accounts = emptyList()
        envelopes = emptyList()
        defaultCurrency = "EUR"
        catalogue = FinancesCatalogueDto()
        imports = emptyList()
        members = emptyList()
        selectedAccountId = null
        selectedBankAccountId = null
        budgets = null
        budgetsBankAccountId = null
        review = null
        error = null
        notice = null
    }
}

/** Filters shared by the movements list and the report (spec §6.7, owner decisions). */
data class FinancesMovementFilters(
    val from: String = "",
    val to: String = "",
    val concept: String = "",
    val categories: Set<String> = emptySet(),
    val nature: String? = null,
    val recurring: String? = null,
    val costType: String? = null,
    val beneficiary: String? = null,
    val reimbursable: String? = null,
    val envelopeId: String? = null,
    val noEnvelope: Boolean = false,
) {
    val activeCount: Int
        get() = (if (from.isNotBlank() || to.isNotBlank()) 1 else 0) +
            (if (concept.isNotBlank()) 1 else 0) +
            (if (categories.isNotEmpty()) 1 else 0) +
            listOf(nature, recurring, costType, beneficiary, reimbursable).count { it != null } +
            (if (envelopeId != null || noEnvelope) 1 else 0)

    fun isEmpty(): Boolean = activeCount == 0

    fun toggleCategory(key: String): FinancesMovementFilters =
        copy(categories = if (key in categories) categories - key else categories + key)

    fun clearCategory(key: String): FinancesMovementFilters = copy(categories = categories - key)

    fun clearAll(): FinancesMovementFilters = FinancesMovementFilters()
}

internal fun isValidIsoDate(value: String): Boolean {
    if (value.isBlank()) return true
    if (!Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(value)) return false
    return runCatching { LocalDate.parse(value) }.isSuccess
}

internal fun financesFiltersValid(filters: FinancesMovementFilters): Boolean =
    isValidIsoDate(filters.from) &&
        isValidIsoDate(filters.to) &&
        (filters.from.isBlank() || filters.to.isBlank() || filters.to >= filters.from)

/** The twelve calendar months ending in `today`'s month, as ISO dates. */
internal fun financesLastTwelveMonthsRange(
    today: LocalDate = LocalDate.now(),
): Pair<String, String> {
    val start = today.withDayOfMonth(1).minusMonths(11)
    val end = today.withDayOfMonth(1).plusMonths(1).minusDays(1)
    return start.toString() to end.toString()
}

internal fun financesCategoryLabel(key: String?, catalogue: FinancesCatalogueDto, strings: Strings): String =
    when {
        key == null -> strings.financesNoCategory
        else -> catalogue.allLeaves.firstOrNull { it.key == key }?.label ?: key
    }

/** Case- and diacritic-insensitive normalisation for the category search. */
internal fun financesNormalizeSearch(value: String): String =
    java.text.Normalizer.normalize(value.trim(), java.text.Normalizer.Form.NFD)
        .replace(Regex("\\p{InCombiningDiacriticalMarks}+"), "")
        .lowercase(Locale.ROOT)

/** A catalogue group with the leaves matching the current search. */
data class FinancesFilteredCategoryGroup(
    val group: FinancesCatalogueGroupDto,
    val leaves: List<FinancesCatalogueLeafDto>,
)

/**
 * Filters the closed catalogue by leaf label/key or group label/key,
 * case- and diacritic-insensitively. A matching group label keeps all its
 * leaves; otherwise only matching leaves remain and empty groups disappear.
 */
internal fun financesFilterCatalogue(
    catalogue: FinancesCatalogueDto,
    query: String,
): List<FinancesFilteredCategoryGroup> {
    val needle = financesNormalizeSearch(query)
    val leaves = catalogue.allLeaves
    val result = ArrayList<FinancesFilteredCategoryGroup>()
    for (group in catalogue.groups) {
        val groupLeaves = leaves.filter { it.groupKey == group.key }
        if (groupLeaves.isEmpty()) continue
        if (needle.isEmpty()) {
            result.add(FinancesFilteredCategoryGroup(group, groupLeaves))
            continue
        }
        val groupMatches = financesNormalizeSearch(group.label).contains(needle) ||
            financesNormalizeSearch(group.key).contains(needle)
        val matchingLeaves = groupLeaves.filter { leaf ->
            financesNormalizeSearch(leaf.label).contains(needle) ||
                financesNormalizeSearch(leaf.key).contains(needle)
        }
        if (groupMatches) {
            result.add(FinancesFilteredCategoryGroup(group, groupLeaves))
        } else if (matchingLeaves.isNotEmpty()) {
            result.add(FinancesFilteredCategoryGroup(group, matchingLeaves))
        }
    }
    return result
}

internal fun financesCatalogueGroupFor(
    key: String?,
    catalogue: FinancesCatalogueDto,
): FinancesCatalogueGroupDto? {
    if (key == null) return null
    val leaf = catalogue.allLeaves.firstOrNull { it.key == key }
    val groupKey = leaf?.groupKey ?: key.substringBefore(".")
    return catalogue.groups.firstOrNull { it.key == groupKey }
}

internal fun financesCategoryLeaf(
    key: String?,
    catalogue: FinancesCatalogueDto,
): FinancesCatalogueLeafDto? = catalogue.allLeaves.firstOrNull { it.key == key }

internal fun financesCategorySlot(key: String?, catalogue: FinancesCatalogueDto): String =
    financesCatalogueGroupFor(key, catalogue)?.colorSlot ?: "slate"

internal fun financesEnvelopeLabel(id: String?, envelopes: List<FinancesEnvelopeDto>, strings: Strings): String =
    if (id == null) strings.financesNoEnvelope else envelopes.firstOrNull { it.id == id }?.name ?: id

internal fun financesNatureLabel(value: String?, strings: Strings): String = when (value) {
    "one_off" -> strings.financesNatureOneOff
    "subscription" -> strings.financesNatureSubscription
    "refund" -> strings.financesNatureRefund
    "fee" -> strings.financesNatureFee
    "transfer" -> strings.financesNatureTransfer
    else -> strings.financesNotSet
}

internal fun financesRecurringLabel(value: String?, strings: Strings): String = when (value) {
    "yes" -> strings.financesYes
    "no" -> strings.financesNo
    else -> strings.financesNotSet
}

internal fun financesCostTypeLabel(value: String?, strings: Strings): String = when (value) {
    "fixed" -> strings.financesFixed
    "variable" -> strings.financesVariable
    else -> strings.financesNotSet
}

internal fun financesBeneficiaryLabel(value: String?, strings: Strings): String = when (value) {
    "me" -> strings.financesBeneficiaryMe
    "partner" -> strings.financesBeneficiaryPartner
    "children" -> strings.financesBeneficiaryChildren
    "household" -> strings.financesBeneficiaryHousehold
    "others" -> strings.financesBeneficiaryOthers
    else -> strings.financesNotSet
}

internal fun financesReimbursableLabel(value: String?, strings: Strings): String = when (value) {
    "yes" -> strings.financesYes
    "no" -> strings.financesNo
    "pending" -> strings.financesPending
    else -> strings.financesNotSet
}

/** Recurrence shown to the reviewer: a subscription implies "yes". */
internal fun financesRecurringDisplayLabel(row: FinancesReviewRow, strings: Strings): String =
    if (row.nature == "subscription") strings.financesYesSubscription
    else financesRecurringLabel(row.recurring, strings)

/** Cost type shown to the reviewer: a subscription implies "fixed". */
internal fun financesCostTypeDisplayLabel(row: FinancesReviewRow, strings: Strings): String =
    if (row.nature == "subscription") strings.financesFixedSubscription
    else financesCostTypeLabel(row.costType, strings)

internal fun financesIsSubscription(row: FinancesReviewRow): Boolean =
    row.nature == "subscription"

internal fun financesConfidenceLabel(value: String, strings: Strings): String = when (value) {
    "high" -> strings.financesConfidenceHigh
    "medium" -> strings.financesConfidenceMedium
    else -> strings.financesConfidenceLow
}

internal fun financesRoleLabel(value: String, strings: Strings): String = when (value) {
    "owner" -> strings.financesRoleOwner
    "viewer" -> strings.financesRoleViewer
    else -> strings.financesRoleMember
}

internal fun financesBankKindLabel(value: String, strings: Strings): String = when (value) {
    "savings" -> strings.financesBankKindSavings
    "card" -> strings.financesBankKindCard
    "cash" -> strings.financesBankKindCash
    else -> strings.financesBankKindChecking
}

/** Owners and members manage bank accounts and their reminder; viewers only read. */
internal fun financesCanEditBankAccounts(account: FinancesAccountDto?): Boolean =
    account != null && account.effectiveRole != "viewer"

internal fun financesCanAddBankAccount(account: FinancesAccountDto?): Boolean =
    financesCanEditBankAccounts(account)

internal fun financesValidCurrency(value: String): Boolean =
    Regex("^[A-Za-z]{3}$").matches(value.trim())

internal fun financesValidAccountName(value: String): Boolean =
    value.trim().length in 1..80

internal fun financesValidBankName(value: String): Boolean =
    value.trim().length in 1..80

internal fun financesValidIbanLast4(value: String): Boolean =
    value.isBlank() || Regex("^[A-Za-z0-9]{4}$").matches(value.trim())

/** Exact group name confirmation for clearing imported data (trimmed, case-sensitive). */
internal fun financesResetConfirmationMatches(groupName: String, typed: String): Boolean {
    val expected = groupName.trim()
    return expected.isNotEmpty() && typed.trim() == expected
}

/** The single-concept rule checkbox is offered only when all matched rows share one concept. */
internal fun financesBulkCanLearnRule(result: FinancesMovementBulkResultDto): Boolean =
    result.matchedCount > 0 && result.distinctConcepts == 1 && result.learnRulePossible

/** Success notice with the updated movement count and optional rule note. */
internal fun financesBulkSuccessText(
    result: FinancesMovementBulkResultDto,
    strings: Strings,
): String {
    if (result.matchedCount == 0) return strings.financesBulkNoMatches
    val base = strings.financesBulkUpdatedCount.replace("{count}", result.updatedCount.toString())
    return if (result.ruleUpdated) "$base ${strings.financesBulkRuleUpdated}" else base
}

/** Success notice with the deleted movement and import counts. */
internal fun financesResetSuccessText(
    result: FinancesResetAccountResponse,
    strings: Strings,
): String = strings.financesClearImportedDataSuccess
    .replace("{movements}", result.deleted.movements.toString())
    .replace("{imports}", result.deleted.imports.toString())

/**
 * Capitalizes the first letter of each word of a Finances name field and
 * leaves the rest untouched so acronyms and mixed-case names stay as typed
 * (`IBERDROLA`, `BBVA`). Words start at the beginning, after whitespace or
 * after a hyphen; accents are preserved. Trims the value.
 */
internal fun financesCapitalizeName(value: String): String {
    val trimmed = value.trim()
    if (trimmed.isEmpty()) return ""
    val result = StringBuilder(trimmed.length)
    var startOfWord = true
    var index = 0
    while (index < trimmed.length) {
        val codePoint = trimmed.codePointAt(index)
        val length = Character.charCount(codePoint)
        val chunk = trimmed.substring(index, index + length)
        if (Character.isWhitespace(codePoint) || codePoint == '-'.code) {
            result.append(chunk)
            startOfWord = true
        } else if (Character.isLetter(codePoint)) {
            result.append(if (startOfWord) chunk.uppercase(Locale.ROOT) else chunk)
            startOfWord = false
        } else {
            result.append(chunk)
        }
        index += length
    }
    return result.toString()
}

internal fun mergeFinancesAccount(
    accounts: List<FinancesAccountDto>,
    created: FinancesAccountDto,
): List<FinancesAccountDto> =
    if (accounts.any { it.id == created.id }) {
        accounts.map { account -> if (account.id == created.id) created else account }
    } else {
        accounts + created
    }

internal fun mergeFinancesBankAccount(
    accounts: List<FinancesAccountDto>,
    accountId: String,
    bankAccount: FinancesBankAccountDto,
): List<FinancesAccountDto> =
    accounts.map { account ->
        if (account.id != accountId) {
            account
        } else {
            val banks = if (account.bankAccounts.any { it.id == bankAccount.id }) {
                account.bankAccounts.map { bank -> if (bank.id == bankAccount.id) bankAccount else bank }
            } else {
                account.bankAccounts + bankAccount
            }
            account.copy(bankAccounts = banks)
        }
    }

/** One leaf inside a category group, with its share of the category's spend. */
data class FinancesCategoryLeafSummary(
    val key: String,
    val label: String,
    val amountMinor: Long,
    val share: Double,
)

/** A first-level catalogue group and its leaf breakdown (spec §5.1, owner feedback). */
data class FinancesCategoryGroupSummary(
    val key: String,
    val label: String,
    val totalMinor: Long,
    val share: Double,
    val leaves: List<FinancesCategoryLeafSummary>,
)

/**
 * Builds the two-level category breakdown from the report's localized
 * `category_groups` and the localized closed catalogue. Labels always come
 * from the API (report localization / catalogue), never from bundled copy.
 */
internal fun financesCategoryGroups(
    catalogue: FinancesCatalogueDto,
    report: FinancesReportDto,
): List<FinancesCategoryGroupSummary> {
    val personal = report.personalTotalMinor
    return report.categoryGroups
        .filter { it.amountMinor != 0L }
        .mapNotNull { group ->
            val summary = financesGroupFromReport(catalogue, report, group, null)
            summary?.copy(
                share = if (personal != 0L) summary.totalMinor.toDouble() / personal else 0.0,
            )
        }
        .sortedWith(
            compareByDescending<FinancesCategoryGroupSummary> { kotlin.math.abs(it.totalMinor) }
                .thenBy { it.label },
        )
}

private fun financesGroupFromReport(
    catalogue: FinancesCatalogueDto,
    report: FinancesReportDto,
    serverGroup: com.rferic.zero27apps.data.FinancesReportCategoryGroupDto?,
    allowedLeafKeys: Set<String>?,
): FinancesCategoryGroupSummary? {
    val groupKey = serverGroup?.key ?: return null
    val catalogueGroup = catalogue.groups.firstOrNull { it.key == groupKey }
    val label = serverGroup.label ?: catalogueGroup?.label ?: groupKey
    val serverLeaves = serverGroup.leaves.associateBy { it.categoryKey }
    val catalogueLeaves = catalogue.allLeaves.filter { leaf ->
        leaf.groupKey == groupKey && (allowedLeafKeys == null || leaf.key in allowedLeafKeys)
    }
    val rows = if (catalogueLeaves.isNotEmpty()) {
        catalogueLeaves.map { leaf ->
            FinancesCategoryLeafSummary(
                key = leaf.key,
                label = leaf.label,
                amountMinor = serverLeaves[leaf.key]?.amountMinor ?: 0L,
                share = 0.0,
            )
        }
    } else {
        serverGroup.leaves
            .filter { allowedLeafKeys == null || it.categoryKey in allowedLeafKeys }
            .map { leaf ->
                FinancesCategoryLeafSummary(
                    key = leaf.categoryKey,
                    label = leaf.label ?: leaf.categoryKey,
                    amountMinor = leaf.amountMinor,
                    share = 0.0,
                )
            }
    }
    if (rows.isEmpty()) return null
    val total = rows.sumOf { it.amountMinor }
    val denominator = if (total != 0L) total else serverGroup.amountMinor
    val withShares = rows
        .sortedWith(
            compareByDescending<FinancesCategoryLeafSummary> { kotlin.math.abs(it.amountMinor) }
                .thenBy { it.label },
        )
        .map { row ->
            row.copy(share = if (denominator != 0L) row.amountMinor.toDouble() / denominator else 0.0)
        }
    return FinancesCategoryGroupSummary(
        key = groupKey,
        label = label,
        totalMinor = if (total != 0L) total else serverGroup.amountMinor,
        share = 0.0,
        leaves = withShares,
    )
}

/** One positive category-group segment of a stacked monthly trend bar. */
data class FinancesMonthlyTrendSegment(
    val key: String,
    val amountMinor: Long,
)

data class FinancesMonthlyTrendMonth(
    val month: String,
    val totalMinor: Long,
    val stackTotalMinor: Long,
    val segments: List<FinancesMonthlyTrendSegment>,
)

data class FinancesMonthlyTrend(
    val months: List<FinancesMonthlyTrendMonth>,
    val groupOrder: List<String>,
    val maxStackMinor: Long,
    val empty: Boolean,
)

/**
 * Chart model for the report's `monthly_categories`: the API supplies the
 * ascending zero-filled months and the netting; the view stacks positive
 * category-group segments with one consistent group order across every month.
 */
internal fun financesMonthlyTrend(
    rows: List<FinancesReportMonthlyCategoryDto>,
): FinancesMonthlyTrend {
    val groupTotals = LinkedHashMap<String, Long>()
    val rawMonths = rows.map { row ->
        val segments = row.byGroup
            .filter { it.amountMinor > 0L }
            .map { FinancesMonthlyTrendSegment(it.key, it.amountMinor) }
        val stackTotal = segments.sumOf { it.amountMinor }
        for (segment in segments) {
            groupTotals[segment.key] = (groupTotals[segment.key] ?: 0L) + segment.amountMinor
        }
        FinancesMonthlyTrendMonth(
            month = row.month,
            totalMinor = row.totalMinor,
            stackTotalMinor = stackTotal,
            segments = segments,
        )
    }
    val order = groupTotals.entries
        .filter { it.value != 0L }
        .sortedWith(compareByDescending<Map.Entry<String, Long>> { it.value }.thenBy { it.key })
        .map { it.key }
    val months = rawMonths.map { month ->
        month.copy(
            segments = order.mapNotNull { key -> month.segments.firstOrNull { it.key == key } },
        )
    }
    val maxStack = months.maxOfOrNull { it.stackTotalMinor } ?: 0L
    return FinancesMonthlyTrend(
        months = months,
        groupOrder = order,
        maxStackMinor = maxOf(1L, maxStack),
        empty = months.isEmpty() || months.all { it.totalMinor == 0L && it.stackTotalMinor == 0L },
    )
}

/**
 * Evenly spaced y-axis ticks from 0 to a rounded maximum at least [maxMinor],
 * with two or three intervals (3–4 labels) using nice 1/2/2.5/5 steps.
 */
internal fun financesAxisTicks(maxMinor: Long): List<Long> {
    val target = maxMinor.coerceAtLeast(1L)
    val exponent = kotlin.math.floor(kotlin.math.log10(target.toDouble())).toInt()
    val steps = mutableListOf<Double>()
    for (power in (exponent - 2)..(exponent + 1)) {
        val magnitude = Math.pow(10.0, power.toDouble())
        for (multiplier in listOf(1.0, 2.0, 2.5, 5.0)) {
            val step = multiplier * magnitude
            if (step >= 1.0) steps += step
        }
    }
    for (step in steps.sorted()) {
        val intervals = kotlin.math.ceil(target / step).toInt()
        if (intervals in 2..3) {
            val stepMinor = kotlin.math.round(step).toLong().coerceAtLeast(1L)
            return (0..intervals).map { index -> stepMinor * index }
        }
    }
    val fallbackStep = kotlin.math.ceil(target / 2.0).toLong().coerceAtLeast(1L)
    return listOf(0L, fallbackStep, fallbackStep * 2)
}

/**
 * The leaves of one catalogue group with their amounts and share within the
 * category, using the filtered report returned for that category. [allowedLeafKeys]
 * narrows the leaves to the active category filters.
 */
internal fun financesCategoryGroup(
    catalogue: FinancesCatalogueDto,
    groupKey: String,
    report: FinancesReportDto,
    allowedLeafKeys: Set<String>? = null,
    personalTotal: Long = report.personalTotalMinor,
): FinancesCategoryGroupSummary? {
    val serverGroup = report.categoryGroups.firstOrNull { it.key == groupKey }
    if (serverGroup == null) {
        val catalogueGroup = catalogue.groups.firstOrNull { it.key == groupKey } ?: return null
        val leaves = catalogue.allLeaves
            .filter { it.groupKey == groupKey && (allowedLeafKeys == null || it.key in allowedLeafKeys) }
            .map { FinancesCategoryLeafSummary(it.key, it.label, 0L, 0.0) }
        if (leaves.isEmpty()) return null
        return FinancesCategoryGroupSummary(
            key = groupKey,
            label = catalogueGroup.label,
            totalMinor = 0L,
            share = 0.0,
            leaves = leaves,
        )
    }
    val summary = financesGroupFromReport(catalogue, report, serverGroup, allowedLeafKeys) ?: return null
    return summary.copy(
        share = if (personalTotal != 0L) summary.totalMinor.toDouble() / personalTotal else 0.0,
    )
}

/** Maps the Finances errors (ADR 0007 envelope + details.reason) to actionable copy. */
internal fun financesErrorText(error: Throwable, strings: Strings): String {
    val api = error as? ApiException
    if (api?.network == true || api?.code == "network_error") return strings.failureNetwork
    if (api == null) return strings.financesErrorGeneric
    return when (api.reason ?: api.detailsCode ?: api.code) {
        "pdf_encrypted" -> strings.financesErrorPdfEncrypted
        "pdf_requires_vision" -> strings.financesErrorPdfRequiresVision
        "ocr_failed" -> strings.financesErrorOcrFailed
        "parser_error" -> strings.financesErrorParser
        "unsupported_format" -> strings.financesErrorUnsupported
        "file_corrupt" -> strings.financesErrorCorrupt
        "file_too_large", "payload_too_large" -> strings.financesFileTooBig
        "currency_mismatch" -> strings.financesErrorCurrency
        "currency_not_enabled" -> strings.financesErrorCurrencyNotEnabled
        "no_movements" -> strings.financesErrorNoMovements
        "ai_unavailable" -> strings.financesErrorAiUnavailable
        "ai_key_unavailable" -> strings.financesErrorAiKey
        "ai_cap_exceeded" -> strings.financesErrorAiCap
        "ai_invalid_output" -> strings.financesErrorAiInvalid
        "statement_too_large_for_connector" -> strings.financesErrorTooLargeConnector
        "review_expired" -> strings.financesErrorReviewExpired
        "extraction_token_invalid" -> strings.financesErrorExtractionInvalid
        "extraction_expired" -> strings.financesErrorExtractionExpired
        "chunk_mismatch" -> strings.financesErrorChunkMismatch
        "forbidden" -> strings.financesErrorForbidden
        "last_owner" -> strings.financesErrorLastOwner
        "cannot_remove_self" -> strings.financesErrorCannotRemoveSelf
        "confirmation_mismatch" -> strings.financesResetNameMismatch
        "uncategorised_movements" -> strings.financesErrorUncategorised
        "checksum_ack_required" -> strings.financesErrorAckRequired
        "invalid_rows" -> strings.financesErrorInvalidRows
        "invalid_category" -> strings.financesErrorInvalidCategory
        "invalid_nature_for_category" -> strings.financesErrorInvalidNature
        "reimbursable_requires_work_category" -> strings.financesErrorReimbursableWork
        "invalid_envelope" -> strings.financesErrorInvalidEnvelope
        "multiple_concepts" -> strings.financesErrorMultipleConcepts
        "too_many_movements" -> strings.financesErrorTooManyMovements
        "rate_limited" -> strings.financesErrorRateLimited
        "not_found" -> strings.financesErrorNotFound
        "validation_failed" -> strings.financesCheckValues
        "conflict" -> strings.financesErrorConflict
        "insufficient_scope" -> strings.financesErrorForbidden
        else -> strings.financesErrorGeneric
    }
}

/** Category groups that can carry a monthly budget (personal spending only). */
internal val FINANCES_BUDGET_GROUP_KEYS: List<String> = listOf(
    "home", "utilities", "food", "vehicle", "health",
    "family", "leisure", "shopping", "finance", "otros",
)

internal fun financesBudgetGroupAllowed(key: String): Boolean =
    key in FINANCES_BUDGET_GROUP_KEYS

/** Localized label of a budget-eligible group without needing the catalogue. */
internal fun financesBudgetGroupKeyLabel(groupKey: String, strings: Strings): String = when (groupKey) {
    "home" -> strings.financesBudgetGroupHome
    "utilities" -> strings.financesBudgetGroupUtilities
    "food" -> strings.financesBudgetGroupFood
    "vehicle" -> strings.financesBudgetGroupVehicle
    "health" -> strings.financesBudgetGroupHealth
    "family" -> strings.financesBudgetGroupFamily
    "leisure" -> strings.financesBudgetGroupLeisure
    "shopping" -> strings.financesBudgetGroupShopping
    "finance" -> strings.financesBudgetGroupFinance
    "otros" -> strings.financesBudgetGroupOther
    else -> groupKey
}

internal fun financesBudgetGroupLabel(
    groupKey: String,
    catalogue: FinancesCatalogueDto,
    strings: Strings,
): String = catalogue.groups.firstOrNull { it.key == groupKey }?.label
    ?: financesBudgetGroupKeyLabel(groupKey, strings)

/** Personal groups that do not have a budget yet, in catalogue order. */
internal fun financesBudgetGroupChoices(
    catalogue: FinancesCatalogueDto,
    budgets: List<FinancesBudgetProgressDto>,
): List<FinancesCatalogueGroupDto> {
    val used = budgets.map { it.groupKey }.toSet()
    return catalogue.groups.filter { financesBudgetGroupAllowed(it.key) && it.key !in used }
}

internal fun financesBudgetStatusLabel(status: String, strings: Strings): String = when (status) {
    "exceeded" -> strings.financesBudgetsExceeded
    "warning" -> strings.financesBudgetsWarning
    else -> strings.financesBudgetsOnTrack
}

/** Fill fraction clamped to 0..1 for the budget progress bar. */
internal fun financesBudgetBarFraction(percent: Int): Float =
    percent.coerceIn(0, 100) / 100f

internal fun financesBudgetSpentText(
    budget: FinancesBudgetProgressDto,
    currency: String,
    locale: String,
    strings: Strings,
): String = strings.financesBudgetsSpent
    .replace("{spent}", formatMinor(budget.spentMinor, currency, locale))
    .replace("{amount}", formatMinor(budget.amountMinor, currency, locale))

internal fun financesBudgetRemainingText(
    budget: FinancesBudgetProgressDto,
    currency: String,
    locale: String,
    strings: Strings,
): String = if (budget.remainingMinor >= 0) {
    strings.financesBudgetsRemaining.replace(
        "{amount}",
        formatMinor(budget.remainingMinor, currency, locale),
    )
} else {
    strings.financesBudgetsOver.replace(
        "{amount}",
        formatMinor(-budget.remainingMinor, currency, locale),
    )
}

internal fun financesBudgetAlertText(
    alert: FinancesBudgetAlertDto,
    catalogue: FinancesCatalogueDto,
    strings: Strings,
): String = strings.financesBudgetsAlertLine
    .replace("{group}", financesBudgetGroupLabel(alert.groupKey, catalogue, strings))
    .replace("{percent}", alert.percent.toString())
    .replace("{status}", financesBudgetStatusLabel(alert.status, strings))

/** "12,34" / "12.34" / "12" into positive minor units; null otherwise. */
internal fun financesParseBudgetAmount(raw: String): Long? {
    val normalized = raw.trim().replace(" ", "").replace(',', '.')
    if (!Regex("^\\d+(\\.\\d{1,2})?$").matches(normalized)) return null
    val value = Math.round(normalized.toDouble() * 100)
    return if (value > 0) value else null
}

/** Existing budget amount as the form's starting text, e.g. `125,00` or `125.00`. */
internal fun financesBudgetAmountInput(amountMinor: Long, locale: String): String {
    val formatted = String.format(Locale.US, "%.2f", kotlin.math.abs(amountMinor) / 100.0)
    val separator = runCatching {
        java.text.DecimalFormatSymbols.getInstance(Locale.forLanguageTag(locale)).decimalSeparator
    }.getOrDefault('.')
    return formatted.replace('.', separator)
}

/** One compact budget row of the Finances home card (`widget_summary.budgets`). */
data class FinancesHomeBudget(
    val groupKey: String,
    val amountMinor: Long,
    val spentMinor: Long,
    val percent: Int,
    val status: String,
)

internal fun financesRecurringFrequencyLabel(frequency: String, strings: Strings): String = when (frequency) {
    "weekly" -> strings.financesRecurringFreqWeekly
    "biweekly" -> strings.financesRecurringFreqBiweekly
    "quarterly" -> strings.financesRecurringFreqQuarterly
    "annual" -> strings.financesRecurringFreqAnnual
    else -> strings.financesRecurringFreqMonthly
}

internal fun financesRecurringStatusLabel(status: String, strings: Strings): String = when (status) {
    "confirmed" -> strings.financesRecurringConfirmed
    "muted" -> strings.financesRecurringSilenced
    else -> strings.financesRecurringDetected
}

internal fun financesRecurringSourceLabel(source: String, strings: Strings): String =
    if (source == "marked") strings.financesRecurringMarked else strings.financesRecurringDetected

internal fun financesRecurringPriceTrendLabel(
    series: FinancesRecurringSeriesDto,
    strings: Strings,
): String? = when {
    !series.priceChanged -> null
    series.priceTrend == "decrease" -> strings.financesRecurringPriceDown
    else -> strings.financesRecurringPriceUp
}

/** A marked series with a single occurrence relies on an estimate, not a pattern. */
internal fun financesRecurringIsEstimated(series: FinancesRecurringSeriesDto): Boolean =
    series.source == "marked" && series.occurrenceCount < 2

internal fun financesRecurringOccurrencesText(count: Int, strings: Strings): String =
    strings.financesRecurringOccurrences.replace("{count}", count.toString())

internal fun financesRecurringCategoryLabel(
    series: FinancesRecurringSeriesDto,
    catalogue: FinancesCatalogueDto,
    strings: Strings,
): String {
    val leaf = catalogue.allLeaves.firstOrNull { it.key == series.categoryKey }?.label
    if (leaf != null) return leaf
    val group = catalogue.groups.firstOrNull { it.key == series.groupKey }?.label
    return group ?: series.categoryKey
}

/** Formats a `YYYY-MM-DD` calendar date in the profile locale; raw text on failure. */
internal fun financesRecurringDateText(value: String, locale: String): String = runCatching {
    LocalDate.parse(value).format(
        java.time.format.DateTimeFormatter.ofLocalizedDate(java.time.format.FormatStyle.MEDIUM)
            .withLocale(Locale.forLanguageTag(locale)),
    )
}.getOrDefault(value)

/** Parses the home widget's `budgets` array defensively; unknown rows are skipped. */
internal fun financesHomeBudgets(data: JsonObject?): List<FinancesHomeBudget> {
    val array = data?.get("budgets") as? JsonArray ?: return emptyList()
    return array.mapNotNull { entry ->
        val obj = entry as? JsonObject ?: return@mapNotNull null
        val groupKey = (obj["group_key"] as? JsonPrimitive)?.contentOrNull ?: return@mapNotNull null
        if (!financesBudgetGroupAllowed(groupKey)) return@mapNotNull null
        FinancesHomeBudget(
            groupKey = groupKey,
            amountMinor = (obj["amount_minor"] as? JsonPrimitive)?.longOrNull ?: 0L,
            spentMinor = (obj["spent_minor"] as? JsonPrimitive)?.longOrNull ?: 0L,
            percent = (obj["percent"] as? JsonPrimitive)?.contentOrNull?.toIntOrNull() ?: 0,
            status = (obj["status"] as? JsonPrimitive)?.contentOrNull ?: "ok",
        )
    }.take(3)
}
