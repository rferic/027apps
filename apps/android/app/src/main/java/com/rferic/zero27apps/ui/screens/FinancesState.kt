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
import com.rferic.zero27apps.data.FinancesReviewRowDto
import com.rferic.zero27apps.ui.i18n.Strings
import java.time.LocalDate
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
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
    val occurrence: Int = 1,
    val categoryVariable: Boolean,
    val categoryVariableEdited: Boolean = false,
    val modelEstimate: Double?,
    val learnRule: Boolean,
)

internal const val FINANCES_REVIEW_STEP_BLOCKERS = 1
internal const val FINANCES_REVIEW_STEP_CONFIRM = 2

/** The client-side review (spec §6.2): a statement review lives only in memory. */
data class FinancesReviewState(
    val accountId: String,
    val bankAccountId: String,
    val periodStart: String,
    val periodEnd: String,
    val currency: String,
    val reviewToken: String,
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
    /** Review UX step: 1 = blocking issues, 2 = confirmations. */
    val step: Int = FINANCES_REVIEW_STEP_BLOCKERS,
    /** True when the review was returned to step 1 because blockers remained. */
    val blockedNotice: Boolean = false,
)

data class FinancesReviewBlockers(
    val noRows: Boolean,
    val missingCategory: Int,
    val missingAttributes: Int,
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
    data object Extracting : FinancesExtractionState
    data class Failed(val message: String) : FinancesExtractionState
}

private const val EMPTY_NATURE = "one_off"
private const val EMPTY_RECURRING = "no"
private const val EMPTY_COST = "variable"
private const val EMPTY_BENEFICIARY = "household"
private const val EMPTY_REIMBURSABLE = "no"

internal fun financesIdentityKey(row: FinancesReviewRow): String =
    "${row.occurredOn}|${row.amountMinor}|${row.concept.trim().lowercase().replace(Regex("\\s+"), " ")}"

internal fun financesRecomputeIdentical(rows: List<FinancesReviewRow>): List<FinancesReviewRow> {
    val counts = rows.groupingBy(::financesIdentityKey).eachCount()
    return rows.map { row -> row.copy(identicalInBatch = (counts[financesIdentityKey(row)] ?: 0) > 1) }
}

internal fun financesRowFromDto(dto: FinancesReviewRowDto): FinancesReviewRow =
    FinancesReviewRow(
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
        occurrence = dto.occurrence,
        categoryVariable = dto.categoryVariable,
        categoryVariableEdited = false,
        modelEstimate = dto.modelEstimate,
        learnRule = dto.matchedRuleId == null && !dto.categoryVariable,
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
    categoryKey != null && (
        nature == null || recurring == null || costType == null ||
            beneficiary == null || reimbursable == null
        )

/** A row that blocks confirmation: missing category or missing required attributes. */
internal fun FinancesReviewRow.isBlocking(): Boolean = missingCategory() || missingAttributes()

/** Rows shown in step 1: only the ones that block confirmation. */
internal fun FinancesReviewState.blockingRows(): List<FinancesReviewRow> =
    rows.filter { it.isBlocking() }

/** Rows shown in step 2: every selected row that no longer blocks confirmation. */
internal fun FinancesReviewState.nonBlockingRows(): List<FinancesReviewRow> =
    rows.filterNot { it.isBlocking() }

internal fun FinancesReviewState.blockers(): FinancesReviewBlockers {
    val ackRequired = needsChecksumAck()
    return FinancesReviewBlockers(
        noRows = rows.isEmpty(),
        missingCategory = rows.count { it.missingCategory() },
        missingAttributes = rows.count { it.missingAttributes() },
        ackMissing = ackRequired && !acknowledged,
        ackRequired = ackRequired,
    )
}

internal fun FinancesReviewState.hasBlockers(): Boolean {
    val blockers = blockers()
    return blockers.noRows ||
        blockers.missingCategory > 0 ||
        blockers.missingAttributes > 0 ||
        blockers.ackMissing
}

internal fun FinancesReviewState.canConfirm(): Boolean {
    if (submitting || result != null || expired) return false
    return !hasBlockers()
}

/** Step 1's primary action: available once no blocking issue remains. */
internal fun FinancesReviewState.canContinue(): Boolean = canConfirm()

internal fun FinancesReviewState.withStep(step: Int): FinancesReviewState =
    when {
        step == FINANCES_REVIEW_STEP_CONFIRM && canContinue() ->
            copy(step = FINANCES_REVIEW_STEP_CONFIRM, blockedNotice = false)
        step == FINANCES_REVIEW_STEP_CONFIRM && hasBlockers() ->
            copy(step = FINANCES_REVIEW_STEP_BLOCKERS, blockedNotice = true)
        step == FINANCES_REVIEW_STEP_BLOCKERS ->
            copy(step = FINANCES_REVIEW_STEP_BLOCKERS, blockedNotice = false)
        else -> this
    }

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

internal fun FinancesReviewState.summary(): FinancesReviewSummary {
    val total = if (initialRowCount > 0) initialRowCount else rows.size
    return FinancesReviewSummary(
        selectedCount = rows.size,
        totalCount = total,
        omittedCount = maxOf(0, initialRowCount - rows.size) + maxOf(0, droppedRows),
        alreadyImportedCount = alreadyImportedCount,
        learnRuleCount = rows.count { it.learnRule },
        newRowCount = rows.count { it.matchedRuleId == null },
        matchedRuleCount = rows.count { it.matchedRuleId != null },
        identicalCount = rows.count { it.identicalInBatch },
        highCount = rows.count { it.confidence == "high" },
        mediumCount = rows.count { it.confidence == "medium" },
        lowCount = rows.count { it.confidence == "low" },
    )
}

internal fun FinancesReviewRow.withCategory(categoryKey: String): FinancesReviewRow {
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

internal fun FinancesReviewState.withUpdatedRow(
    rowId: String,
    transform: (FinancesReviewRow) -> FinancesReviewRow,
): FinancesReviewState =
    copy(rows = rows.map { row -> if (row.rowId == rowId) transform(row) else row })

internal fun FinancesReviewState.withCategory(rowId: String, categoryKey: String): FinancesReviewState =
    withUpdatedRow(rowId) { it.withCategory(categoryKey) }

internal fun FinancesReviewState.withRemovedRow(rowId: String): FinancesReviewState =
    copy(rows = financesRecomputeIdentical(rows.filterNot { it.rowId == rowId }))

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
            learnRule = if (variable) false else true,
        )
    }

