package com.rferic.zero27apps.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Finanzas module DTOs; all money is integer cents (ADR 0008). */

@Serializable
data class FinanzasBankAccountDto(
    val id: String,
    val name: String,
    val institution: String? = null,
    val kind: String = "checking",
    val currency: String = "EUR",
    @SerialName("iban_last4") val ibanLast4: String? = null,
)

@Serializable
data class FinanzasAccountDto(
    val id: String,
    val name: String,
    @SerialName("base_currency") val baseCurrency: String = "EUR",
    val role: String? = null,
    @SerialName("bank_accounts") val bankAccounts: List<FinanzasBankAccountDto> = emptyList(),
) {
    /** The panel response can carry a null role for a non-member; the app only lists active members. */
    val effectiveRole: String get() = role ?: "member"
}

@Serializable
data class FinanzasEnvelopeDto(
    val id: String,
    @SerialName("account_id") val accountId: String = "",
    val name: String,
    @SerialName("color_slot") val colorSlot: String = "teal",
)

@Serializable
data class FinanzasAccountsResponse(
    val accounts: List<FinanzasAccountDto> = emptyList(),
    val envelopes: List<FinanzasEnvelopeDto> = emptyList(),
)

@Serializable
data class FinanzasEnvelopesResponse(val envelopes: List<FinanzasEnvelopeDto> = emptyList())

