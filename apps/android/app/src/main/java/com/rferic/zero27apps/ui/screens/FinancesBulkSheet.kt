package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesBulkChanges
import com.rferic.zero27apps.data.FinancesMovementBulkResultDto
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.components.textDockAction
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.privacy.LocalPrivacyMasked
import com.rferic.zero27apps.ui.privacy.maskedMoney
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch

private const val BULK_NO_ENVELOPE = "__none__"

@Composable
internal fun FinancesBulkPreviewBody(
    preview: FinancesMovementBulkResultDto,
    learnRule: Boolean,
    busy: Boolean,
    error: String?,
    catalogue: com.rferic.zero27apps.data.FinancesCatalogueDto,
    strings: Strings,
    locale: String,
    onLearnRuleChange: (Boolean) -> Unit,
    onBack: () -> Unit,
    onConfirm: () -> Unit,
    showActions: Boolean = true,
) {
    val palette = LocalPalette.current
    val masked = LocalPrivacyMasked.current
    val ruleEnabled = financesBulkCanLearnRule(preview)
    Column {
    Text(
        strings.financesBulkWillUpdate.replace("{count}", preview.matchedCount.toString()),
        fontSize = 14.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.testTag("finances-bulk-preview-count"),
    )
    if (preview.matchedCount == 0) {
        Text(
            strings.financesBulkNoMatches,
            fontSize = 12.sp,
            color = palette.mutedForeground,
            modifier = Modifier.testTag("finances-bulk-zero"),
        )
    } else {
        for (entry in preview.sample) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    entry.concept,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    formatDay(entry.occurredOn, locale),
                    fontSize = 10.5.sp,
                    color = palette.mutedForeground,
                )
                Text(
                    maskedMoney(masked, entry.amountMinor, entry.currency, locale),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
                Text(
                    financesCategoryLabel(entry.categoryKey, catalogue, strings),
                    fontSize = 10.5.sp,
                    color = palette.mutedForeground,
                )
            }
        }
        if (preview.truncated) {
            Text(
                strings.financesBulkShowing
                    .replace("{shown}", preview.sample.size.toString())
                    .replace("{total}", preview.matchedCount.toString()),
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
        }
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = ruleEnabled && !busy) { onLearnRuleChange(!learnRule) }
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Checkbox(
            checked = learnRule && ruleEnabled,
            onCheckedChange = if (ruleEnabled && !busy) onLearnRuleChange else null,
            enabled = ruleEnabled && !busy,
            modifier = Modifier
                .testTag("finances-bulk-learn-rule")
                .semantics { if (!ruleEnabled || busy) disabled() },
        )
        Text(strings.financesBulkLearnRule, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
    }
    if (preview.distinctConcepts > 1) {
        Text(
            strings.financesBulkLearnRuleMultiple,
            fontSize = 11.sp,
            color = palette.mutedForeground,
            modifier = Modifier.testTag("finances-bulk-rule-hint"),
        )
    } else if (ruleEnabled) {
        Text(
            strings.financesBulkLearnRuleHint,
            fontSize = 11.sp,
            color = palette.mutedForeground,
            modifier = Modifier.testTag("finances-bulk-rule-hint"),
        )
    }
    error?.let { FinancesErrorBanner(it, Modifier.testTag("finances-bulk-error")) }
    if (showActions) {
        ActionDockRow(
            leading = listOf(
                textDockAction(
                    label = strings.back,
                    onClick = onBack,
                    enabled = !busy,
                ),
            ),
            actions = listOf(
                primaryDockAction(
                    label = if (busy) {
                        strings.financesBulkApplying
                    } else {
                        strings.financesBulkApply.replace("{count}", preview.matchedCount.toString())
                    },
                    onClick = onConfirm,
                    enabled = !busy && preview.matchedCount > 0,
                    testTag = "finances-bulk-confirm",
                ),
            ),
        )
    }
    }
}

