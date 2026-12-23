package com.rferic.zero27apps.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.DateEventDto
import com.rferic.zero27apps.ui.components.ActionDockRow
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.BottomActionDock
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.components.destructiveDockAction
import com.rferic.zero27apps.ui.components.ghostDockAction
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.components.secondaryDockAction
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * Google Calendar settings and per-event opt-in for the Dates module:
 * connect/disconnect the user's Google account, choose the default calendar,
 * see status/last sync/last error, sync now, and from an event detail select
 * the event for the user's own Google account, change its calendar or stop
 * syncing. Every event is opt-in per user; the API owns the sync rules.
 */

private fun googleErrorFrom(cause: Throwable, strings: Strings): String = when (cause) {
    is ApiException -> dateGoogleApiErrorText(cause, strings)
    else -> strings.datesErrorGeneric
}

@Composable
private fun GoogleInfoRow(label: String, value: String) {
    val palette = LocalPalette.current
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(label, fontSize = 13.sp, color = palette.mutedForeground, modifier = Modifier.weight(1f))
        Text(
            value,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            color = palette.foreground,
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun GoogleCalendarChooserSheet(
    title: String,
    options: List<DateGoogleCalendar>,
    selectedId: String?,
    confirmLabel: String,
    busy: Boolean,
    onConfirm: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    var picked by remember(options, selectedId) {
        mutableStateOf(
            selectedId?.takeIf { id -> options.any { it.id == id } } ?: options.firstOrNull()?.id,
        )
    }
    AppSheet(
        onDismissRequest = onDismiss,
        title = title,
        primaryLabel = confirmLabel,
        onPrimary = { picked?.let(onConfirm) },
        primaryEnabled = picked != null && !busy,
        secondaryLabel = strings.cancel,
        onSecondary = onDismiss,
    ) {
        if (options.isEmpty()) {
            Text(strings.datesGoogleChooseCalendar, fontSize = 13.sp, color = palette.mutedForeground)
        }
        for (option in options) {
            val selected = option.id == picked
            Row(
                Modifier
                    .fillMaxWidth()
                    .testTag("google-calendar-option-${option.id}")
                    .selectable(
                        selected = selected,
                        onClick = { picked = option.id },
                        role = Role.RadioButton,
                    )
                    .background(
                        if (selected) palette.accent.copy(alpha = 0.12f) else palette.muted,
                        RoundedCornerShape(12.dp),
                    )
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                RadioButton(selected = selected, onClick = null)
                Text(
                    dateGoogleCalendarLabel(option, strings),
                    fontSize = 14.sp,
                    color = palette.foreground,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

/**
 * Google Calendar settings/status screen: not configured, connect, connected
 * (account, default calendar, status, last sync/error, sync now, disconnect)
 * and needs_reauth (reconnect / disconnect).
 */
@Composable
internal fun DatesGoogleSettingsPane(
    api: ApiClient,
    timezone: String,
    locale: String,
    onBack: () -> Unit,
    openUrl: ((String) -> Boolean)? = null,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val launchUrl: (String) -> Boolean = openUrl ?: { url ->
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            true
        }.getOrDefault(false)
    }

    var status by remember { mutableStateOf<DateGoogleStatus?>(null) }
    var loaded by remember { mutableStateOf(false) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var calendars by remember { mutableStateOf<List<DateGoogleCalendar>>(emptyList()) }
    var calendarError by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf<String?>(null) }
    var banner by remember { mutableStateOf<String?>(null) }
    var bannerError by remember { mutableStateOf(false) }
    var chooserOpen by remember { mutableStateOf(false) }
    var confirmDisconnect by remember { mutableStateOf(false) }
    var awaitingBrowser by remember { mutableStateOf(false) }

    fun show(message: String, error: Boolean) {
        banner = message
        bannerError = error
    }

    suspend fun loadStatus(announceConnect: Boolean): Boolean {
        return try {
            val mapped = toDateGoogleStatus(api.datesGoogleStatus())
            status = mapped
            loadError = null
            if (mapped.configured && mapped.connection != null && !mapped.connection.needsReauth) {
                try {
                    calendars = toDateGoogleCalendars(api.datesGoogleCalendars())
                    calendarError = null
                } catch (cause: Throwable) {
                    if (cause is CancellationException) throw cause
                    calendarError = googleErrorFrom(cause, strings)
                }
            } else {
                calendars = emptyList()
                calendarError = null
            }
            if (announceConnect && mapped.connection != null && !mapped.connection.needsReauth) {
                show(strings.datesGoogleConnectedOk, error = false)
                awaitingBrowser = false
            }
            true
        } catch (cause: Throwable) {
            if (cause is CancellationException) throw cause
            loadError = googleErrorFrom(cause, strings)
            false
        } finally {
            loaded = true
        }
    }

    LaunchedEffect(api) {
        loadStatus(announceConnect = false)
    }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        if (loaded) {
            scope.launch { loadStatus(announceConnect = awaitingBrowser) }
        }
    }

    fun startConnect() {
        if (busy != null) return
        scope.launch {
            busy = "connect"
            try {
                val response = api.datesGoogleConnect()
                if (response.authUrl.isNotBlank() && launchUrl(response.authUrl)) {
                    awaitingBrowser = true
                    show(strings.datesGoogleConnectBrowser, error = false)
                } else {
                    show(strings.datesGoogleBrowserError, error = true)
                }
            } catch (cause: Throwable) {
                if (cause is CancellationException) throw cause
                show(googleErrorFrom(cause, strings), error = true)
            } finally {
                busy = null
            }
        }
    }

    fun selectCalendar(calendarId: String) {
        if (busy != null) return
        scope.launch {
            busy = "calendar"
            try {
                val updated = toDateGoogleConnection(api.datesGoogleSelectCalendar(calendarId))
                val current = status
                if (current != null && updated != null) {
                    status = current.copy(connection = updated)
                }
                chooserOpen = false
                show(strings.datesGoogleCalendarSaved, error = false)
            } catch (cause: Throwable) {
                if (cause is CancellationException) throw cause
                show(googleErrorFrom(cause, strings), error = true)
                if (cause is ApiException && (cause.code == "conflict" || cause.code == "not_found")) {
                    scope.launch { loadStatus(announceConnect = false) }
                }
            } finally {
                busy = null
            }
        }
    }

    fun syncNow() {
        if (busy != null) return
        scope.launch {
            busy = "sync"
            try {
                val response = api.datesGoogleSyncNow()
                val current = status
                val updated = toDateGoogleConnection(response.connection)
                if (current != null && updated != null) {
                    status = current.copy(connection = updated)
                } else {
                    loadStatus(announceConnect = false)
                }
                val outcome = dateGoogleSyncOutcome(response, strings)
                show(outcome.message, outcome.error)
            } catch (cause: Throwable) {
                if (cause is CancellationException) throw cause
                show(googleErrorFrom(cause, strings), error = true)
                scope.launch { loadStatus(announceConnect = false) }
            } finally {
                busy = null
            }
        }
    }

    fun disconnect() {
        if (busy != null) return
        scope.launch {
            busy = "disconnect"
            try {
                api.datesGoogleDisconnect()
                awaitingBrowser = false
                status = (status ?: DateGoogleStatus()).copy(connection = null)
                calendars = emptyList()
                calendarError = null
                show(strings.datesGoogleDisconnected, error = false)
                loadStatus(announceConnect = false)
            } catch (cause: Throwable) {
                if (cause is CancellationException) throw cause
                show(googleErrorFrom(cause, strings), error = true)
            } finally {
                busy = null
            }
        }
    }

    val current = status
    Column(Modifier.fillMaxSize()) {
        DatesHeader(
            title = strings.datesGoogleTitle,
            onBack = onBack,
            logoUrl = null,
            logoHeaders = emptyMap(),
            strings = strings,
        )
        DatesBanner(banner, { banner = null }, palette, strings, destructive = bannerError)
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            when {
                current == null && !loaded && loadError == null -> Box(
                    Modifier.fillMaxWidth().padding(24.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    LoadingIndicator(size = 28.dp)
                }
                current == null && loadError != null -> {
                    Text(loadError.orEmpty(), fontSize = 13.sp, color = palette.destructive)
                }
                current != null -> when (dateGoogleSettingsMode(current)) {
                    DateGoogleSettingsMode.NOT_CONFIGURED -> Text(
                        strings.datesGoogleUnavailable,
                        fontSize = 13.sp,
                        color = palette.mutedForeground,
                    )
                    DateGoogleSettingsMode.NOT_CONNECTED -> {
                        Text(strings.datesGoogleIntro, fontSize = 13.sp, color = palette.foreground)
                        Text(strings.datesGoogleOnlySelected, fontSize = 11.sp, color = palette.mutedForeground)
                    }
                    DateGoogleSettingsMode.CONNECTED, DateGoogleSettingsMode.NEEDS_REAUTH -> {
                        val connection = current.connection
                        if (connection != null) {
                            if (connection.needsReauth) {
                                Text(
                                    strings.datesGoogleNeedsReauth,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = palette.destructive,
                                )
                            }
                            GoogleInfoRow(
                                strings.datesGoogleAccount,
                                connection.googleAccountEmail ?: strings.datesGoogleUnknownAccount,
                            )
                            GoogleInfoRow(strings.datesGoogleStatus, dateGoogleStatusLabel(connection, strings))
                            GoogleInfoRow(strings.datesGoogleDefaultCalendar, connection.calendarLabel)
                            GoogleInfoRow(
                                strings.datesGoogleLastSync,
                                connection.lastSyncAt?.let { formatInstantLabel(it, timezone, locale) }
                                    ?: strings.datesGoogleNever,
                            )
                            connection.lastError?.let { lastError ->
                                Text(
                                    strings.datesGoogleLastError.replace(
                                        "{error}",
                                        dateGoogleLastErrorText(lastError, strings),
                                    ),
                                    fontSize = 12.sp,
                                    color = palette.destructive,
                                )
                            }
                            if (!connection.needsReauth) {
                                DatesSectionTitle(strings.datesGoogleDefaultCalendar, palette)
                                Text(strings.datesGoogleCalendarHint, fontSize = 11.sp, color = palette.mutedForeground)
                                Text(strings.datesGoogleCalendarChangeHint, fontSize = 11.sp, color = palette.mutedForeground)
                                calendarError?.let { error ->
                                    Text(error, fontSize = 12.sp, color = palette.destructive)
                                }
                            }
                            DatesSectionTitle(strings.datesGoogleSyncNow, palette)
                            Text(strings.datesGoogleOnlySelected, fontSize = 11.sp, color = palette.mutedForeground)
                        }
                    }
                }
                loadError != null -> Text(loadError.orEmpty(), fontSize = 13.sp, color = palette.destructive)
            }
            Spacer(Modifier.size(12.dp))
        }
        val connection = current?.connection
        val mode = current?.let { dateGoogleSettingsMode(it) }
        if (current == null && loadError != null) {
            BottomActionDock(
                navigationBarsPadding = false,
                actions = listOf(
                    primaryDockAction(
                        label = strings.tryAgain,
                        onClick = {
                            loadError = null
                            loaded = false
                            scope.launch { loadStatus(announceConnect = false) }
                        },
                    ),
                ),
            )
        } else if (mode == DateGoogleSettingsMode.NOT_CONNECTED) {
            BottomActionDock(
                navigationBarsPadding = false,
                actions = listOf(
                    primaryDockAction(
                        label = strings.datesGoogleConnect,
                        onClick = ::startConnect,
                        enabled = busy == null,
                        testTag = "google-settings-connect",
                    ),
                ),
            )
        } else if (connection != null && (mode == DateGoogleSettingsMode.CONNECTED || mode == DateGoogleSettingsMode.NEEDS_REAUTH)) {
            BottomActionDock(
                navigationBarsPadding = false,
                leading = listOf(
                    destructiveDockAction(
                        label = strings.datesGoogleDisconnect,
                        onClick = { confirmDisconnect = true },
                        enabled = busy == null,
                        testTag = "google-settings-disconnect",
                    ),
                ),
                actions = if (connection.needsReauth) {
                    listOf(
                        primaryDockAction(
                            label = strings.datesGoogleReconnect,
                            onClick = ::startConnect,
                            enabled = busy == null,
                            testTag = "google-settings-reconnect",
                        ),
                    )
                } else {
                    listOf(
                        secondaryDockAction(
                            label = strings.datesGoogleDefaultCalendar,
                            onClick = { chooserOpen = true },
                            enabled = busy == null,
                            testTag = "google-settings-calendar",
                        ),
                        primaryDockAction(
                            label = if (busy == "sync") strings.datesGoogleSyncing else strings.datesGoogleSyncNow,
                            onClick = ::syncNow,
                            enabled = busy == null,
                            testTag = "google-settings-sync",
                        ),
                    )
                },
            )
        }
    }

    if (chooserOpen && status != null) {
        val connection = status?.connection
        val options = dateGoogleCalendarOptions(calendars, connection, null)
        GoogleCalendarChooserSheet(
            title = strings.datesGoogleChooseCalendar,
            options = options,
            selectedId = connection?.calendarId,
            confirmLabel = strings.datesGoogleSaveCalendar,
            busy = busy != null,
            onConfirm = ::selectCalendar,
            onDismiss = { chooserOpen = false },
        )
    }

    if (confirmDisconnect) {
        AppAlertDialog(
            onDismissRequest = { confirmDisconnect = false },
            title = { Text(strings.datesGoogleDisconnect) },
            text = { Text(strings.datesGoogleDisconnectConfirm) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.datesGoogleDisconnect,
                    onClick = {
                        confirmDisconnect = false
                        disconnect()
                    },
                    destructive = true,
                )
            },
            dismissButton = {
                DialogDismissButton(strings.cancel, onClick = { confirmDisconnect = false })
            },
        )
    }
}

/**
 * Per-event Google Calendar section in the event detail: not configured,
 * not connected (opens the settings/connect flow), connected and not selected
 * (chooser → sync), selected (In Google Calendar + change calendar + stop
 * syncing) and the pending/error/needs_reauth states. Events imported from
 * Google are already linked by the import flow: they show their status and
 * only offer stopping the caller's sync.
 */
@Composable
internal fun DatesGoogleEventSection(
    api: ApiClient,
    event: DateEventDto,
    timezone: String,
    locale: String,
    onOpenGoogleSettings: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    val eventId = event.id

    var state by remember(eventId) { mutableStateOf<DateGoogleEventState?>(null) }
    var loaded by remember(eventId) { mutableStateOf(false) }
    var loadError by remember(eventId) { mutableStateOf<String?>(null) }
    var calendars by remember(eventId) { mutableStateOf<List<DateGoogleCalendar>>(emptyList()) }
    var busy by remember(eventId) { mutableStateOf(false) }
    var banner by remember(eventId) { mutableStateOf<String?>(null) }
    var bannerError by remember(eventId) { mutableStateOf(false) }
    var chooserOpen by remember(eventId) { mutableStateOf(false) }
    var confirmStop by remember(eventId) { mutableStateOf(false) }

    fun show(message: String, error: Boolean) {
        banner = message
        bannerError = error
    }

    suspend fun loadCalendars() {
        try {
            calendars = toDateGoogleCalendars(api.datesGoogleCalendars())
        } catch (cause: Throwable) {
            if (cause is CancellationException) throw cause
            calendars = emptyList()
        }
    }

    suspend fun loadState() {
        try {
            val mapped = toDateGoogleEventState(api.dateGoogle(eventId))
            state = mapped
            loadError = null
            if (
                mapped.configured &&
                mapped.connection != null &&
                !mapped.connection.needsReauth &&
                dateGoogleEventCanSelect(event.kind)
            ) {
                loadCalendars()
            }
        } catch (cause: Throwable) {
            if (cause is CancellationException) throw cause
            loadError = googleErrorFrom(cause, strings)
        } finally {
            loaded = true
        }
    }

    LaunchedEffect(api, eventId) {
        loadState()
    }

    LaunchedEffect(api, eventId, chooserOpen) {
        if (chooserOpen && calendars.isEmpty() && !event.kind.equals("google")) {
            loadCalendars()
        }
    }

    fun select(calendarId: String) {
        if (busy) return
        scope.launch {
            busy = true
            try {
                val response = api.dateGoogleSelect(eventId, calendarId)
                val mapped = toDateGoogleEventState(response)
                state = mapped
                chooserOpen = false
                if (mapped.sync.selected && mapped.sync.status == "error") {
                    show(
                        mapped.sync.lastError?.let { dateGoogleLastErrorText(it, strings) }
                            ?: strings.datesGoogleErrorSyncFailed,
                        error = true,
                    )
                } else {
                    show(strings.datesGoogleEventSynced, error = false)
                }
            } catch (cause: Throwable) {
                if (cause is CancellationException) throw cause
                show(googleErrorFrom(cause, strings), error = true)
                if (cause is ApiException && cause.code in setOf("conflict", "not_found")) {
                    scope.launch { loadState() }
                }
            } finally {
                busy = false
            }
        }
    }

    fun stopSyncing() {
        if (busy) return
        scope.launch {
            busy = true
            try {
                val response = api.dateGoogleUnselect(eventId)
                state = toDateGoogleEventState(response)
                show(strings.datesGoogleUnselected, error = false)
            } catch (cause: Throwable) {
                if (cause is CancellationException) throw cause
                show(googleErrorFrom(cause, strings), error = true)
            } finally {
                busy = false
            }
        }
    }

    Column(
        Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        DatesSectionTitle(strings.datesGoogleTitle, palette)
        DatesBanner(banner, { banner = null }, palette, strings, destructive = bannerError)
        val current = state
        when {
            current == null && !loaded && loadError == null -> LoadingIndicator(size = 22.dp)
            current == null -> {
                Text(loadError ?: strings.datesErrorGeneric, fontSize = 13.sp, color = palette.destructive)
                ActionDockRow(
                    actions = listOf(
                        ghostDockAction(
                            label = strings.tryAgain,
                            onClick = {
                                loadError = null
                                loaded = false
                                scope.launch { loadState() }
                            },
                        ),
                    ),
                )
            }
            else -> {
                val mode = dateGoogleEventMode(current)
                if (mode == DateGoogleEventMode.NEEDS_REAUTH) {
                    if (current.sync.selected) {
                        GoogleSelectedHeader(current.sync, strings, palette)
                    }
                    Text(
                        strings.datesGoogleNeedsReauth,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.destructive,
                    )
                    ActionDockRow(
                        leading = if (current.sync.selected) {
                            listOf(
                                destructiveDockAction(
                                    label = strings.datesGoogleStopSyncing,
                                    onClick = { confirmStop = true },
                                    enabled = !busy,
                                    testTag = "google-event-stop",
                                ),
                            )
                        } else {
                            emptyList()
                        },
                        actions = listOf(
                            primaryDockAction(
                                label = strings.datesGoogleReconnect,
                                onClick = onOpenGoogleSettings,
                                testTag = "google-event-reconnect",
                            ),
                        ),
                    )
                } else {
                    when (mode) {
                        DateGoogleEventMode.NOT_CONFIGURED -> Text(
                            strings.datesGoogleUnavailable,
                            fontSize = 13.sp,
                            color = palette.mutedForeground,
                        )
                        DateGoogleEventMode.NOT_CONNECTED -> {
                            Text(strings.datesGoogleEventIntro, fontSize = 13.sp, color = palette.foreground)
                            ActionDockRow(
                                actions = listOf(
                                    primaryDockAction(
                                        label = strings.datesGoogleConnect,
                                        onClick = onOpenGoogleSettings,
                                        testTag = "google-event-connect",
                                    ),
                                ),
                            )
                        }
                        DateGoogleEventMode.NOT_SELECTED -> {
                            if (!dateGoogleEventCanSelect(event.kind)) {
                                Text(strings.datesGoogleImported, fontSize = 13.sp, color = palette.mutedForeground)
                            } else {
                                Text(
                                    strings.datesGoogleEventIntro,
                                    fontSize = 12.sp,
                                    color = palette.mutedForeground,
                                )
                                ActionDockRow(
                                    actions = listOf(
                                        primaryDockAction(
                                            label = strings.datesGoogleSyncEvent,
                                            onClick = { chooserOpen = true },
                                            enabled = !busy,
                                            testTag = "google-event-sync",
                                        ),
                                    ),
                                )
                            }
                        }
                        DateGoogleEventMode.PENDING,
                        DateGoogleEventMode.SYNCED,
                        DateGoogleEventMode.ERROR -> {
                            GoogleSelectedHeader(current.sync, strings, palette)
                            if (mode == DateGoogleEventMode.PENDING) {
                                Text(
                                    strings.datesGoogleWaitingSync,
                                    fontSize = 12.sp,
                                    color = palette.mutedForeground,
                                )
                            }
                            if (mode == DateGoogleEventMode.ERROR) {
                                Text(
                                    current.sync.lastError?.let { dateGoogleLastErrorText(it, strings) }
                                        ?: strings.datesGoogleErrorSyncFailed,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = palette.destructive,
                                )
                            }
                            ActionDockRow(
                                leading = listOf(
                                    destructiveDockAction(
                                        label = strings.datesGoogleStopSyncing,
                                        onClick = { confirmStop = true },
                                        enabled = !busy,
                                        testTag = "google-event-stop",
                                    ),
                                ),
                                actions = if (dateGoogleEventCanSelect(event.kind)) {
                                    listOf(
                                        secondaryDockAction(
                                            label = strings.datesGoogleChangeCalendar,
                                            onClick = { chooserOpen = true },
                                            enabled = !busy,
                                            testTag = "google-event-change",
                                        ),
                                    )
                                } else {
                                    emptyList()
                                },
                            )
                        }
                    }
                }
            }
        }
        val lastSynced = state?.sync?.lastSyncedAt
        if (state?.sync?.selected == true && lastSynced != null) {
            Text(
                "${strings.datesGoogleLastSync}: ${formatInstantLabel(lastSynced, timezone, locale)}",
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
        }
    }

    if (chooserOpen && state != null) {
        val current = state!!
        val options = dateGoogleCalendarOptions(calendars, current.connection, current.sync)
        GoogleCalendarChooserSheet(
            title = strings.datesGoogleChooseCalendar,
            options = options,
            selectedId = dateGoogleChooserDefault(current.connection, current.sync, options),
            confirmLabel = if (current.sync.selected) {
                strings.datesGoogleSaveCalendar
            } else {
                strings.datesGoogleSyncEventSubmit
            },
            busy = busy,
            onConfirm = ::select,
            onDismiss = { chooserOpen = false },
        )
    }

    if (confirmStop) {
        AppAlertDialog(
            onDismissRequest = { confirmStop = false },
            title = { Text(strings.datesGoogleStopSyncing) },
            text = { Text(strings.datesGoogleStopConfirm) },
            confirmButton = {
                DialogConfirmButton(
                    label = strings.datesGoogleStopSyncing,
                    onClick = {
                        confirmStop = false
                        stopSyncing()
                    },
                    destructive = true,
                )
            },
            dismissButton = {
                DialogDismissButton(strings.cancel, onClick = { confirmStop = false })
            },
        )
    }
}

@Composable
private fun GoogleSelectedHeader(
    sync: DateGoogleEventSync,
    strings: Strings,
    palette: com.rferic.zero27apps.ui.theme.Palette,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(12.dp))
            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            strings.datesGoogleInCalendar,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.foreground,
        )
        Text(sync.calendarLabel, fontSize = 12.sp, color = palette.mutedForeground)
    }
}
