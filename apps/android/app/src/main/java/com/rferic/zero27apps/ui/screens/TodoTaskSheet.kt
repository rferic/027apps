package com.rferic.zero27apps.ui.screens

import android.app.TimePickerDialog
import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Send
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.Icon
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.TodoCreateTaskBody
import com.rferic.zero27apps.data.TodoGroupDto
import com.rferic.zero27apps.data.TodoMemberDto
import com.rferic.zero27apps.data.TodoTaskDetailResponse
import com.rferic.zero27apps.data.TodoTaskDto
import com.rferic.zero27apps.data.TodoUpdateTaskBody
import com.rferic.zero27apps.data.todoDateField
import com.rferic.zero27apps.ui.components.AppFormSheet
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.EmojiPicker
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.LocalTime
import java.time.ZoneId
import java.util.Locale

/** The platform's time picker, seeded with the current value or 09:00. */
private fun pickTime(context: Context, initial: String, onPicked: (String) -> Unit) {
    val current = todoTime(initial) ?: LocalTime.of(9, 0)
    TimePickerDialog(
        context,
        { _, hour, minute -> onPicked(String.format(Locale.ROOT, "%02d:%02d", hour, minute)) },
        current.hour,
        current.minute,
        true,
    ).show()
}

/**
 * One optional date with its own time switch (spec 2026-11-29 §6): the day is
 * typed, the switch reveals the picker, and turning it off (or emptying the
 * day) drops the time.
 */
@Composable
private fun TodoDateBlock(
    label: String,
    day: String,
    onDay: (String) -> Unit,
    withTime: Boolean,
    onWithTime: (Boolean) -> Unit,
    time: String,
    onTime: (String) -> Unit,
    locale: String,
) {
    val strings = LocalStrings.current
    val context = LocalContext.current
    val palette = LocalPalette.current

    TodoSectionLabel(label)
    TodoDateField(
        label = strings.todoDay,
        value = day,
        locale = locale,
        onChange = { text ->
            onDay(text)
            // Emptying the day drops its time, as the API's pair rule requires.
            if (text.isBlank()) onWithTime(false)
        },
    )
    Row(
        Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(strings.todoTime, color = palette.mutedForeground, fontSize = 13.sp)
        Switch(
            checked = withTime,
            onCheckedChange = { checked ->
                onWithTime(checked)
                if (checked && day.isNotBlank()) pickTime(context, time, onTime)
            },
        )
        if (withTime) {
            // Always reachable: a blank time still needs a way to pick one.
            TodoAction(if (time.isBlank()) strings.todoPickTime else time) {
                pickTime(context, time, onTime)
            }
        }
    }
    if (withTime && day.isBlank()) {
        Text(strings.todoTimeNeedsDay, color = palette.destructive, fontSize = 11.sp)
    }
}


