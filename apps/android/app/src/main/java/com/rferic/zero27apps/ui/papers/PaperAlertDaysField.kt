package com.rferic.zero27apps.ui.papers

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.screens.PAPER_ALERT_DAY_PRESETS
import com.rferic.zero27apps.ui.screens.PAPER_MAX_ALERT_DAY
import com.rferic.zero27apps.ui.screens.PAPER_MAX_ALERT_DAYS
import com.rferic.zero27apps.ui.screens.paperAddAlertDay
import com.rferic.zero27apps.ui.screens.paperRemoveAlertDay
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * Editor for a document's reminder offsets (`alert_days`): configured days as
 * removable chips, common presets as toggles and a numeric input for a custom
 * day 1..365 (at most 10, sorted descending). Reminders are delivered by
 * Dates; this field only configures which days the linked event reminds on.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PaperAlertDaysField(
    days: List<Int>,
    onChange: (List<Int>) -> Unit,
    modifier: Modifier = Modifier,
    testTag: String = "paper-alert-days",
) {
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    var raw by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    val inputFocus = remember { FocusRequester() }

    fun addValue(value: Int?): Boolean {
        if (value == null) {
            error = strings.paperAlertDaysErrorRange
            return false
        }
        if (days.contains(value)) {
            error = strings.paperAlertDaysErrorDuplicate
            return false
        }
        if (days.size >= PAPER_MAX_ALERT_DAYS) {
            error = strings.paperAlertDaysErrorMax
            return false
        }
        val next = paperAddAlertDay(days, value)
        if (next == null) {
            error = if (value !in 1..PAPER_MAX_ALERT_DAY) {
                strings.paperAlertDaysErrorRange
            } else {
                strings.paperAlertDaysErrorMax
            }
            return false
        }
        error = null
        onChange(next)
        return true
    }

    fun attemptAdd() {
        val value = raw.trim().toIntOrNull()
        if (addValue(value)) raw = ""
        runCatching { inputFocus.requestFocus() }
    }

    Column(
        modifier = modifier.testTag(testTag),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            strings.paperAlertDays,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.foreground,
        )
        Text(
            strings.paperAlertDaysHelp,
            fontSize = 11.sp,
            color = palette.mutedForeground,
            modifier = Modifier.testTag("$testTag-help"),
        )
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            days.forEach { day ->
                val removeLabel = strings.paperAlertDaysRemove.replace("{days}", day.toString())
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.testTag("$testTag-day-$day"),
                ) {
                    Text(
                        strings.paperAlertDaysValue.replace("{days}", day.toString()),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.foreground,
                    )
                    TextButton(
                        onClick = {
                            error = null
                            onChange(paperRemoveAlertDay(days, day))
                        },
                        modifier = Modifier
                            .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
                            .heightIn(min = 48.dp)
                            .testTag("$testTag-remove-$day")
                            .semantics { contentDescription = removeLabel },
                    ) {
                        Text("×", fontSize = 14.sp)
                    }
                }
            }
        }
        Text(
            strings.paperAlertDaysPresets,
            fontSize = 11.sp,
            color = palette.mutedForeground,
        )
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            PAPER_ALERT_DAY_PRESETS.forEach { preset ->
                val active = days.contains(preset)
                val presetLabel = strings.paperAlertDaysValue.replace("{days}", preset.toString())
                OutlinedButton(
                    onClick = {
                        if (active) {
                            error = null
                            onChange(paperRemoveAlertDay(days, preset))
                        } else {
                            addValue(preset)
                        }
                    },
                    modifier = Modifier
                        .testTag("$testTag-preset-$preset")
                        .semantics {
                            contentDescription = presetLabel
                            selected = active
                        },
                ) {
                    Text(
                        if (active) "✓ $preset" else preset.toString(),
                        fontSize = 12.sp,
                        fontWeight = if (active) FontWeight.Bold else FontWeight.Normal,
                    )
                }
            }
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedTextField(
                value = raw,
                onValueChange = { value ->
                    raw = value.filter { it.isDigit() }.take(3)
                    error = null
                },
                label = { Text(strings.paperAlertDaysInput) },
                singleLine = true,
                isError = error != null,
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Number,
                    imeAction = ImeAction.Done,
                ),
                keyboardActions = KeyboardActions(onDone = { attemptAdd() }),
                modifier = Modifier
                    .weight(1f)
                    .focusRequester(inputFocus)
                    .testTag("$testTag-input"),
            )
            TextButton(
                onClick = ::attemptAdd,
                modifier = Modifier
                    .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
                    .heightIn(min = 48.dp)
                    .testTag("$testTag-add"),
            ) {
                Text(strings.paperAlertDaysAdd)
            }
        }
        error?.let { message ->
            Text(
                message,
                fontSize = 11.sp,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(0.dp)
                    .semantics { liveRegion = LiveRegionMode.Assertive }
                    .testTag("$testTag-error"),
            )
        }
    }
}
