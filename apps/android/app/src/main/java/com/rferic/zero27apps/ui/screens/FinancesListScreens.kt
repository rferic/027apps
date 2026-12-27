package com.rferic.zero27apps.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesEnvelopeDto
import com.rferic.zero27apps.data.FinancesMovementDto
import com.rferic.zero27apps.data.FinancesReportAttributeTotalDto
import com.rferic.zero27apps.data.FinancesReportDto
import com.rferic.zero27apps.data.FinancesReportEnvelopeYearlyDto
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.DockActionButton
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.components.SelectableTextContainer
import com.rferic.zero27apps.ui.components.ghostDockAction
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.privacy.LocalPrivacyMasked
import com.rferic.zero27apps.ui.privacy.currencySymbol
import com.rferic.zero27apps.ui.privacy.maskedMoney
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.time.LocalDate
import java.util.UUID
import kotlinx.coroutines.launch

private fun filterChips(
    filters: FinancesMovementFilters,
    catalogue: FinancesCatalogueDto,
    envelopes: List<FinancesEnvelopeDto>,
    strings: Strings,
    onChange: (FinancesMovementFilters) -> Unit,
): List<Pair<String, () -> Unit>> {
    val chips = mutableListOf<Pair<String, () -> Unit>>()
    if (filters.from.isNotBlank() || filters.to.isNotBlank()) {
        chips += (
            "${strings.financesFrom} ${filters.from.ifBlank { "…" }} – ${strings.financesTo} ${filters.to.ifBlank { "…" }}"
            ) to { onChange(filters.copy(from = "", to = "")) }
    }
    if (filters.concept.isNotBlank()) {
        chips += "${strings.financesConcept}: ${filters.concept}" to {
            onChange(filters.copy(concept = ""))
        }
    }
    for (category in filters.categories.sorted()) {
        chips += financesCategoryLabel(category, catalogue, strings) to {
            onChange(filters.clearCategory(category))
        }
    }
    filters.nature?.let { value ->
        chips += "${strings.financesNature}: ${financesNatureLabel(value, strings)}" to {
            onChange(filters.copy(nature = null))
        }
    }
    filters.recurring?.let { value ->
        chips += "${strings.financesRecurring}: ${financesRecurringLabel(value, strings)}" to {
            onChange(filters.copy(recurring = null))
        }
    }
    filters.costType?.let { value ->
        chips += "${strings.financesCostType}: ${financesCostTypeLabel(value, strings)}" to {
            onChange(filters.copy(costType = null))
        }
    }
    filters.beneficiary?.let { value ->
        chips += "${strings.financesBeneficiary}: ${financesBeneficiaryLabel(value, strings)}" to {
            onChange(filters.copy(beneficiary = null))
        }
    }
    filters.reimbursable?.let { value ->
        chips += "${strings.financesReimbursable}: ${financesReimbursableLabel(value, strings)}" to {
            onChange(filters.copy(reimbursable = null))
        }
    }
    if (filters.noEnvelope) {
        chips += "${strings.financesEnvelope}: ${strings.financesNoEnvelope}" to {
            onChange(filters.copy(noEnvelope = false))
        }
    } else {
        filters.envelopeId?.let { id ->
            chips += "${strings.financesEnvelope}: ${financesEnvelopeLabel(id, envelopes, strings)}" to {
                onChange(filters.copy(envelopeId = null))
            }
        }
    }
    return chips
}

@Composable
private fun FinancesFilterChipsRow(chips: List<Pair<String, () -> Unit>>) {
    if (chips.isEmpty()) return
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        for ((label, remove) in chips) {
            FinancesRemovableChip(label, remove)
        }
    }
}

@Composable
private fun FinancesFiltersButton(
    filters: FinancesMovementFilters,
    strings: Strings,
    onClick: () -> Unit,
) {
    OutlinedButton(onClick = onClick, modifier = Modifier.testTag("finances-filters-open")) {
        Text(
            if (filters.activeCount > 0) {
                strings.financesFiltersCount.replace("{count}", filters.activeCount.toString())
            } else {
                strings.financesFilters
            },
            fontSize = 12.sp,
        )
    }
}

@Composable
internal fun FinancesMovementsContent(
    api: ApiClient,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    val account = vm.selectedAccount
    val bankAccountId = vm.selectedBankAccount?.id
    var filters by remember { mutableStateOf(FinancesMovementFilters()) }
    var showFilters by remember { mutableStateOf(false) }
    var showBulk by remember { mutableStateOf(false) }
    var refreshToken by remember { mutableStateOf(0) }
    var notice by remember { mutableStateOf<String?>(null) }
    var items by remember(account?.id) { mutableStateOf<List<FinancesMovementDto>>(emptyList()) }
    var total by remember(account?.id) { mutableStateOf(0) }
    var loading by remember(account?.id) { mutableStateOf(false) }
    var loadingMore by remember { mutableStateOf(false) }
    var error by remember(account?.id) { mutableStateOf<String?>(null) }
    var detail by remember { mutableStateOf<FinancesMovementDto?>(null) }
    val envelopes = vm.envelopes.filter { it.accountId == account?.id }

    LaunchedEffect(account?.id) {
        filters = FinancesMovementFilters()
        notice = null
    }

    LaunchedEffect(account?.id, bankAccountId, filters, refreshToken) {
        val accountId = account?.id ?: return@LaunchedEffect
        if (!financesFiltersValid(filters)) return@LaunchedEffect
        loading = true
        error = null
        runCatching {
            api.financesMovements(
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
                limit = 100,
                offset = 0,
            )
        }.onSuccess {
            items = it.movements
            total = it.total
        }.onFailure {
            error = financesErrorText(it, strings)
        }
        loading = false
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (account == null) {
            FinancesCard {
                Text(strings.financesNoAccounts, fontSize = 13.sp, color = palette.mutedForeground)
            }
            return@Column
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                strings.financesMovementsCount.replace("{count}", total.toString()),
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            if (account.effectiveRole != "viewer") {
                OutlinedButton(
                    onClick = {
                        notice = null
                        showBulk = true
                    },
                    modifier = Modifier.testTag("finances-bulk-action"),
                ) { Text(strings.financesBulkAction, fontSize = 12.sp) }
            }
            FinancesFiltersButton(filters, strings) { showFilters = true }
        }
        FinancesFilterChipsRow(
            filterChips(filters, vm.catalogue, envelopes, strings) { filters = it },
        )
        notice?.let { FinancesNoticeBanner(it) }
        error?.let { FinancesErrorBanner(it) }
        if (loading && items.isEmpty()) {
            Box(Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
                LoadingIndicator()
            }
        } else if (items.isEmpty()) {
            Text(strings.financesMovementsEmpty, fontSize = 13.sp, color = palette.mutedForeground)
        } else {
            for (movement in items) {
                MovementCard(movement, vm, strings, locale) { detail = movement }
            }
            if (items.size < total) {
                ActionDockRow(
                    actions = listOf(
                        ghostDockAction(
                            label = strings.financesLoadMore,
                            onClick = {
                                val accountId = account.id
                                if (!loadingMore) {
                                    loadingMore = true
                                    scope.launch {
                                        runCatching {
                                            api.financesMovements(
                                                accountId = accountId,
                                                bankAccountId = bankAccountId,
                                                from = filters.from.ifBlank { null },
                                                to = filters.to.ifBlank { null },
                                                categories = filters.categories.sorted(),
                                                nature = filters.nature,
                                                recurring = filters.recurring,
                                                costType = filters.costType,
                                                beneficiary = filters.beneficiary,
                                                reimbursable = filters.reimbursable,
                                                envelopeId = filters.envelopeId,
                                                noEnvelope = filters.noEnvelope,
                                                limit = 100,
                                                offset = items.size,
                                            )
                                        }.onSuccess {
                                            items = items + it.movements
                                            total = it.total
                                        }.onFailure { error = financesErrorText(it, strings) }
                                        loadingMore = false
                                    }
                                }
                            },
                            enabled = !loadingMore,
                        ),
                    ),
                )
            }
        }
        Spacer(Modifier.height(16.dp))
    }

    if (showFilters) {
        FinancesMovementFiltersSheet(
            initial = filters,
            catalogue = vm.catalogue,
            envelopes = envelopes,
            strings = strings,
            locale = locale,
            onApply = {
                filters = it
                showFilters = false
            },
            onDismiss = { showFilters = false },
        )
    }

    detail?.let { movement ->
        MovementDetailSheet(
            api = api,
            movement = movement,
            vm = vm,
            strings = strings,
            locale = locale,
            canEdit = account != null && account.effectiveRole != "viewer",
            onUpdated = { updated ->
                items = items.map { item -> if (item.id == updated.id) updated else item }
                detail = updated
            },
            onDismiss = { detail = null },
        )
    }

    if (showBulk && account != null) {
        FinancesBulkSheet(
            api = api,
            accountId = account.id,
            filters = filters,
            bankAccountId = bankAccountId,
            vm = vm,
            strings = strings,
            locale = locale,
            onApplied = { result ->
                showBulk = false
                notice = financesBulkSuccessText(result, strings)
                refreshToken += 1
            },
            onDismiss = { showBulk = false },
        )
    }
}