/** New task: the "+" of the module asks which group, the one inside it does not. */
@Composable
fun TodoTaskFormDialog(
    groups: List<TodoGroupDto>,
    target: TodoTaskFormTarget,
    members: List<TodoMemberDto>,
    userId: String?,
    locale: String,
    onDismiss: () -> Unit,
    onCreate: (String, TodoCreateTaskBody) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    var title by remember { mutableStateOf(TextFieldValue("")) }
    var emojiOpen by remember { mutableStateOf(false) }
    val titleFocus = remember { FocusRequester() }
    // Creating a task starts in the title: one less tap, the keyboard ready.
    LaunchedEffect(Unit) { titleFocus.requestFocus() }
    var notes by remember { mutableStateOf("") }
    var power by remember { mutableStateOf<Int?>(null) }
    var recurrence by remember { mutableStateOf("none") }
    var repeatUntilDay by remember { mutableStateOf("") }
    var keepHolder by remember { mutableStateOf(false) }
    var assignee by remember { mutableStateOf<String?>(null) }
    // Two independent optional pairs; the switch is the time.
    var planDay by remember { mutableStateOf("") }
    var planWithTime by remember { mutableStateOf(false) }
    var planTime by remember { mutableStateOf("") }
    var dueDay by remember { mutableStateOf("") }
    var dueWithTime by remember { mutableStateOf(false) }
    var dueTime by remember { mutableStateOf("") }
    // The last group used is the default (spec §10); inside a group it is fixed.
    var group by remember { mutableStateOf(target.group ?: groups.firstOrNull()) }
    val periodic = recurrence != "none"
    val datesReady =
        (!planWithTime || planDay.isNotBlank()) && (!dueWithTime || dueDay.isNotBlank())


    // OweNo's long form (`ExpenseDialog`): the sheet's own title style, a body
    // that scrolls at a 10 dp rhythm and the filled save button at 14 dp.
    AppFormSheet(
        onDismissRequest = onDismiss,
        title = { Text(strings.todoNewTask) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (target.group == null) {
                    TodoSectionLabel(strings.todoGroup)
                    groups.forEach { candidate ->
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .padding(vertical = 2.dp),
                        ) {
                            TodoPill(candidate.name, group?.id == candidate.id) { group = candidate }
                        }
                    }
                }
                Box(Modifier.fillMaxWidth()) {
                    OutlinedTextField(
                        value = title,
                        onValueChange = { title = it },
                        label = { Text(strings.todoTitle) },
                        singleLine = true,
                        // Sentences, so the first letter and every new sentence
                        // start capitalised while the emoji palette still works.
                        keyboardOptions = KeyboardOptions(
                            capitalization = KeyboardCapitalization.Sentences,
                        ),
                        modifier = Modifier.fillMaxWidth().focusRequester(titleFocus),
                        trailingIcon = {
                            IconButton(onClick = { emojiOpen = true }) {
                                Text("🙂", fontSize = 20.sp)
                            }
                        },
                    )
                    DropdownMenu(
                        expanded = emojiOpen,
                        onDismissRequest = { emojiOpen = false },
                        modifier = Modifier.width(300.dp),
                    ) {
                        EmojiPicker { emoji -> title = insertAtSelection(title, emoji) }
                    }
                }
                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = { Text(strings.todoNotes) },
                    keyboardOptions = KeyboardOptions(
                        capitalization = KeyboardCapitalization.Sentences,
                    ),
                )
                // Inside a group the people are known: a task can start held.
                if (target.group != null && members.size > 1) {
                    TodoSectionLabel(strings.todoHeldBy.replace("{name}", "").trim())
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        TodoPill(strings.todoFree, assignee == null) { assignee = null }
                        members.forEach { member ->
                            val label = if (member.userId == userId) strings.todoMine else member.displayName
                            TodoPill(label, assignee == member.userId) { assignee = member.userId }
                        }
                    }
                }
                if (group?.powerEnabled == true) {
                    TodoSectionLabel(strings.todoPower)
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        (1..5).forEach { value ->
                            TodoPill("$value ⚡", power == value) {
                                power = if (power == value) null else value
                            }
                        }
                    }
                }
                TodoSectionLabel(strings.todoRepeats)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        "none" to strings.todoNever,
                        "daily" to strings.todoDaily,
                        "weekly" to strings.todoWeekly,
                        "monthly" to strings.todoMonthly,
                        "yearly" to strings.todoYearly,
                    ).forEach { (value, label) ->
                        TodoPill(label, recurrence == value) { recurrence = value }
                    }
                }
                if (periodic) {
                    TodoPill(strings.todoKeepHolder, keepHolder) { keepHolder = !keepHolder }
                    // Empty means it never ends; the date is the last period
                    // that may start (1.9.0). A calendar, not a typed ISO date.
                    TodoDateField(
                        label = strings.todoRepeatUntil,
                        value = repeatUntilDay,
                        locale = locale,
                        placeholder = strings.todoNever,
                        onChange = { repeatUntilDay = it },
                    )
                } else {
                    TodoDateBlock(
                        label = strings.todoPlanning,
                        day = planDay,
                        onDay = { planDay = it },
                        withTime = planWithTime,
                        onWithTime = { planWithTime = it },
                        time = planTime,
                        onTime = { planTime = it },
                        locale = locale,
                    )
                    TodoDateBlock(
                        label = strings.todoDueBlock,
                        day = dueDay,
                        onDay = { dueDay = it },
                        withTime = dueWithTime,
                        onWithTime = { dueWithTime = it },
                        time = dueTime,
                        onTime = { dueTime = it },
                        locale = locale,
                    )
                }
            }
        },
        confirmButton = {
            Button(
                enabled = title.text.isNotBlank() && group != null && datesReady,
                onClick = {
                    val selected = group ?: return@Button
                    onCreate(
                        selected.id,
                        TodoCreateTaskBody(
                            title = title.text.trim(),
                            notes = notes.trim().ifBlank { null },
                            assigneeId = if (selected.id == target.group?.id) assignee else null,
                            power = if (selected.powerEnabled) power else null,
                            plannedOn = if (periodic) null else planDay.trim().ifBlank { null },
                            plannedTime = if (!periodic && planWithTime) {
                                planTime.trim().ifBlank { null }
                            } else {
                                null
                            },
                            dueOn = if (periodic) null else dueDay.trim().ifBlank { null },
                            dueTime = if (!periodic && dueWithTime) {
                                dueTime.trim().ifBlank { null }
                            } else {
                                null
                            },
                            recurrence = recurrence,
                            repeatUntil = if (periodic) repeatUntilDay.trim().ifBlank { null } else null,
                            keepAssignee = keepHolder,
                        ),
                    )
                },
                modifier = Modifier.heightIn(min = 44.dp),
                shape = RoundedCornerShape(14.dp),
            ) {
                Text(strings.save, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(strings.cancel) } },
    )
}

