package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.RoutineCandidateDto
import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.data.RoutineHistoryEntryDto
import com.rferic.zero27apps.routines.RoutineSnapshot
import com.rferic.zero27apps.routines.RoutineTimes
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.AppFormSheet
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.routines.ROUTINE_CATEGORY_KEYS
import com.rferic.zero27apps.ui.routines.RoutineCategoryChip
import com.rferic.zero27apps.ui.routines.routineCategoryLabel
import com.rferic.zero27apps.ui.theme.LocalPalette
import com.rferic.zero27apps.ui.theme.Palette
import java.util.Locale

private fun nextRoutineTime(times: List<String>): String {
    val last = times.mapNotNull { RoutineTimes.parseTime(it) }.maxOrNull()
        ?: java.time.LocalTime.of(9, 0)
    val next = last.plusHours(1)
    return String.format(Locale.ROOT, "%02d:%02d", next.hour, next.minute)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun RoutineFormSheet(
    routine: RoutineDto?,
    snapshot: RoutineSnapshot,
    strings: Strings,
    palette: Palette,
    locale: String,
    timezone: String,
    userId: String?,
    candidates: List<RoutineCandidateDto>,
    history: List<RoutineHistoryEntryDto>,
    busy: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onSave: (RoutineDraft) -> Unit,
    onPause: (RoutineDto) -> Unit,
    onResume: (RoutineDto) -> Unit,
    onDeleteRequest: (RoutineDto) -> Unit,
    onLeaveRequest: (RoutineDto) -> Unit,
    onAddParticipant: (RoutineDto, RoutineCandidateDto) -> Unit,
    onRemoveParticipant: (RoutineDto, String) -> Unit,
    onCorrectEntry: (RoutineHistoryEntryDto) -> Unit,
) {
    val initialDraft = remember(routine?.id, routine == null) {
        routine?.let(::routineDraftFrom) ?: RoutineDraft(startDate = routineTodayIn(timezone))
    }
    var draft by remember(routine?.id, routine == null) { mutableStateOf(initialDraft) }
    var localError by remember { mutableStateOf<String?>(null) }
    var participantQuery by remember { mutableStateOf("") }
    val dirty = draft != initialDraft
    val fixedError = localError ?: error
    val isEditing = routine != null
    val canManage = routine != null && routineCanManageParticipants(routine, userId)
    val isCreator = routine != null && routineIsCreator(routine, userId)
    val maxTimes = snapshot.maxTimesPerRoutine

    AppFormSheet(
        onDismissRequest = onDismiss,
        title = { Text(if (isEditing) strings.routinesEdit else strings.routinesNew) },
        tall = true,
        busy = busy,
        dirty = dirty,
        cancelLabel = strings.cancel,
        errorBanner = if (fixedError != null) {
            {
                Text(
                    fixedError,
                    modifier = Modifier.testTag("routine-form-error"),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.destructive,
                )
            }
        } else {
            null
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .testTag("routine-form"),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedTextField(
                    value = draft.title,
                    onValueChange = { value ->
                        draft = draft.copy(title = value)
                        localError = null
                    },
                    label = { Text(strings.routinesFieldTitle) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().testTag("routine-title-input"),
                )

                RoutineFormSectionTitle(strings.routinesFieldTimes, palette)
                draft.times.forEachIndexed { index, time ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedTextField(
                            value = time,
                            onValueChange = { value ->
                                draft = draft.copy(
                                    times = draft.times.toMutableList().also { it[index] = value },
                                )
                                localError = null
                            },
                            label = { Text("HH:MM") },
                            singleLine = true,
                            modifier = Modifier.weight(1f).testTag("routine-time-input-$index"),
                        )
                        IconButton(
                            onClick = {
                                if (draft.times.size > 1) {
                                    draft = draft.copy(
                                        times = draft.times.toMutableList().also { it.removeAt(index) },
                                    )
                                }
                            },
                            enabled = draft.times.size > 1,
                            modifier = Modifier.size(48.dp).testTag("routine-time-remove-$index"),
                        ) {
                            Icon(
                                Icons.Filled.Close,
                                contentDescription = strings.routinesRemoveTime.replace("{time}", time),
                                tint = palette.mutedForeground,
                            )
                        }
                    }
                }
                TextButton(
                    onClick = {
                        if (draft.times.size < maxTimes) {
                            draft = draft.copy(times = draft.times + nextRoutineTime(draft.times))
                        }
                    },
                    enabled = draft.times.size < maxTimes,
                    modifier = Modifier.heightIn(min = 44.dp).testTag("routine-add-time"),
                ) {
                    Text(strings.routinesAddTime, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }

                RoutineFormSectionTitle(strings.routinesFieldWeekdays, palette)
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    for (day in 1..7) {
                        val selected = day in draft.weekdays
                        RoutineSelectPill(
                            label = routineWeekdayLabel(day, strings),
                            selected = selected,
                            role = Role.Checkbox,
                            testTag = "routine-weekday-$day",
                            onClick = {
                                val next = if (selected) draft.weekdays - day else draft.weekdays + day
                                draft = draft.copy(weekdays = next)
                                localError = null
                            },
                        )
                    }
                }

                OutlinedTextField(
                    value = draft.startDate,
                    onValueChange = { value ->
                        draft = draft.copy(startDate = value)
                        localError = null
                    },
                    label = { Text(strings.routinesFieldStart) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().testTag("routine-start-date"),
                )
                OutlinedTextField(
                    value = draft.endDate,
                    onValueChange = { value ->
                        draft = draft.copy(endDate = value)
                        localError = null
                    },
                    label = { Text(strings.routinesFieldEnd) },
                    supportingText = {
                        Text(strings.routinesEndHint, fontSize = 11.sp, color = palette.mutedForeground)
                    },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().testTag("routine-end-date"),
                )

                RoutineFormSectionTitle(strings.routinesFieldCategory, palette)
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    for (key in ROUTINE_CATEGORY_KEYS) {
                        RoutineCategoryChip(
                            category = key,
                            label = routineCategoryLabel(key, locale, snapshot.categories),
                            selected = draft.category == key,
                            onClick = { draft = draft.copy(category = key) },
                        )
                    }
                }

                OutlinedTextField(
                    value = draft.notes,
                    onValueChange = { value ->
                        draft = draft.copy(notes = value)
                        localError = null
                    },
                    label = { Text(strings.routinesFieldNotes) },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth().testTag("routine-notes-input"),
                )

                RoutineFormSectionTitle(strings.routinesFieldDefaultAlarm, palette)
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    for (mode in listOf("full_screen", "notification", "none")) {
                        RoutineSelectPill(
                            label = routineAlarmModeLabel(mode, strings),
                            selected = draft.defaultAlarmMode == mode,
                            role = Role.RadioButton,
                            testTag = "routine-default-alarm-$mode",
                            onClick = { draft = draft.copy(defaultAlarmMode = mode) },
                        )
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(strings.routinesFieldSound, modifier = Modifier.weight(1f), fontSize = 13.sp)
                    Switch(
                        checked = draft.soundEnabled,
                        onCheckedChange = { draft = draft.copy(soundEnabled = it) },
                        modifier = Modifier.testTag("routine-sound-switch"),
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(strings.routinesFieldVibrate, modifier = Modifier.weight(1f), fontSize = 13.sp)
                    Switch(
                        checked = draft.vibrateEnabled,
                        onCheckedChange = { draft = draft.copy(vibrateEnabled = it) },
                        modifier = Modifier.testTag("routine-vibrate-switch"),
                    )
                }

                RoutineFormSectionTitle(strings.routinesFieldMyAlarm, palette)
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    for (mode in listOf("inherit", "full_screen", "notification", "none")) {
                        RoutineSelectPill(
                            label = routineAlarmModeLabel(mode, strings),
                            selected = draft.myAlarmMode == mode,
                            role = Role.RadioButton,
                            testTag = "routine-my-alarm-$mode",
                            onClick = { draft = draft.copy(myAlarmMode = mode) },
                        )
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(strings.routinesFieldCourtesy, fontSize = 13.sp)
                        Text(
                            strings.routinesFieldCourtesyHint,
                            fontSize = 11.sp,
                            color = palette.mutedForeground,
                        )
                    }
                    Switch(
                        checked = draft.courtesyPush,
                        onCheckedChange = { draft = draft.copy(courtesyPush = it) },
                        modifier = Modifier.testTag("routine-courtesy-switch"),
                    )
                }

                if (routine != null) {
                    RoutineFormSectionTitle(strings.routinesFieldParticipants, palette)
                    for (participant in routine.participants) {
                        Row(
                            modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                participant.displayName?.takeIf { it.isNotBlank() } ?: "—",
                                fontSize = 13.sp,
                                color = palette.foreground,
                                modifier = Modifier.weight(1f),
                            )
                            if (participant.isCreator) {
                                RoutineTag(strings.routinesCreatorTag, palette)
                            }
                            if (participant.userId != null && participant.userId == userId) {
                                RoutineTag(strings.routinesYouTag, palette)
                            }
                            if (canManage && participant.userId != null && !participant.isCreator) {
                                IconButton(
                                    onClick = { onRemoveParticipant(routine, participant.userId) },
                                    modifier = Modifier
                                        .size(44.dp)
                                        .testTag("routine-participant-remove-${participant.userId}"),
                                ) {
                                    Icon(
                                        Icons.Filled.Close,
                                        contentDescription = strings.routinesRemoveParticipant.replace(
                                            "{name}",
                                            participant.displayName.orEmpty(),
                                        ),
                                        tint = palette.mutedForeground,
                                    )
                                }
                            }
                        }
                    }
                    if (canManage) {
                        val excluded = routineRemoveCandidateIds(routine)
                        val matches = filterRoutineCandidates(candidates, participantQuery, excluded)
                        OutlinedTextField(
                            value = participantQuery,
                            onValueChange = { participantQuery = it },
                            label = { Text(strings.routinesParticipantSearch) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth().testTag("routine-participant-search"),
                        )
                        if (candidates.isEmpty()) {
                            Text(
                                strings.routinesNoPeople,
                                fontSize = 12.sp,
                                color = palette.mutedForeground,
                            )
                        } else if (matches.isEmpty() && participantQuery.isNotBlank()) {
                            Text(
                                strings.routinesNoPeople,
                                fontSize = 12.sp,
                                color = palette.mutedForeground,
                            )
                        } else {
                            for (candidate in matches) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 44.dp)
                                        .clickable(role = Role.Button) {
                                            onAddParticipant(routine, candidate)
                                            participantQuery = ""
                                        }
                                        .testTag("routine-participant-add-${candidate.id}")
                                        .padding(horizontal = 4.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Text(
                                        candidate.displayName,
                                        fontSize = 13.sp,
                                        color = palette.foreground,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Text("+", fontSize = 14.sp, fontWeight = FontWeight.Bold, color = palette.accent)
                                }
                            }
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (routine.state == "paused") {
                            OutlinedButton(
                                onClick = { onResume(routine) },
                                enabled = !busy,
                                modifier = Modifier.heightIn(min = 44.dp).testTag("routine-pause-toggle"),
                            ) {
                                Text(strings.routinesResume, fontSize = 12.sp)
                            }
                        } else if (routine.state == "active") {
                            OutlinedButton(
                                onClick = { onPause(routine) },
                                enabled = !busy,
                                modifier = Modifier.heightIn(min = 44.dp).testTag("routine-pause-toggle"),
                            ) {
                                Text(strings.routinesPause, fontSize = 12.sp)
                            }
                        }
                        if (!isCreator) {
                            TextButton(
                                onClick = { onLeaveRequest(routine) },
                                enabled = !busy,
                                modifier = Modifier.heightIn(min = 44.dp).testTag("routine-leave"),
                            ) {
                                Text(strings.routinesLeave, fontSize = 12.sp, color = palette.mutedForeground)
                            }
                        }
                    }

                    RoutineFormSectionTitle(strings.routinesHistory, palette)
                    if (history.isEmpty()) {
                        Text(
                            strings.routinesHistoryEmpty,
                            fontSize = 12.sp,
                            color = palette.mutedForeground,
                            modifier = Modifier.testTag("routine-history-empty"),
                        )
                    } else {
                        val seenTakes = mutableSetOf<String>()
                        for (entry in history) {
                            val key = "${entry.occurrenceDate}|${entry.scheduledTime}"
                            val latestForTake = seenTakes.add(key)
                            RoutineHistoryRow(
                                entry = entry,
                                routine = routine,
                                strings = strings,
                                palette = palette,
                                locale = locale,
                                showCorrection = latestForTake,
                                onCorrect = { onCorrectEntry(entry) },
                            )
                        }
                    }
                }
            }
        },
        confirmButton = {
            DialogConfirmButton(
                label = if (busy) strings.routinesSaved else strings.save,
                onClick = {
                    val validation = validateRoutineDraft(draft, maxTimes)
                    if (validation != null) {
                        localError = routineDraftErrorText(validation, strings, maxTimes)
                    } else {
                        localError = null
                        onSave(draft)
                    }
                },
                enabled = !busy,
                testTag = "routine-save",
            )
        },
        dismissButton = {
            DialogDismissButton(
                label = strings.cancel,
                onClick = onDismiss,
                enabled = !busy,
                testTag = "routine-cancel",
            )
        },
        leadingButton = if (routine != null) {
            {
                DialogDismissButton(
                    label = strings.routinesDelete,
                    onClick = { onDeleteRequest(routine) },
                    enabled = !busy,
                    testTag = "routine-delete",
                )
            }
        } else {
            null
        },
    )
}

