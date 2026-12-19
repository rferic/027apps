package com.rferic.zero27apps.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

/** Finances module DTOs; all money is integer cents (ADR 0008). */

@Serializable
data class FinancesBankAccountDto(
    val id: String,
    val name: String,
    val institution: String? = null,
    val kind: String = "checking",
    val currency: String = "EUR",
    @SerialName("iban_last4") val ibanLast4: String? = null,
    @SerialName("statement_reminder_enabled") val statementReminderEnabled: Boolean = true,
)

@Serializable
data class FinancesAccountDto(
    val id: String,
    val name: String,
    @SerialName("base_currency") val baseCurrency: String = "EUR",
    val role: String? = null,
    @SerialName("bank_accounts") val bankAccounts: List<FinancesBankAccountDto> = emptyList(),
) {
    /** The panel response can carry a null role for a non-member; the app only lists active members. */
    val effectiveRole: String get() = role ?: "member"
}

/** Body of `POST /api/v1/finances/accounts`; the caller becomes the owner. */
@Serializable
data class FinancesCreateAccountBody(
    val name: String,
    @SerialName("base_currency") val baseCurrency: String,
)

@Serializable
data class FinancesAccountResponse(val account: FinancesAccountDto)

/** Body of `POST /api/v1/finances/accounts/{id}/reset`. */
@Serializable
data class FinancesResetAccountBody(
    @SerialName("confirm_name") val confirmName: String,
)

@Serializable
data class FinancesResetDeletedDto(
    val movements: Int = 0,
    val imports: Int = 0,
)

@Serializable
data class FinancesResetAccountResponse(
    @SerialName("account_id") val accountId: String = "",
    val deleted: FinancesResetDeletedDto = FinancesResetDeletedDto(),
)

/** Body of `POST /api/v1/finances/accounts/{id}/bank-accounts`. */
@Serializable
data class FinancesAddBankAccountBody(
    val name: String,
    val institution: String? = null,
    /** Required by the server; no default or `encodeDefaults = false` would omit it for "checking". */
    val kind: String,
    val currency: String? = null,
    @SerialName("iban_last4") val ibanLast4: String? = null,
)

/** Body of `PATCH /api/v1/finances/accounts/{id}/bank-accounts/{bankId}`. */
@Serializable
data class FinancesBankReminderBody(
    /** No default: `encodeDefaults = false` must still send `false`. */
    @SerialName("statement_reminder_enabled") val statementReminderEnabled: Boolean,
)

@Serializable
data class FinancesBankAccountResponse(
    @SerialName("bank_account") val bankAccount: FinancesBankAccountDto,
)

@Serializable
data class FinancesEnvelopeDto(
    val id: String,
    @SerialName("account_id") val accountId: String = "",
    val name: String,
    @SerialName("color_slot") val colorSlot: String = "teal",
)

@Serializable
data class FinancesAccountsResponse(
    val accounts: List<FinancesAccountDto> = emptyList(),
    val envelopes: List<FinancesEnvelopeDto> = emptyList(),
)

@Serializable
data class FinancesEnvelopesResponse(val envelopes: List<FinancesEnvelopeDto> = emptyList())

@Serializable
data class FinancesMemberDto(
    val id: String,
    @SerialName("account_id") val accountId: String = "",
    @SerialName("user_id") val userId: String? = null,
    val role: String = "member",
    val state: String = "active",
    @SerialName("display_name") val displayName: String = "",
    val email: String? = null,
    @SerialName("joined_at") val joinedAt: String? = null,
    @SerialName("left_at") val leftAt: String? = null,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = "",
)

@Serializable
data class FinancesMembersResponse(val members: List<FinancesMemberDto> = emptyList())

@Serializable
data class FinancesMemberResponse(val member: FinancesMemberDto)

@Serializable
data class FinancesInviteBody(
    val email: String,
    val role: String? = null,
)

@Serializable
data class FinancesInviteResponse(val message: String = "")

@Serializable
data class FinancesRoleBody(val role: String)

@Serializable
data class FinancesCatalogueGroupDto(
    val key: String,
    val label: String,
    @SerialName("sort_order") val sortOrder: Int = 0,
    @SerialName("color_slot") val colorSlot: String = "slate",
    val icon: String = "shapes",
)

