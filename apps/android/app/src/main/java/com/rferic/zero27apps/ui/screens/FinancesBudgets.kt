package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesBudgetProgressDto
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.components.textDockAction
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.time.YearMonth
import kotlinx.coroutines.launch

/**
 * "Presupuestos mensuales" tab: monthly amount per personal-spending category
 * group with spent/remaining progress. Owners and editors add, edit or remove
 * budgets; viewers read the progress only.
 */
@Composable
internal fun FinancesBudgetsContent(
    account: FinancesAccountDto,
    api: ApiClient,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
) {
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        FinancesBudgetsSection(account, api, vm, strings, locale)
        Spacer(Modifier.height(16.dp))
    }
}

/**
 * Compact read-only monthly budgets summary shown on the Android report tab:
 * progress rows with thresholds and no editing controls, plus a link to the
 * Presupuestos tab where budgets are managed.
 */
@Composable
internal fun FinancesBudgetsSummary(
    account: FinancesAccountDto,
    api: ApiClient,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    onViewBudgets: () -> Unit,
) {
    val palette = LocalPalette.current
    val bankAccountId = vm.selectedBankAccount?.id
    val month = remember(account.id, bankAccountId) { YearMonth.now().toString() }
    var loading by remember(account.id, bankAccountId) { mutableStateOf(false) }
    var error by remember(account.id, bankAccountId) { mutableStateOf<String?>(null) }

    LaunchedEffect(account.id, bankAccountId, month, vm.budgetRefreshTick) {
        loading = true
        error = null
        runCatching { api.financesBudgets(account.id, month, bankAccountId) }
            .onSuccess {
                vm.budgets = it
                vm.budgetsBankAccountId = bankAccountId
                error = null
            }
            .onFailure { error = strings.financesBudgetsLoadError }
        loading = false
    }

    val response = vm.budgets?.takeIf {
        it.accountId == account.id && it.month == month && vm.budgetsBankAccountId == bankAccountId
    }
    val budgets = response?.budgets ?: emptyList()
    val currency = response?.currency ?: account.baseCurrency

    Column(
        modifier = Modifier.fillMaxWidth().testTag("finances-budgets-summary"),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                strings.financesBudgetsTitle,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f),
            )
            TextButton(
                onClick = onViewBudgets,
                modifier = Modifier.testTag("finances-budgets-summary-link"),
            ) { Text(strings.financesBudgetsOpen, fontSize = 12.sp) }
        }
        error?.let { FinancesErrorBanner(it, Modifier.testTag("finances-budgets-summary-error")) }
        if (loading && response == null) {
            Text(
                "…",
                fontSize = 12.sp,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("finances-budgets-summary-loading"),
            )
        } else if (response != null) {
            if (budgets.isEmpty()) {
                Text(
                    strings.financesBudgetsEmpty,
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                    modifier = Modifier.testTag("finances-budgets-summary-empty"),
                )
            } else {
                for (budget in budgets) {
                    FinancesBudgetSummaryRow(
                        budget = budget,
                        vm = vm,
                        currency = currency,
                        locale = locale,
                        strings = strings,
                    )
                }
            }
        }
    }
}

@Composable
private fun FinancesBudgetSummaryRow(
    budget: FinancesBudgetProgressDto,
    vm: FinancesViewModel,
    currency: String,
    locale: String,
    strings: Strings,
) {
    val palette = LocalPalette.current
    val group = vm.catalogue.groups.firstOrNull { it.key == budget.groupKey }
    val label = financesBudgetGroupLabel(budget.groupKey, vm.catalogue, strings)
    val status = financesBudgetStatusLabel(budget.status, strings)
    val tone = when (budget.status) {
        "exceeded" -> palette.destructive
        "warning" -> palette.warning
        else -> palette.success
    }
    FinancesCard(Modifier.testTag("finances-budget-summary-row-${budget.groupKey}")) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (group != null) {
                FinancesCategoryIcon(
                    icon = group.icon,
                    slot = group.colorSlot,
                    size = 24.dp,
                    iconSize = 14.dp,
                )
            }
            Text(
                label,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            FinancesPill(
                "${budget.percent}% · $status",
                tone.copy(alpha = 0.14f),
                tone,
            )
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(8.dp)
                .background(palette.muted, RoundedCornerShape(999.dp))
                .testTag("finances-budget-summary-bar-${budget.groupKey}"),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(financesBudgetBarFraction(budget.percent))
                    .height(8.dp)
                    .background(tone, RoundedCornerShape(999.dp))
                    .testTag("finances-budget-summary-fill-${budget.groupKey}"),
            )
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(
                financesBudgetSpentText(budget, currency, locale, strings),
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
            Spacer(Modifier.width(8.dp))
            Text(
                financesBudgetRemainingText(budget, currency, locale, strings),
                fontSize = 11.sp,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("finances-budget-summary-remaining-${budget.groupKey}"),
            )
        }
    }
}

