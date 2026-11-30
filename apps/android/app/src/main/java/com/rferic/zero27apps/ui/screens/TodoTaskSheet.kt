package com.rferic.zero27apps.ui.screens

import android.app.TimePickerDialog
import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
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
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material3.Button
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
import com.rferic.zero27apps.ui.components.EmojiPicker
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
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
) {
    val strings = LocalStrings.current
    val context = LocalContext.current
    val palette = LocalPalette.current

    TodoSectionLabel(label)
    OutlinedTextField(
        value = day,
        onValueChange = { text ->
            onDay(text)
            // Emptying the day drops its time, as the API's pair rule requires.
            if (text.isBlank()) onWithTime(false)
        },
        label = { Text(strings.todoDay) },
        placeholder = { Text("YYYY-MM-DD") },
        singleLine = true,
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
                    // that may start (1.9.0).
                    OutlinedTextField(
                        value = repeatUntilDay,
                        onValueChange = { repeatUntilDay = it },
                        label = { Text(strings.todoRepeatUntil) },
                        placeholder = { Text("YYYY-MM-DD") },
                        singleLine = true,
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
                    )
                    TodoDateBlock(
                        label = strings.todoDueBlock,
                        day = dueDay,
                        onDay = { dueDay = it },
                        withTime = dueWithTime,
                        onWithTime = { dueWithTime = it },
                        time = dueTime,
                        onTime = { dueTime = it },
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
                        OutlinedTextField(
                            value = repeatUntilDay,
                            onValueChange = { repeatUntilDay = it },
                            label = { Text(strings.todoRepeatUntil) },
                            placeholder = { Text("YYYY-MM-DD") },
                            singleLine = true,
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
                        )
                        TodoDateBlock(
                            label = strings.todoDueBlock,
                            day = dueDay,
                            onDay = { dueDay = it },
                            withTime = dueWithTime,
                            onWithTime = { dueWithTime = it },
                            time = dueTime,
                            onTime = { dueTime = it },
                        )
                    }
                } else {
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (task.power != null) TodoTag("⚡ ${task.power}", palette.accent)
                        task.plannedOn?.let { day ->
                            TodoTag(
                                "${strings.todoPlanLabel} ${todoDateLabel(day, task.plannedTime, profileLocale)}",
                                palette.mutedForeground,
                            )
                        }
                        task.dueOn?.let { day ->
                            val overdue = isTodoOverdue(day, task.dueTime, zone)
                            TodoTag(
                                "${strings.todoDueLabel} ${todoDateLabel(day, task.dueTime, profileLocale)}",
                                if (overdue) palette.destructive else palette.mutedForeground,
                            )
                        }
                        if (task.periodic) {
                            TodoTag("↻ ${task.recurrence} · ${task.periodStart} → ${task.periodEnd}", palette.mutedForeground)
                            todoRepeatUntilLabel(task.repeatUntil, profileLocale)?.let { until ->
                                TodoTag("${strings.todoRepeatUntil} $until", palette.mutedForeground)
                            }
                        }
                        TodoTag(
                            when {
                                task.free -> strings.todoFree
                                task.assigneeId == userId -> strings.todoMine
                                task.assigneeName.isNotBlank() -> strings.todoHeldBy.replace("{name}", task.assigneeName)
                                else -> strings.todoGroup
                            },
                            palette.mutedForeground,
                        )
                    }
                    task.notes?.takeIf { it.isNotBlank() }?.let { text ->
                        Text(text, color = palette.foreground, fontSize = 13.sp)
                    }

                    Spacer(Modifier.height(2.dp))
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (task.done) {
                            if (task.assigneeId == userId) TodoAction(strings.todoReopen, onClick = onReopen)
                        } else {
                            if (task.free) TodoAction(strings.todoTake, onClick = onClaim)
                            if (task.assigneeId == userId) {
                                TodoAction(strings.todoComplete, onClick = onComplete)
                                TodoAction(strings.todoReleaseIt, onClick = onRelease)
                            }
                            if (!task.free && task.assigneeId != userId) {
                                TodoAction(strings.todoAskForIt, onClick = onRequest)
                            }
                        }
                    }
                    if (canEdit && !task.done) {
                        if (confirmingDelete) {
                            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(strings.todoDeleteTaskConfirm, color = palette.destructive, fontSize = 11.sp)
                                TodoAction(strings.todoDelete, destructive = true) { onDelete() }
                                TodoAction(strings.cancel) { confirmingDelete = false }
                            }
                        } else {
                            TextButton(onClick = { confirmingDelete = true }) {
                                Text(strings.todoDelete, color = palette.destructive, fontSize = 12.sp)
                            }
                        }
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
            TextButton(
                enabled = !editing || datesReady,
                onClick = { if (editing) saveNow() else onDismiss() },
            ) {
                Text(if (editing) strings.save else strings.close)
            }
        },
        dismissButton = if (editing) {
            {
                TextButton(
                    onClick = {
                        editing = false
                        resetFields()
                    },
                ) { Text(strings.cancel) }
            }
        } else {
            null
        },
    )
}
