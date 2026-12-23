package com.rferic.zero27apps.ui.dates

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.screens.DateCategoryOption
import com.rferic.zero27apps.ui.screens.DateCatalogueOptions
import com.rferic.zero27apps.ui.screens.calendarDateFromPickerMillis
import com.rferic.zero27apps.ui.screens.calendarDateToPickerMillis
import com.rferic.zero27apps.ui.screens.clockTimeText
import com.rferic.zero27apps.ui.screens.formatCalendarDate
import com.rferic.zero27apps.ui.screens.parseClockTime
import com.rferic.zero27apps.ui.screens.searchDateCategories
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.time.LocalDate

/**
 * The event form's type field: shows the selected category chip and opens the
 * searchable picker. Keeps the whole row tappable with a 56dp minimum height.
 */
@Composable
internal fun DatesTypeField(
    label: String,
    selectedLabel: String,
    color: String?,
    icon: String?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    testTag: String? = null,
) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(12.dp)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .then(if (testTag != null) Modifier.testTag(testTag) else Modifier)
            .background(palette.surface, shape)
            .border(1.dp, palette.border, shape)
            .clickable(onClick = onClick)
            .heightIn(min = 56.dp)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(label, fontSize = 11.sp, color = palette.mutedForeground)
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            DateCategoryChip(
                label = selectedLabel,
                color = color,
                icon = icon,
                modifier = Modifier.weight(1f, fill = false),
            )
            Icon(
                Icons.Filled.ArrowDropDown,
                contentDescription = null,
                tint = palette.mutedForeground,
            )
        }
    }
}

/**
 * Searchable type picker sheet: a search box filters the catalogue by category
 * and group label (accents and case ignored), showing each matching group and
 * its categories with colour and icon. Tapping a category selects it and closes.
 */
@Composable
internal fun DatesCategoryPickerSheet(
    catalogue: DateCatalogueOptions,
    selectedKind: String,
    onSelect: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    var query by remember { mutableStateOf("") }
    val results = remember(query, catalogue.categories, catalogue.groups) {
        searchDateCategories(query, catalogue.categories, catalogue.groups)
    }
    AppSheet(
        onDismissRequest = onDismiss,
        title = strings.datesSelectType,
    ) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = { Text(strings.datesTypeSearchHint) },
            leadingIcon = {
                Icon(
                    Icons.Filled.Search,
                    contentDescription = null,
                    tint = palette.mutedForeground,
                )
            },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("dates-type-search"),
        )
        if (results.isEmpty()) {
            Text(
                strings.datesTypeNoResults,
                fontSize = 13.sp,
                color = palette.mutedForeground,
            )
        }
        results.forEach { entry ->
            DateCategoryChip(
                label = entry.group.label,
                color = entry.group.color,
                icon = entry.group.icon,
                group = true,
            )
            entry.categories.forEach { category ->
                val selected = category.key == selectedKind
                DateCategoryPickerRow(
                    category = category,
                    selected = selected,
                    onSelect = { onSelect(category.key) },
                )
            }
        }
    }
}

@Composable
private fun DateCategoryPickerRow(
    category: DateCategoryOption,
    selected: Boolean,
    onSelect: () -> Unit,
) {
    val palette = LocalPalette.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .background(
                if (selected) palette.accent.copy(alpha = 0.10f) else Color.Transparent,
                RoundedCornerShape(12.dp),
            )
            .clickable(onClick = onSelect)
            .testTag("dates-type-${category.key}")
            .padding(horizontal = 6.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        DateCategoryChip(
            label = category.label,
            color = category.color,
            icon = category.icon,
            modifier = Modifier.weight(1f, fill = false),
        )
        if (selected) {
            Icon(
                Icons.Filled.Check,
                contentDescription = null,
                tint = palette.accent,
            )
        }
    }
}