@Composable
private fun RoutineFormSectionTitle(text: String, palette: Palette) {
    Text(
        text,
        fontSize = 11.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = 0.6.sp,
        color = palette.mutedForeground,
        modifier = Modifier.padding(top = 6.dp),
    )
}

@Composable
private fun RoutineTag(text: String, palette: Palette) {
    Text(
        text,
        fontSize = 10.sp,
        fontWeight = FontWeight.SemiBold,
        color = palette.mutedForeground,
        modifier = Modifier
            .background(palette.muted, RoundedCornerShape(999.dp))
            .padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

@Composable
private fun RoutineSelectPill(
    label: String,
    selected: Boolean,
    role: Role,
    testTag: String,
    onClick: () -> Unit,
) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(999.dp)
    Row(
        modifier = Modifier
            .heightIn(min = 44.dp)
            .background(if (selected) palette.accent.copy(alpha = 0.16f) else palette.muted, shape)
            .border(
                if (selected) 2.dp else 1.dp,
                if (selected) palette.accent else palette.border,
                shape,
            )
            .clickable(role = role, onClick = onClick)
            .testTag(testTag)
            .padding(horizontal = 12.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            label,
            fontSize = 12.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
            color = palette.foreground,
        )
    }
}

@Composable
private fun RoutineHistoryRow(
    entry: RoutineHistoryEntryDto,
    routine: RoutineDto,
    strings: Strings,
    palette: Palette,
    locale: String,
    showCorrection: Boolean,
    onCorrect: () -> Unit,
) {
    val tz = routine.tz
    val source = when (entry.source) {
        "correction" -> strings.routinesSourceCorrection
        "auto_missed" -> strings.routinesSourceAutoMissed
        "late_sync" -> strings.routinesSourceLateSync
        else -> strings.routinesSourceManual
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.muted.copy(alpha = 0.5f), RoundedCornerShape(12.dp))
            .padding(10.dp)
            .testTag("routine-history-${entry.id}"),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                "${formatRoutineDate(entry.occurrenceDate, locale)} · ${formatRoutineTime(entry.scheduledTime, locale)}",
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.foreground,
                modifier = Modifier.weight(1f),
            )
            Text(
                occurrenceStateLabel(entry.toState, strings),
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = if (entry.toState == "done") palette.success else palette.destructive,
            )
        }
        val transition = entry.fromState?.let {
            "${occurrenceStateLabel(it, strings)} → ${occurrenceStateLabel(entry.toState, strings)}"
        }
        val actor = entry.actorName?.takeIf { it.isNotBlank() }
        Text(
            listOfNotNull(
                transition,
                actor,
                source,
                formatRoutineInstant(entry.createdAt, tz, locale),
            ).joinToString(" · "),
            fontSize = 11.sp,
            color = palette.mutedForeground,
        )
        entry.note?.takeIf { it.isNotBlank() }?.let { note ->
            Text(note, fontSize = 12.sp, color = palette.foreground)
        }
        if (showCorrection) {
            TextButton(
                onClick = onCorrect,
                modifier = Modifier.heightIn(min = 44.dp).testTag("routine-history-correct-${entry.id}"),
            ) {
                Text(strings.routinesHistoryCorrect, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
internal fun RoutineCorrectionDialog(
    request: CorrectionRequest,
    strings: Strings,
    onDismiss: () -> Unit,
    onConfirm: (String, String) -> Unit,
) {
    val palette = LocalPalette.current
    var target by remember(request) {
        mutableStateOf(if (request.currentState == "done") "skipped" else "done")
    }
    var note by remember(request) { mutableStateOf("") }
    AppAlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(strings.routinesCorrectTitle) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    strings.routinesCorrectConfirm
                        .replace("{from}", occurrenceStateLabel(request.currentState, strings))
                        .replace("{to}", occurrenceStateLabel(target, strings)),
                    fontSize = 13.sp,
                    color = palette.mutedForeground,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (state in listOf("done", "skipped", "missed")) {
                        RoutineSelectPill(
                            label = occurrenceStateLabel(state, strings),
                            selected = target == state,
                            role = Role.RadioButton,
                            testTag = "routine-correct-target-$state",
                            onClick = { target = state },
                        )
                    }
                }
                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it },
                    label = { Text(strings.routinesCorrectNote) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().testTag("routine-correct-note"),
                )
            }
        },
        confirmButton = {
            DialogConfirmButton(
                label = strings.routinesHistoryCorrect,
                onClick = { onConfirm(target, note) },
                enabled = target != request.currentState,
                testTag = "routine-correct-confirm",
            )
        },
        dismissButton = {
            DialogDismissButton(label = strings.cancel, onClick = onDismiss)
        },
    )
}