/**
 * The task, its owner actions, an edit form and the history of periods
 * (spec §10): the same sheet serves as detail and as the result page for one
 * task, because both answer the same question: whose is it and what happened.
 */
@Composable
fun TodoTaskDetailSheet(
    detail: TodoTaskDetailResponse,
    userId: String?,
    canEdit: Boolean,
    powerEnabled: Boolean,
    timezone: String,
    locale: String,
    onDismiss: () -> Unit,
    onSave: (TodoUpdateTaskBody) -> Unit,
    onClaim: () -> Unit,
    onRelease: () -> Unit,
    onComplete: () -> Unit,
    onReopen: () -> Unit,
    onRequest: () -> Unit,
    onDelete: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val task: TodoTaskDto = detail.task ?: return
    val profileLocale = Locale.forLanguageTag(locale)
    val zone = runCatching { ZoneId.of(timezone) }.getOrDefault(ZoneId.systemDefault())
    var editing by remember { mutableStateOf(false) }
    var confirmingDelete by remember { mutableStateOf(false) }
    var title by remember(task.id) { mutableStateOf(TextFieldValue(task.title)) }
    var emojiOpen by remember(task.id) { mutableStateOf(false) }
    var notes by remember(task.id) { mutableStateOf(task.notes ?: "") }
    var power by remember(task.id) { mutableStateOf(task.power) }
    var planDay by remember(task.id) { mutableStateOf(task.plannedOn ?: "") }
    var planWithTime by remember(task.id) { mutableStateOf(task.plannedTime != null) }
    var planTime by remember(task.id) { mutableStateOf(task.plannedTime ?: "") }
    var dueDay by remember(task.id) { mutableStateOf(task.dueOn ?: "") }
    var dueWithTime by remember(task.id) { mutableStateOf(task.dueTime != null) }
    var dueTime by remember(task.id) { mutableStateOf(task.dueTime ?: "") }
    var repeatUntilDay by remember(task.id) { mutableStateOf(task.repeatUntil ?: "") }
    val datesReady =
        (!planWithTime || planDay.isNotBlank()) && (!dueWithTime || dueDay.isNotBlank())

    /** Cancelling an edit leaves the form as the sheet opened it. */
    fun resetFields() {
        title = TextFieldValue(task.title)
        notes = task.notes ?: ""
        power = task.power
        planDay = task.plannedOn ?: ""
        planWithTime = task.plannedTime != null
        planTime = task.plannedTime ?: ""
        dueDay = task.dueOn ?: ""
        dueWithTime = task.dueTime != null
        dueTime = task.dueTime ?: ""
        repeatUntilDay = task.repeatUntil ?: ""
    }

    fun saveNow() {
        if (!datesReady) return
        onSave(
            TodoUpdateTaskBody(
                title = title.text.trim(),
                notes = notes.trim().ifBlank { null },
                power = if (powerEnabled) power else null,
                // An explicit null clears the date, so one-off tasks always send
                // the four fields. A periodic task must not send them at all: the
                // server reads a present null as "dates touched" and refuses.
                plannedOn = if (task.periodic) null else todoDateField(planDay),
                plannedTime = if (task.periodic) null else todoDateField(if (planWithTime) planTime else null),
                dueOn = if (task.periodic) null else todoDateField(dueDay),
                dueTime = if (task.periodic) null else todoDateField(if (dueWithTime) dueTime else null),
                repeatUntil = todoDateField(if (task.periodic) repeatUntilDay else null),
            ),
        )
        editing = false
    }

    // The detail and its edit form: the same `AppFormSheet` shape OweNo uses,
    // where the confirm button means "save" while editing and "close" after.
    AppFormSheet(
        onDismissRequest = onDismiss,
        // The pencil lives where the eye lands when the sheet opens, not in a
        // text button at the bottom next to "Cerrar".
        title = {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    if (editing) strings.edit else task.title,
                    modifier = Modifier.weight(1f),
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (canEdit && !task.done && !editing) {
                    IconButton(onClick = { editing = true }) {
                        Icon(
                            Icons.Filled.Edit,
                            contentDescription = strings.edit,
                            tint = palette.accent,
                        )
                    }
                }
            }
        },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (editing) {
                    Box(Modifier.fillMaxWidth()) {
                        OutlinedTextField(
                            value = title,
                            onValueChange = { title = it },
                            label = { Text(strings.todoTitle) },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(
                                capitalization = KeyboardCapitalization.Sentences,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                            trailingIcon = {
                                IconButton(onClick = { emojiOpen = true }) {
                                    Text("🙂", fontSize = 20.sp)
                                }
                            },
                        )
                        DropdownMenu(
                            expanded = emojiOpen,
                            onDismissRequest = { emojiOpen = false },
                            modifier = Modifier.width(300.dp),
                        ) {
                            EmojiPicker { emoji -> title = insertAtSelection(title, emoji) }
                        }
                    }
                    OutlinedTextField(
                        value = notes,
                        onValueChange = { notes = it },
                        label = { Text(strings.todoNotes) },
                        keyboardOptions = KeyboardOptions(
                            capitalization = KeyboardCapitalization.Sentences,
                        ),
                    )
                    if (powerEnabled) {
                        TodoSectionLabel(strings.todoPower)
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            (1..5).forEach { value ->
                                TodoPill("$value ⚡", power == value) {
                                    power = if (power == value) null else value
                                }
                            }
                        }
                    }
                    if (task.periodic) {
                        TodoDateField(
                            label = strings.todoRepeatUntil,
                            value = repeatUntilDay,
                            locale = locale,
                            placeholder = strings.todoNever,
                            onChange = { repeatUntilDay = it },
                        )
                    } else {
                        TodoDateBlock(
                            label = strings.todoPlanning,
                            day = planDay,
                            onDay = { planDay = it },
                            withTime = planWithTime,
                            onWithTime = { planWithTime = it },
                            time = planTime,
                            onTime = { planTime = it },
                            locale = locale,
                        )
                        TodoDateBlock(
                            label = strings.todoDueBlock,
                            day = dueDay,
                            onDay = { dueDay = it },
                            withTime = dueWithTime,
                            onWithTime = { dueWithTime = it },
                            time = dueTime,
                            onTime = { dueTime = it },
                            locale = locale,
                        )
                    }
                } else {
                    // State and holder first: the two questions a detail answers.
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            Modifier
                                .background(
                                    if (task.done) palette.successSubtle else palette.muted,
                                    RoundedCornerShape(8.dp),
                                )
                                .padding(horizontal = 8.dp, vertical = 4.dp),
                        ) {
                            Text(
                                if (task.done) strings.todoPeriodDone else strings.todoTaskPending,
                                color = if (task.done) palette.success else palette.mutedForeground,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        Text("·", color = palette.mutedForeground, fontSize = 12.sp)
                        Spacer(Modifier.width(8.dp))
                        Text(
                            when {
                                task.free -> strings.todoFree
                                task.assigneeId == userId -> strings.todoMine
                                task.assigneeName.isNotBlank() ->
                                    strings.todoHeldBy.replace("{name}", task.assigneeName)
                                else -> strings.todoGroup
                            },
                            color = palette.mutedForeground,
                            fontSize = 12.sp,
                        )
                    }

                    // One fact per row, label left. The tags this replaced scrolled
                    // sideways and hid half the task behind the edge.
                    task.plannedOn?.let { day ->
                        TodoDetailRow(
                            strings.todoPlanning,
                            todoDateLabel(day, task.plannedTime, profileLocale),
                        )
                    }
                    task.dueOn?.let { day ->
                        val overdue = isTodoOverdue(day, task.dueTime, zone)
                        TodoDetailRow(
                            strings.todoDueBlock,
                            todoDateLabel(day, task.dueTime, profileLocale),
                            if (overdue) palette.destructive else palette.foreground,
                        )
                    }
                    if (task.power != null) TodoDetailRow(strings.todoPower, "⚡ ${task.power}")
                    if (task.periodic) {
                        val range = listOfNotNull(task.periodStart, task.periodEnd).joinToString(" → ")
                        TodoDetailRow(
                            strings.todoRepeats,
                            "${recurrenceName(task.recurrence, strings)} · $range",
                        )
                        todoRepeatUntilLabel(task.repeatUntil, profileLocale)?.let { until ->
                            TodoDetailRow(strings.todoRepeatUntil, until)
                        }
                    }
                    Spacer(Modifier.height(2.dp))
                    // Full-width and stacked: one clear primary, the rest below.
                    // Never a row that scrolls its own buttons off the edge.
                    if (task.done) {
                        if (task.assigneeId == userId) {
                            SheetButton(strings.todoReopen, icon = Icons.Filled.Refresh, onClick = onReopen)
                        }
                    } else if (task.free) {
                        SheetButton(strings.todoTake, icon = Icons.Filled.Add, onClick = onClaim)
                    } else if (task.assigneeId == userId) {
                        SheetButton(strings.todoComplete, icon = Icons.Filled.Check, onClick = onComplete)
                        SheetButton(strings.todoReleaseIt, outlined = true, onClick = onRelease)
                    } else {
                        SheetButton(strings.todoAskForIt, icon = Icons.Filled.Send, onClick = onRequest)
                    }
                    if (canEdit && !task.done) {
                        SheetButton(
                            strings.todoDelete,
                            icon = Icons.Filled.Delete,
                            outlined = true,
                            destructive = true,
                            onClick = { confirmingDelete = true },
                        )
                    }

                    task.notes?.takeIf { it.isNotBlank() }?.let { text ->
                        TodoSectionLabel(strings.todoNotes)
                        Text(text, color = palette.foreground, fontSize = 13.sp)
                    }

                    TodoSectionLabel(strings.todoHistory)
                    if (detail.occurrences.isEmpty()) {
                        Text(strings.todoHistoryEmpty, color = palette.mutedForeground, fontSize = 11.sp)
                    }
                    detail.occurrences.take(12).forEach { occurrence ->
                        Row(Modifier.fillMaxWidth()) {
                            Text(
                                "${occurrence.periodStart} → ${occurrence.periodEnd}",
                                color = palette.mutedForeground,
                                fontSize = 11.sp,
                                modifier = Modifier.weight(1f),
                            )
                            TodoTag(
                                if (occurrence.outcome == "done") {
                                    "${strings.todoPeriodDone} · ${occurrence.completedByName}"
                                } else {
                                    strings.todoPeriodMissed
                                },
                                if (occurrence.outcome == "done") palette.accent else palette.destructive,
                            )
                        }
                    }
                }
            }
        },
        confirmButton = {
            if (editing) {
                Button(
                    onClick = { saveNow() },
                    enabled = datesReady,
                    modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = palette.accent,
                        contentColor = palette.accentForeground,
                    ),
                ) { Text(strings.save, fontSize = 14.sp, fontWeight = FontWeight.SemiBold) }
            } else {
                OutlinedButton(
                    onClick = onDismiss,
                    modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(1.dp, palette.border),
                ) { Text(strings.close, color = palette.foreground, fontSize = 14.sp) }
            }
        },
        dismissButton = if (editing) {
            {
                OutlinedButton(
                    onClick = {
                        editing = false
                        resetFields()
                    },
                    modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(1.dp, palette.border),
                ) { Text(strings.cancel, color = palette.foreground, fontSize = 14.sp) }
                Spacer(Modifier.width(8.dp))
            }
        } else {
            null
        },
    )

    if (confirmingDelete) {
        AppAlertDialog(
            onDismissRequest = { confirmingDelete = false },
            title = { Text(strings.todoDeleteTaskConfirm) },
            text = { Text(task.title) },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirmingDelete = false
                        onDelete()
                    },
                ) { Text(strings.todoDelete) }
            },
            dismissButton = {
                TextButton(onClick = { confirmingDelete = false }) { Text(strings.cancel) }
            },
        )
    }
}

