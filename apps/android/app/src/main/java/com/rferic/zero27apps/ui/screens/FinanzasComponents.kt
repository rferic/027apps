package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.text.KeyboardOptions
import com.rferic.zero27apps.data.FinanzasCatalogueDto
import com.rferic.zero27apps.data.FinanzasEnvelopeDto
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.privacy.Amount
import com.rferic.zero27apps.ui.theme.LocalPalette

/** Money in a Finanzas screen; honours the app's privacy eye. */
@Composable
internal fun FinanzasAmount(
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
internal fun FinanzasCard(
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
internal fun FinanzasSectionTitle(text: String) {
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
internal fun FinanzasPill(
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
internal fun FinanzasErrorBanner(text: String, modifier: Modifier = Modifier) {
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
internal fun FinanzasNoticeBanner(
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
internal fun FinanzasSelectField(
    label: String,
    value: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.mutedForeground)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(palette.muted, RoundedCornerShape(10.dp))
                .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                .clickable(onClick = onClick)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                value,
                fontSize = 13.sp,
                modifier = Modifier.weight(1f),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text("▾", fontSize = 13.sp, color = palette.mutedForeground)
        }
    }
}

@Composable
internal fun FinanzasChoiceChip(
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
internal fun FinanzasRemovableChip(label: String, onRemove: () -> Unit) {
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
internal fun FinanzasPickerSheet(
    title: String,
    subtitle: String? = null,
    options: List<Pair<String, String>>,
    selectedKey: String?,
    onSelect: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val palette = LocalPalette.current
    AppSheet(onDismissRequest = onDismiss, title = title, subtitle = subtitle) {
        options.forEach { (key, label) ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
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
    }
}

@Composable
internal fun FinanzasCategorySheet(
    catalogue: FinanzasCatalogueDto,
    selectedKey: String?,
    strings: Strings,
    onSelect: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val palette = LocalPalette.current
    AppSheet(onDismissRequest = onDismiss, title = strings.finanzasCategory) {
        val leaves = catalogue.allLeaves
        for (group in catalogue.groups) {
            val groupLeaves = leaves.filter { it.groupKey == group.key }
            if (groupLeaves.isEmpty()) continue
            Text(
                group.label.uppercase(),
                fontSize = 10.sp,
                letterSpacing = 0.8.sp,
                fontWeight = FontWeight.Bold,
                color = palette.mutedForeground,
                modifier = Modifier.padding(top = 8.dp, bottom = 2.dp),
            )
            for (leaf in groupLeaves) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onSelect(leaf.key) }
                        .padding(vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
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
internal fun FinanzasMovementFiltersSheet(
    initial: FinanzasMovementFilters,
    catalogue: FinanzasCatalogueDto,
    envelopes: List<FinanzasEnvelopeDto>,
    strings: Strings,
    onApply: (FinanzasMovementFilters) -> Unit,
    onDismiss: () -> Unit,
) {
    val palette = LocalPalette.current
    var draft by remember { mutableStateOf(initial) }
    var invalidDate by remember { mutableStateOf(false) }
    AppSheet(onDismissRequest = onDismiss, title = strings.finanzasFilters) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = draft.from,
                onValueChange = { draft = draft.copy(from = it.trim()); invalidDate = false },
                label = { Text(strings.finanzasFromDate, fontSize = 11.sp) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
                modifier = Modifier.weight(1f),
            )
            OutlinedTextField(
                value = draft.to,
                onValueChange = { draft = draft.copy(to = it.trim()); invalidDate = false },
                label = { Text(strings.finanzasToDate, fontSize = 11.sp) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
                modifier = Modifier.weight(1f),
            )
        }
        if (invalidDate) {
            Text(strings.finanzasInvalidDate, color = palette.destructive, fontSize = 12.sp)
        }

        FinanzasSectionTitle(strings.finanzasCategories)
        val leaves = catalogue.allLeaves
        for (group in catalogue.groups) {
            val groupLeaves = leaves.filter { it.groupKey == group.key }
            if (groupLeaves.isEmpty()) continue
            Text(
                group.label,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.mutedForeground,
                modifier = Modifier.padding(top = 4.dp),
            )
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                for (leaf in groupLeaves) {
                    val checked = leaf.key in draft.categories
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { draft = draft.toggleCategory(leaf.key) }
                            .padding(vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Checkbox(checked = checked, onCheckedChange = { draft = draft.toggleCategory(leaf.key) })
                        Text(leaf.label, fontSize = 13.sp)
                    }
                }
            }
        }

        FinanzasAttributeFilter(
            label = strings.finanzasNature,
            options = listOf(
                "one_off" to finanzasNatureLabel("one_off", strings),
                "subscription" to finanzasNatureLabel("subscription", strings),
                "refund" to finanzasNatureLabel("refund", strings),
                "fee" to finanzasNatureLabel("fee", strings),
                "transfer" to finanzasNatureLabel("transfer", strings),
            ),
            selected = draft.nature,
            anyLabel = strings.finanzasAny,
            onSelect = { draft = draft.copy(nature = it) },
        )
        FinanzasAttributeFilter(
            label = strings.finanzasRecurring,
            options = listOf("yes" to strings.finanzasYes, "no" to strings.finanzasNo),
            selected = draft.recurring,
            anyLabel = strings.finanzasAny,
            onSelect = { draft = draft.copy(recurring = it) },
        )
        FinanzasAttributeFilter(
            label = strings.finanzasCostType,
            options = listOf("fixed" to strings.finanzasFixed, "variable" to strings.finanzasVariable),
            selected = draft.costType,
            anyLabel = strings.finanzasAny,
            onSelect = { draft = draft.copy(costType = it) },
        )
        FinanzasAttributeFilter(
            label = strings.finanzasBeneficiary,
            options = listOf(
                "me" to finanzasBeneficiaryLabel("me", strings),
                "partner" to finanzasBeneficiaryLabel("partner", strings),
                "children" to finanzasBeneficiaryLabel("children", strings),
                "household" to finanzasBeneficiaryLabel("household", strings),
                "others" to finanzasBeneficiaryLabel("others", strings),
            ),
            selected = draft.beneficiary,
            anyLabel = strings.finanzasAny,
            onSelect = { draft = draft.copy(beneficiary = it) },
        )
        FinanzasAttributeFilter(
            label = strings.finanzasReimbursable,
            options = listOf(
                "yes" to finanzasReimbursableLabel("yes", strings),
                "pending" to finanzasReimbursableLabel("pending", strings),
                "no" to finanzasReimbursableLabel("no", strings),
            ),
            selected = draft.reimbursable,
            anyLabel = strings.finanzasAny,
            onSelect = { draft = draft.copy(reimbursable = it) },
        )
        if (envelopes.isNotEmpty()) {
            FinanzasAttributeFilter(
                label = strings.finanzasEnvelope,
                options = envelopes.map { it.id to it.name },
                selected = draft.envelopeId,
                anyLabel = strings.finanzasAny,
                onSelect = { draft = draft.copy(envelopeId = it) },
            )
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            OutlinedButton(
                onClick = { draft = FinanzasMovementFilters() },
                modifier = Modifier.weight(1f),
            ) { Text(strings.finanzasClearFilters) }
            Button(
                onClick = {
                    if (!finanzasFiltersValid(draft)) {
                        invalidDate = true
                    } else {
                        onApply(draft)
                    }
                },
                modifier = Modifier.weight(1f),
            ) { Text(strings.finanzasApply) }
        }
        Spacer(Modifier.height(8.dp))
    }
}

@Composable
private fun FinanzasAttributeFilter(
    label: String,
    options: List<Pair<String, String>>,
    selected: String?,
    anyLabel: String,
    onSelect: (String?) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        FinanzasSectionTitle(label)
        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            FinanzasChoiceChip(anyLabel, selected == null) { onSelect(null) }
            for ((key, text) in options) {
                FinanzasChoiceChip(text, selected == key) { onSelect(key) }
            }
        }
    }
}

@Composable
internal fun FinanzasInfoRow(label: String, value: String) {
    val palette = LocalPalette.current
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            label,
            fontSize = 12.sp,
            color = palette.mutedForeground,
            modifier = Modifier.width(120.dp),
        )
        Text(value, fontSize = 12.sp, modifier = Modifier.weight(1f))
    }
}