@Serializable
data class FinanzasMemberDto(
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
data class FinanzasMembersResponse(val members: List<FinanzasMemberDto> = emptyList())

@Serializable
data class FinanzasMemberResponse(val member: FinanzasMemberDto)

@Serializable
data class FinanzasInviteBody(
    val email: String,
    val role: String? = null,
)

@Serializable
data class FinanzasInviteResponse(val message: String = "")

@Serializable
data class FinanzasRoleBody(val role: String)

@Serializable
data class FinanzasCatalogueGroupDto(
    val key: String,
    val label: String,
    @SerialName("sort_order") val sortOrder: Int = 0,
)

@Serializable
data class FinanzasCatalogueLeafDto(
    val key: String,
    @SerialName("group_key") val groupKey: String = "",
    val direction: String = "expense",
    val label: String,
    @SerialName("sort_order") val sortOrder: Int = 0,
)

@Serializable
data class FinanzasAttributeDomainsDto(
    val nature: List<String> = listOf("one_off", "subscription", "refund", "fee", "transfer"),
    val recurring: List<String> = listOf("yes", "no"),
    @SerialName("cost_type") val costType: List<String> = listOf("fixed", "variable"),
    val beneficiary: List<String> = listOf("me", "partner", "children", "household", "others"),
    val reimbursable: List<String> = listOf("yes", "no", "pending"),
)

@Serializable
data class FinanzasCatalogueDto(
    val locale: String = "en",
    val groups: List<FinanzasCatalogueGroupDto> = emptyList(),
    val leaves: List<FinanzasCatalogueLeafDto> = emptyList(),
    val categories: List<FinanzasCatalogueLeafDto> = emptyList(),
    @SerialName("attribute_domains") val attributeDomains: FinanzasAttributeDomainsDto = FinanzasAttributeDomainsDto(),
) {
    /** The server sends the leaves under both keys; prefer `leaves`. */
    val allLeaves: List<FinanzasCatalogueLeafDto>
        get() = if (leaves.isNotEmpty()) leaves else categories
}

@Serializable
data class FinanzasChecksumDeclaredDto(
    @SerialName("opening_balance_minor") val openingBalanceMinor: Long? = null,
    @SerialName("closing_balance_minor") val closingBalanceMinor: Long? = null,
    @SerialName("total_in_minor") val totalInMinor: Long? = null,
    @SerialName("total_out_minor") val totalOutMinor: Long? = null,
    @SerialName("period_start") val periodStart: String? = null,
    @SerialName("period_end") val periodEnd: String? = null,
)

@Serializable
data class FinanzasChecksumCalculatedDto(
    @SerialName("sum_minor") val sumMinor: Long = 0,
    @SerialName("in_minor") val inMinor: Long = 0,
    @SerialName("out_minor") val outMinor: Long = 0,
)

@Serializable
data class FinanzasChecksumCheckDto(
    val key: String,
    val declared: Long = 0,
    val calculated: Long = 0,
    val difference: Long = 0,
    val ok: Boolean = true,
)

@Serializable
data class FinanzasContinuityDto(
    val checked: Int = 0,
    val mismatches: Int = 0,
    val ok: Boolean? = null,
)

@Serializable
data class FinanzasChecksumDto(
    val status: String = "unverifiable",
    val ok: Boolean? = null,
    @SerialName("ack_required") val ackRequired: Boolean = false,
    @SerialName("opening_balance_minor") val openingBalanceMinor: Long? = null,
    @SerialName("closing_balance_minor") val closingBalanceMinor: Long? = null,
    val declared: FinanzasChecksumDeclaredDto = FinanzasChecksumDeclaredDto(),
    val calculated: FinanzasChecksumCalculatedDto = FinanzasChecksumCalculatedDto(),
    val checks: List<FinanzasChecksumCheckDto> = emptyList(),
    val continuity: FinanzasContinuityDto = FinanzasContinuityDto(),
    val differences: Map<String, Double> = emptyMap(),
)

@Serializable
data class FinanzasReviewRowDto(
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
    @SerialName("category_variable") val categoryVariable: Boolean = false,
    @SerialName("model_estimate") val modelEstimate: Double? = null,
    @SerialName("balance_after_minor") val balanceAfterMinor: Long? = null,
)

@Serializable
data class FinanzasReviewDto(
    val format: String = "csv",
    @SerialName("account_id") val accountId: String = "",
    @SerialName("bank_account_id") val bankAccountId: String = "",
    @SerialName("period_start") val periodStart: String = "",
    @SerialName("period_end") val periodEnd: String = "",
    val currency: String = "EUR",
    val rows: List<FinanzasReviewRowDto> = emptyList(),
    @SerialName("row_count") val rowCount: Int = 0,
    val checksum: FinanzasChecksumDto = FinanzasChecksumDto(),
    @SerialName("checksum_ok") val checksumOk: Boolean? = null,
    @SerialName("checksum_ack_required") val checksumAckRequired: Boolean = false,
    @SerialName("profile_detected") val profileDetected: Boolean = false,
    val warnings: List<String> = emptyList(),
    @SerialName("dropped_rows") val droppedRows: Int = 0,
    @SerialName("review_token") val reviewToken: String = "",
    @SerialName("token_expires_at") val tokenExpiresAt: String = "",
)

@Serializable
data class FinanzasConfirmRowBody(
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
    @SerialName("learn_rule") val learnRule: Boolean? = null,
    @SerialName("category_variable") val categoryVariable: Boolean? = null,
)

@Serializable
data class FinanzasConfirmBody(
    @SerialName("review_token") val reviewToken: String,
    val rows: List<FinanzasConfirmRowBody>,
    @SerialName("acknowledge_checksum") val acknowledgeChecksum: Boolean? = null,
    val reason: String? = null,
)

@Serializable
data class FinanzasSkippedRowDto(
    @SerialName("row_id") val rowId: String = "",
    val reason: String = "already_imported",
)

@Serializable
data class FinanzasConfirmResponse(
    @SerialName("import_id") val importId: String = "",
    val created: Int = 0,
    val skipped: List<FinanzasSkippedRowDto> = emptyList(),
)

@Serializable
data class FinanzasImportDto(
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
data class FinanzasImportsResponse(val imports: List<FinanzasImportDto> = emptyList())

@Serializable
data class FinanzasMovementDto(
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
data class FinanzasMovementsResponse(
    val movements: List<FinanzasMovementDto> = emptyList(),
    val total: Int = 0,
)

@Serializable
data class FinanzasMovementResponse(val movement: FinanzasMovementDto)

@Serializable
data class FinanzasReportGroupDto(
    val key: String? = null,
    val label: String? = null,
    @SerialName("amount_minor") val amountMinor: Long = 0,
    @SerialName("movement_count") val movementCount: Int = 0,
)

@Serializable
data class FinanzasReportCategoryTotalDto(
    @SerialName("category_key") val categoryKey: String = "",
    val label: String? = null,
    @SerialName("amount_minor") val amountMinor: Long = 0,
    @SerialName("movement_count") val movementCount: Int = 0,
)

@Serializable
data class FinanzasReportCategoryGroupDto(
    val key: String = "",
    val label: String? = null,
    @SerialName("amount_minor") val amountMinor: Long = 0,
    @SerialName("movement_count") val movementCount: Int = 0,
    val leaves: List<FinanzasReportCategoryTotalDto> = emptyList(),
)

@Serializable
data class FinanzasReportReimbursableDto(
    val reimbursable: String = "",
    @SerialName("amount_minor") val amountMinor: Long = 0,
    @SerialName("movement_count") val movementCount: Int = 0,
)

@Serializable
data class FinanzasReportMonthlyDto(
    val month: String = "",
    @SerialName("amount_minor") val amountMinor: Long = 0,
    @SerialName("movement_count") val movementCount: Int = 0,
)

@Serializable
data class FinanzasReportEnvelopeYearlyDto(
    val key: String? = null,
    val label: String? = null,
    val months: List<FinanzasReportMonthlyDto> = emptyList(),
    @SerialName("total_minor") val totalMinor: Long = 0,
    @SerialName("movement_count") val movementCount: Int = 0,
)

@Serializable
data class FinanzasReportYearlyDto(
    val year: Int = 0,
    val from: String = "",
    val to: String = "",
    val envelopes: List<FinanzasReportEnvelopeYearlyDto> = emptyList(),
)

@Serializable
data class FinanzasReportSpendingBlockDto(
    @SerialName("total_minor") val totalMinor: Long = 0,
    @SerialName("by_category") val byCategory: List<FinanzasReportCategoryTotalDto> = emptyList(),
)

@Serializable
data class FinanzasReportWorkBlockDto(
    @SerialName("total_minor") val totalMinor: Long = 0,
    @SerialName("by_category") val byCategory: List<FinanzasReportCategoryTotalDto> = emptyList(),
    @SerialName("by_reimbursable") val byReimbursable: List<FinanzasReportReimbursableDto> = emptyList(),
)

@Serializable
data class FinanzasReportDto(
    val from: String = "",
    val to: String = "",
    @SerialName("group_by") val groupBy: String = "category",
    @SerialName("personal_total_minor") val personalTotalMinor: Long = 0,
    val groups: List<FinanzasReportGroupDto> = emptyList(),
    @SerialName("category_groups") val categoryGroups: List<FinanzasReportCategoryGroupDto> = emptyList(),
    val envelopes: List<FinanzasReportGroupDto> = emptyList(),
    val beneficiaries: List<FinanzasReportGroupDto> = emptyList(),
    val yearly: FinanzasReportYearlyDto = FinanzasReportYearlyDto(),
    val work: FinanzasReportWorkBlockDto = FinanzasReportWorkBlockDto(),
    val banca: FinanzasReportSpendingBlockDto = FinanzasReportSpendingBlockDto(),
    val income: FinanzasReportSpendingBlockDto = FinanzasReportSpendingBlockDto(),
    val internal: FinanzasReportSpendingBlockDto = FinanzasReportSpendingBlockDto(),
    val currencies: List<String> = emptyList(),
)