@Composable
private fun MovementCard(
    movement: FinancesMovementDto,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    FinancesCard(onClick = onClick) {
        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(formatDay(movement.occurredOn, locale), fontSize = 11.sp, color = palette.mutedForeground)
                Text(movement.concept, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    FinancesCategoryIcon(
                        icon = financesCategoryLeaf(movement.categoryKey, vm.catalogue)?.icon,
                        slot = financesCategorySlot(movement.categoryKey, vm.catalogue),
                        size = 20.dp,
                        iconSize = 12.dp,
                    )
                    Text(
                        financesCategoryLabel(movement.categoryKey, vm.catalogue, strings),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }
            }
            FinancesAmount(
                amountMinor = movement.amountMinor,
                currency = movement.currency,
                locale = locale,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = if (movement.amountMinor > 0) palette.success else palette.foreground,
            )
        }
    }
}

@Composable
private fun MovementDetailSheet(
    api: ApiClient,
    movement: FinancesMovementDto,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    canEdit: Boolean,
    onUpdated: (FinancesMovementDto) -> Unit,
    onDismiss: () -> Unit,
) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    val envelopes = vm.envelopes.filter { it.accountId == movement.accountId }
    val masked = LocalPrivacyMasked.current
    var editing by remember(movement.id) { mutableStateOf(false) }
    var draft by remember(movement.id) { mutableStateOf(movement) }
    var picker by remember(movement.id) { mutableStateOf<String?>(null) }
    var saving by remember(movement.id) { mutableStateOf(false) }
    var error by remember(movement.id) { mutableStateOf<String?>(null) }
    var retryKey by remember(movement.id) { mutableStateOf<String?>(null) }

    if (picker != null) {
        when (picker) {
            "category" -> FinancesCategorySheet(
                catalogue = vm.catalogue,
                selectedKey = draft.categoryKey,
                strings = strings,
                onSelect = { key ->
                    draft = draft.withCategorySelection(key)
                    picker = null
                    retryKey = null
                },
                onDismiss = { picker = null },
            )
            "envelope" -> FinancesPickerSheet(
                title = strings.financesEnvelope,
                subtitle = strings.financesEnvelopeHint,
                options = listOf("" to strings.financesNoEnvelope) + envelopes.map { it.id to it.name },
                selectedKey = draft.envelopeId ?: "",
                onSelect = { value ->
                    draft = draft.copy(envelopeId = value.ifBlank { null })
                    picker = null
                    retryKey = null
                },
                onDismiss = { picker = null },
            )
            "nature" -> FinancesPickerSheet(
                title = strings.financesNature,
                options = listOf(
                    "one_off" to financesNatureLabel("one_off", strings),
                    "subscription" to financesNatureLabel("subscription", strings),
                    "refund" to financesNatureLabel("refund", strings),
                    "fee" to financesNatureLabel("fee", strings),
                    "transfer" to financesNatureLabel("transfer", strings),
                ),
                selectedKey = draft.nature,
                onSelect = {
                    draft = draft.copy(nature = it).withCoherentSubscription()
                    picker = null
                    retryKey = null
                },
                onDismiss = { picker = null },
            )
            "recurring" -> FinancesPickerSheet(
                title = strings.financesRecurring,
                options = listOf("yes" to strings.financesYes, "no" to strings.financesNo),
                selectedKey = draft.recurring,
                onSelect = {
                    draft = draft.copy(recurring = it).withCoherentSubscription()
                    picker = null
                    retryKey = null
                },
                onDismiss = { picker = null },
            )
            "cost_type" -> FinancesPickerSheet(
                title = strings.financesCostType,
                options = listOf("fixed" to strings.financesFixed, "variable" to strings.financesVariable),
                selectedKey = draft.costType,
                onSelect = {
                    draft = draft.copy(costType = it).withCoherentSubscription()
                    picker = null
                    retryKey = null
                },
                onDismiss = { picker = null },
            )
            "beneficiary" -> FinancesPickerSheet(
                title = strings.financesBeneficiary,
                options = listOf(
                    "me" to financesBeneficiaryLabel("me", strings),
                    "partner" to financesBeneficiaryLabel("partner", strings),
                    "children" to financesBeneficiaryLabel("children", strings),
                    "household" to financesBeneficiaryLabel("household", strings),
                    "others" to financesBeneficiaryLabel("others", strings),
                ),
                selectedKey = draft.beneficiary,
                onSelect = { draft = draft.copy(beneficiary = it); picker = null; retryKey = null },
                onDismiss = { picker = null },
            )
            "reimbursable" -> FinancesPickerSheet(
                title = strings.financesReimbursable,
                options = listOf(
                    "yes" to financesReimbursableLabel("yes", strings),
                    "pending" to financesReimbursableLabel("pending", strings),
                    "no" to financesReimbursableLabel("no", strings),
                ),
                selectedKey = draft.reimbursable,
                onSelect = {
                    draft = draft.withReimbursableSelection(it)
                    picker = null
                    retryKey = null
                },
                onDismiss = { picker = null },
            )
        }
        return
    }

    fun saveChanges() {
        if (saving) return
        saving = true
        error = null
        val key = retryKey ?: UUID.randomUUID().toString().also { retryKey = it }
        scope.launch {
            runCatching {
                api.financesCorrectMovement(
                    movementId = movement.id,
                    categoryKey = draft.categoryKey,
                    nature = draft.nature,
                    recurring = draft.recurring,
                    costType = draft.costType,
                    beneficiary = draft.beneficiary,
                    reimbursable = draft.reimbursable,
                    envelopeId = draft.envelopeId,
                    idempotencyKey = key,
                )
            }.onSuccess { updated ->
                draft = updated
                editing = false
                retryKey = null
                onUpdated(updated)
            }.onFailure { failure ->
                error = financesErrorText(failure, strings)
            }
            saving = false
        }
    }

    AppSheet(
        onDismissRequest = onDismiss,
        title = strings.financesMovementDetail,
        subtitle = movement.concept,
        primaryLabel = if (editing) strings.save else if (canEdit) strings.edit else null,
        onPrimary = when {
            editing -> ({ saveChanges() } as (() -> Unit))
            canEdit -> ({
                editing = true
                error = null
            } as (() -> Unit))
            else -> null
        },
        primaryEnabled = if (editing) !saving else true,
        secondaryLabel = if (editing) strings.cancel else null,
        onSecondary = if (editing) {
            {
                editing = false
                draft = movement
                error = null
                retryKey = null
            }
        } else {
            null
        },
    ) {
        FinancesInfoRow(strings.financesDate, formatDay(movement.occurredOn, locale))
        FinancesInfoRow(
            strings.financesAmount,
            maskedMoney(masked, movement.amountMinor, movement.currency, locale),
        )
        if (!editing) {
            FinancesInfoRow(
                strings.financesCategory,
                financesCategoryLabel(movement.categoryKey, vm.catalogue, strings),
                icon = financesCategoryLeaf(movement.categoryKey, vm.catalogue)?.icon,
                slot = financesCategorySlot(movement.categoryKey, vm.catalogue),
            )
            FinancesInfoRow(strings.financesEnvelope, financesEnvelopeLabel(movement.envelopeId, envelopes, strings))
            FinancesInfoRow(strings.financesNature, financesNatureLabel(movement.nature, strings))
            FinancesInfoRow(strings.financesRecurring, financesRecurringLabel(movement.recurring, strings))
            FinancesInfoRow(strings.financesCostType, financesCostTypeLabel(movement.costType, strings))
            FinancesInfoRow(strings.financesBeneficiary, financesBeneficiaryLabel(movement.beneficiary, strings))
            FinancesInfoRow(strings.financesReimbursable, financesReimbursableLabel(movement.reimbursable, strings))
            if (movement.normalizedConcept.isNotBlank()) {
                FinancesInfoRow(strings.financesNormalizedConcept, movement.normalizedConcept)
            }
            if (movement.occurrence > 1) {
                FinancesInfoRow(
                    strings.financesOccurrence.replace("{number}", movement.occurrence.toString()),
                    "",
                )
            }
        } else {
            error?.let { FinancesErrorBanner(it) }
            FinancesSelectField(
                label = strings.financesCategory,
                value = financesCategoryLabel(draft.categoryKey, vm.catalogue, strings),
                onClick = { picker = "category" },
                icon = financesCategoryLeaf(draft.categoryKey, vm.catalogue)?.icon,
                slot = financesCategorySlot(draft.categoryKey, vm.catalogue),
            )
            FinancesSelectField(
                label = strings.financesEnvelope,
                value = financesEnvelopeLabel(draft.envelopeId, envelopes, strings),
                onClick = { picker = "envelope" },
            )
            val subscription = draft.nature == "subscription"
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FinancesSelectField(
                    label = strings.financesBeneficiary,
                    value = financesBeneficiaryLabel(draft.beneficiary, strings),
                    onClick = { picker = "beneficiary" },
                    modifier = Modifier.weight(1f),
                )
                FinancesSelectField(
                    label = strings.financesReimbursable,
                    value = financesReimbursableLabel(draft.reimbursable, strings),
                    onClick = { picker = "reimbursable" },
                    modifier = Modifier.weight(1f),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FinancesSelectField(
                    label = strings.financesNature,
                    value = financesNatureLabel(draft.nature, strings),
                    onClick = { picker = "nature" },
                    attributeIcon = FinancesAttributeKind.Nature,
                    modifier = Modifier.weight(1f),
                )
                FinancesSelectField(
                    label = strings.financesRecurring,
                    value = if (subscription) strings.financesYesSubscription else financesRecurringLabel(draft.recurring, strings),
                    onClick = { picker = "recurring" },
                    attributeIcon = FinancesAttributeKind.Recurring,
                    enabled = !subscription,
                    modifier = Modifier.weight(1f),
                )
            }
            if (subscription) {
                Text(
                    strings.financesSubscriptionHint,
                    fontSize = 11.sp,
                    color = LocalPalette.current.mutedForeground,
                )
            }
            FinancesSelectField(
                label = strings.financesCostType,
                value = if (subscription) strings.financesFixedSubscription else financesCostTypeLabel(draft.costType, strings),
                onClick = { picker = "cost_type" },
                attributeIcon = FinancesAttributeKind.CostType,
                enabled = !subscription,
            )
        }
    }
}

