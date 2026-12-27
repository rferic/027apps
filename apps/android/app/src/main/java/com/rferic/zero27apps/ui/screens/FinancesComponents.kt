package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DateRangePicker
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDateRangePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.text.KeyboardOptions
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesEnvelopeDto
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.SelectableText
import com.rferic.zero27apps.ui.components.ghostDockAction
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.privacy.Amount
import com.rferic.zero27apps.ui.theme.LocalPalette

/** Money in a Finances screen; honours the app's privacy eye. */
@Composable
internal fun FinancesAmount(
    amountMinor: Long,
    currency: String,
    locale: String,
    fontSize: TextUnit = 13.sp,
    fontWeight: FontWeight? = null,
    color: Color = Color.Unspecified,
    modifier: Modifier = Modifier,
) {
    Amount(
        amountMinor = amountMinor,
        currency = currency,
        locale = locale,
        style = TextStyle(fontSize = fontSize, fontWeight = fontWeight),
        color = color,
        modifier = modifier,
    )
}

@Composable
internal fun FinancesCard(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val palette = LocalPalette.current
    val base = modifier
        .fillMaxWidth()
        .background(palette.surface, RoundedCornerShape(16.dp))
        .border(1.dp, palette.border, RoundedCornerShape(16.dp))
    Column(
        modifier = (if (onClick != null) base.clickable(onClick = onClick) else base).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        content = content,
    )
}

@Composable
internal fun FinancesSectionTitle(text: String) {
    val palette = LocalPalette.current
    Text(
        text.uppercase(),
        fontSize = 11.sp,
        letterSpacing = 1.sp,
        fontWeight = FontWeight.SemiBold,
        color = palette.mutedForeground,
    )
}