@Composable
internal fun FinancesBudgetsSection(
    account: FinancesAccountDto,
    api: ApiClient,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    val bankAccountId = vm.selectedBankAccount?.id
    var month by remember(account.id, bankAccountId) { mutableStateOf(YearMonth.now().toString()) }
    var loading by remember(account.id, bankAccountId) { mutableStateOf(false) }
    var error by remember(account.id, bankAccountId) { mutableStateOf<String?>(null) }
    var notice by remember(account.id, bankAccountId) { mutableStateOf<String?>(null) }
    var busy by remember(account.id, bankAccountId) { mutableStateOf(false) }
    var showForm by remember(account.id, bankAccountId) { mutableStateOf(false) }
    var editingGroup by remember(account.id, bankAccountId) { mutableStateOf<String?>(null) }
    var formGroup by remember(account.id, bankAccountId) { mutableStateOf("") }
    var formAmount by remember(account.id, bankAccountId) { mutableStateOf("") }
    var formError by remember(account.id, bankAccountId) { mutableStateOf<String?>(null) }
    var groupPicker by remember(account.id, bankAccountId) { mutableStateOf(false) }

    LaunchedEffect(account.id, bankAccountId, month, vm.budgetRefreshTick) {
        loading = true
        error = null
        runCatching { api.financesBudgets(account.id, month, bankAccountId) }
            .onSuccess {
                vm.budgets = it
                vm.budgetsBankAccountId = bankAccountId
                error = null
            }
            .onFailure { error = strings.financesBudgetsLoadError }
        loading = false
    }

    val canEdit = account.effectiveRole != "viewer"
    val response = vm.budgets?.takeIf {
        it.accountId == account.id && it.month == month && vm.budgetsBankAccountId == bankAccountId
    }
    val budgets = response?.budgets ?: emptyList()
    val currency = response?.currency ?: account.baseCurrency
    val addable = financesBudgetGroupChoices(vm.catalogue, budgets)
    val formChoices = if (editingGroup != null) {
        vm.catalogue.groups.filter { it.key == editingGroup }
    } else {
        addable
    }
    val formGroupLabel = formGroup.takeIf { it.isNotBlank() }?.let {
        financesBudgetGroupLabel(it, vm.catalogue, strings)
    } ?: strings.financesBudgetsChooseGroup

    fun reload() {
        vm.budgetRefreshTick += 1
    }

    fun save() {
        val minor = financesParseBudgetAmount(formAmount)
        if (minor == null) {
            formError = strings.financesBudgetsAmountInvalid
            return
        }
        if (formGroup.isBlank()) {
            formError = strings.financesBudgetsChooseGroup
            return
        }
        scope.launch {
            busy = true
            formError = null
            runCatching { api.financesUpsertBudget(account.id, formGroup, minor) }
                .onSuccess {
                    showForm = false
                    editingGroup = null
                    notice = strings.financesBudgetsSaved
                    reload()
                }
                .onFailure { cause ->
                    formError = if ((cause as? ApiException)?.reason == "invalid_group") {
                        strings.financesBudgetsInvalidGroup
                    } else {
                        strings.financesBudgetsSaveError
                    }
                }
            busy = false
        }
    }

    fun remove(groupKey: String) {
        scope.launch {
            busy = true
            error = null
            notice = null
            runCatching { api.financesDeleteBudget(account.id, groupKey) }
                .onSuccess {
                    notice = strings.financesBudgetsRemoved
                    reload()
                }
                .onFailure { error = strings.financesBudgetsRemoveError }
            busy = false
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(
                    strings.financesBudgetsTitle,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    strings.financesBudgetsNote,
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
            if (canEdit && !showForm) {
                TextButton(
                    onClick = {
                        editingGroup = null
                        formGroup = addable.firstOrNull()?.key ?: ""
                        formAmount = ""
                        formError = null
                        notice = null
                        showForm = true
                    },
                    enabled = !loading && !busy && addable.isNotEmpty(),
                    modifier = Modifier.testTag("finances-budget-add"),
                ) { Text(strings.financesBudgetsAdd, fontSize = 12.sp) }
            }
        }

        Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton(
                onClick = { month = YearMonth.parse(month).minusMonths(1).toString() },
                modifier = Modifier
                    .testTag("finances-budgets-month-prev")
                    .semantics { contentDescription = strings.financesBudgetsMonthPrev },
            ) { Text("‹", fontSize = 18.sp) }
            Text(
                month,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            TextButton(
                onClick = { month = YearMonth.parse(month).plusMonths(1).toString() },
                modifier = Modifier
                    .testTag("finances-budgets-month-next")
                    .semantics { contentDescription = strings.financesBudgetsMonthNext },
            ) { Text("›", fontSize = 18.sp) }
        }

        if (!canEdit) {
            Text(
                strings.financesBudgetsViewerNote,
                fontSize = 11.sp,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("finances-budgets-viewer-note"),
            )
        }
        notice?.let {
            Text(
                it,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.success,
                modifier = Modifier.testTag("finances-budgets-notice"),
            )
        }
        error?.let { FinancesErrorBanner(it, Modifier.testTag("finances-budgets-error")) }
        if (loading && response == null) {
            Text(
                "…",
                fontSize = 12.sp,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("finances-budgets-loading"),
            )
        }

        if (showForm && canEdit) {
            FinancesCard(Modifier.testTag("finances-budget-form")) {
                FinancesSelectField(
                    label = strings.financesBudgetsChooseGroup,
                    value = formGroupLabel,
                    onClick = { if (formChoices.size > 1) groupPicker = true },
                    modifier = Modifier.testTag("finances-budget-form-group"),
                )
                OutlinedTextField(
                    value = formAmount,
                    onValueChange = { formAmount = it },
                    label = { Text(strings.financesBudgetsMonthlyAmount) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("finances-budget-form-amount"),
                )
                formError?.let {
                    Text(
                        it,
                        color = palette.destructive,
                        fontSize = 12.sp,
                        modifier = Modifier.testTag("finances-budget-form-error"),
                    )
                }
                ActionDockRow(
                    leading = listOf(
                        textDockAction(
                            label = strings.cancel,
                            onClick = {
                                showForm = false
                                formError = null
                                editingGroup = null
                            },
                            testTag = "finances-budget-cancel",
                        ),
                    ),
                    actions = listOf(
                        primaryDockAction(
                            label = strings.financesBudgetsSave,
                            onClick = { save() },
                            enabled = !busy,
                            testTag = "finances-budget-save",
                        ),
                    ),
                )
            }
        }

        if (response == null && !loading && error == null) {
            // The first load has not answered yet.
        } else if (budgets.isEmpty() && !loading) {
            Text(
                strings.financesBudgetsEmpty,
                fontSize = 12.sp,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("finances-budgets-empty"),
            )
        } else {
            for (budget in budgets) {
                FinancesBudgetRow(
                    budget = budget,
                    vm = vm,
                    currency = currency,
                    locale = locale,
                    strings = strings,
                    canEdit = canEdit,
                    busy = busy,
                    onEdit = {
                        editingGroup = budget.groupKey
                        formGroup = budget.groupKey
                        formAmount = financesBudgetAmountInput(budget.amountMinor, locale)
                        formError = null
                        notice = null
                        showForm = true
                    },
                    onRemove = { remove(budget.groupKey) },
                )
            }
        }
    }

    if (groupPicker) {
        FinancesPickerSheet(
            title = strings.financesBudgetsChooseGroup,
            options = formChoices.map { it.key to it.label },
            selectedKey = formGroup,
            onSelect = {
                formGroup = it
                groupPicker = false
            },
            onDismiss = { groupPicker = false },
        )
    }
}

@Composable
private fun FinancesBudgetRow(
    budget: FinancesBudgetProgressDto,
    vm: FinancesViewModel,
    currency: String,
    locale: String,
    strings: Strings,
    canEdit: Boolean,
    busy: Boolean,
    onEdit: () -> Unit,
    onRemove: () -> Unit,
) {
    val palette = LocalPalette.current
    val group = vm.catalogue.groups.firstOrNull { it.key == budget.groupKey }
    val label = financesBudgetGroupLabel(budget.groupKey, vm.catalogue, strings)
    val status = financesBudgetStatusLabel(budget.status, strings)
    val tone = when (budget.status) {
        "exceeded" -> palette.destructive
        "warning" -> palette.warning
        else -> palette.success
    }
    FinancesCard(Modifier.testTag("finances-budget-row-${budget.groupKey}")) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (group != null) {
                FinancesCategoryIcon(
                    icon = group.icon,
                    slot = group.colorSlot,
                    size = 24.dp,
                    iconSize = 14.dp,
                )
            }
            Text(
                label,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            FinancesPill(
                "${budget.percent}% · $status",
                tone.copy(alpha = 0.14f),
                tone,
            )
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(8.dp)
                .background(palette.muted, RoundedCornerShape(999.dp))
                .testTag("finances-budget-bar-${budget.groupKey}"),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(financesBudgetBarFraction(budget.percent))
                    .height(8.dp)
                    .background(tone, RoundedCornerShape(999.dp))
                    .testTag("finances-budget-fill-${budget.groupKey}"),
            )
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(
                financesBudgetSpentText(budget, currency, locale, strings),
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
            Spacer(Modifier.width(8.dp))
            Text(
                financesBudgetRemainingText(budget, currency, locale, strings),
                fontSize = 11.sp,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("finances-budget-remaining-${budget.groupKey}"),
            )
        }
        if (canEdit) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(
                    onClick = onEdit,
                    enabled = !busy,
                    modifier = Modifier.testTag("finances-budget-edit-${budget.groupKey}"),
                ) { Text(strings.financesBudgetsEdit, fontSize = 12.sp) }
                TextButton(
                    onClick = onRemove,
                    enabled = !busy,
                    modifier = Modifier.testTag("finances-budget-remove-${budget.groupKey}"),
                ) {
                    Text(
                        strings.financesBudgetsRemove,
                        fontSize = 12.sp,
                        color = palette.destructive,
                    )
                }
            }
        }
    }
}