private fun FinancesMovementDto.withCoherentSubscription(): FinancesMovementDto =
    if (nature == "subscription" && (recurring != "yes" || costType != "fixed")) {
        copy(recurring = "yes", costType = "fixed")
    } else {
        this
    }

private fun FinancesMovementDto.withCategorySelection(categoryKey: String): FinancesMovementDto {
    val work = categoryKey.startsWith("trabajo.")
    val reimbursable = when {
        work -> reimbursable
        reimbursable == "yes" || reimbursable == "pending" -> "no"
        else -> reimbursable
    }
    return copy(
        categoryKey = categoryKey,
        nature = if (categoryKey == "internal.transfer") "transfer" else nature,
        reimbursable = reimbursable,
    )
}

private fun FinancesMovementDto.withReimbursableSelection(value: String): FinancesMovementDto {
    val work = categoryKey.startsWith("trabajo.")
    return if (work || value == "no") copy(reimbursable = value) else copy(reimbursable = "no")
}

@Composable
internal fun FinancesReportContent(
    api: ApiClient,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    onViewBudgets: () -> Unit = {},
) {
    val palette = LocalPalette.current
    val account = vm.selectedAccount
    val bankAccountId = vm.selectedBankAccount?.id
    val accountCurrency = account?.baseCurrency ?: "EUR"
    val yearStart = remember { LocalDate.now().withDayOfYear(1).toString() }
    val today = remember { LocalDate.now().toString() }
    var filters by remember {
        mutableStateOf(FinancesMovementFilters(from = yearStart, to = today))
    }
    var showFilters by remember { mutableStateOf(false) }
    var report by remember(account?.id, bankAccountId) { mutableStateOf<FinancesReportDto?>(null) }
    var loading by remember(account?.id, bankAccountId) { mutableStateOf(false) }
    var error by remember(account?.id, bankAccountId) { mutableStateOf<String?>(null) }
    var selectedGroupKey by remember(account?.id, bankAccountId) { mutableStateOf<String?>(null) }
    var selectedLeafKey by remember(account?.id, bankAccountId, selectedGroupKey) { mutableStateOf<String?>(null) }
    var detailReport by remember(account?.id, bankAccountId, selectedGroupKey) { mutableStateOf<FinancesReportDto?>(null) }
    var detailLoading by remember(account?.id, bankAccountId, selectedGroupKey) { mutableStateOf(false) }
    var detailError by remember(account?.id, bankAccountId, selectedGroupKey) { mutableStateOf<String?>(null) }
    var leafReport by remember(account?.id, bankAccountId, selectedGroupKey, selectedLeafKey) { mutableStateOf<FinancesReportDto?>(null) }
    var leafLoading by remember(account?.id, bankAccountId, selectedGroupKey, selectedLeafKey) { mutableStateOf(false) }
    var leafError by remember(account?.id, bankAccountId, selectedGroupKey, selectedLeafKey) { mutableStateOf<String?>(null) }
    val envelopes = vm.envelopes.filter { it.accountId == account?.id }
    val selectedGroupLeafKeys: List<String> = vm.catalogue.allLeaves
        .filter { it.groupKey == selectedGroupKey }
        .map { it.key }
    val activeGroupLeaves: Set<String>? = selectedGroupKey?.let {
        if (filters.categories.isEmpty()) {
            null
        } else {
            selectedGroupLeafKeys.filter { key -> key in filters.categories }.toSet().ifEmpty { null }
        }
    }
    val detailCategories: List<String> = selectedGroupKey?.let { groupKey ->
        activeGroupLeaves?.sorted() ?: listOf(groupKey)
    }.orEmpty()
    val selectedLeafInGroup = selectedLeafKey?.takeIf { key ->
        selectedGroupKey != null && key in selectedGroupLeafKeys
    }
    val activeLeafKey: String? = selectedLeafInGroup?.takeIf { key ->
        activeGroupLeaves == null || key in activeGroupLeaves
    }
    val leafCategories: List<String> = activeLeafKey?.let { listOf(it) }.orEmpty()

    LaunchedEffect(selectedLeafKey, activeLeafKey) {
        if (selectedLeafKey != null && activeLeafKey == null) selectedLeafKey = null
    }

    LaunchedEffect(account?.id, bankAccountId, filters) {
        val accountId = account?.id ?: return@LaunchedEffect
        if (!financesFiltersValid(filters)) return@LaunchedEffect
        val from = filters.from.ifBlank { yearStart }
        val to = filters.to.ifBlank { today }
        loading = true
        error = null
        runCatching {
            api.financesReport(
                from = from,
                to = to,
                concept = filters.concept.ifBlank { null },
                accountId = accountId,
                bankAccountId = bankAccountId,
                categories = filters.categories.sorted(),
                nature = filters.nature,
                recurring = filters.recurring,
                costType = filters.costType,
                beneficiary = filters.beneficiary,
                reimbursable = filters.reimbursable,
                envelopeId = if (filters.noEnvelope) "none" else filters.envelopeId,
                year = to.take(4).toIntOrNull(),
                groupBy = "category",
                locale = locale,
            )
        }.onSuccess { report = it }
            .onFailure { error = financesErrorText(it, strings) }
        loading = false
    }

    LaunchedEffect(account?.id, bankAccountId, filters, selectedGroupKey, detailCategories) {
        val accountId = account?.id ?: return@LaunchedEffect
        if (selectedGroupKey == null) return@LaunchedEffect
        if (!financesFiltersValid(filters) || detailCategories.isEmpty()) return@LaunchedEffect
        val from = filters.from.ifBlank { yearStart }
        val to = filters.to.ifBlank { today }
        detailLoading = true
        detailError = null
        runCatching {
            api.financesReport(
                from = from,
                to = to,
                concept = filters.concept.ifBlank { null },
                accountId = accountId,
                bankAccountId = bankAccountId,
                categories = detailCategories,
                nature = filters.nature,
                recurring = filters.recurring,
                costType = filters.costType,
                beneficiary = filters.beneficiary,
                reimbursable = filters.reimbursable,
                envelopeId = if (filters.noEnvelope) "none" else filters.envelopeId,
                year = to.take(4).toIntOrNull(),
                groupBy = "category",
                locale = locale,
            )
        }.onSuccess { detailReport = it }
            .onFailure { detailError = financesErrorText(it, strings) }
        detailLoading = false
    }

    LaunchedEffect(account?.id, bankAccountId, filters, selectedGroupKey, activeLeafKey, leafCategories) {
        val accountId = account?.id ?: return@LaunchedEffect
        if (activeLeafKey == null) return@LaunchedEffect
        if (!financesFiltersValid(filters) || leafCategories.isEmpty()) return@LaunchedEffect
        val from = filters.from.ifBlank { yearStart }
        val to = filters.to.ifBlank { today }
        leafLoading = true
        leafError = null
        runCatching {
            api.financesReport(
                from = from,
                to = to,
                concept = filters.concept.ifBlank { null },
                accountId = accountId,
                bankAccountId = bankAccountId,
                categories = leafCategories,
                nature = filters.nature,
                recurring = filters.recurring,
                costType = filters.costType,
                beneficiary = filters.beneficiary,
                reimbursable = filters.reimbursable,
                envelopeId = if (filters.noEnvelope) "none" else filters.envelopeId,
                year = to.take(4).toIntOrNull(),
                groupBy = "category",
                locale = locale,
            )
        }.onSuccess { leafReport = it }
            .onFailure { leafError = financesErrorText(it, strings) }
        leafLoading = false
    }

    BackHandler(enabled = selectedGroupKey != null) {
        if (selectedLeafKey != null) selectedLeafKey = null else selectedGroupKey = null
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (account == null) {
            FinancesCard {
                Text(strings.financesNoAccounts, fontSize = 13.sp, color = palette.mutedForeground)
            }
            return@Column
        }
        val groupKey = selectedGroupKey
        if (groupKey != null) {
            val groupLabel = vm.catalogue.groups.firstOrNull { it.key == groupKey }?.label ?: groupKey
            val leafKey = activeLeafKey
            if (leafKey != null) {
                val leaf = financesCategoryLeaf(leafKey, vm.catalogue)
                val leafLabel = leaf?.label ?: leafKey
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(
                        onClick = { selectedLeafKey = null },
                        modifier = Modifier.testTag("finances-report-back"),
                    ) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = strings.back,
                            tint = palette.foreground,
                        )
                    }
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(1.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            FinancesCategoryIcon(
                                icon = leaf?.icon ?: "shapes",
                                slot = financesCategorySlot(leafKey, vm.catalogue),
                                size = 24.dp,
                                iconSize = 14.dp,
                            )
                            Text(leafLabel, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                        }
                        Text(groupLabel, fontSize = 11.sp, color = palette.mutedForeground)
                        Text(
                            reportPeriodLabel(filters, yearStart, today, locale, strings),
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                        )
                    }
                    FinancesFiltersButton(filters, strings) { showFilters = true }
                }
                FinancesFilterChipsRow(
                    filterChips(filters, vm.catalogue, envelopes, strings) { filters = it },
                )
                leafError?.let { FinancesErrorBanner(it) }
                val currentLeaf = leafReport
                if (leafLoading && currentLeaf == null) {
                    Box(Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
                        LoadingIndicator()
                    }
                } else if (currentLeaf != null) {
                    val parentTotal = detailReport?.let { parent ->
                        financesCategoryGroup(
                            catalogue = vm.catalogue,
                            groupKey = groupKey,
                            report = parent,
                            allowedLeafKeys = activeGroupLeaves,
                            personalTotal = parent.personalTotalMinor,
                        )?.totalMinor
                    } ?: 0L
                    val currency = currentLeaf.currencies.firstOrNull() ?: accountCurrency
                    LeafDetailBody(
                        leafKey = leafKey,
                        leafLabel = leafLabel,
                        groupLabel = groupLabel,
                        report = currentLeaf,
                        parentTotalMinor = parentTotal,
                        vm = vm,
                        strings = strings,
                        locale = locale,
                        currency = currency,
                    )
                }
                Spacer(Modifier.height(16.dp))
            } else {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(
                        onClick = { selectedGroupKey = null },
                        modifier = Modifier.testTag("finances-report-back"),
                    ) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = strings.back,
                            tint = palette.foreground,
                        )
                    }
                    Column(Modifier.weight(1f)) {
                        Text(groupLabel, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                        Text(
                            reportPeriodLabel(filters, yearStart, today, locale, strings),
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                        )
                    }
                    FinancesFiltersButton(filters, strings) { showFilters = true }
                }
                FinancesFilterChipsRow(
                    filterChips(filters, vm.catalogue, envelopes, strings) { filters = it },
                )
                detailError?.let { FinancesErrorBanner(it) }
                val detail = detailReport
                if (detailLoading && detail == null) {
                    Box(Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
                        LoadingIndicator()
                    }
                } else if (detail != null) {
                    val breakdown = financesCategoryGroup(
                        catalogue = vm.catalogue,
                        groupKey = groupKey,
                        report = detail,
                        allowedLeafKeys = activeGroupLeaves,
                        personalTotal = detail.personalTotalMinor,
                    )
                    val currency = detail.currencies.firstOrNull() ?: accountCurrency
                    CategoryDetailBody(
                        group = breakdown,
                        report = detail,
                        vm = vm,
                        strings = strings,
                        locale = locale,
                        currency = currency,
                        onLeafClick = { selectedLeafKey = it },
                    )
                }
                Spacer(Modifier.height(16.dp))
            }
        } else {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    strings.financesReportTitle,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
                FinancesFiltersButton(filters, strings) { showFilters = true }
            }
            FinancesFilterChipsRow(
                filterChips(filters, vm.catalogue, envelopes, strings) { filters = it },
            )
            error?.let { FinancesErrorBanner(it) }
            FinancesBudgetsSummary(
                account = account,
                api = api,
                vm = vm,
                strings = strings,
                locale = locale,
                onViewBudgets = onViewBudgets,
            )
            val current = report
            if (loading && current == null) {
                Box(Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
                    LoadingIndicator()
                }
            } else if (current != null) {
                val currency = current.currencies.firstOrNull() ?: accountCurrency
                ReportBody(
                    report = current,
                    vm = vm,
                    strings = strings,
                    locale = locale,
                    currency = currency,
                    onCategoryClick = { selectedGroupKey = it },
                )
            }
            Spacer(Modifier.height(16.dp))
        }
    }

    if (showFilters) {
        FinancesMovementFiltersSheet(
            initial = filters,
            catalogue = vm.catalogue,
            envelopes = envelopes,
            strings = strings,
            locale = locale,
            onApply = {
                filters = it
                showFilters = false
            },
            onDismiss = { showFilters = false },
        )
    }
}