@Serializable
data class FinancesCatalogueLeafDto(
    val key: String,
    @SerialName("group_key") val groupKey: String = "",
    val direction: String = "expense",
    val label: String,
    @SerialName("sort_order") val sortOrder: Int = 0,
    val icon: String = "shapes",
)

@Serializable
data class FinancesAttributeDomainsDto(
    val nature: List<String> = listOf("one_off", "subscription", "refund", "fee", "transfer"),
    val recurring: List<String> = listOf("yes", "no"),
    @SerialName("cost_type") val costType: List<String> = listOf("fixed", "variable"),
    val beneficiary: List<String> = listOf("me", "partner", "children", "household", "others"),
    val reimbursable: List<String> = listOf("yes", "no", "pending"),
)

@Serializable
data class FinancesCatalogueDto(
    val locale: String = "en",
    val groups: List<FinancesCatalogueGroupDto> = emptyList(),
    val leaves: List<FinancesCatalogueLeafDto> = emptyList(),
    val categories: List<FinancesCatalogueLeafDto> = emptyList(),
    @SerialName("attribute_domains") val attributeDomains: FinancesAttributeDomainsDto = FinancesAttributeDomainsDto(),
) {
    /** The server sends the leaves under both keys; prefer `leaves`. */
    val allLeaves: List<FinancesCatalogueLeafDto>
        get() = if (leaves.isNotEmpty()) leaves else categories
}

@Serializable
data class FinancesChecksumDeclaredDto(
    @SerialName("opening_balance_minor") val openingBalanceMinor: Long? = null,
    @SerialName("closing_balance_minor") val closingBalanceMinor: Long? = null,
    @SerialName("total_in_minor") val totalInMinor: Long? = null,
    @SerialName("total_out_minor") val totalOutMinor: Long? = null,
    @SerialName("period_start") val periodStart: String? = null,
    @SerialName("period_end") val periodEnd: String? = null,
)

@Serializable
data class FinancesChecksumCalculatedDto(
    @SerialName("sum_minor") val sumMinor: Long = 0,
    @SerialName("in_minor") val inMinor: Long = 0,
    @SerialName("out_minor") val outMinor: Long = 0,
)

@Serializable
data class FinancesChecksumCheckDto(
    val key: String,
    val declared: Long = 0,
    val calculated: Long = 0,
    val difference: Long = 0,
    val ok: Boolean = true,
)

@Serializable
data class FinancesContinuityDto(
    val checked: Int = 0,
    val mismatches: Int = 0,
    val ok: Boolean? = null,
)

@Serializable
data class FinancesChecksumDto(
    val status: String = "unverifiable",
    val ok: Boolean? = null,
    @SerialName("ack_required") val ackRequired: Boolean = false,
    @SerialName("opening_balance_minor") val openingBalanceMinor: Long? = null,
    @SerialName("closing_balance_minor") val closingBalanceMinor: Long? = null,
    val declared: FinancesChecksumDeclaredDto = FinancesChecksumDeclaredDto(),
    val calculated: FinancesChecksumCalculatedDto = FinancesChecksumCalculatedDto(),
    val checks: List<FinancesChecksumCheckDto> = emptyList(),
    val continuity: FinancesContinuityDto = FinancesContinuityDto(),
    val differences: Map<String, Double> = emptyMap(),
)

@Serializable
data class FinancesReviewRowDto(
    @SerialName("row_id") val rowId: String,
    @SerialName("occurred_on") val occurredOn: String,
    @SerialName("amount_minor") val amountMinor: Long,
    val direction: String = "debit",
    val concept: String,
    @SerialName("normalized_concept") val normalizedConcept: String = "",
    @SerialName("normalization_version") val normalizationVersion: Int = 1,
    @SerialName("category_key") val categoryKey: String? = null,
    val nature: String? = null,
    val recurring: String? = null,
    @SerialName("cost_type") val costType: String? = null,
    val beneficiary: String? = null,
    val reimbursable: String? = null,
    @SerialName("envelope_id") val envelopeId: String? = null,
    @SerialName("matched_rule_id") val matchedRuleId: String? = null,
    @SerialName("rule_source") val ruleSource: String = "none",
    val confidence: String = "medium",
    @SerialName("confidence_reasons") val confidenceReasons: List<String> = emptyList(),
    @SerialName("identical_in_batch") val identicalInBatch: Boolean = false,
    val occurrence: Int = 1,
    @SerialName("category_variable") val categoryVariable: Boolean = false,
    @SerialName("model_estimate") val modelEstimate: Double? = null,
    @SerialName("balance_after_minor") val balanceAfterMinor: Long? = null,
)

