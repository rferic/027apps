package com.rferic.zero27apps.ui.screens

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Button
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.RoutineCandidateDto
import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.data.RoutineHistoryEntryDto
import com.rferic.zero27apps.data.RoutineOccurrenceDto
import com.rferic.zero27apps.routines.QueuedRoutineAction
import com.rferic.zero27apps.routines.RoutineActions
import com.rferic.zero27apps.routines.RoutineAlarmCapabilities
import com.rferic.zero27apps.routines.RoutineAlarmScheduler
import com.rferic.zero27apps.routines.RoutineOfflineQueue
import com.rferic.zero27apps.routines.RoutineSnapshot
import com.rferic.zero27apps.routines.RoutineSnapshotStore
import com.rferic.zero27apps.routines.RoutineSync
import com.rferic.zero27apps.routines.RoutineSyncWorker
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.components.ModuleLogo
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.routines.RoutineCategoryChip
import com.rferic.zero27apps.ui.routines.routineCategoryLabel
import com.rferic.zero27apps.ui.theme.LocalPalette
import com.rferic.zero27apps.ui.theme.Palette
import kotlinx.coroutines.launch

private enum class RoutinesTab { TODAY, ROUTINES }

internal data class CorrectionRequest(
    val routineId: String,
    val date: String,
    val time: String,
    val currentState: String,
)

/**
 * The Routines module in the app: today's takes (Ahora / Más tarde / Hechas),
 * the routine list, the create/edit sheet with history and participants, the
 * permissions card and the local alarm wiring. Offline actions are optimistic
 * and queued; every change rebuilds the 48 h alarm queue from the snapshot.
 */