private fun reportPeriodLabel(
    filters: FinancesMovementFilters,
    yearStart: String,
    today: String,
    locale: String,
    strings: Strings,
): String = strings.financesPeriod
    .replace("{from}", formatDay(filters.from.ifBlank { yearStart }, locale))
    .replace("{to}", formatDay(filters.to.ifBlank { today }, locale))

private fun formatShare(share: Double, locale: String): String = runCatching {
    val format = java.text.NumberFormat.getPercentInstance(java.util.Locale.forLanguageTag(locale))
    format.maximumFractionDigits = 1
    format.format(share)
}.getOrDefault("${(share * 100).toInt()}%")

/**
 * Thin horizontal bar under a report row that fills to the row's displayed
 * share. Zero shares draw no bar; a negative (net refund) share uses the
 * destructive colour and still fills by magnitude.
 */
@Composable
private fun FinancesShareBar(
    share: Double,
    amountMinor: Long,
    testTag: String,
    modifier: Modifier = Modifier,
) {
    if (share == 0.0 || amountMinor == 0L) return
    val palette = LocalPalette.current
    val fraction = kotlin.math.abs(share).coerceIn(0.0, 1.0).toFloat()
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(4.dp)
            .background(palette.muted, RoundedCornerShape(2.dp)),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth(fraction)
                .height(4.dp)
                .background(
                    if (amountMinor < 0L) palette.destructive else palette.accent,
                    RoundedCornerShape(2.dp),
                )
                .testTag(testTag),
        )
    }
}

