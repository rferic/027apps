package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesRecurringResponse
import com.rferic.zero27apps.data.FinancesRecurringSeriesDto
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch

/**
 * "Gastos recurrentes" tab on Android: deterministic recurring expenses and
 * upcoming charges detected from confirmed movements (or marked recurring)
 * with estimated monthly/annual cost, last/average amount, estimated next
 * date and confirm/silence/restore for owners and editors. Viewers read only.
 */
@Composable
internal fun FinancesRecurringContent(
    api: ApiClient,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    val account = vm.selectedAccount
    val bankAccountId = vm.selectedBankAccount?.id
    var includeMuted by remember(account?.id, bankAccountId) { mutableStateOf(false) }
    var refreshToken by remember(account?.id) { mutableStateOf(0) }
    var data by remember(account?.id, bankAccountId) { mutableStateOf<FinancesRecurringResponse?>(null) }
    var loading by remember(account?.id, bankAccountId) { mutableStateOf(false) }
    var error by remember(account?.id, bankAccountId) { mutableStateOf<String?>(null) }
    var notice by remember(account?.id, bankAccountId) { mutableStateOf<String?>(null) }
    var busy by remember(account?.id, bankAccountId) { mutableStateOf(false) }

    LaunchedEffect(account?.id, bankAccountId, includeMuted, refreshToken) {
        val accountId = account?.id ?: return@LaunchedEffect
        loading = true
        error = null
        runCatching { api.financesRecurring(accountId, includeMuted, bankAccountId) }
            .onSuccess {
                data = it
                error = null
            }
            .onFailure { error = strings.financesRecurringLoadError }
        loading = false
    }

    val canEdit = account != null && account.effectiveRole != "viewer"
    val currency = data?.currency ?: account?.baseCurrency ?: "EUR"
    val series = data?.series ?: emptyList()

    fun updateStatus(entry: FinancesRecurringSeriesDto, action: String) {
        val accountId = account?.id ?: return
        if (busy) return
        scope.launch {
            busy = true
            error = null
            notice = null
            runCatching {
                if (action == "restore") {
                    api.financesClearRecurringStatus(accountId, entry.seriesKey)
                } else {
                    api.financesSetRecurringStatus(accountId, entry.seriesKey, action)
                }
            }.onSuccess {
                notice = when (action) {
                    "confirmed" -> strings.financesRecurringConfirmedNotice
                    "muted" -> strings.financesRecurringSilencedNotice
                    else -> strings.financesRecurringRestoredNotice
                }
                refreshToken += 1
            }.onFailure { error = strings.financesRecurringUpdateError }
            busy = false
        }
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
        Column {
            Text(
                strings.financesRecurringTitle,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
            )
            Text(
                strings.financesRecurringNote,
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Checkbox(
                checked = includeMuted,
                onCheckedChange = {
                    notice = null
                    includeMuted = it
                },
                modifier = Modifier.testTag("finances-recurring-include-muted"),
            )
            Text(strings.financesRecurringShowMuted, fontSize = 12.sp)
        }
        if (!canEdit) {
            Text(
                strings.financesRecurringViewerNote,
                fontSize = 11.sp,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("finances-recurring-viewer-note"),
            )
        }
        notice?.let { FinancesNoticeBanner(it) }
        error?.let { FinancesErrorBanner(it) }
        if (loading && data == null) {
            Box(Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
                LoadingIndicator()
            }
        } else if (data == null && error != null) {
            // The load error banner above already explains the empty state.
        } else {
            FinancesCard(Modifier.testTag("finances-recurring-summary")) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            strings.financesRecurringMonthly,
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                        )
                        FinancesAmount(
                            data?.monthlyTotalMinor ?: 0L,
                            currency,
                            locale,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.testTag("finances-recurring-monthly-total"),
                        )
                    }
                    Column(Modifier.weight(1f)) {
                        Text(
                            strings.financesRecurringAnnual,
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                        )
                        FinancesAmount(
                            data?.annualTotalMinor ?: 0L,
                            currency,
                            locale,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.testTag("finances-recurring-annual-total"),
                        )
                    }
                }
                Text(
                    strings.financesRecurringTotalNote,
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
            if (series.isEmpty() && !loading) {
                Text(
                    strings.financesRecurringEmpty,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.testTag("finances-recurring-empty"),
                )
                Text(
                    strings.financesRecurringEmptyHint,
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
            } else {
                for (entry in series) {
                    FinancesRecurringRow(
                        series = entry,
                        vm = vm,
                        strings = strings,
                        locale = locale,
                        currency = currency,
                        canEdit = canEdit,
                        busy = busy,
                        onConfirm = { updateStatus(entry, "confirmed") },
                        onMute = { updateStatus(entry, "muted") },
                        onRestore = { updateStatus(entry, "restore") },
                    )
                }
            }
        }
    }
}

