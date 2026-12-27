package com.rferic.zero27apps.ui.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.AiUsageConnectorTotalDto
import com.rferic.zero27apps.data.AiUsageModuleTotalDto
import com.rferic.zero27apps.data.AiUsageQuery
import com.rferic.zero27apps.data.AiUsageReportDto
import com.rferic.zero27apps.data.AiUsageRowDto
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.ui.components.LoadingState
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.privacy.LocalPrivacyMasked
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch

/**
 * The read-only Uso block: monthly totals by connector and by module, then the
 * paginated call list with simple connector/module/outcome filters. Only
 * ledger metadata is rendered; no key and no statement content exists here.
 */
@Composable
internal fun AiUsageTab(api: ApiClient, locale: String) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    val masked = LocalPrivacyMasked.current

    var report by remember { mutableStateOf<AiUsageReportDto?>(null) }
    var loading by remember { mutableStateOf(true) }
    var loadingMore by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var moduleKey by remember { mutableStateOf<String?>(null) }
    var connectorId by remember { mutableStateOf<String?>(null) }
    var outcome by remember { mutableStateOf<String?>(null) }
    var filtersOpen by remember { mutableStateOf(false) }
    var pendingModule by remember { mutableStateOf<String?>(null) }
    var pendingConnector by remember { mutableStateOf<String?>(null) }
    var pendingOutcome by remember { mutableStateOf<String?>(null) }

    suspend fun load(reset: Boolean) {
        if (reset) {
            loading = true
            error = null
        } else {
            loadingMore = true
        }
        val offset = if (reset) 0 else report?.let { AiUsage.nextOffset(it) } ?: 0
        runCatching {
            api.adminAiUsage(
                AiUsageQuery(
                    moduleKey = moduleKey,
                    connectorId = connectorId,
                    outcome = outcome,
                    limit = 50,
                    offset = offset,
                ),
            )
        }.onSuccess { page ->
            report = if (reset || report == null) {
                page
            } else {
                AiUsage.append(report!!, page)
            }
        }.onFailure { failure ->
            error = adminMessage(failure, strings)
        }
        loading = false
        loadingMore = false
    }

    LaunchedEffect(Unit) { load(true) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        SelectableText(strings.aiUsageNote, fontSize = 11.sp, color = palette.mutedForeground)

        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            SelectableText(
                strings.aiUsageFilters,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            TextButton(
                onClick = {
                    pendingModule = moduleKey
                    pendingConnector = connectorId
                    pendingOutcome = outcome
                    filtersOpen = !filtersOpen
                },
            ) { Text(if (filtersOpen) strings.close else strings.aiUsageFilters) }
        }

        if (filtersOpen) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.surface, RoundedCornerShape(14.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                SelectableText(strings.aiUsageModule, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                AiFilterChips(
                    allLabel = strings.aiUsageAllModules,
                    options = AiUsage.moduleOptions(report, pendingModule),
                    selected = pendingModule,
                    label = { key -> AiFormat.moduleLabel(key, strings.financesTitle) },
                    onSelect = { pendingModule = it },
                )
                SelectableText(strings.aiUsageConnector, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                AiFilterChips(
                    allLabel = strings.aiUsageAllConnectors,
                    options = report?.connectors.orEmpty().map { it.id },
                    selected = pendingConnector,
                    label = { id ->
                        report?.connectors?.firstOrNull { it.id == id }?.name ?: id
                    },
                    onSelect = { pendingConnector = it },
                )
                SelectableText(strings.aiUsageOutcome, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                AiFilterChips(
                    allLabel = strings.aiUsageAllOutcomes,
                    options = AiUsage.outcomes,
                    selected = pendingOutcome,
                    label = { it },
                    onSelect = { pendingOutcome = it },
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextButton(
                        onClick = {
                            moduleKey = pendingModule
                            connectorId = pendingConnector
                            outcome = pendingOutcome
                            filtersOpen = false
                            scope.launch { load(true) }
                        },
                    ) { Text(strings.aiUsageApplyFilters) }
                    TextButton(
                        onClick = {
                            pendingModule = null
                            pendingConnector = null
                            pendingOutcome = null
                            moduleKey = null
                            connectorId = null
                            outcome = null
                            filtersOpen = false
                            scope.launch { load(true) }
                        },
                    ) { Text(strings.aiUsageClear) }
                }
            }
        }

        if (error != null && report == null) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                SelectableText(error!!, color = palette.destructive, fontSize = 12.sp)
                TextButton(onClick = { scope.launch { load(true) } }) { Text(strings.tryAgain) }
            }
        } else if (loading && report == null) {
            LoadingState(loading = true, empty = strings.aiUsageNoCallsMatch)
        } else {
            val current = report
            if (current != null) {
                error?.let { SelectableText(it, color = palette.destructive, fontSize = 12.sp) }

                SelectableText(
                    strings.aiUsageThisMonthByConnector,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                if (current.monthly.byConnector.isEmpty()) {
                    SelectableText(strings.aiUsageNoCallsThisMonth, fontSize = 12.sp, color = palette.mutedForeground)
                } else {
                    for (row in current.monthly.byConnector) {
                        ConnectorTotalCard(row = row, locale = locale, masked = masked)
                    }
                }

                SelectableText(
                    strings.aiUsageThisMonthByModule,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                if (current.monthly.byModule.isEmpty()) {
                    SelectableText(strings.aiUsageNoCallsThisMonth, fontSize = 12.sp, color = palette.mutedForeground)
                } else {
                    for (row in current.monthly.byModule) {
                        ModuleTotalCard(row = row, locale = locale, masked = masked)
                    }
                }

                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                    SelectableText(
                        strings.aiUsageCalls,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f),
                    )
                    SelectableText(
                        strings.aiUsageShowing
                            .replace("{shown}", current.rows.size.toString())
                            .replace("{total}", current.total.toString()),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }

                if (current.rows.isEmpty()) {
                    SelectableText(
                        strings.aiUsageNoCallsMatch,
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(palette.surface, RoundedCornerShape(14.dp))
                            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                            .padding(14.dp),
                    )
                } else {
                    for (row in current.rows) {
                        UsageRowCard(row = row, locale = locale, masked = masked)
                    }
                }

                if (AiUsage.canLoadMore(current)) {
                    TextButton(
                        enabled = !loadingMore,
                        onClick = { scope.launch { load(false) } },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(if (loadingMore) strings.aiUsageLoadingMore else strings.aiUsageLoadMore)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AiFilterChips(
    allLabel: String,
    options: List<String>,
    selected: String?,
    label: (String) -> String,
    onSelect: (String?) -> Unit,
) {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        AdminChip(allLabel, selected = selected == null) { onSelect(null) }
        for (option in options) {
            AdminChip(label(option), selected = selected == option) { onSelect(option) }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ConnectorTotalCard(row: AiUsageConnectorTotalDto, locale: String, masked: Boolean) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(14.dp))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AiProviderLogo(provider = row.connectorProvider, size = 20.dp)
            Spacer(Modifier.width(8.dp))
            Column(Modifier.weight(1f)) {
                SelectableText(row.connectorName, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                SelectableText(
                    AiProviders.label(row.connectorProvider),
                    fontSize = 10.sp,
                    color = palette.mutedForeground,
                )
            }
            SelectableText("${strings.aiUsageCalls} ${row.calls}", fontSize = 11.sp, color = palette.mutedForeground)
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            UsageMoney(label = strings.aiUsageReserved, micros = row.estimatedMicros, currency = row.billingCurrency, locale = locale, masked = masked)
            UsageMoney(label = strings.aiUsageRealCost, micros = row.costMicros, currency = row.billingCurrency, locale = locale, masked = masked)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ModuleTotalCard(row: AiUsageModuleTotalDto, locale: String, masked: Boolean) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(14.dp))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SelectableText(
                AiFormat.moduleLabel(row.moduleKey, strings.financesTitle),
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            SelectableText("${strings.aiUsageCalls} ${row.calls}", fontSize = 11.sp, color = palette.mutedForeground)
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            UsageMoney(label = strings.aiUsageReserved, micros = row.estimatedMicros, currency = "EUR", locale = locale, masked = masked)
            UsageMoney(label = strings.aiUsageRealCost, micros = row.costMicros, currency = "EUR", locale = locale, masked = masked)
        }
    }
}

@Composable
private fun UsageMoney(label: String, micros: Long, currency: String, locale: String, masked: Boolean) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val text = AiFormat.formatMicrosMasked(masked, micros, currency, locale)
    SelectableText(
        "$label $text",
        fontSize = 11.sp,
        color = palette.foreground,
        modifier = if (masked) Modifier.semantics { contentDescription = strings.amountHidden } else Modifier,
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun UsageRowCard(row: AiUsageRowDto, locale: String, masked: Boolean) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val whenText = AiFormat.formatDateTime(row.createdAt, locale) ?: row.createdAt

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(14.dp))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SelectableText(
                AiFormat.moduleLabel(row.moduleKey, strings.financesTitle),
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            AiBadge(row.outcome, AiUsage.outcomeTone(row.outcome))
        }
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                AiProviderLogo(provider = row.connectorProvider, size = 16.dp)
                Spacer(Modifier.width(4.dp))
                SelectableText(
                    "${row.connectorName} · ${AiProviders.label(row.connectorProvider)}",
                    fontSize = 11.sp,
                    color = palette.mutedForeground,
                )
            }
        }
        SelectableText(row.model, fontSize = 11.sp, fontFamily = FontFamily.Monospace, color = palette.foreground)
        SelectableText(
            "${row.operation} · $whenText",
            fontSize = 11.sp,
            color = palette.mutedForeground,
        )
        SelectableText(AiUsage.tokenSummary(row, strings, locale), fontSize = 11.sp, color = palette.mutedForeground)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            UsageMoney(label = strings.aiUsageReserved, micros = row.estimatedMicros, currency = row.billingCurrency, locale = locale, masked = masked)
            UsageMoney(label = strings.aiUsageRealCost, micros = row.costMicros, currency = row.billingCurrency, locale = locale, masked = masked)
        }
    }
}