@Composable
internal fun CategoryDetailBody(
    group: FinancesCategoryGroupSummary?,
    report: FinancesReportDto,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    currency: String,
    onLeafClick: (String) -> Unit = {},
) {
    val palette = LocalPalette.current
    val masked = LocalPrivacyMasked.current
    FinancesSectionTitle(strings.financesSubcategories)
    FinancesCard {
        if (group == null || group.leaves.isEmpty()) {
            SelectableText(strings.financesNoData, fontSize = 12.sp, color = palette.mutedForeground)
        } else {
            for (leaf in group.leaves) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(role = Role.Button) { onLeafClick(leaf.key) }
                        .semantics {
                            role = Role.Button
                            contentDescription = "${leaf.label}, ${formatShare(leaf.share, locale)}, " +
                                maskedMoney(masked, leaf.amountMinor, currency, locale)
                        }
                        .testTag("finances-report-leaf-${leaf.key}")
                        .padding(vertical = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        val catalogueLeaf = financesCategoryLeaf(leaf.key, vm.catalogue)
                        FinancesCategoryIcon(
                            icon = catalogueLeaf?.icon ?: "shapes",
                            slot = financesCategorySlot(leaf.key, vm.catalogue),
                            size = 24.dp,
                            iconSize = 14.dp,
                        )
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                            Text(leaf.label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                formatShare(leaf.share, locale),
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                            )
                        }
                        FinancesAmount(
                            amountMinor = leaf.amountMinor,
                            currency = currency,
                            locale = locale,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text("›", fontSize = 16.sp, color = palette.mutedForeground)
                    }
                    FinancesShareBar(
                        share = leaf.share,
                        amountMinor = leaf.amountMinor,
                        testTag = "finances-report-leaf-bar-${leaf.key}",
                        modifier = Modifier.padding(start = 32.dp),
                    )
                }
            }
        }
    }
    FinancesSectionTitle(strings.financesReportTitle)
    ReportBody(
        report = report,
        vm = vm,
        strings = strings,
        locale = locale,
        currency = currency,
        onCategoryClick = {},
        showCategoryBreakdown = false,
    )
}

/** One leaf subcategory: its total, share of the parent group and the filtered report. */
@Composable
internal fun LeafDetailBody(
    leafKey: String,
    leafLabel: String,
    groupLabel: String,
    report: FinancesReportDto,
    parentTotalMinor: Long,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    currency: String,
) {
    val palette = LocalPalette.current
    val catalogueLeaf = financesCategoryLeaf(leafKey, vm.catalogue)
    val serverLeaf = report.categoryGroups
        .firstOrNull { group -> group.leaves.any { it.categoryKey == leafKey } }
        ?.leaves
        ?.firstOrNull { it.categoryKey == leafKey }
    val totalMinor = serverLeaf?.amountMinor ?: report.personalTotalMinor
    val movementCount = serverLeaf?.movementCount ?: 0
    val share = if (parentTotalMinor != 0L) totalMinor.toDouble() / parentTotalMinor else 0.0
    FinancesCard {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            FinancesCategoryIcon(
                icon = catalogueLeaf?.icon ?: "shapes",
                slot = financesCategorySlot(leafKey, vm.catalogue),
                size = 28.dp,
                iconSize = 16.dp,
            )
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                SelectableText(leafLabel, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                SelectableText(groupLabel, fontSize = 11.sp, color = palette.mutedForeground)
            }
            SelectableTextContainer {
                FinancesAmount(
                    amountMinor = totalMinor,
                    currency = currency,
                    locale = locale,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.testTag("finances-report-leaf-total"),
                )
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                formatShare(share, locale),
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("finances-report-leaf-share"),
            )
            if (movementCount > 0) {
                Text(
                    strings.financesMovementsCount.replace("{count}", movementCount.toString()),
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                    modifier = Modifier.testTag("finances-report-leaf-count"),
                )
            }
        }
        FinancesShareBar(
            share = share,
            amountMinor = totalMinor,
            testTag = "finances-report-leaf-detail-bar-$leafKey",
        )
    }
    FinancesSectionTitle(strings.financesReportTitle)
    ReportBody(
        report = report,
        vm = vm,
        strings = strings,
        locale = locale,
        currency = currency,
        onCategoryClick = {},
        showCategoryBreakdown = false,
        leafKey = leafKey,
        leafLabel = leafLabel,
    )
}

private fun trendMonthLabel(month: String, locale: String, long: Boolean): String {
    val parsed = runCatching { java.time.YearMonth.parse(month) }.getOrNull() ?: return month
    return runCatching {
        val pattern = if (long) "MMMM yyyy" else "MMM"
        parsed.format(
            java.time.format.DateTimeFormatter.ofPattern(
                pattern,
                java.util.Locale.forLanguageTag(locale),
            ),
        )
    }.getOrDefault(month)
}

private fun monthName(month: String, locale: String): String {
    val parsed = runCatching { java.time.YearMonth.parse(month) }.getOrNull() ?: return month
    return runCatching {
        parsed.format(
            java.time.format.DateTimeFormatter.ofPattern(
                "MMMM",
                java.util.Locale.forLanguageTag(locale),
            ),
        )
    }.getOrDefault(month)
}

/** Compact axis money ("0 €", "1,5 mil €"), masked when privacy is on. */
private fun compactMoney(amountMinor: Long, currency: String, locale: String, masked: Boolean): String {
    if (masked) return "••• ${currencySymbol(currency)}"
    val formatted = runCatching {
        val format = android.icu.text.CompactDecimalFormat.getInstance(
            android.icu.util.ULocale.forLanguageTag(locale),
            android.icu.text.CompactDecimalFormat.CompactStyle.SHORT,
        )
        format.minimumFractionDigits = 0
        format.maximumFractionDigits = 1
        format.format(amountMinor / 100.0)
    }.getOrNull() ?: (amountMinor / 100.0).toString()
    return "$formatted ${currencySymbol(currency)}"
}

/** Shared y-axis column with compact tick labels aligned to horizontal gridlines. */
@Composable
private fun ChartAxisLabels(
    ticks: List<Long>,
    chartHeight: androidx.compose.ui.unit.Dp,
    currency: String,
    locale: String,
    masked: Boolean,
    testTagPrefix: String,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val topTick = ticks.last().coerceAtLeast(1L).toFloat()
    Box(
        modifier = modifier
            .height(chartHeight)
            .widthIn(min = 28.dp),
    ) {
        ticks.forEachIndexed { index, tick ->
            // Values grow upward: zero sits at the bottom, the rounded top tick
            // at the top edge, aligned with the gridlines drawn at the same ends.
            val fraction = tick.toFloat() / topTick
            Text(
                compactMoney(tick, currency, locale, masked),
                fontSize = 8.sp,
                lineHeight = 10.sp,
                maxLines = 1,
                color = palette.mutedForeground,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .offset(y = (chartHeight - 10.dp) * (1f - fraction))
                    .testTag("$testTagPrefix-$index"),
            )
        }
    }
}

