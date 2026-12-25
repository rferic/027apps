package com.rferic.zero27apps.ui.papers

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.time.LocalDate

/**
 * Papers date field: a read-only Material field that shows the localized date
 * and opens the Material date picker. The state keeps the ISO `YYYY-MM-DD`
 * payload; optional dates can be cleared from the dialog.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PaperDateField(
    value: String,
    label: String,
    locale: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    testTag: String? = null,
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    var picking by remember { mutableStateOf(false) }
    val shown = paperDateFormat(value, locale)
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
            initialSelectedDateMillis = paperDateToPickerMillis(value)
                ?: paperDateToPickerMillis(LocalDate.now().toString()),
        )
        DatePickerDialog(
            onDismissRequest = { picking = false },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.accept,
                    onClick = {
                        onValueChange(paperDateFromPickerMillis(state.selectedDateMillis))
                        picking = false
                    },
                )
            },
            dismissButton = {
                Row(horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(4.dp)) {
                    if (value.isNotBlank()) {
                        DialogDismissButton(
                            label = strings.remove,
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
            DatePicker(state = state, showModeToggle = false)
        }
    }
}