/** A label and its value on one line, aligned the same for every field. */
@Composable
private fun TodoDetailRow(label: String, value: String, valueColor: Color? = null) {
    val palette = LocalPalette.current
    Row(Modifier.fillMaxWidth()) {
        Text(
            label,
            color = palette.mutedForeground,
            fontSize = 12.sp,
            modifier = Modifier.width(104.dp),
        )
        Text(
            value,
            color = valueColor ?: palette.foreground,
            fontSize = 13.sp,
            modifier = Modifier.weight(1f),
        )
    }
}

/** One sheet action, full width: filled for the primary, outlined for the rest. */
@Composable
private fun SheetButton(
    label: String,
    icon: ImageVector? = null,
    outlined: Boolean = false,
    destructive: Boolean = false,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    val content: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit = {
        if (icon != null) {
            Icon(
                icon,
                contentDescription = null,
                tint = if (outlined) {
                    if (destructive) palette.destructive else palette.foreground
                } else {
                    palette.accentForeground
                },
                modifier = Modifier.size(18.dp),
            )
            Spacer(Modifier.width(8.dp))
        }
        Text(label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
    if (outlined) {
        OutlinedButton(
            onClick = onClick,
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, if (destructive) palette.destructive else palette.border),
            colors = ButtonDefaults.outlinedButtonColors(
                contentColor = if (destructive) palette.destructive else palette.foreground,
            ),
            content = content,
        )
    } else {
        Button(
            onClick = onClick,
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = palette.accent,
                contentColor = palette.accentForeground,
            ),
            content = content,
        )
    }
}