/**
 * Monthly evolution of personal spending stacked by catalogue category group.
 * A compact y-axis with subtle gridlines gives the bars a scale; every month
 * column is a button that keeps its readable description (month, total and
 * segments), highlights when selected and drives a detail card with the total
 * and per-group breakdown. The legend wraps without scrolling and the
 * collapsible list exposes the same figures as text.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MonthlyTrendSection(
    report: FinancesReportDto,
    catalogue: FinancesCatalogueDto,
    strings: Strings,
    locale: String,
    currency: String,
    leafKey: String? = null,
    leafLabel: String? = null,
) {
    val palette = LocalPalette.current
    val masked = LocalPrivacyMasked.current
    val trend = remember(report.monthlyCategories) {
        financesMonthlyTrend(report.monthlyCategories)
    }
    var showData by remember(report.monthlyCategories) { mutableStateOf(false) }
    var selectedMonthKey by remember(report.monthlyCategories) { mutableStateOf<String?>(null) }
    // A leaf drill-down filters the report to one subcategory: the monthly
    // trend's legend and detail must name that subcategory, not its parent group.
    val overrideGroupKey = leafKey?.substringBefore('.')
    fun overrides(key: String): Boolean = leafKey != null && key == overrideGroupKey
    fun groupLabel(key: String): String = if (overrides(key)) {
        leafLabel ?: key
    } else {
        catalogue.groups.firstOrNull { it.key == key }?.label ?: key
    }
    fun groupIcon(key: String): String = if (overrides(key)) {
        financesCategoryLeaf(leafKey!!, catalogue)?.icon ?: "shapes"
    } else {
        catalogue.groups.firstOrNull { it.key == key }?.icon ?: "shapes"
    }
    fun groupSlot(key: String): String = if (overrides(key)) {
        financesCategorySlot(leafKey!!, catalogue)
    } else {
        catalogue.groups.firstOrNull { it.key == key }?.colorSlot ?: "slate"
    }
    FinancesSectionTitle(strings.financesMonthlyTrend)
    FinancesCard {
        Text(
            strings.financesMonthlyTrendNote,
            fontSize = 11.sp,
            color = palette.mutedForeground,
        )
        if (trend.empty) {
            Text(
                strings.financesNoData,
                fontSize = 12.sp,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("finances-report-monthly-empty"),
            )
            return@FinancesCard
        }
        val chartHeight = 88.dp
        val axisTicks = remember(trend.maxStackMinor) { financesAxisTicks(trend.maxStackMinor) }
        val topTick = axisTicks.last().coerceAtLeast(1L).toFloat()
        val gridColor = palette.border
        val labelStep = if (trend.months.size > 12) {
            kotlin.math.ceil(trend.months.size / 12.0).toInt()
        } else {
            1
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            ChartAxisLabels(
                ticks = axisTicks,
                chartHeight = chartHeight,
                currency = currency,
                locale = locale,
                masked = masked,
                testTagPrefix = "finances-report-monthly-axis",
                modifier = Modifier.semantics {
                    contentDescription = "${strings.financesChartAmountAxis}: ${compactMoney(axisTicks.last(), currency, locale, masked)}"
                },
            )
            Box(Modifier.weight(1f)) {
                Canvas(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(chartHeight)
                        .testTag("finances-report-monthly-gridlines"),
                ) {
                    for (tick in axisTicks) {
                        val y = size.height - (tick.toFloat() / topTick) * size.height
                        drawLine(
                            color = gridColor,
                            start = Offset(0f, y),
                            end = Offset(size.width, y),
                            strokeWidth = 1.dp.toPx(),
                        )
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    for ((index, month) in trend.months.withIndex()) {
                        val longMonth = trendMonthLabel(month.month, locale, true)
                        val segmentsText = month.segments.joinToString(", ") { segment ->
                            "${groupLabel(segment.key)} ${maskedMoney(masked, segment.amountMinor, currency, locale)}"
                        }
                        val description = buildString {
                            append(longMonth)
                            append(": ")
                            append(maskedMoney(masked, month.totalMinor, currency, locale))
                            if (segmentsText.isNotEmpty()) {
                                append(" — ")
                                append(segmentsText)
                            }
                        }
                        val isSelected = selectedMonthKey == month.month
                        val selectionModifier = if (isSelected) {
                            Modifier
                                .background(palette.accent.copy(alpha = 0.12f), RoundedCornerShape(6.dp))
                                .border(1.dp, palette.accent, RoundedCornerShape(6.dp))
                        } else {
                            Modifier
                        }
                        val stackHeight = if (month.stackTotalMinor <= 0L) {
                            0.dp
                        } else {
                            (chartHeight * (month.stackTotalMinor.toFloat() / trend.maxStackMinor.toFloat()))
                                .coerceAtLeast(2.dp)
                        }
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .then(selectionModifier)
                                .clickable(role = Role.Button) {
                                    selectedMonthKey = if (isSelected) null else month.month
                                }
                                .semantics {
                                    contentDescription = description
                                    selected = isSelected
                                    stateDescription = if (isSelected) strings.financesChartSelected else ""
                                    role = Role.Button
                                }
                                .testTag("finances-report-monthly-month-${month.month}"),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Box(
                                modifier = Modifier.fillMaxWidth().height(chartHeight),
                                contentAlignment = Alignment.BottomCenter,
                            ) {
                                if (stackHeight > 0.dp) {
                                    Column(
                                        modifier = Modifier
                                            .widthIn(max = if (trend.months.size <= 3) 26.dp else 18.dp)
                                            .fillMaxWidth()
                                            .height(stackHeight)
                                            .clip(RoundedCornerShape(topStart = 3.dp, topEnd = 3.dp)),
                                        verticalArrangement = Arrangement.Bottom,
                                    ) {
                                        // Bottom-to-top stack: reversed global order puts the biggest at the base.
                                        for (groupKey in trend.groupOrder.asReversed()) {
                                            val segment = month.segments.firstOrNull { it.key == groupKey }
                                                ?: continue
                                            val segmentHeight = (
                                                stackHeight *
                                                    (segment.amountMinor.toFloat() / month.stackTotalMinor.toFloat())
                                                ).coerceAtLeast(1.dp)
                                            val slot = catalogue.groups
                                                .firstOrNull { it.key == groupKey }
                                                ?.colorSlot
                                                ?: "slate"
                                            Box(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .height(segmentHeight)
                                                    .background(financesSlotColor(slot))
                                                    .testTag(
                                                        "finances-report-monthly-segment-${month.month}-$groupKey",
                                                    ),
                                            )
                                        }
                                    }
                                }
                            }
                            Text(
                                if (index % labelStep == 0) {
                                    trendMonthLabel(month.month, locale, false)
                                } else {
                                    ""
                                },
                                fontSize = 8.sp,
                                maxLines = 1,
                                color = palette.mutedForeground,
                            )
                        }
                    }
                }
            }
        }
        val selectedMonth = selectedMonthKey?.let { key ->
            trend.months.firstOrNull { it.month == key }
        }
        if (selectedMonth != null) {
            val longMonth = trendMonthLabel(selectedMonth.month, locale, true)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.accent.copy(alpha = 0.08f), RoundedCornerShape(12.dp))
                    .border(1.dp, palette.accent.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                    .padding(10.dp)
                    .testTag("finances-report-monthly-detail"),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        longMonth,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f).testTag("finances-report-monthly-detail-title"),
                    )
                    Text(
                        strings.financesChartClearSelection,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.accent,
                        modifier = Modifier
                            .clickable { selectedMonthKey = null }
                            .padding(start = 8.dp, top = 2.dp, bottom = 2.dp)
                            .testTag("finances-report-monthly-detail-close"),
                    )
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        strings.financesTotal,
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                        modifier = Modifier.weight(1f),
                    )
                    FinancesAmount(
                        amountMinor = selectedMonth.totalMinor,
                        currency = currency,
                        locale = locale,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.testTag("finances-report-monthly-detail-total"),
                    )
                }
                for (segment in selectedMonth.segments) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("finances-report-monthly-detail-segment-${segment.key}"),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        FinancesCategoryIcon(
                            icon = groupIcon(segment.key),
                            slot = groupSlot(segment.key),
                            size = 18.dp,
                            iconSize = 10.dp,
                        )
                        Text(
                            groupLabel(segment.key),
                            fontSize = 11.sp,
                            modifier = Modifier.weight(1f),
                        )
                        FinancesAmount(
                            amountMinor = segment.amountMinor,
                            currency = currency,
                            locale = locale,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.testTag(
                                "finances-report-monthly-detail-segment-amount-${segment.key}",
                            ),
                        )
                    }
                }
            }
        }
        FlowRow(
            modifier = Modifier.testTag("finances-report-monthly-legend"),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            for (key in trend.groupOrder) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    FinancesCategoryIcon(
                        icon = groupIcon(key),
                        slot = groupSlot(key),
                        size = 18.dp,
                        iconSize = 10.dp,
                    )
                    Text(groupLabel(key), fontSize = 10.sp)
                }
            }
        }
        Text(
            strings.financesViewMonthlyData,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.accent,
            modifier = Modifier
                .fillMaxWidth()
                .clickable { showData = !showData }
                .padding(vertical = 8.dp)
                .testTag("finances-report-monthly-toggle"),
        )
        if (showData) {
            for (month in trend.months) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("finances-report-monthly-row-${month.month}"),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            trendMonthLabel(month.month, locale, true),
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.weight(1f),
                        )
                        FinancesAmount(
                            amountMinor = month.totalMinor,
                            currency = currency,
                            locale = locale,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    for (segment in month.segments) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                groupLabel(segment.key),
                                fontSize = 10.sp,
                                color = palette.mutedForeground,
                                modifier = Modifier.weight(1f),
                            )
                            FinancesAmount(
                                amountMinor = segment.amountMinor,
                                currency = currency,
                                locale = locale,
                                fontSize = 10.sp,
                                color = palette.mutedForeground,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun ReportBody(
    report: FinancesReportDto,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    currency: String,
    onCategoryClick: (String) -> Unit = {},
    showCategoryBreakdown: Boolean = true,
    leafKey: String? = null,
    leafLabel: String? = null,
) {
    val palette = LocalPalette.current
    FinancesCard {
        Text(strings.financesPersonalSpending, fontSize = 12.sp, color = palette.mutedForeground)
        FinancesAmount(
            amountMinor = report.personalTotalMinor,
            currency = currency,
            locale = locale,
            fontSize = 28.sp,
            fontWeight = FontWeight.Bold,
        )
        Text(strings.financesPersonalSpendingNote, fontSize = 11.sp, color = palette.mutedForeground)
        if (report.income.totalMinor != 0L) {
            ReportAmountLine(strings.financesIncome, report.income.totalMinor, currency, locale, strings)
        }
        if (report.internal.totalMinor != 0L) {
            ReportAmountLine(strings.financesInternal, report.internal.totalMinor, currency, locale, strings)
        }
        if (report.banca.totalMinor != 0L) {
            ReportAmountLine(strings.financesBanca, report.banca.totalMinor, currency, locale, strings)
        }
        if (report.work.totalMinor != 0L) {
            ReportAmountLine(strings.financesWork, report.work.totalMinor, currency, locale, strings)
        }
    }

    MonthlyTrendSection(
        report = report,
        catalogue = vm.catalogue,
        strings = strings,
        locale = locale,
        currency = currency,
        leafKey = leafKey,
        leafLabel = leafLabel,
    )

    FinancesSectionTitle(strings.financesByEnvelope)
    FinancesCard {
        Text(
            strings.financesEnvelopeHint,
            fontSize = 11.sp,
            color = palette.mutedForeground,
            modifier = Modifier.testTag("finances-report-envelope-hint"),
        )
        if (report.envelopes.isEmpty()) {
            Text(strings.financesNoData, fontSize = 12.sp, color = palette.mutedForeground)
        }
        for (entry in report.envelopes) {
            ReportEntryLine(
                label = entry.label ?: if (entry.key == null) strings.financesNoEnvelope else (entry.key ?: "—"),
                amountMinor = entry.amountMinor,
                currency = currency,
                locale = locale,
                strings = strings,
            )
        }
    }

    if (showCategoryBreakdown) {
        FinancesSectionTitle(strings.financesByCategory)
        FinancesCard {
            val groups = financesCategoryGroups(vm.catalogue, report)
            if (groups.isEmpty()) {
                Text(strings.financesNoData, fontSize = 12.sp, color = palette.mutedForeground)
            }
            for ((index, group) in groups.withIndex()) {
                if (index > 0) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .height(1.dp)
                            .background(palette.border),
                    )
                }
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(role = Role.Button) { onCategoryClick(group.key) }
                        .testTag("finances-report-category-${group.key}")
                        .padding(vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        val catalogueGroup = financesCatalogueGroupFor(group.key, vm.catalogue)
                        FinancesCategoryIcon(
                            icon = catalogueGroup?.icon ?: "shapes",
                            slot = catalogueGroup?.colorSlot ?: "slate",
                            size = 28.dp,
                            iconSize = 16.dp,
                        )
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                            Text(group.label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                formatShare(group.share, locale),
                                fontSize = 11.sp,
                                color = palette.mutedForeground,
                            )
                        }
                        FinancesAmount(
                            amountMinor = group.totalMinor,
                            currency = currency,
                            locale = locale,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text("›", fontSize = 16.sp, color = palette.mutedForeground)
                    }
                    FinancesShareBar(
                        share = group.share,
                        amountMinor = group.totalMinor,
                        testTag = "finances-report-category-bar-${group.key}",
                        modifier = Modifier.padding(start = 36.dp),
                    )
                }
            }
        }
    }

    FinancesSectionTitle(strings.financesByBeneficiary)
    FinancesCard {
        if (report.beneficiaries.isEmpty()) {
            Text(strings.financesNoData, fontSize = 12.sp, color = palette.mutedForeground)
        }
        for (entry in report.beneficiaries) {
            val label = entry.key?.let { financesBeneficiaryLabel(it, strings) }
                ?: entry.label
                ?: "—"
            ReportEntryLine(
                label = label,
                amountMinor = entry.amountMinor,
                currency = currency,
                locale = locale,
                strings = strings,
            )
        }
    }

    ReportAttributeSection(
        kind = "cost-type",
        title = strings.financesByCostType,
        rows = report.byCostType,
        personalTotal = report.personalTotalMinor,
        currency = currency,
        locale = locale,
        strings = strings,
        label = { financesCostTypeLabel(it, strings) },
    )
    ReportAttributeSection(
        kind = "nature",
        title = strings.financesByNature,
        rows = report.byNature,
        personalTotal = report.personalTotalMinor,
        currency = currency,
        locale = locale,
        strings = strings,
        label = { financesNatureLabel(it, strings) },
    )
    ReportAttributeSection(
        kind = "recurring",
        title = strings.financesByRecurring,
        rows = report.byRecurring,
        personalTotal = report.personalTotalMinor,
        currency = currency,
        locale = locale,
        strings = strings,
        label = { financesRecurringLabel(it, strings) },
    )
    ReportAttributeSection(
        kind = "reimbursable",
        title = strings.financesByReimbursable,
        rows = report.byReimbursable,
        personalTotal = report.personalTotalMinor,
        currency = currency,
        locale = locale,
        strings = strings,
        label = { financesReimbursableLabel(it, strings) },
    )

    FinancesSectionTitle(strings.financesYearlyCost.replace("{year}", report.yearly.year.toString()))
    FinancesCard {
        val yearly = report.yearly.envelopes.filter {
            it.totalMinor != 0L || report.yearly.envelopes.size <= 6
        }
        if (yearly.isEmpty()) {
            Text(strings.financesNoData, fontSize = 12.sp, color = palette.mutedForeground)
        }
        for (envelope in yearly) {
            key(envelope.key ?: "none") {
                YearlyEnvelopeRow(
                    envelope = envelope,
                    year = report.yearly.year,
                    strings = strings,
                    locale = locale,
                    currency = currency,
                )
            }
        }
    }

    if (report.work.totalMinor != 0L || report.work.byCategory.isNotEmpty()) {
        FinancesSectionTitle("${strings.financesWork} · ${strings.financesWorkNote}")

        FinancesCard {
            ReportAmountLine(strings.financesTotal, report.work.totalMinor, currency, locale, strings)
            for (entry in report.work.byCategory) {
                ReportEntryLine(
                    label = entry.label ?: entry.categoryKey,
                    amountMinor = entry.amountMinor,
                    currency = currency,
                    locale = locale,
                    strings = strings,
                )
            }
            FinancesSectionTitle(strings.financesWorkReimbursable)
            fun reimbursableAmount(code: String): Long =
                report.work.byReimbursable.firstOrNull { it.reimbursable == code }?.amountMinor ?: 0L
            ReportAmountLine(
                strings.financesReimbAdvance,
                reimbursableAmount("yes"),
                currency,
                locale,
                strings,
            )
            ReportAmountLine(
                strings.financesReimbPending,
                reimbursableAmount("pending"),
                currency,
                locale,
                strings,
            )
            ReportAmountLine(
                strings.financesReimbReal,
                reimbursableAmount("no"),
                currency,
                locale,
                strings,
            )
        }
    }

    if (report.banca.byCategory.isNotEmpty() || report.banca.totalMinor != 0L) {
        FinancesSectionTitle(strings.financesBanca)
        FinancesCard {
            ReportAmountLine(strings.financesTotal, report.banca.totalMinor, currency, locale, strings)
            for (entry in report.banca.byCategory) {
                ReportEntryLine(
                    label = entry.label ?: entry.categoryKey,
                    amountMinor = entry.amountMinor,
                    currency = currency,
                    locale = locale,
                    strings = strings,
                )
            }
        }
    }

    if (report.internal.byCategory.isNotEmpty() || report.internal.totalMinor != 0L) {
        FinancesSectionTitle(strings.financesInternal)
        FinancesCard {
            ReportAmountLine(strings.financesTotal, report.internal.totalMinor, currency, locale, strings)
            for (entry in report.internal.byCategory) {
                ReportEntryLine(
                    label = entry.label ?: entry.categoryKey,
                    amountMinor = entry.amountMinor,
                    currency = currency,
                    locale = locale,
                    strings = strings,
                )
            }
        }
    }
}

/**
 * One envelope's twelve monthly bars with a compact 0..max scale. Every bar is
 * a button: tapping shows the month and amount under the chart, tapping it
 * again clears the selection and tapping another switches.
 */