@Composable
fun RoutinesScreen(
    api: ApiClient,
    userId: String?,
    userName: String? = null,
    locale: String,
    timezone: String = "UTC",
    moduleName: String = "Routines",
    moduleIconUrl: String? = null,
    moduleIconHeaders: Map<String, String> = emptyMap(),
    onBack: () -> Unit,
    startAction: String? = null,
    onStartConsumed: () -> Unit = {},
    nowProvider: () -> Long = { System.currentTimeMillis() },
) {
    val context = LocalContext.current.applicationContext
    val strings = LocalStrings.current
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    val store = remember { RoutineSnapshotStore(context) }
    var snapshot by remember { mutableStateOf(RoutineSync.forUser(userId, store.read())) }
    var tab by rememberSaveable { mutableStateOf("today") }
    var loading by remember { mutableStateOf(true) }
    var notice by remember { mutableStateOf<String?>(null) }
    var caps by remember { mutableStateOf(RoutineAlarmScheduler.capabilities(context)) }
    var now by remember { mutableLongStateOf(nowProvider()) }
    var creating by rememberSaveable { mutableStateOf(false) }
    var sheetRoutineId by rememberSaveable { mutableStateOf<String?>(null) }
    var sheetBusy by remember { mutableStateOf(false) }
    var sheetError by remember { mutableStateOf<String?>(null) }
    var history by remember { mutableStateOf<List<RoutineHistoryEntryDto>>(emptyList()) }
    var candidates by remember { mutableStateOf<List<RoutineCandidateDto>>(emptyList()) }
    var confirmDelete by remember { mutableStateOf<RoutineDto?>(null) }
    var confirmLeave by remember { mutableStateOf<RoutineDto?>(null) }
    var correction by remember { mutableStateOf<CorrectionRequest?>(null) }

    fun refreshPermissionState() {
        caps = RoutineAlarmScheduler.capabilities(context)
        now = nowProvider()
    }

    fun resync(showError: Boolean = false) {
        scope.launch {
            now = nowProvider()
            val result = RoutineSync.perform(
                api = api,
                store = store,
                context = context,
                locale = locale,
                nowMs = now,
                meUserId = userId,
                meName = userName,
            )
            snapshot = result.snapshot
            if (result.networkError && showError) notice = strings.routinesOffline
            refreshPermissionState()
        }
    }

    LaunchedEffect(startAction) {
        if (startAction == "new_routine") {
            creating = true
            onStartConsumed()
        }
    }

    LaunchedEffect(Unit) {
        snapshot = RoutineSync.forUser(userId, store.read())
        loading = snapshot.routines.isEmpty() && snapshot.lastSyncAt == 0L
        RoutineSyncWorker.schedule(context)
        resync(showError = false)
        loading = false
    }

    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                refreshPermissionState()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    fun doAction(
        kind: String,
        occurrence: RoutineOccurrenceDto,
        state: String? = null,
    ) {
        scope.launch {
            now = nowProvider()
            val performed = RoutineActions.perform(
                context = context,
                kind = kind,
                routineId = occurrence.routineId,
                date = occurrence.date,
                time = occurrence.time,
                state = state,
                nowMs = now,
                api = api,
            )
            snapshot = store.read()
            if (!performed.queued && performed.action == null && kind == QueuedRoutineAction.SNOOZE) {
                notice = strings.routinesErrorSnoozeLimit
            } else if (performed.queued) {
                notice = strings.routinesOffline
            } else {
                notice = null
            }
            refreshPermissionState()
        }
    }

    fun openRoutine(routine: RoutineDto) {
        sheetRoutineId = routine.id
        creating = false
        sheetError = null
        history = emptyList()
        scope.launch {
            runCatching { api.routineCandidates() }.onSuccess { candidates = it }
            runCatching { api.routineHistory(routine.id, limit = 50) }
                .onSuccess { history = it.history }
        }
    }

    fun saveDraft(draft: RoutineDraft) {
        scope.launch {
            sheetBusy = true
            sheetError = null
            try {
                if (draft.id == null) {
                    val created = api.routineCreate(routineCreateBody(draft))
                    if (draft.myAlarmMode != "inherit" || !draft.courtesyPush) {
                        runCatching {
                            api.routinePreferences(
                                created.id,
                                routinePreferencesBody(draft.myAlarmMode, draft.courtesyPush),
                            )
                        }
                    }
                    creating = false
                    notice = strings.routinesCreated
                } else {
                    api.routineUpdate(draft.id, routineUpdateBody(draft))
                    val existing = snapshot.routine(draft.id)
                    if (existing != null &&
                        (existing.myPreference.alarmMode != draft.myAlarmMode ||
                            existing.myPreference.courtesyPush != draft.courtesyPush)
                    ) {
                        api.routinePreferences(
                            draft.id,
                            routinePreferencesBody(draft.myAlarmMode, draft.courtesyPush),
                        )
                    }
                    sheetRoutineId = null
                    notice = strings.routinesSaved
                }
                resync()
            } catch (error: ApiException) {
                sheetError = if (error.network) strings.routinesOffline else strings.routinesErrorGeneric
                resync()
            } catch (_: Throwable) {
                sheetError = strings.routinesErrorGeneric
            } finally {
                sheetBusy = false
            }
        }
    }

    fun setPaused(routine: RoutineDto, paused: Boolean) {
        scope.launch {
            sheetBusy = true
            sheetError = null
            try {
                val updated = if (paused) api.routinePause(routine.id) else api.routineResume(routine.id)
                snapshot = store.update { current ->
                    current.copy(routines = current.routines.map { if (it.id == updated.id) updated else it })
                }
                RoutineAlarmScheduler.scheduleNext(context, nowProvider())
                resync()
            } catch (error: ApiException) {
                sheetError = if (error.network) strings.routinesOffline else strings.routinesErrorGeneric
            } finally {
                sheetBusy = false
            }
        }
    }

    fun deleteRoutine(routine: RoutineDto) {
        scope.launch {
            sheetBusy = true
            try {
                api.routineDelete(routine.id)
                snapshot = store.update { current ->
                    current.copy(
                        routines = current.routines.filterNot { it.id == routine.id },
                        today = current.today.copy(
                            occurrences = current.today.occurrences.filterNot { it.routineId == routine.id },
                        ),
                    )
                }
                RoutineAlarmScheduler.scheduleNext(context, nowProvider())
                confirmDelete = null
                sheetRoutineId = null
                notice = strings.routinesDeleted
                resync()
            } catch (error: ApiException) {
                sheetError = if (error.network) strings.routinesOffline else strings.routinesErrorGeneric
            } finally {
                sheetBusy = false
            }
        }
    }

    fun leaveRoutine(routine: RoutineDto) {
        scope.launch {
            sheetBusy = true
            try {
                api.routineLeave(routine.id)
                snapshot = store.update { current ->
                    current.copy(
                        routines = current.routines.filterNot { it.id == routine.id },
                        today = current.today.copy(
                            occurrences = current.today.occurrences.filterNot { it.routineId == routine.id },
                        ),
                    )
                }
                RoutineAlarmScheduler.scheduleNext(context, nowProvider())
                confirmLeave = null
                sheetRoutineId = null
                notice = strings.routinesLeaveDone
                resync()
            } catch (error: ApiException) {
                sheetError = if (error.network) strings.routinesOffline else strings.routinesErrorGeneric
            } finally {
                sheetBusy = false
            }
        }
    }

    fun addParticipant(routine: RoutineDto, candidate: RoutineCandidateDto) {
        scope.launch {
            sheetBusy = true
            try {
                val updated = api.routineAddParticipant(routine.id, candidate.id)
                snapshot = store.update { current ->
                    current.copy(routines = current.routines.map { if (it.id == updated.id) updated else it })
                }
            } catch (error: ApiException) {
                sheetError = if (error.network) strings.routinesOffline else strings.routinesErrorGeneric
            } finally {
                sheetBusy = false
            }
        }
    }

    fun removeParticipant(routine: RoutineDto, participantUserId: String) {
        scope.launch {
            sheetBusy = true
            try {
                val updated = api.routineRemoveParticipant(routine.id, participantUserId)
                snapshot = store.update { current ->
                    current.copy(routines = current.routines.map { if (it.id == updated.id) updated else it })
                }
            } catch (error: ApiException) {
                sheetError = if (error.network) strings.routinesOffline else strings.routinesErrorGeneric
            } finally {
                sheetBusy = false
            }
        }
    }

    fun submitCorrection(request: CorrectionRequest, state: String, note: String) {
        scope.launch {
            now = nowProvider()
            RoutineActions.perform(
                context = context,
                kind = QueuedRoutineAction.CORRECT,
                routineId = request.routineId,
                date = request.date,
                time = request.time,
                state = state,
                note = note.takeIf { it.isNotBlank() },
                nowMs = now,
                api = api,
            )
            snapshot = store.read()
            correction = null
            notice = strings.routinesSavedCorrection
            runCatching { api.routineHistory(request.routineId, limit = 50) }
                .onSuccess { history = it.history }
        }
    }

    Scaffold(
        modifier = Modifier.fillMaxSize(),
        containerColor = Color.Transparent,
        floatingActionButton = {
            FloatingActionButton(
                onClick = {
                    creating = true
                    sheetError = null
                },
                containerColor = palette.accent,
                contentColor = palette.accentForeground,
                modifier = Modifier
                    .testTag("routine-new-fab")
                    .semantics { contentDescription = strings.routinesNew },
            ) {
                Icon(Icons.Filled.Add, contentDescription = strings.routinesNew)
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                IconButton(
                    onClick = onBack,
                    modifier = Modifier.testTag("routines-back"),
                ) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = strings.back)
                }
                ModuleLogo(
                    url = moduleIconUrl,
                    headers = moduleIconHeaders,
                    size = 32.dp,
                    fallback = "Routines",
                    accent = palette.accent,
                )
                Text(
                    moduleName,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.foreground,
                    modifier = Modifier.weight(1f),
                )
                if (loading) LoadingIndicator(size = 18.dp)
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .selectableGroup(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                RoutineTabPill(
                    label = strings.routinesTabToday,
                    selected = tab == "today",
                    testTag = "routines-tab-today",
                    onClick = { tab = "today" },
                    modifier = Modifier.weight(1f),
                )
                RoutineTabPill(
                    label = strings.routinesTabRoutines,
                    selected = tab == "routines",
                    testTag = "routines-tab-routines",
                    onClick = { tab = "routines" },
                    modifier = Modifier.weight(1f),
                )
            }

            notice?.let { message ->
                Text(
                    message,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    color = palette.mutedForeground,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(palette.muted, RoundedCornerShape(10.dp))
                        .padding(horizontal = 12.dp, vertical = 8.dp)
                        .testTag("routines-notice"),
                )
            }

            if (!caps.notificationsAllowed || !caps.exactAlarmsAllowed || !caps.fullScreenAllowed) {
                RoutinePermissionCard(caps = caps, strings = strings, palette = palette, onOpen = { action ->
                    openRoutineSettings(context, action)
                })
            }

            when (tab) {
                "today" -> RoutineTodayTab(
                    snapshot = snapshot,
                    strings = strings,
                    palette = palette,
                    locale = locale,
                    nowMs = now,
                    loading = loading,
                    onDone = { occurrence -> doAction(QueuedRoutineAction.RESOLVE, occurrence, "done") },
                    onSkipped = { occurrence -> doAction(QueuedRoutineAction.RESOLVE, occurrence, "skipped") },
                    onSnooze = { occurrence -> doAction(QueuedRoutineAction.SNOOZE, occurrence) },
                    onDismiss = { occurrence -> doAction(QueuedRoutineAction.DISMISS, occurrence) },
                    onCorrect = { occurrence, routine ->
                        correction = CorrectionRequest(
                            routineId = occurrence.routineId,
                            date = occurrence.date,
                            time = occurrence.time,
                            currentState = effectiveOccurrenceState(
                                occurrence,
                                now,
                                snapshot.missedAfterMinutes,
                                routine,
                            ),
                        )
                    },
                    onNew = { creating = true },
                )
                else -> RoutineListTab(
                    snapshot = snapshot,
                    strings = strings,
                    palette = palette,
                    locale = locale,
                    onOpen = { routine -> openRoutine(routine) },
                    onNew = { creating = true },
                )
            }
        }
    }

    val editing = sheetRoutineId?.let { id -> snapshot.routine(id) }
    if (creating || editing != null) {
        RoutineFormSheet(
            routine = if (creating) null else editing,
            snapshot = snapshot,
            strings = strings,
            palette = palette,
            locale = locale,
            timezone = timezone,
            userId = userId,
            candidates = candidates,
            history = history,
            busy = sheetBusy,
            error = sheetError,
            onDismiss = {
                if (!sheetBusy) {
                    creating = false
                    sheetRoutineId = null
                    sheetError = null
                }
            },
            onSave = ::saveDraft,
            onPause = { routine -> setPaused(routine, true) },
            onResume = { routine -> setPaused(routine, false) },
            onDeleteRequest = { routine -> confirmDelete = routine },
            onLeaveRequest = { routine -> confirmLeave = routine },
            onAddParticipant = ::addParticipant,
            onRemoveParticipant = ::removeParticipant,
            onCorrectEntry = { entry ->
                if (editing != null) {
                    correction = CorrectionRequest(
                        routineId = editing.id,
                        date = entry.occurrenceDate,
                        time = entry.scheduledTime,
                        currentState = entry.toState,
                    )
                }
            },
        )
    }

    confirmDelete?.let { routine ->
        AppAlertDialog(
            onDismissRequest = { if (!sheetBusy) confirmDelete = null },
            title = { Text(strings.routinesDelete) },
            text = { Text(strings.routinesDeleteConfirm) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.routinesDelete,
                    onClick = { deleteRoutine(routine) },
                    destructive = true,
                    enabled = !sheetBusy,
                )
            },
            dismissButton = {
                DialogDismissButton(label = strings.cancel, onClick = { if (!sheetBusy) confirmDelete = null })
            },
        )
    }

    confirmLeave?.let { routine ->
        AppAlertDialog(
            onDismissRequest = { if (!sheetBusy) confirmLeave = null },
            title = { Text(strings.routinesLeave) },
            text = { Text(strings.routinesLeaveConfirm) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.routinesLeave,
                    onClick = { leaveRoutine(routine) },
                    destructive = true,
                    enabled = !sheetBusy,
                )
            },
            dismissButton = {
                DialogDismissButton(label = strings.cancel, onClick = { if (!sheetBusy) confirmLeave = null })
            },
        )
    }

    val conflict = snapshot.conflicts.lastOrNull()
    if (conflict != null) {
        val message = when (conflict.kind) {
            "occurrence_closed", "occurrence_open" -> {
                val winner = conflict.winnerState?.let { occurrenceStateLabel(it, strings) }
                if (winner != null) "${strings.routinesErrorClosed} ($winner)" else strings.routinesErrorClosed
            }
            "snooze_limit_reached" -> strings.routinesErrorSnoozeLimit
            else -> strings.routinesErrorGeneric
        }
        AppAlertDialog(
            onDismissRequest = {
                snapshot = store.update { current -> current.copy(conflicts = current.conflicts.dropLast(1)) }
            },
            title = { Text(strings.routinesTabRoutines) },
            text = { Text(message) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.routinesClose,
                    onClick = {
                        snapshot = store.update { current -> current.copy(conflicts = current.conflicts.dropLast(1)) }
                    },
                )
            },
        )
    }

    correction?.let { request ->
        RoutineCorrectionDialog(
            request = request,
            strings = strings,
            onDismiss = { correction = null },
            onConfirm = { state, note -> submitCorrection(request, state, note) },
        )
    }
}