@Composable
private fun FinancesRecurringRow(
    series: FinancesRecurringSeriesDto,
    vm: FinancesViewModel,
    strings: Strings,
    locale: String,
    currency: String,
    canEdit: Boolean,
    busy: Boolean,
    onConfirm: () -> Unit,
    onMute: () -> Unit,
    onRestore: () -> Unit,
) {
    val palette = LocalPalette.current
    val group = financesCatalogueGroupFor(series.categoryKey, vm.catalogue)
    val categoryLabel = financesRecurringCategoryLabel(series, vm.catalogue, strings)
    val status = financesRecurringStatusLabel(series.status, strings)
    val tone = when (series.status) {
        "confirmed" -> palette.success
        else -> palette.mutedForeground
    }
    val priceLabel = financesRecurringPriceTrendLabel(series, strings)
    val estimated = financesRecurringIsEstimated(series)
    FinancesCard(Modifier.testTag("finances-recurring-row-${series.seriesKey}")) {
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
                series.label,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            FinancesPill(status, tone.copy(alpha = 0.14f), tone)
        }
        Text(
            "$categoryLabel · ${financesRecurringFrequencyLabel(series.frequency, strings)} · " +
                financesRecurringOccurrencesText(series.occurrenceCount, strings),
            fontSize = 11.sp,
            color = palette.mutedForeground,
        )
        if (series.source == "marked" || estimated || priceLabel != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (series.source == "marked") {
                    FinancesPill(
                        financesRecurringSourceLabel(series.source, strings),
                        palette.muted,
                        palette.mutedForeground,
                    )
                }
                if (estimated) {
                    FinancesPill(
                        strings.financesRecurringEstimated,
                        palette.warning.copy(alpha = 0.14f),
                        palette.warning,
                    )
                }
                if (priceLabel != null) {
                    FinancesPill(
                        priceLabel,
                        palette.warning.copy(alpha = 0.14f),
                        palette.warning,
                    )
                }
            }
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f)) {
                Text(strings.financesRecurringAverage, fontSize = 10.sp, color = palette.mutedForeground)
                FinancesAmount(series.averageAmountMinor, currency, locale, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
            Column(Modifier.weight(1f)) {
                Text(strings.financesRecurringLast, fontSize = 10.sp, color = palette.mutedForeground)
                FinancesAmount(series.lastAmountMinor, currency, locale, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f)) {
                Text(strings.financesRecurringMonthly, fontSize = 10.sp, color = palette.mutedForeground)
                FinancesAmount(series.monthlyCostMinor, currency, locale, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
            Column(Modifier.weight(1f)) {
                Text(strings.financesRecurringAnnual, fontSize = 10.sp, color = palette.mutedForeground)
                FinancesAmount(series.annualCostMinor, currency, locale, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        Column {
            Text(strings.financesRecurringNext, fontSize = 10.sp, color = palette.mutedForeground)
            Text(
                financesRecurringDateText(series.nextEstimatedOn, locale),
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.testTag("finances-recurring-next-${series.seriesKey}"),
            )
        }
        if (canEdit) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (series.status == "muted") {
                    TextButton(
                        onClick = onRestore,
                        enabled = !busy,
                        modifier = Modifier.testTag("finances-recurring-restore-${series.seriesKey}"),
                    ) { Text(strings.financesRecurringRestore, fontSize = 12.sp) }
                } else {
                    if (series.status != "confirmed") {
                        TextButton(
                            onClick = onConfirm,
                            enabled = !busy,
                            modifier = Modifier.testTag("finances-recurring-confirm-${series.seriesKey}"),
                        ) { Text(strings.financesRecurringConfirm, fontSize = 12.sp) }
                    }
                    TextButton(
                        onClick = onMute,
                        enabled = !busy,
                        modifier = Modifier.testTag("finances-recurring-mute-${series.seriesKey}"),
                    ) {
                        Text(
                            strings.financesRecurringSilence,
                            fontSize = 12.sp,
                            color = palette.destructive,
                        )
                    }
                }
            }
        }
    }
}