@Composable
private fun YearlyEnvelopeRow(
    envelope: FinancesReportEnvelopeYearlyDto,
    year: Int,
    strings: Strings,
    locale: String,
    currency: String,
) {
    val palette = LocalPalette.current
    val masked = LocalPrivacyMasked.current
    val key = envelope.key ?: "none"
    var selectedIndex by remember(envelope.key, year) { mutableStateOf<Int?>(null) }
    val months = List(12) { index -> envelope.months.getOrNull(index)?.amountMinor ?: 0L }
    val monthKeys = List(12) { index ->
        envelope.months.getOrNull(index)?.month?.takeIf { it.isNotBlank() }
            ?: "$year-${(index + 1).toString().padStart(2, '0')}"
    }
    val max = (months.maxOrNull() ?: 0L).coerceAtLeast(1L)
    val axisTicks = remember(max) { financesAxisTicks(max) }
    val topTick = axisTicks.last().coerceAtLeast(1L).toFloat()
    val chartHeight = 44.dp
    val gridColor = palette.border
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                if (envelope.key == null) strings.financesNoEnvelope else envelope.label ?: envelope.key ?: "—",
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            FinancesAmount(
                amountMinor = envelope.totalMinor,
                currency = currency,
                locale = locale,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            ChartAxisLabels(
                ticks = axisTicks,
                chartHeight = chartHeight,
                currency = currency,
                locale = locale,
                masked = masked,
                testTagPrefix = "finances-report-yearly-axis-$key",
                modifier = Modifier.semantics {
                    contentDescription = "${strings.financesChartAmountAxis}: ${compactMoney(axisTicks.last(), currency, locale, masked)}"
                },
            )
            Box(Modifier.weight(1f)) {
                Canvas(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(chartHeight)
                        .testTag("finances-report-yearly-gridlines-$key"),
                ) {
                    for (tick in axisTicks) {
                        val y = size.height - (tick.toFloat() / topTick) * size.height
                        drawLine(
                            color = gridColor,
                            start = Offset(0f, y),
                            end = Offset(size.width, y),
                            strokeWidth = 1.dp.toPx(),
                        )
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth().height(chartHeight),
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    for ((index, amount) in months.withIndex()) {
                        val isSelected = selectedIndex == index
                        val monthLabel = monthName(monthKeys[index], locale)
                        val amountText = maskedMoney(masked, amount, currency, locale)
                        val description = "$monthLabel: $amountText"
                        val barHeight = if (amount <= 0L) {
                            2.dp
                        } else {
                            (4f + (amount.toFloat() / max.toFloat()) * 40f).dp
                        }
                        val selectionModifier = if (isSelected) {
                            Modifier
                                .background(palette.accent.copy(alpha = 0.14f), RoundedCornerShape(4.dp))
                                .border(1.dp, palette.accent, RoundedCornerShape(4.dp))
                        } else {
                            Modifier
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(chartHeight)
                                .then(selectionModifier)
                                .clickable(role = Role.Button) {
                                    selectedIndex = if (isSelected) null else index
                                }
                                .semantics {
                                    contentDescription = description
                                    selected = isSelected
                                    stateDescription = if (isSelected) strings.financesChartSelected else ""
                                    role = Role.Button
                                }
                                .testTag("finances-report-yearly-month-$key-$index"),
                            contentAlignment = Alignment.BottomCenter,
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 1.dp)
                                    .height(barHeight)
                                    .background(
                                        if (amount > 0L) palette.accent else palette.muted,
                                        RoundedCornerShape(2.dp),
                                    ),
                            )
                        }
                    }
                }
            }
        }
        val selected = selectedIndex?.takeIf { it in months.indices }
        if (selected != null) {
            val amount = months[selected]
            Text(
                "${monthName(monthKeys[selected], locale)} · ${maskedMoney(masked, amount, currency, locale)}",
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.testTag("finances-report-yearly-selected-$key"),
            )
        } else {
            Text(
                strings.financesChartTapHint,
                fontSize = 10.sp,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("finances-report-yearly-hint-$key"),
            )
        }
    }
}