@Composable
private fun RoutineTabPill(
    label: String,
    selected: Boolean,
    testTag: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(12.dp)
    Box(
        modifier = modifier
            .heightIn(min = 44.dp)
            .background(if (selected) palette.accent else palette.surface, shape)
            .border(1.dp, if (selected) palette.accent else palette.border, shape)
            .selectable(selected = selected, role = Role.Tab, onClick = onClick)
            .testTag(testTag)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (selected) palette.accentForeground else palette.foreground,
        )
    }
}

private enum class PermissionAction { NOTIFICATIONS, EXACT, FULL_SCREEN }

private fun openRoutineSettings(context: android.content.Context, action: PermissionAction) {
    val intent = when (action) {
        PermissionAction.NOTIFICATIONS -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        PermissionAction.EXACT -> if (Build.VERSION.SDK_INT >= 31) {
            Intent(
                Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.parse("package:${context.packageName}"),
            )
        } else {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
        }
        PermissionAction.FULL_SCREEN -> if (Build.VERSION.SDK_INT >= 34) {
            Intent(
                Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                Uri.parse("package:${context.packageName}"),
            )
        } else {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
        }
    }
    runCatching {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    }
}

@Composable
private fun RoutinePermissionCard(
    caps: RoutineAlarmCapabilities,
    strings: Strings,
    palette: Palette,
    onOpen: (PermissionAction) -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.warning.copy(alpha = 0.10f), RoundedCornerShape(14.dp))
            .border(1.dp, palette.warning.copy(alpha = 0.45f), RoundedCornerShape(14.dp))
            .padding(12.dp)
            .testTag("routines-permission-card"),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        val rows = buildList {
            if (!caps.notificationsAllowed) {
                add(Triple(strings.routinesPermissionNotifications, "notifications", PermissionAction.NOTIFICATIONS))
            }
            if (!caps.exactAlarmsAllowed) {
                add(Triple(strings.routinesPermissionExact, "exact", PermissionAction.EXACT))
            }
            if (!caps.fullScreenAllowed) {
                add(Triple(strings.routinesPermissionFullScreen, "full-screen", PermissionAction.FULL_SCREEN))
            }
        }
        for ((message, tag, action) in rows) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(message, fontSize = 12.sp, color = palette.foreground)
                TextButton(
                    onClick = { onOpen(action) },
                    modifier = Modifier
                        .heightIn(min = 44.dp)
                        .testTag("routines-permission-$tag"),
                ) {
                    Text(strings.routinesPermissionOpenSettings, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
private fun RoutineTodayTab(
    snapshot: RoutineSnapshot,
    strings: Strings,
    palette: Palette,
    locale: String,
    nowMs: Long,
    loading: Boolean,
    onDone: (RoutineOccurrenceDto) -> Unit,
    onSkipped: (RoutineOccurrenceDto) -> Unit,
    onSnooze: (RoutineOccurrenceDto) -> Unit,
    onDismiss: (RoutineOccurrenceDto) -> Unit,
    onCorrect: (RoutineOccurrenceDto, RoutineDto?) -> Unit,
    onNew: () -> Unit,
) {
    val occurrences = sortRoutineOccurrences(snapshot.today.occurrences, snapshot.routines)
    val summary = routineSummary(occurrences, nowMs, snapshot.missedAfterMinutes, snapshot.routines)
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 96.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (loading && occurrences.isEmpty()) {
            Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
                LoadingIndicator()
            }
            return@Column
        }
        if (occurrences.isEmpty()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.surface, RoundedCornerShape(16.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                    .padding(16.dp)
                    .testTag("routines-empty-today"),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(strings.routinesEmptyToday, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                Text(strings.routinesEmptyTodayBody, fontSize = 12.sp, color = palette.mutedForeground)
                TextButton(onClick = onNew, modifier = Modifier.heightIn(min = 44.dp)) {
                    Text(strings.routinesNew, fontWeight = FontWeight.SemiBold)
                }
            }
            return@Column
        }
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(palette.surface, RoundedCornerShape(16.dp))
                .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                .padding(14.dp)
                .testTag("routines-summary"),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                routineSummaryLine(summary, strings),
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = palette.foreground,
            )
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(6.dp)
                    .background(palette.muted, RoundedCornerShape(999.dp)),
            ) {
                Box(
                    Modifier
                        .fillMaxWidth(summary.progress.coerceIn(0f, 1f))
                        .height(6.dp)
                        .background(palette.accent, RoundedCornerShape(999.dp)),
                )
            }
        }
        val sections = listOf(
            RoutineSection.NOW to strings.routinesNow,
            RoutineSection.LATER to strings.routinesLater,
            RoutineSection.DONE to strings.routinesDone,
        )
        for ((section, title) in sections) {
            val items = occurrences.filter { occurrence ->
                val routine = snapshot.routines.firstOrNull { it.id == occurrence.routineId }
                routineSection(occurrence, nowMs, snapshot.missedAfterMinutes, routine) == section
            }
            if (items.isEmpty()) continue
            Text(
                title,
                fontSize = 11.sp,
                letterSpacing = 1.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.mutedForeground,
                modifier = Modifier.padding(top = 4.dp).testTag("routines-section-${section.name.lowercase()}"),
            )
            for (occurrence in items) {
                val routine = snapshot.routines.firstOrNull { it.id == occurrence.routineId }
                RoutineOccurrenceCard(
                    occurrence = occurrence,
                    routine = routine,
                    snapshot = snapshot,
                    strings = strings,
                    palette = palette,
                    locale = locale,
                    nowMs = nowMs,
                    onDone = { onDone(occurrence) },
                    onSkipped = { onSkipped(occurrence) },
                    onSnooze = { onSnooze(occurrence) },
                    onDismiss = { onDismiss(occurrence) },
                    onCorrect = { onCorrect(occurrence, routine) },
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RoutineOccurrenceCard(
    occurrence: RoutineOccurrenceDto,
    routine: RoutineDto?,
    snapshot: RoutineSnapshot,
    strings: Strings,
    palette: Palette,
    locale: String,
    nowMs: Long,
    onDone: () -> Unit,
    onSkipped: () -> Unit,
    onSnooze: () -> Unit,
    onDismiss: () -> Unit,
    onCorrect: () -> Unit,
) {
    val effectiveState = effectiveOccurrenceState(occurrence, nowMs, snapshot.missedAfterMinutes, routine)
    val missed = effectiveState == "missed"
    val tz = routine?.tz ?: "UTC"
    val tag = "routine-take-${occurrence.routineId}-${occurrence.time.replace(":", "")}"
    val resolvedTime = formatRoutineInstant(occurrence.resolvedAt, tz, locale)
    val snoozesLeft = (snapshot.snoozeMax - occurrence.my.snoozeCount).coerceAtLeast(0)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(
                1.dp,
                if (missed) palette.destructive.copy(alpha = 0.55f) else palette.border,
                RoundedCornerShape(16.dp),
            )
            .padding(14.dp)
            .testTag(tag),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                formatRoutineTime(occurrence.time, locale),
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                color = if (missed) palette.destructive else palette.foreground,
            )
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    occurrence.title,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.foreground,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                RoutineCategoryChip(
                    category = occurrence.category,
                    label = routineCategoryLabel(occurrence.category, locale, snapshot.categories),
                )
            }
            Text(
                occurrenceStateLabel(effectiveState, strings),
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = when (effectiveState) {
                    "done" -> palette.success
                    "skipped", "missed" -> palette.destructive
                    else -> palette.accent
                },
                modifier = Modifier
                    .background(palette.muted, RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 3.dp)
                    .testTag("$tag-state"),
            )
        }
        if (occurrence.state != "pending") {
            val who = occurrence.resolvedByName?.takeIf { it.isNotBlank() } ?: strings.routinesYouTag
            val whenText = resolvedTime?.let { " · $it" }.orEmpty()
            Text(
                "$who$whenText",
                fontSize = 12.sp,
                color = palette.mutedForeground,
                modifier = Modifier.testTag("$tag-actor"),
            )
        } else if (missed) {
            Text(strings.routinesOverdue, fontSize = 12.sp, color = palette.destructive)
        }
        val snoozedUntil = occurrence.my.snoozedUntil?.let {
            val until = formatRoutineInstant(it, tz, locale)
            if (until != null) strings.routinesAlarmSnoozed.replace("{time}", until) else null
        }
        if (occurrence.state == "pending" && snoozedUntil != null) {
            Text(snoozedUntil, fontSize = 11.sp, color = palette.mutedForeground)
        }
        if (occurrence.state == "pending") {
            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Button(
                    onClick = onDone,
                    modifier = Modifier.heightIn(min = 44.dp).testTag("$tag-done"),
                ) {
                    Text(strings.routinesMarkDone, fontSize = 12.sp)
                }
                OutlinedButton(
                    onClick = onSkipped,
                    modifier = Modifier.heightIn(min = 44.dp).testTag("$tag-skipped"),
                ) {
                    Text(strings.routinesMarkSkipped, fontSize = 12.sp)
                }
                if (!missed) {
                    OutlinedButton(
                        onClick = onSnooze,
                        enabled = snoozesLeft > 0,
                        modifier = Modifier.heightIn(min = 44.dp).testTag("$tag-snooze"),
                    ) {
                        Text(
                            strings.routinesSnooze.replace("{minutes}", snapshot.snoozeMinutes.toString()),
                            fontSize = 12.sp,
                        )
                    }
                }
                if (occurrence.my.snoozeCount > 0 && !missed) {
                    Text(
                        strings.routinesSnoozesLeft.replace("{count}", snoozesLeft.toString()),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                        modifier = Modifier.align(Alignment.CenterVertically),
                    )
                }
                TextButton(
                    onClick = onDismiss,
                    modifier = Modifier.heightIn(min = 44.dp).testTag("$tag-dismiss"),
                ) {
                    Text(strings.routinesDismiss, fontSize = 12.sp, color = palette.mutedForeground)
                }
            }
        } else {
            TextButton(
                onClick = onCorrect,
                modifier = Modifier.heightIn(min = 44.dp).testTag("$tag-correct"),
            ) {
                Text(strings.routinesHistoryCorrect, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
private fun RoutineListTab(
    snapshot: RoutineSnapshot,
    strings: Strings,
    palette: Palette,
    locale: String,
    onOpen: (RoutineDto) -> Unit,
    onNew: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 96.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (snapshot.routines.isEmpty()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.surface, RoundedCornerShape(16.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                    .padding(16.dp)
                    .testTag("routines-empty-list"),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(strings.routinesEmptyRoutines, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                Text(strings.routinesEmptyRoutinesBody, fontSize = 12.sp, color = palette.mutedForeground)
                TextButton(onClick = onNew, modifier = Modifier.heightIn(min = 44.dp)) {
                    Text(strings.routinesNew, fontWeight = FontWeight.SemiBold)
                }
            }
            return@Column
        }
        for (routine in snapshot.routines) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(role = Role.Button) { onOpen(routine) }
                    .background(palette.surface, RoundedCornerShape(16.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                    .padding(14.dp)
                    .testTag("routine-item-${routine.id}"),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        routine.title,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.foreground,
                        modifier = Modifier.weight(1f),
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        routineStateLabel(routine.state, strings),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = when (routine.state) {
                            "paused" -> palette.warning
                            "finished" -> palette.mutedForeground
                            else -> palette.accent
                        },
                        modifier = Modifier
                            .background(palette.muted, RoundedCornerShape(999.dp))
                            .padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
                RoutineCategoryChip(
                    category = routine.category,
                    label = routineCategoryLabel(routine.category, locale, snapshot.categories),
                )
                Text(
                    routineTimesSummary(routine.times, locale),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.foreground,
                )
                Text(
                    routineWeekdaysSummary(routine.weekdays, strings),
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
            }
        }
    }
}