@Composable
internal fun FinancesPill(
    text: String,
    background: androidx.compose.ui.graphics.Color,
    foreground: androidx.compose.ui.graphics.Color,
) {
    Text(
        text,
        fontSize = 10.sp,
        fontWeight = FontWeight.SemiBold,
        color = foreground,
        modifier = Modifier
            .background(background, RoundedCornerShape(999.dp))
            .padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

@Composable
internal fun FinancesErrorBanner(text: String, modifier: Modifier = Modifier) {
    val palette = LocalPalette.current
    Text(
        text,
        color = palette.destructive,
        fontSize = 12.sp,
        modifier = modifier
            .fillMaxWidth()
            .background(palette.destructive.copy(alpha = 0.10f), RoundedCornerShape(12.dp))
            .border(1.dp, palette.destructive.copy(alpha = 0.5f), RoundedCornerShape(12.dp))
            .padding(12.dp),
    )
}

@Composable
internal fun FinancesNoticeBanner(
    text: String,
    warning: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val tone = if (warning) palette.warning else palette.accent
    Text(
        text,
        color = tone,
        fontSize = 12.sp,
        modifier = modifier
            .fillMaxWidth()
            .background(tone.copy(alpha = 0.10f), RoundedCornerShape(12.dp))
            .border(1.dp, tone.copy(alpha = 0.45f), RoundedCornerShape(12.dp))
            .padding(12.dp),
    )
}

@Composable
internal fun FinancesSelectField(
    label: String,
    value: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: String? = null,
    slot: String? = null,
    attributeIcon: FinancesAttributeKind? = null,
    enabled: Boolean = true,
    valueColor: Color? = null,
    testTag: String? = null,
) {
    val palette = LocalPalette.current
    val tone = if (enabled) palette.foreground else palette.mutedForeground
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            if (attributeIcon != null) {
                FinancesAttributeIcon(
                    kind = attributeIcon,
                    tint = palette.mutedForeground,
                    size = 12.dp,
                )
            }
            Text(label, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.mutedForeground)
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(palette.muted, RoundedCornerShape(10.dp))
                .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                .clickable(enabled = enabled, onClick = onClick)
                .then(if (testTag != null) Modifier.testTag(testTag) else Modifier)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (icon != null) {
                FinancesCategoryIcon(icon = icon, slot = slot, size = 24.dp, iconSize = 14.dp)
            } else if (attributeIcon != null) {
                FinancesAttributeIcon(
                    kind = attributeIcon,
                    tint = if (enabled) palette.accent else palette.mutedForeground,
                    size = 16.dp,
                )
            }
            Text(
                value,
                fontSize = 13.sp,
                fontWeight = if (enabled) FontWeight.Normal else FontWeight.SemiBold,
                color = valueColor ?: tone,
                modifier = Modifier.weight(1f),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (enabled) {
                Text("▾", fontSize = 13.sp, color = palette.mutedForeground)
            } else {
                Text("✓", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.mutedForeground)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun FinancesClassificationSummary(
    row: FinancesReviewRow,
    catalogue: FinancesCatalogueDto,
    envelopes: List<FinancesEnvelopeDto>,
    strings: Strings,
    testTagPrefix: String,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val leaf = financesCategoryLeaf(row.categoryKey, catalogue)
    val group = financesCatalogueGroupFor(row.categoryKey, catalogue)
    FlowRow(
        modifier = modifier.fillMaxWidth().testTag("$testTagPrefix-summary"),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        val categoryColor = if (leaf != null && group != null) financesSlotColor(group.colorSlot) else palette.warning
        Row(
            modifier = Modifier
                .testTag("$testTagPrefix-category")
                .semantics(mergeDescendants = true) {}
                .background(categoryColor.copy(alpha = 0.14f), RoundedCornerShape(999.dp))
                .border(1.dp, categoryColor.copy(alpha = 0.38f), RoundedCornerShape(999.dp))
                .padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (leaf != null && group != null) {
                FinancesCategoryIcon(
                    icon = leaf.icon,
                    slot = group.colorSlot,
                    size = 20.dp,
                    iconSize = 12.dp,
                    modifier = Modifier.testTag("$testTagPrefix-category-icon"),
                )
            } else {
                FinancesAttributeIcon(
                    kind = FinancesAttributeKind.Warning,
                    tint = palette.warning,
                    size = 13.dp,
                    modifier = Modifier.testTag("$testTagPrefix-category-warning"),
                )
            }
            Text(
                if (leaf != null) leaf.label else strings.financesNoCategory,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = categoryColor,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        FinancesSummaryChip(
            kind = FinancesAttributeKind.Nature,
            label = strings.financesNature,
            value = financesNatureLabel(row.nature, strings),
            testTag = "$testTagPrefix-attr-nature",
        )
        FinancesSummaryChip(
            kind = FinancesAttributeKind.Recurring,
            label = strings.financesRecurring,
            value = financesRecurringDisplayLabel(row, strings),
            testTag = "$testTagPrefix-attr-recurring",
        )
        FinancesSummaryChip(
            kind = FinancesAttributeKind.CostType,
            label = strings.financesCostType,
            value = financesCostTypeDisplayLabel(row, strings),
            testTag = "$testTagPrefix-attr-cost-type",
        )
        FinancesSummaryChip(
            kind = FinancesAttributeKind.Beneficiary,
            label = strings.financesBeneficiary,
            value = financesBeneficiaryLabel(row.beneficiary, strings),
            testTag = "$testTagPrefix-attr-beneficiary",
        )
        FinancesSummaryChip(
            kind = FinancesAttributeKind.Reimbursable,
            label = strings.financesReimbursable,
            value = financesReimbursableLabel(row.reimbursable, strings),
            testTag = "$testTagPrefix-attr-reimbursable",
        )
        FinancesSummaryChip(
            kind = FinancesAttributeKind.Envelope,
            label = strings.financesEnvelope,
            value = financesEnvelopeLabel(row.envelopeId, envelopes, strings),
            testTag = "$testTagPrefix-attr-envelope",
        )
    }
}

@Composable
private fun FinancesSummaryChip(
    kind: FinancesAttributeKind,
    label: String,
    value: String,
    testTag: String,
) {
    val palette = LocalPalette.current
    Row(
        modifier = Modifier
            .testTag(testTag)
            .semantics(mergeDescendants = true) {}
            .background(palette.muted, RoundedCornerShape(999.dp))
            .border(1.dp, palette.border, RoundedCornerShape(999.dp))
            .padding(horizontal = 7.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        FinancesAttributeIcon(kind = kind, tint = palette.mutedForeground, size = 12.dp)
        Text("$label:", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.mutedForeground)
        Text(value, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.foreground)
    }
}

@Composable
internal fun FinancesChoiceChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    Text(
        label,
        fontSize = 12.sp,
        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
        color = if (selected) palette.accentForeground else palette.foreground,
        modifier = Modifier
            .background(
                if (selected) palette.accent else palette.muted,
                RoundedCornerShape(999.dp),
            )
            .border(1.dp, if (selected) palette.accent else palette.border, RoundedCornerShape(999.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 7.dp),
    )
}

@Composable
internal fun FinancesRemovableChip(label: String, onRemove: () -> Unit) {
    val palette = LocalPalette.current
    Row(
        modifier = Modifier
            .background(palette.accent.copy(alpha = 0.12f), RoundedCornerShape(999.dp))
            .border(1.dp, palette.accent.copy(alpha = 0.4f), RoundedCornerShape(999.dp))
            .clickable(onClick = onRemove)
            .padding(start = 10.dp, end = 8.dp, top = 5.dp, bottom = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(label, fontSize = 11.sp, color = palette.accent, maxLines = 1)
        Text("×", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = palette.accent)
    }
}

@Composable
internal fun FinancesPickerSheet(
    title: String,
    subtitle: String? = null,
    options: List<Pair<String, String>>,
    selectedKey: String?,
    onSelect: (String) -> Unit,
    onDismiss: () -> Unit,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    val palette = LocalPalette.current
    AppSheet(onDismissRequest = onDismiss, title = title, subtitle = subtitle) {
        options.forEach { (key, label) ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("finances-picker-$key")
                    .clickable { onSelect(key) }
                    .padding(vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    label,
                    fontSize = 14.sp,
                    fontWeight = if (key == selectedKey) FontWeight.SemiBold else FontWeight.Normal,
                    color = if (key == selectedKey) palette.accent else palette.foreground,
                    modifier = Modifier.weight(1f),
                )
                if (key == selectedKey) {
                    Text("✓", color = palette.accent, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
        if (actionLabel != null && onAction != null) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onAction() }
                    .padding(vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    actionLabel,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.accent,
                )
            }
        }
    }
}

@Composable
internal fun FinancesCategorySheet(
    catalogue: FinancesCatalogueDto,
    selectedKey: String?,
    strings: Strings,
    onSelect: (String) -> Unit,
    onDismiss: () -> Unit,
    unchangedLabel: String? = null,
) {
    val palette = LocalPalette.current
    var query by remember { mutableStateOf("") }
    val visibleGroups = financesFilterCatalogue(catalogue, query)
    AppSheet(onDismissRequest = onDismiss, title = strings.financesCategory) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = { Text(strings.financesCategorySearch, fontSize = 13.sp) },
            singleLine = true,
            trailingIcon = {
                if (query.isNotEmpty()) {
                    TextButton(
                        onClick = { query = "" },
                        modifier = Modifier.testTag("finances-category-search-clear"),
                    ) { Text("×", fontSize = 16.sp, fontWeight = FontWeight.Bold) }
                }
            },
            modifier = Modifier.fillMaxWidth().testTag("finances-category-search"),
        )
        if (unchangedLabel != null) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("finances-category-unchanged")
                    .clickable { onSelect("") }
                    .padding(vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    unchangedLabel,
                    fontSize = 14.sp,
                    fontWeight = if (selectedKey.isNullOrBlank()) FontWeight.SemiBold else FontWeight.Normal,
                    color = if (selectedKey.isNullOrBlank()) palette.accent else palette.foreground,
                    modifier = Modifier.weight(1f),
                )
                if (selectedKey.isNullOrBlank()) {
                    Text("✓", color = palette.accent, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
        if (visibleGroups.isEmpty()) {
            Text(
                strings.financesCategorySearchEmpty,
                fontSize = 13.sp,
                color = palette.mutedForeground,
                modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp).testTag("finances-category-empty"),
            )
        }
        for ((group, groupLeaves) in visibleGroups) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("finances-category-group-${group.key}")
                    .padding(top = 8.dp, bottom = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                FinancesCategoryIcon(icon = group.icon, slot = group.colorSlot, size = 22.dp, iconSize = 12.dp)
                Text(
                    group.label.uppercase(),
                    fontSize = 10.sp,
                    letterSpacing = 0.8.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.mutedForeground,
                    modifier = Modifier.weight(1f),
                )
            }
            for (leaf in groupLeaves) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("finances-category-${leaf.key}")
                        .clickable { onSelect(leaf.key) }
                        .padding(vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FinancesCategoryIcon(icon = leaf.icon, slot = group.colorSlot, size = 24.dp, iconSize = 14.dp)
                    Text(
                        leaf.label,
                        fontSize = 13.sp,
                        fontWeight = if (leaf.key == selectedKey) FontWeight.SemiBold else FontWeight.Normal,
                        color = if (leaf.key == selectedKey) palette.accent else palette.foreground,
                        modifier = Modifier.weight(1f),
                    )
                    if (leaf.key == selectedKey) {
                        Text("✓", color = palette.accent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
internal fun FinancesMovementFiltersSheet(
    initial: FinancesMovementFilters,
    catalogue: FinancesCatalogueDto,
    envelopes: List<FinancesEnvelopeDto>,
    strings: Strings,
    onApply: (FinancesMovementFilters) -> Unit,
    onDismiss: () -> Unit,
    locale: String = "es",
) {
    val palette = LocalPalette.current
    var draft by remember { mutableStateOf(initial) }
    var invalidDate by remember { mutableStateOf(false) }
    var showDatePicker by remember { mutableStateOf(false) }
    fun clearFilters() {
        // Clearing is an immediate action: apply the empty filters right away
        // so the host closes the sheet and the list/report visibly resets
        // instead of waiting for a second tap on Apply.
        val cleared = FinancesMovementFilters()
        draft = cleared
        invalidDate = false
        onApply(cleared)
    }
    fun applyFilters() {
        if (!financesFiltersValid(draft)) {
            invalidDate = true
        } else {
            onApply(draft)
        }
    }
    AppSheet(
        onDismissRequest = onDismiss,
        title = strings.financesFilters,
        footer = {
            ActionDockRow(
                actions = listOf(
                    ghostDockAction(
                        label = strings.financesClearFilters,
                        onClick = ::clearFilters,
                    ),
                    primaryDockAction(
                        label = strings.financesApply,
                        onClick = ::applyFilters,
                    ),
                ),
            )
        },
    ) {
        OutlinedTextField(
            value = draft.concept,
            onValueChange = { draft = draft.copy(concept = it); invalidDate = false },
            label = { Text(strings.financesSearchConcept, fontSize = 11.sp) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag("finances-concept-filter"),
        )
        OutlinedButton(
            onClick = { showDatePicker = true },
            modifier = Modifier.fillMaxWidth().testTag("finances-date-range-trigger"),
        ) {
            Icon(
                Icons.Filled.DateRange,
                contentDescription = null,
                tint = palette.mutedForeground,
                modifier = Modifier.width(18.dp).height(18.dp),
            )
            Spacer(Modifier.width(8.dp))
            Text(
                financesDateRangeText(draft.from, draft.to, locale, strings),
                fontSize = 13.sp,
            )
        }
        if (showDatePicker) {
            FinancesDateRangeDialog(
                initialFrom = draft.from,
                initialTo = draft.to,
                strings = strings,
                onApply = { from, to ->
                    draft = draft.copy(from = from, to = to)
                    invalidDate = false
                    showDatePicker = false
                },
                onDismiss = { showDatePicker = false },
            )
        }
        if (invalidDate) {
            Text(strings.financesInvalidDate, color = palette.destructive, fontSize = 12.sp)
        }
        OutlinedButton(
            onClick = {
                val (from, to) = financesLastTwelveMonthsRange()
                draft = draft.copy(from = from, to = to)
                invalidDate = false
            },
            modifier = Modifier.testTag("finances-filters-last-12-months"),
        ) {
            Text(strings.financesLast12Months, fontSize = 12.sp)
        }

        FinancesSectionTitle(strings.financesCategories)
        val leaves = catalogue.allLeaves
        for (group in catalogue.groups) {
            val groupLeaves = leaves.filter { it.groupKey == group.key }
            if (groupLeaves.isEmpty()) continue
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                FinancesCategoryIcon(icon = group.icon, slot = group.colorSlot, size = 20.dp, iconSize = 12.dp)
                Text(
                    group.label,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.mutedForeground,
                    modifier = Modifier.weight(1f),
                )
            }
            Column(verticalArrangement = Arrangement.spacedBy(0.dp)) {
                for (leaf in groupLeaves) {
                    val checked = leaf.key in draft.categories
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { draft = draft.toggleCategory(leaf.key) }
                            .padding(vertical = 1.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Checkbox(checked = checked, onCheckedChange = { draft = draft.toggleCategory(leaf.key) })
                        FinancesCategoryIcon(icon = leaf.icon, slot = group.colorSlot, size = 20.dp, iconSize = 12.dp)
                        Spacer(Modifier.width(6.dp))
                        Text(leaf.label, fontSize = 13.sp)
                    }
                }
            }
        }

        FinancesAttributeFilter(
            label = strings.financesNature,
            options = listOf(
                "one_off" to financesNatureLabel("one_off", strings),
                "subscription" to financesNatureLabel("subscription", strings),
                "refund" to financesNatureLabel("refund", strings),
                "fee" to financesNatureLabel("fee", strings),
                "transfer" to financesNatureLabel("transfer", strings),
            ),
            selected = draft.nature,
            anyLabel = strings.financesAny,
            onSelect = { draft = draft.copy(nature = it) },
        )
        FinancesAttributeFilter(
            label = strings.financesRecurring,
            options = listOf("yes" to strings.financesYes, "no" to strings.financesNo),
            selected = draft.recurring,
            anyLabel = strings.financesAny,
            onSelect = { draft = draft.copy(recurring = it) },
        )
        FinancesAttributeFilter(
            label = strings.financesCostType,
            options = listOf("fixed" to strings.financesFixed, "variable" to strings.financesVariable),
            selected = draft.costType,
            anyLabel = strings.financesAny,
            onSelect = { draft = draft.copy(costType = it) },
        )
        FinancesAttributeFilter(
            label = strings.financesBeneficiary,
            options = listOf(
                "me" to financesBeneficiaryLabel("me", strings),
                "partner" to financesBeneficiaryLabel("partner", strings),
                "children" to financesBeneficiaryLabel("children", strings),
                "household" to financesBeneficiaryLabel("household", strings),
                "others" to financesBeneficiaryLabel("others", strings),
            ),
            selected = draft.beneficiary,
            anyLabel = strings.financesAny,
            onSelect = { draft = draft.copy(beneficiary = it) },
        )
        FinancesAttributeFilter(
            label = strings.financesReimbursable,
            options = listOf(
                "yes" to financesReimbursableLabel("yes", strings),
                "pending" to financesReimbursableLabel("pending", strings),
                "no" to financesReimbursableLabel("no", strings),
            ),
            selected = draft.reimbursable,
            anyLabel = strings.financesAny,
            onSelect = { draft = draft.copy(reimbursable = it) },
        )
        FinancesAttributeFilter(
            label = strings.financesEnvelope,
            options = listOf("none" to strings.financesNoEnvelope) +
                envelopes.map { it.id to it.name },
            selected = when {
                draft.noEnvelope -> "none"
                else -> draft.envelopeId
            },
            anyLabel = strings.financesAny,
            onSelect = { value ->
                draft = when (value) {
                    null -> draft.copy(envelopeId = null, noEnvelope = false)
                    "none" -> draft.copy(envelopeId = null, noEnvelope = true)
                    else -> draft.copy(envelopeId = value, noEnvelope = false)
                }
            },
        )

    }
}

internal fun financesDateRangeText(
    from: String,
    to: String,
    locale: String,
    strings: Strings,
): String {
    if (from.isBlank() && to.isBlank()) return strings.financesSelectDateRange
    val left = if (from.isBlank()) "…" else formatDay(from, locale)
    val right = if (to.isBlank()) "…" else formatDay(to, locale)
    return "$left – $right"
}

private fun dateMillis(iso: String): Long? =
    iso.takeIf { it.isNotBlank() }?.let { value ->
        runCatching {
            LocalDate.parse(value)
                .atStartOfDay(ZoneOffset.UTC)
                .toInstant()
                .toEpochMilli()
        }.getOrNull()
    }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FinancesDateRangeDialog(
    initialFrom: String,
    initialTo: String,
    strings: Strings,
    onApply: (String, String) -> Unit,
    onDismiss: () -> Unit,
) {
    val state = rememberDateRangePickerState(
        initialSelectedStartDateMillis = dateMillis(initialFrom),
        initialSelectedEndDateMillis = dateMillis(initialTo),
    )
    fun isoFromMillis(ms: Long?): String =
        ms?.let { Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString() }.orEmpty()
    DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            DialogConfirmButton(
                label = strings.financesApply,
                onClick = {
                    val from = isoFromMillis(state.selectedStartDateMillis)
                    val end = isoFromMillis(state.selectedEndDateMillis)
                    val to = if (from.isNotEmpty() && end.isEmpty()) from else end
                    onApply(from, to)
                },
            )
        },
        dismissButton = {
            DialogDismissButton(strings.cancel, onClick = onDismiss)
        },
    ) {
        DateRangePicker(
            state = state,
            showModeToggle = false,
            modifier = Modifier.testTag("finances-date-range-dialog"),
        )
    }
}

@Composable
private fun FinancesAttributeFilter(
    label: String,
    options: List<Pair<String, String>>,
    selected: String?,
    anyLabel: String,
    onSelect: (String?) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        FinancesSectionTitle(label)
        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            FinancesChoiceChip(anyLabel, selected == null) { onSelect(null) }
            for ((key, text) in options) {
                FinancesChoiceChip(text, selected == key) { onSelect(key) }
            }
        }
    }
}

@Composable
internal fun FinancesInfoRow(
    label: String,
    value: String,
    icon: String? = null,
    slot: String? = null,
) {
    val palette = LocalPalette.current
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        SelectableText(
            label,
            fontSize = 12.sp,
            color = palette.mutedForeground,
            modifier = Modifier.width(120.dp),
        )
        Row(
            modifier = Modifier.weight(1f),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (icon != null) {
                FinancesCategoryIcon(icon = icon, slot = slot, size = 22.dp, iconSize = 13.dp)
            }
            SelectableText(value, fontSize = 12.sp, modifier = Modifier.weight(1f))
        }
    }
}