@Composable
private fun ReportAttributeSection(
    kind: String,
    title: String,
    rows: List<FinancesReportAttributeTotalDto>,
    personalTotal: Long,
    currency: String,
    locale: String,
    strings: Strings,
    label: (String) -> String,
) {
    val palette = LocalPalette.current
    val ordered = rows.sortedWith(
        compareByDescending<FinancesReportAttributeTotalDto> { kotlin.math.abs(it.amountMinor) }
            .thenBy { label(it.key) },
    )
    FinancesSectionTitle(title)
    FinancesCard {
        if (ordered.isEmpty()) {
            Text(strings.financesNoData, fontSize = 12.sp, color = palette.mutedForeground)
        }
        for (entry in ordered) {
            val share = if (personalTotal != 0L) entry.amountMinor.toDouble() / personalTotal else 0.0
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 4.dp)
                    .testTag("finances-report-attribute-row-$kind-${entry.key}"),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                        Text(label(entry.key), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            formatShare(share, locale),
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                        )
                    }
                    FinancesAmount(
                        amountMinor = entry.amountMinor,
                        currency = currency,
                        locale = locale,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                FinancesShareBar(
                    share = share,
                    amountMinor = entry.amountMinor,
                    testTag = "finances-report-attribute-bar-$kind-${entry.key}",
                )
            }
        }
    }
}

@Composable
private fun ReportAmountLine(
    label: String,
    amountMinor: Long,
    currency: String,
    locale: String,
    strings: Strings,
) {
    val palette = LocalPalette.current
    Row(verticalAlignment = Alignment.CenterVertically) {
        SelectableText(label, fontSize = 12.sp, color = palette.mutedForeground, modifier = Modifier.weight(1f))
        SelectableTextContainer {
            FinancesAmount(
                amountMinor = amountMinor,
                currency = currency,
                locale = locale,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

@Composable
private fun ReportEntryLine(
    label: String,
    amountMinor: Long,
    currency: String,
    locale: String,
    strings: Strings,
) {
    val palette = LocalPalette.current
    Row(verticalAlignment = Alignment.CenterVertically) {
        SelectableText(label, fontSize = 13.sp, modifier = Modifier.weight(1f))
        SelectableTextContainer {
            FinancesAmount(
                amountMinor = amountMinor,
                currency = currency,
                locale = locale,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = if (amountMinor < 0) palette.destructive else palette.foreground,
            )
        }
    }
}