@Serializable
data class FinancesReviewDto(
    val format: String = "csv",
    @SerialName("account_id") val accountId: String = "",
    @SerialName("bank_account_id") val bankAccountId: String = "",
    @SerialName("period_start") val periodStart: String = "",
    @SerialName("period_end") val periodEnd: String = "",
    val currency: String = "EUR",
    val rows: List<FinancesReviewRowDto> = emptyList(),
    @SerialName("row_count") val rowCount: Int = 0,
    val checksum: FinancesChecksumDto = FinancesChecksumDto(),
    @SerialName("checksum_ok") val checksumOk: Boolean? = null,
    @SerialName("checksum_ack_required") val checksumAckRequired: Boolean = false,
    @SerialName("profile_detected") val profileDetected: Boolean = false,
    val warnings: List<String> = emptyList(),
    @SerialName("dropped_rows") val droppedRows: Int = 0,
    @SerialName("already_imported_count") val alreadyImportedCount: Int = 0,
    @SerialName("already_imported_all") val alreadyImportedAll: Boolean = false,
    @SerialName("review_token") val reviewToken: String = "",
    @SerialName("token_expires_at") val tokenExpiresAt: String = "",
)

/** Phase 1 plan response: `single` keeps the legacy path, `chunked` splits the work. */
@Serializable
data class FinancesExtractionPlanChunkDto(
    val index: Int,
    val text: String,
)

@Serializable
data class FinancesExtractionPlanDto(
    val mode: String = "single",
    @SerialName("extraction_id") val extractionId: String? = null,
    @SerialName("plan_token") val planToken: String? = null,
    @SerialName("expires_at") val expiresAt: String? = null,
    @SerialName("chunk_count") val chunkCount: Int = 0,
    val chunks: List<FinancesExtractionPlanChunkDto> = emptyList(),
    /** Deterministic structure signed in the plan token; echoed to complete. */
    val baseline: JsonElement? = null,
)

/** Body of `POST /api/v1/finances/extractions/part`. */
@Serializable
data class FinancesExtractionPartBody(
    @SerialName("plan_token") val planToken: String,
    val index: Int,
    val text: String,
)

/**
 * One chunk outcome. `outcome` is kept as a raw JSON element so the complete
 * phase posts back the exact bytes the server signed, preserving nulls.
 */
@Serializable
data class FinancesExtractionPartResponse(
    val outcome: JsonElement,
    @SerialName("part_token") val partToken: String,
    val index: Int = 0,
    @SerialName("extraction_id") val extractionId: String? = null,
    @SerialName("expires_at") val expiresAt: String = "",
)

@Serializable
data class FinancesExtractionPartResultDto(
    val index: Int,
    val outcome: JsonElement,
    @SerialName("part_token") val partToken: String,
)

@Serializable
data class FinancesExtractionCompleteBody(
    @SerialName("plan_token") val planToken: String,
    val parts: List<FinancesExtractionPartResultDto>,
    val baseline: JsonElement? = null,
)

@Serializable
data class FinancesConfirmRowBody(
    @SerialName("row_id") val rowId: String,
    @SerialName("occurred_on") val occurredOn: String,
    @SerialName("amount_minor") val amountMinor: Long,
    val concept: String,
    @SerialName("category_key") val categoryKey: String? = null,
    val nature: String? = null,
    val recurring: String? = null,
    @SerialName("cost_type") val costType: String? = null,
    val beneficiary: String? = null,
    val reimbursable: String? = null,
    @SerialName("envelope_id") val envelopeId: String? = null,
    val occurrence: Int? = null,
    @SerialName("learn_rule") val learnRule: Boolean? = null,
    @SerialName("category_variable") val categoryVariable: Boolean? = null,
)

@Serializable
data class FinancesConfirmBody(
    @SerialName("review_token") val reviewToken: String,
    val rows: List<FinancesConfirmRowBody>,
    @SerialName("acknowledge_checksum") val acknowledgeChecksum: Boolean? = null,
    val reason: String? = null,
)