internal fun FinancesReviewState.withAcknowledged(value: Boolean): FinancesReviewState =
    copy(acknowledged = value)

internal fun buildConfirmBody(state: FinancesReviewState): FinancesConfirmBody {
    val ackRequired = state.needsChecksumAck()
    val reason = when {
        !ackRequired -> null
        state.checksum.status == "mismatch" -> "mismatch"
        else -> "unverifiable"
    }
    return FinancesConfirmBody(
        reviewToken = state.reviewToken,
        rows = state.rows.map { row ->
            FinancesConfirmRowBody(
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
                occurrence = row.occurrence,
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

    /** The statement review lives only in this ViewModel, never on disk. */
    var review by mutableStateOf<FinancesReviewState?>(null)
        private set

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
            FinancesExtractionStatus.Running -> {
                extractionState = FinancesExtractionState.Extracting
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
        )
        if (!started) return
        error = null
        alreadyImportedAllCount = null
        if (extractionRunner.status.value is FinancesExtractionStatus.Running) {
            extractionState = FinancesExtractionState.Extracting
        }
    }

    fun openReview(review: FinancesReviewDto, idempotencyKey: String) {
        if (review.alreadyImportedAll) {
            this.review = null
            pickedFile = null
            alreadyImportedAllCount = review.alreadyImportedCount
            notice = null
            return
        }
        alreadyImportedAllCount = null
        this.review = createReviewState(review, idempotencyKey)
        notice = null
    }

    fun updateReview(transform: (FinancesReviewState) -> FinancesReviewState) {
        val current = review ?: return
        review = transform(current)
    }

    fun setReviewSubmitting() {
        val current = review ?: return
        review = current.copy(submitting = true)
    }

    fun reviewFailed(
        message: String,
        expired: Boolean = false,
        returnToBlockers: Boolean = false,
    ) {
        val current = review ?: return
        review = when {
            expired -> null
            returnToBlockers || current.hasBlockers() ->
                current.copy(
                    submitting = false,
                    step = FINANCES_REVIEW_STEP_BLOCKERS,
                    blockedNotice = true,
                )
            else -> current.copy(submitting = false)
        }
        error = message
    }

    fun reviewConfirmed(result: FinancesConfirmResponse) {
        val current = review ?: return
        review = current.copy(submitting = false, result = result)
        budgetRefreshTick += 1
    }

    fun clearReview() {
        review = null
    }

    fun discardReview() {
        review = null
        error = null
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
        key == null -> strings.financesUncategorised
        else -> catalogue.allLeaves.firstOrNull { it.key == key }?.label ?: key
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