@Composable
internal fun FinancesBulkSheet(
    api: ApiClient,
    accountId: String,
    filters: FinancesMovementFilters,
    bankAccountId: String? = null,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    onApplied: (FinancesMovementBulkResultDto) -> Unit,
    onDismiss: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val envelopes = vm.envelopes.filter { it.accountId == accountId }
    var step by remember { mutableStateOf(1) }
    var changes by remember { mutableStateOf(FinancesBulkChanges()) }
    var preview by remember { mutableStateOf<FinancesMovementBulkResultDto?>(null) }
    var learnRule by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var picker by remember { mutableStateOf<String?>(null) }

    if (picker != null) {
        when (picker) {
            "category" -> FinancesCategorySheet(
                catalogue = vm.catalogue,
                selectedKey = changes.categoryKey,
                strings = strings,
                unchangedLabel = strings.financesBulkLeaveUnchanged,
                onSelect = { key ->
                    changes = changes.copy(categoryKey = key.ifBlank { null })
                    picker = null
                    error = null
                },
                onDismiss = { picker = null },
            )
            "envelope" -> FinancesPickerSheet(
                title = strings.financesEnvelope,
                options = listOf("" to strings.financesBulkLeaveUnchanged, BULK_NO_ENVELOPE to strings.financesNoEnvelope) +
                    envelopes.map { it.id to it.name },
                selectedKey = when {
                    changes.clearEnvelope -> BULK_NO_ENVELOPE
                    !changes.envelopeId.isNullOrBlank() -> changes.envelopeId
                    else -> ""
                },
                onSelect = { value ->
                    changes = when (value) {
                        "" -> changes.copy(envelopeId = null, clearEnvelope = false)
                        BULK_NO_ENVELOPE -> changes.copy(envelopeId = null, clearEnvelope = true)
                        else -> changes.copy(envelopeId = value, clearEnvelope = false)
                    }
                    picker = null
                    error = null
                },
                onDismiss = { picker = null },
            )
            "nature" -> FinancesPickerSheet(
                title = strings.financesNature,
                options = listOf("" to strings.financesBulkLeaveUnchanged) + listOf(
                    "one_off" to financesNatureLabel("one_off", strings),
                    "subscription" to financesNatureLabel("subscription", strings),
                    "refund" to financesNatureLabel("refund", strings),
                    "fee" to financesNatureLabel("fee", strings),
                    "transfer" to financesNatureLabel("transfer", strings),
                ),
                selectedKey = changes.nature ?: "",
                onSelect = { changes = changes.copy(nature = it.ifBlank { null }); picker = null; error = null },
                onDismiss = { picker = null },
            )
            "recurring" -> FinancesPickerSheet(
                title = strings.financesRecurring,
                options = listOf("" to strings.financesBulkLeaveUnchanged, "yes" to strings.financesYes, "no" to strings.financesNo),
                selectedKey = changes.recurring ?: "",
                onSelect = { changes = changes.copy(recurring = it.ifBlank { null }); picker = null; error = null },
                onDismiss = { picker = null },
            )
            "cost_type" -> FinancesPickerSheet(
                title = strings.financesCostType,
                options = listOf("" to strings.financesBulkLeaveUnchanged, "fixed" to strings.financesFixed, "variable" to strings.financesVariable),
                selectedKey = changes.costType ?: "",
                onSelect = { changes = changes.copy(costType = it.ifBlank { null }); picker = null; error = null },
                onDismiss = { picker = null },
            )
            "beneficiary" -> FinancesPickerSheet(
                title = strings.financesBeneficiary,
                options = listOf("" to strings.financesBulkLeaveUnchanged) + listOf(
                    "me" to financesBeneficiaryLabel("me", strings),
                    "partner" to financesBeneficiaryLabel("partner", strings),
                    "children" to financesBeneficiaryLabel("children", strings),
                    "household" to financesBeneficiaryLabel("household", strings),
                    "others" to financesBeneficiaryLabel("others", strings),
                ),
                selectedKey = changes.beneficiary ?: "",
                onSelect = { changes = changes.copy(beneficiary = it.ifBlank { null }); picker = null; error = null },
                onDismiss = { picker = null },
            )
            "reimbursable" -> FinancesPickerSheet(
                title = strings.financesReimbursable,
                options = listOf("" to strings.financesBulkLeaveUnchanged) + listOf(
                    "yes" to financesReimbursableLabel("yes", strings),
                    "pending" to financesReimbursableLabel("pending", strings),
                    "no" to financesReimbursableLabel("no", strings),
                ),
                selectedKey = changes.reimbursable ?: "",
                onSelect = { changes = changes.copy(reimbursable = it.ifBlank { null }); picker = null; error = null },
                onDismiss = { picker = null },
            )
        }
        return
    }

    fun previewChanges() {
        if (busy) return
        if (changes.isEmpty) {
            error = strings.financesBulkChooseAtLeastOne
            return
        }
        busy = true
        error = null
        scope.launch {
            runCatching {
                api.financesBulkMovements(
                    accountId = accountId,
                    bankAccountId = bankAccountId,
                    from = filters.from.ifBlank { null },
                    to = filters.to.ifBlank { null },
                    concept = filters.concept.ifBlank { null },
                    categories = filters.categories.sorted(),
                    nature = filters.nature,
                    recurring = filters.recurring,
                    costType = filters.costType,
                    beneficiary = filters.beneficiary,
                    reimbursable = filters.reimbursable,
                    envelopeId = filters.envelopeId,
                    noEnvelope = filters.noEnvelope,
                    changes = changes,
                    dryRun = true,
                )
            }.onSuccess {
                preview = it
                learnRule = false
                step = 2
            }.onFailure { error = financesErrorText(it, strings) }
            busy = false
        }
    }

    fun confirmChanges() {
        val result = preview ?: return
        if (busy) return
        val rule = learnRule && financesBulkCanLearnRule(result)
        busy = true
        error = null
        scope.launch {
            runCatching {
                api.financesBulkMovements(
                    accountId = accountId,
                    bankAccountId = bankAccountId,
                    from = filters.from.ifBlank { null },
                    to = filters.to.ifBlank { null },
                    concept = filters.concept.ifBlank { null },
                    categories = filters.categories.sorted(),
                    nature = filters.nature,
                    recurring = filters.recurring,
                    costType = filters.costType,
                    beneficiary = filters.beneficiary,
                    reimbursable = filters.reimbursable,
                    envelopeId = filters.envelopeId,
                    noEnvelope = filters.noEnvelope,
                    changes = changes,
                    learnRule = rule,
                    dryRun = false,
                )
            }.onSuccess { onApplied(it) }.onFailure { error = financesErrorText(it, strings) }
            busy = false
        }
    }

    AppSheet(
        onDismissRequest = if (busy) ({}) else onDismiss,
        title = strings.financesBulkTitle,
        subtitle = if (step == 1) strings.financesBulkStepChanges else strings.financesBulkStepPreview,
        footer = {
            if (step == 1) {
                ActionDockRow(
                    actions = listOf(
                        textDockAction(
                            label = strings.financesBulkCancel,
                            onClick = onDismiss,
                            enabled = !busy,
                        ),
                        primaryDockAction(
                            label = if (busy) strings.financesBulkPreviewing else strings.financesBulkPreview,
                            onClick = ::previewChanges,
                            enabled = !busy,
                            testTag = "finances-bulk-preview",
                        ),
                    ),
                )
            } else {
                val result = preview
                ActionDockRow(
                    leading = listOf(
                        textDockAction(
                            label = strings.back,
                            onClick = {
                                step = 1
                                error = null
                            },
                            enabled = !busy,
                        ),
                    ),
                    actions = listOf(
                        primaryDockAction(
                            label = if (busy) {
                                strings.financesBulkApplying
                            } else {
                                strings.financesBulkApply.replace(
                                    "{count}",
                                    (result?.matchedCount ?: 0).toString(),
                                )
                            },
                            onClick = ::confirmChanges,
                            enabled = !busy && (result?.matchedCount ?: 0) > 0,
                            testTag = "finances-bulk-confirm",
                        ),
                    ),
                )
            }
        },
    ) {
        if (step == 1) {
            Text(strings.financesBulkIntro, fontSize = 12.sp, color = LocalPalette.current.mutedForeground)
            FinancesSelectField(
                label = strings.financesCategory,
                value = changes.categoryKey?.let { financesCategoryLabel(it, vm.catalogue, strings) }
                    ?: strings.financesBulkLeaveUnchanged,
                onClick = { picker = "category" },
                icon = changes.categoryKey?.let { financesCategoryLeaf(it, vm.catalogue)?.icon },
                slot = changes.categoryKey?.let { financesCategorySlot(it, vm.catalogue) },
                modifier = Modifier.testTag("finances-bulk-field-category"),
            )
            FinancesSelectField(
                label = strings.financesEnvelope,
                value = when {
                    changes.clearEnvelope -> strings.financesNoEnvelope
                    !changes.envelopeId.isNullOrBlank() -> financesEnvelopeLabel(changes.envelopeId, envelopes, strings)
                    else -> strings.financesBulkLeaveUnchanged
                },
                onClick = { picker = "envelope" },
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FinancesSelectField(
                    label = strings.financesBeneficiary,
                    value = changes.beneficiary?.let { financesBeneficiaryLabel(it, strings) }
                        ?: strings.financesBulkLeaveUnchanged,
                    onClick = { picker = "beneficiary" },
                    modifier = Modifier.weight(1f),
                )
                FinancesSelectField(
                    label = strings.financesReimbursable,
                    value = changes.reimbursable?.let { financesReimbursableLabel(it, strings) }
                        ?: strings.financesBulkLeaveUnchanged,
                    onClick = { picker = "reimbursable" },
                    modifier = Modifier.weight(1f),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FinancesSelectField(
                    label = strings.financesNature,
                    value = changes.nature?.let { financesNatureLabel(it, strings) }
                        ?: strings.financesBulkLeaveUnchanged,
                    onClick = { picker = "nature" },
                    modifier = Modifier.weight(1f),
                )
                FinancesSelectField(
                    label = strings.financesRecurring,
                    value = changes.recurring?.let { financesRecurringLabel(it, strings) }
                        ?: strings.financesBulkLeaveUnchanged,
                    onClick = { picker = "recurring" },
                    modifier = Modifier.weight(1f),
                )
            }
            FinancesSelectField(
                label = strings.financesCostType,
                value = changes.costType?.let { financesCostTypeLabel(it, strings) }
                    ?: strings.financesBulkLeaveUnchanged,
                onClick = { picker = "cost_type" },
            )
            error?.let { FinancesErrorBanner(it, Modifier.testTag("finances-bulk-error")) }
        } else {
            preview?.let { result ->
                FinancesBulkPreviewBody(
                    preview = result,
                    learnRule = learnRule,
                    busy = busy,
                    error = error,
                    catalogue = vm.catalogue,
                    strings = strings,
                    locale = locale,
                    onLearnRuleChange = { learnRule = it },
                    onBack = {
                        step = 1
                        error = null
                    },
                    onConfirm = ::confirmChanges,
                    showActions = false,
                )
            }
        }
    }
}