@Serializable
data class FinancesSkippedRowDto(
    @SerialName("row_id") val rowId: String = "",
    val reason: String = "already_imported",
)

@Serializable
data class FinancesConfirmResponse(
    @SerialName("import_id") val importId: String = "",
    val created: Int = 0,
    val skipped: List<FinancesSkippedRowDto> = emptyList(),
    @SerialName("budget_alerts") val budgetAlerts: List<FinancesBudgetAlertDto> = emptyList(),
)

@Serializable
data class FinancesBudgetAlertDto(
    @SerialName("group_key") val groupKey: String = "",
    val month: String = "",
    @SerialName("amount_minor") val amountMinor: Long = 0,
    @SerialName("spent_minor") val spentMinor: Long = 0,
    val percent: Int = 0,
    val status: String = "warning",
)

@Serializable
data class FinancesBudgetProgressDto(
    @SerialName("group_key") val groupKey: String = "",
    val month: String = "",
    @SerialName("amount_minor") val amountMinor: Long = 0,
    @SerialName("spent_minor") val spentMinor: Long = 0,
    @SerialName("remaining_minor") val remainingMinor: Long = 0,
    val percent: Int = 0,
    val status: String = "ok",
)

@Serializable
data class FinancesBudgetsResponse(
    @SerialName("account_id") val accountId: String = "",
    val currency: String = "EUR",
    val month: String = "",
    val budgets: List<FinancesBudgetProgressDto> = emptyList(),
)

@Serializable
data class FinancesBudgetDto(
    @SerialName("account_id") val accountId: String = "",
    @SerialName("group_key") val groupKey: String = "",
    @SerialName("amount_minor") val amountMinor: Long = 0,
    @SerialName("created_by") val createdBy: String? = null,
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = "",
)

@Serializable
data class FinancesBudgetResponse(val budget: FinancesBudgetDto)

@Serializable
data class FinancesBudgetUpsertBody(
    @SerialName("amount_minor") val amountMinor: Long,
)

@Serializable
data class FinancesRecurringSeriesDto(
    @SerialName("series_key") val seriesKey: String = "",
    val label: String = "",
    @SerialName("category_key") val categoryKey: String = "",
    @SerialName("group_key") val groupKey: String = "",
    val source: String = "detected",
    val status: String = "detected",
    val confirmed: Boolean = false,
    val muted: Boolean = false,
    val frequency: String = "monthly",
    @SerialName("typical_interval_days") val typicalIntervalDays: Int = 30,
    @SerialName("occurrence_count") val occurrenceCount: Int = 0,
    @SerialName("first_seen_on") val firstSeenOn: String = "",
    @SerialName("last_seen_on") val lastSeenOn: String = "",
    @SerialName("next_estimated_on") val nextEstimatedOn: String = "",
    @SerialName("last_amount_minor") val lastAmountMinor: Long = 0,
    @SerialName("average_amount_minor") val averageAmountMinor: Long = 0,
    @SerialName("monthly_cost_minor") val monthlyCostMinor: Long = 0,
    @SerialName("annual_cost_minor") val annualCostMinor: Long = 0,
    @SerialName("price_changed") val priceChanged: Boolean = false,
    @SerialName("price_trend") val priceTrend: String = "stable",
)

@Serializable
data class FinancesRecurringResponse(
    @SerialName("account_id") val accountId: String = "",
    val currency: String = "EUR",
    @SerialName("monthly_total_minor") val monthlyTotalMinor: Long = 0,
    @SerialName("annual_total_minor") val annualTotalMinor: Long = 0,
    val series: List<FinancesRecurringSeriesDto> = emptyList(),
)

@Serializable
data class FinancesRecurringOverrideDto(
    @SerialName("account_id") val accountId: String = "",
    @SerialName("series_key") val seriesKey: String = "",
    val status: String = "confirmed",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = "",
)

@Serializable
data class FinancesRecurringOverrideResponse(
    @SerialName("override") val overrideData: FinancesRecurringOverrideDto,
)

@Serializable
data class FinancesRecurringStatusBody(val status: String)