/** Read-only date field showing the localized day and opening a Material date picker. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun DatesDateField(
    value: String,
    label: String,
    locale: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    optional: Boolean = false,
    testTag: String? = null,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    var picking by remember { mutableStateOf(false) }
    val shown = if (value.isBlank()) "" else formatCalendarDate(value, locale)
    Box(
        modifier = modifier
            .fillMaxWidth()
            .then(if (testTag != null) Modifier.testTag(testTag) else Modifier),
    ) {
        OutlinedTextField(
            value = shown,
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            trailingIcon = {
                IconButton(onClick = { picking = true }) {
                    Icon(
                        Icons.Filled.DateRange,
                        contentDescription = label,
                        tint = palette.mutedForeground,
                    )
                }
            },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        // The body opens the calendar too; the strip stops before the trailing
        // icon so that button keeps its own tap.
        Box(
            Modifier
                .matchParentSize()
                .padding(end = 52.dp)
                .clickable { picking = true },
        )
    }
    if (picking) {
        val state = rememberDatePickerState(
            initialSelectedDateMillis = calendarDateToPickerMillis(value)
                ?: calendarDateToPickerMillis(LocalDate.now().toString()),
        )
        DatePickerDialog(
            onDismissRequest = { picking = false },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.accept,
                    onClick = {
                        state.selectedDateMillis?.let { onValueChange(calendarDateFromPickerMillis(it)) }
                        picking = false
                    },
                )
            },
            dismissButton = {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (optional && value.isNotBlank()) {
                        DialogDismissButton(
                            label = strings.datesClear,
                            onClick = {
                                onValueChange("")
                                picking = false
                            },
                        )
                    }
                    DialogDismissButton(strings.cancel, onClick = { picking = false })
                }
            },
        ) {
            DatePicker(
                state = state,
                title = {
                    Text(
                        strings.datesPickDate,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.foreground,
                        modifier = Modifier.padding(start = 12.dp, top = 16.dp),
                    )
                },
                showModeToggle = false,
            )
        }
    }
}

/** Read-only time field showing `HH:MM` and opening the Material clock picker. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun DatesTimeField(
    value: String,
    label: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    optional: Boolean = false,
    testTag: String? = null,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    var picking by remember { mutableStateOf(false) }
    Box(
        modifier = modifier
            .fillMaxWidth()
            .then(if (testTag != null) Modifier.testTag(testTag) else Modifier),
    ) {
        OutlinedTextField(
            value = value,
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            trailingIcon = {
                IconButton(onClick = { picking = true }) {
                    Icon(
                        Icons.Filled.ArrowDropDown,
                        contentDescription = label,
                        tint = palette.mutedForeground,
                    )
                }
            },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        Box(
            Modifier
                .matchParentSize()
                .padding(end = 52.dp)
                .clickable { picking = true },
        )
    }
    if (picking) {
        val parsed = parseClockTime(value)
        val state = rememberTimePickerState(
            initialHour = parsed?.hour ?: 9,
            initialMinute = parsed?.minute ?: 0,
            is24Hour = true,
        )
        AlertDialog(
            onDismissRequest = { picking = false },
            title = { Text(strings.datesPickTime, fontSize = 17.sp, fontWeight = FontWeight.SemiBold) },
            text = { TimePicker(state = state) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.accept,
                    onClick = {
                        onValueChange(clockTimeText(state.hour, state.minute))
                        picking = false
                    },
                )
            },
            dismissButton = {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (optional && value.isNotBlank()) {
                        DialogDismissButton(
                            label = strings.datesClear,
                            onClick = {
                                onValueChange("")
                                picking = false
                            },
                        )
                    }
                    DialogDismissButton(strings.cancel, onClick = { picking = false })
                }
            },
        )
    }
}

/** One equal-width option of the event time-shape row (48dp touch target). */
@Composable
internal fun DatesShapeOption(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    testTag: String? = null,
) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(10.dp)
    Box(
        modifier = modifier
            .then(if (testTag != null) Modifier.testTag(testTag) else Modifier)
            .selectable(selected = selected, onClick = onClick, role = Role.RadioButton)
            .background(
                if (selected) palette.accent.copy(alpha = 0.12f) else palette.muted,
                shape,
            )
            .border(
                1.dp,
                if (selected) palette.accent else palette.border,
                shape,
            )
            .heightIn(min = 48.dp)
            .padding(horizontal = 6.dp, vertical = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = if (selected) palette.accent else palette.mutedForeground,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            lineHeight = 15.sp,
        )
    }
}