/** The recurrence in the reader's language, never the API's token. */
private fun recurrenceName(recurrence: String, strings: Strings): String = when (recurrence) {
    "daily" -> strings.todoDaily
    "weekly" -> strings.todoWeekly
    "monthly" -> strings.todoMonthly
    "yearly" -> strings.todoYearly
    else -> recurrence
}

/**
 * A date field that is a calendar, not a typed ISO string: it shows the day the
 * way the rest of the app does ("31 dic") and opens the Material picker. An
 * empty value means "no date" and the picker can clear one back to that.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TodoDateField(
    label: String,
    value: String,
    locale: String,
    placeholder: String? = null,
    onChange: (String) -> Unit,
) {
    val palette = LocalPalette.current
    var picking by remember { mutableStateOf(false) }
    val profileLocale = Locale.forLanguageTag(locale)

    Box(Modifier.fillMaxWidth()) {
        OutlinedTextField(
            value = if (value.isBlank()) "" else todoDateLabel(value, null, profileLocale),
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            placeholder = placeholder?.let { { Text(it) } },
            singleLine = true,
            trailingIcon = {
                IconButton(onClick = { picking = true }) {
                    Icon(
                        Icons.Filled.DateRange,
                        contentDescription = label,
                        tint = palette.mutedForeground,
                    )
                }
            },
            modifier = Modifier.fillMaxWidth(),
        )
        // The body opens the calendar too; the transparent strip stops before
        // the trailing icon so that button keeps its own tap.
        Box(
            Modifier
                .matchParentSize()
                .padding(end = 52.dp)
                .clickable { picking = true },
        )
    }

    if (picking) {
        TodoDatePickerDialog(
            initial = value,
            onDismiss = { picking = false },
            onPick = {
                onChange(it)
                picking = false
            },
            onClear = if (value.isBlank()) {
                null
            } else {
                {
                    onChange("")
                    picking = false
                }
            },
        )
    }
}

/** The Material calendar, seeded with the current day and clearable. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TodoDatePickerDialog(
    initial: String,
    onDismiss: () -> Unit,
    onPick: (String) -> Unit,
    onClear: (() -> Unit)?,
) {
    val strings = LocalStrings.current
    val state = rememberDatePickerState(initialSelectedDateMillis = initial.toEpochMillisOrNull())

    DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(
                enabled = state.selectedDateMillis != null,
                onClick = { state.selectedDateMillis?.let { onPick(it.toIsoDay()) } },
            ) { Text(strings.todoAccept) }
        },
        dismissButton = {
            Row {
                if (onClear != null) {
                    TextButton(onClick = onClear) { Text(strings.todoRemove) }
                }
                TextButton(onClick = onDismiss) { Text(strings.cancel) }
            }
        },
    ) {
        DatePicker(state = state, showModeToggle = false)
    }
}

/** The picker works in UTC midnights; the task stores a plain local day. */
private fun String.toEpochMillisOrNull(): Long? =
    runCatching { LocalDate.parse(this).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli() }
        .getOrNull()

private fun Long.toIsoDay(): String =
    Instant.ofEpochMilli(this).atZone(ZoneOffset.UTC).toLocalDate().toString()