@Serializable
data class FinancesImportDto(
    val id: String,
    @SerialName("account_id") val accountId: String = "",
    @SerialName("bank_account_id") val bankAccountId: String = "",
    @SerialName("period_start") val periodStart: String = "",
    @SerialName("period_end") val periodEnd: String = "",
    val currency: String = "EUR",
    @SerialName("movements_created") val movementsCreated: Int = 0,
    @SerialName("movements_skipped") val movementsSkipped: Int = 0,
    @SerialName("movements_count") val movementsCount: Int = 0,
    @SerialName("ai_connector_id") val aiConnectorId: String? = null,
    @SerialName("ai_model") val aiModel: String? = null,
    @SerialName("ai_prompt_version") val aiPromptVersion: String? = null,
    @SerialName("checksum_ok") val checksumOk: Boolean? = null,
    @SerialName("checksum_ack_reason") val checksumAckReason: String? = null,
    @SerialName("created_by") val createdBy: String? = null,
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class FinancesImportsResponse(val imports: List<FinancesImportDto> = emptyList())

@Serializable
data class FinancesMovementDto(
    val id: String,
    @SerialName("import_id") val importId: String? = null,
    @SerialName("account_id") val accountId: String = "",
    @SerialName("bank_account_id") val bankAccountId: String = "",
    @SerialName("occurred_on") val occurredOn: String = "",
    @SerialName("amount_minor") val amountMinor: Long = 0,
    val currency: String = "EUR",
    val concept: String = "",
    @SerialName("normalized_concept") val normalizedConcept: String = "",
    @SerialName("category_key") val categoryKey: String = "",
    val nature: String = "one_off",
    val recurring: String = "no",
    @SerialName("cost_type") val costType: String = "variable",
    val beneficiary: String = "household",
    val reimbursable: String = "no",
    @SerialName("envelope_id") val envelopeId: String? = null,
    @SerialName("matched_rule_id") val matchedRuleId: String? = null,
    val occurrence: Int = 1,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = "",
)

@Serializable
data class FinancesMovementsResponse(
    val movements: List<FinancesMovementDto> = emptyList(),
    val total: Int = 0,
)

@Serializable
data class FinancesMovementResponse(val movement: FinancesMovementDto)

/** Partial classification patch for bulk reclassification; null fields stay unchanged. */
data class FinancesBulkChanges(
    val categoryKey: String? = null,
    val nature: String? = null,
    val recurring: String? = null,
    val costType: String? = null,
    val beneficiary: String? = null,
    val reimbursable: String? = null,
    /** Set to null the envelope when [clearEnvelope] is true. */
    val envelopeId: String? = null,
    val clearEnvelope: Boolean = false,
) {
    val isEmpty: Boolean
        get() = categoryKey.isNullOrBlank() && nature.isNullOrBlank() && recurring.isNullOrBlank() &&
            costType.isNullOrBlank() && beneficiary.isNullOrBlank() && reimbursable.isNullOrBlank() &&
            !clearEnvelope && envelopeId.isNullOrBlank()
}

@Serializable
data class FinancesMovementBulkSampleDto(
    val id: String,
    @SerialName("occurred_on") val occurredOn: String = "",
    val concept: String = "",
    @SerialName("amount_minor") val amountMinor: Long = 0,
    val currency: String = "EUR",
    @SerialName("category_key") val categoryKey: String = "",
    @SerialName("normalized_concept") val normalizedConcept: String = "",
)

@Serializable
data class FinancesMovementBulkResultDto(
    @SerialName("dry_run") val dryRun: Boolean = false,
    @SerialName("matched_count") val matchedCount: Int = 0,
    @SerialName("updated_count") val updatedCount: Int = 0,
    @SerialName("rule_updated") val ruleUpdated: Boolean = false,
    @SerialName("distinct_concepts") val distinctConcepts: Int = 0,
    @SerialName("learn_rule_possible") val learnRulePossible: Boolean = false,
    val truncated: Boolean = false,
    val sample: List<FinancesMovementBulkSampleDto> = emptyList(),
)

@Serializable
data class FinancesReportGroupDto(
    val key: String? = null,
    val label: String? = null,
    @SerialName("amount_minor") val amountMinor: Long = 0,
    @SerialName("movement_count") val movementCount: Int = 0,
)

@Serializable
data class FinancesReportCategoryTotalDto(
    @SerialName("category_key") val categoryKey: String = "",
    val label: String? = null,
    @SerialName("amount_minor") val amountMinor: Long = 0,
    @SerialName("movement_count") val movementCount: Int = 0,
)

@Serializable
data class FinancesReportCategoryGroupDto(
    val key: String = "",
    val label: String? = null,
    @SerialName("amount_minor") val amountMinor: Long = 0,
    @SerialName("movement_count") val movementCount: Int = 0,
    val leaves: List<FinancesReportCategoryTotalDto> = emptyList(),
)

@Serializable
data class FinancesReportAttributeTotalDto(
    val key: String = "",
    @SerialName("amount_minor") val amountMinor: Long = 0,
    val count: Int = 0,
)

@Serializable
data class FinancesReportReimbursableDto(
    val reimbursable: String = "",
    @SerialName("amount_minor") val amountMinor: Long = 0,
    @SerialName("movement_count") val movementCount: Int = 0,
)

@Serializable
data class FinancesReportMonthlyDto(
    val month: String = "",
    @SerialName("amount_minor") val amountMinor: Long = 0,
    @SerialName("movement_count") val movementCount: Int = 0,
)

@Serializable
data class FinancesReportEnvelopeYearlyDto(
    val key: String? = null,
    val label: String? = null,
    val months: List<FinancesReportMonthlyDto> = emptyList(),
    @SerialName("total_minor") val totalMinor: Long = 0,
    @SerialName("movement_count") val movementCount: Int = 0,
)

@Serializable
data class FinancesReportMonthlyCategoryGroupDto(
    val key: String = "",
    @SerialName("amount_minor") val amountMinor: Long = 0,
    val count: Int = 0,
)

@Serializable
data class FinancesReportMonthlyCategoryDto(
    val month: String = "",
    @SerialName("total_minor") val totalMinor: Long = 0,
    @SerialName("by_group") val byGroup: List<FinancesReportMonthlyCategoryGroupDto> = emptyList(),
)

@Serializable
data class FinancesReportYearlyDto(
    val year: Int = 0,
    val from: String = "",
    val to: String = "",
    val envelopes: List<FinancesReportEnvelopeYearlyDto> = emptyList(),
)

@Serializable
data class FinancesReportSpendingBlockDto(
    @SerialName("total_minor") val totalMinor: Long = 0,
    @SerialName("by_category") val byCategory: List<FinancesReportCategoryTotalDto> = emptyList(),
)

@Serializable
data class FinancesReportWorkBlockDto(
    @SerialName("total_minor") val totalMinor: Long = 0,
    @SerialName("by_category") val byCategory: List<FinancesReportCategoryTotalDto> = emptyList(),
    @SerialName("by_reimbursable") val byReimbursable: List<FinancesReportReimbursableDto> = emptyList(),
)

@Serializable
data class FinancesReportDto(
    val from: String = "",
    val to: String = "",
    @SerialName("group_by") val groupBy: String = "category",
    @SerialName("personal_total_minor") val personalTotalMinor: Long = 0,
    val groups: List<FinancesReportGroupDto> = emptyList(),
    @SerialName("category_groups") val categoryGroups: List<FinancesReportCategoryGroupDto> = emptyList(),
    val envelopes: List<FinancesReportGroupDto> = emptyList(),
    val beneficiaries: List<FinancesReportGroupDto> = emptyList(),
    @SerialName("by_cost_type") val byCostType: List<FinancesReportAttributeTotalDto> = emptyList(),
    @SerialName("by_nature") val byNature: List<FinancesReportAttributeTotalDto> = emptyList(),
    @SerialName("by_recurring") val byRecurring: List<FinancesReportAttributeTotalDto> = emptyList(),
    @SerialName("by_reimbursable") val byReimbursable: List<FinancesReportAttributeTotalDto> = emptyList(),
    @SerialName("monthly_categories") val monthlyCategories: List<FinancesReportMonthlyCategoryDto> = emptyList(),
    val yearly: FinancesReportYearlyDto = FinancesReportYearlyDto(),
    val work: FinancesReportWorkBlockDto = FinancesReportWorkBlockDto(),
    val banca: FinancesReportSpendingBlockDto = FinancesReportSpendingBlockDto(),
    val income: FinancesReportSpendingBlockDto = FinancesReportSpendingBlockDto(),
    val internal: FinancesReportSpendingBlockDto = FinancesReportSpendingBlockDto(),
    val currencies: List<String> = emptyList(),
)
