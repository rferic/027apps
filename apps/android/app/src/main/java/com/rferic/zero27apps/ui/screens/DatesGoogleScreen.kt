package com.rferic.zero27apps.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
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
import com.rferic.zero27apps.ui.components.DockAction
import com.rferic.zero27apps.ui.components.DockActionStyle
import com.rferic.zero27apps.ui.components.GoogleCalendarLogo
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

/** The browser consent wait: idle, launched, checking on return, or not completed. */
private enum class GoogleBrowserWait { NONE, AWAITING, CHECKING, NOT_COMPLETED }

@Composable
private fun GoogleBrowserWaitCard(
    state: GoogleBrowserWait,
    busy: Boolean,
    onCancel: () -> Unit,
    onRetry: () -> Unit,
) {
    if (state == GoogleBrowserWait.NONE) return
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val shape = RoundedCornerShape(14.dp)
    val pending = state == GoogleBrowserWait.AWAITING || state == GoogleBrowserWait.CHECKING
    val message = when (state) {
        GoogleBrowserWait.AWAITING -> strings.datesGoogleConnectBrowser
        GoogleBrowserWait.CHECKING -> strings.datesGoogleConnectionChecking
        GoogleBrowserWait.NOT_COMPLETED -> strings.datesGoogleConnectionNotCompleted
        GoogleBrowserWait.NONE -> ""
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 4.dp)
            .testTag("google-browser-wait")
            .semantics { liveRegion = LiveRegionMode.Polite }
            .background(palette.surface, shape)
            .border(1.dp, if (state == GoogleBrowserWait.NOT_COMPLETED) palette.warning.copy(alpha = 0.45f) else palette.border, shape)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (pending) {
                LoadingIndicator(size = 18.dp)
            }
            Text(
                message,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                color = palette.foreground,
                modifier = Modifier.weight(1f),
            )
        }
        ActionDockRow(
            actions = buildList {
                add(
                    DockAction(
                        label = strings.cancel,
                        onClick = onCancel,
                        style = DockActionStyle.Text,
                        testTag = "google-browser-cancel",
                    ),
                )
                if (state == GoogleBrowserWait.NOT_COMPLETED) {
                    add(
                        DockAction(
                            label = strings.tryAgain,
                            onClick = onRetry,
                            enabled = !busy,
                            style = DockActionStyle.Secondary,
                            testTag = "google-browser-retry",
                        ),
                    )
                }
            },
        )
    }
}

@Composable
private fun GoogleCard(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    val palette = LocalPalette.current
    Column(
        modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        content = content,
    )
}

@Composable
private fun GoogleErrorBox(text: String) {
    val palette = LocalPalette.current
    Row(
        Modifier
            .fillMaxWidth()
            .background(palette.destructive.copy(alpha = 0.10f), RoundedCornerShape(10.dp))
            .padding(horizontal = 10.dp, vertical = 8.dp),
    ) {
        Text(text, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.destructive)
    }
}

@Composable
private fun GoogleInfoRow(
    label: String,
    value: String,
    destructive: Boolean = false,
) {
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
            color = if (destructive) palette.destructive else palette.foreground,
            textAlign = TextAlign.End,
            modifier = Modifier.weight(1.2f),
        )
    }
}

@Composable
private fun GoogleStatusBadge(needsReauth: Boolean) {
    val palette = LocalPalette.current
    val tint = if (needsReauth) palette.destructive else palette.success
    Box(
        Modifier
            .size(38.dp)
            .background(tint.copy(alpha = 0.14f), CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = if (needsReauth) Icons.Filled.Refresh else Icons.Filled.Check,
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(20.dp),
        )
    }
}

@Composable
private fun GoogleSectionHeading(text: String) {
    val palette = LocalPalette.current
    Text(
        text,
        fontSize = 15.sp,
        fontWeight = FontWeight.SemiBold,
        color = palette.foreground,
    )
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
        } else {
            Text(strings.datesGoogleCalendarChangeHint, fontSize = 12.sp, color = palette.mutedForeground)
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
 * Google Calendar settings/status screen: branding header, status card with
 * the account/state/default calendar/last sync/error, the default-calendar
 * selector in content and the sync section. The dock keeps only the isolated
 * destructive disconnect and one primary action (sync/reconnect/connect).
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
    var browserWait by remember { mutableStateOf(GoogleBrowserWait.NONE) }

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
            if (announceConnect) {
                val connected = mapped.connection != null && !mapped.connection.needsReauth
                if (connected) {
                    show(strings.datesGoogleConnectedOk, error = false)
                    browserWait = GoogleBrowserWait.NONE
                } else {
                    browserWait = GoogleBrowserWait.NOT_COMPLETED
                }
            }
            true
        } catch (cause: Throwable) {
            if (cause is CancellationException) throw cause
            loadError = googleErrorFrom(cause, strings)
            if (announceConnect) browserWait = GoogleBrowserWait.NOT_COMPLETED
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
            val announce = browserWait == GoogleBrowserWait.AWAITING ||
                browserWait == GoogleBrowserWait.CHECKING
            if (announce) browserWait = GoogleBrowserWait.CHECKING
            scope.launch { loadStatus(announceConnect = announce) }
        }
    }

    fun startConnect() {
        if (busy != null) return
        scope.launch {
            busy = "connect"
            try {
                val response = api.datesGoogleConnect()
                if (response.authUrl.isNotBlank() && launchUrl(response.authUrl)) {
                    browserWait = GoogleBrowserWait.AWAITING
                    banner = null
                } else {
                    browserWait = GoogleBrowserWait.NONE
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
                browserWait = GoogleBrowserWait.NONE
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
            logo = {
                GoogleCalendarLogo(
                    size = 28.dp,
                    contentDescription = strings.datesGoogleTitle,
                    testTag = "google-calendar-logo",
                )
            },
        )
        DatesBanner(banner, { banner = null }, palette, strings, destructive = bannerError)
        GoogleBrowserWaitCard(
            state = browserWait,
            busy = busy != null,
            onCancel = {
                browserWait = GoogleBrowserWait.NONE
                banner = null
            },
            onRetry = ::startConnect,
        )
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (loadError != null && current != null) {
                GoogleErrorBox(loadError.orEmpty())
            }
            when {
                current == null && !loaded && loadError == null -> Box(
                    Modifier.fillMaxWidth().padding(24.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    LoadingIndicator(size = 28.dp)
                }
                current == null && loadError != null -> GoogleCard {
                    Text(loadError.orEmpty(), fontSize = 13.sp, color = palette.destructive)
                }
                current != null -> when (dateGoogleSettingsMode(current)) {
                    DateGoogleSettingsMode.NOT_CONFIGURED -> GoogleCard {
                        Column(
                            Modifier.fillMaxWidth().padding(vertical = 8.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            GoogleCalendarLogo(
                                size = 56.dp,
                                contentDescription = strings.datesGoogleTitle,
                                testTag = "google-calendar-logo-hero",
                            )
                            Text(
                                strings.datesGoogleUnavailable,
                                fontSize = 14.sp,
                                color = palette.mutedForeground,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                    DateGoogleSettingsMode.NOT_CONNECTED -> GoogleCard {
                        Column(
                            Modifier.fillMaxWidth().padding(vertical = 8.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            GoogleCalendarLogo(
                                size = 64.dp,
                                contentDescription = strings.datesGoogleTitle,
                                testTag = "google-calendar-logo-hero",
                            )
                            Text(
                                strings.datesGoogleIntro,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Medium,
                                color = palette.foreground,
                                textAlign = TextAlign.Center,
                            )
                            Text(
                                strings.datesGoogleSyncHint,
                                fontSize = 12.sp,
                                color = palette.mutedForeground,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                    DateGoogleSettingsMode.CONNECTED, DateGoogleSettingsMode.NEEDS_REAUTH -> {
                        val connection = current.connection
                        if (connection != null) {
                            GoogleCard {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    GoogleStatusBadge(connection.needsReauth)
                                    Text(
                                        dateGoogleStatusLabel(connection, strings),
                                        fontSize = 16.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = palette.foreground,
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                                HorizontalDivider(thickness = 1.dp, color = palette.border)
                                GoogleInfoRow(
                                    strings.datesGoogleAccount,
                                    connection.googleAccountEmail ?: strings.datesGoogleUnknownAccount,
                                )
                                GoogleInfoRow(
                                    strings.datesGoogleDefaultCalendar,
                                    dateGoogleCalendarDisplayName(connection, calendars, strings),
                                )
                                GoogleInfoRow(
                                    strings.datesGoogleLastSync,
                                    connection.lastSyncAt?.let { formatInstantLabel(it, timezone, locale) }
                                        ?: strings.datesGoogleNever,
                                )
                                if (connection.needsReauth) {
                                    Text(
                                        strings.datesGoogleNeedsReauth,
                                        fontSize = 12.sp,
                                        color = palette.destructive,
                                    )
                                }
                                connection.lastError?.let { lastError ->
                                    GoogleErrorBox(
                                        strings.datesGoogleLastError.replace(
                                            "{error}",
                                            dateGoogleLastErrorText(lastError, strings),
                                        ),
                                    )
                                }
                            }
                            if (!connection.needsReauth) {
                                GoogleCard {
                                    GoogleSectionHeading(strings.datesGoogleDefaultCalendar)
                                    Text(
                                        strings.datesGoogleDefaultCalendarHint,
                                        fontSize = 12.sp,
                                        color = palette.mutedForeground,
                                    )
                                    Row(
                                        Modifier
                                            .fillMaxWidth()
                                            .testTag("google-settings-calendar")
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(palette.muted, RoundedCornerShape(12.dp))
                                            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                                            .clickable(enabled = busy == null, role = Role.Button) {
                                                chooserOpen = true
                                            }
                                            .padding(horizontal = 12.dp, vertical = 12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Filled.DateRange,
                                            contentDescription = null,
                                            tint = palette.accent,
                                            modifier = Modifier.size(20.dp),
                                        )
                                        Column(Modifier.weight(1f)) {
                                            Text(
                                                dateGoogleCalendarDisplayName(connection, calendars, strings),
                                                fontSize = 14.sp,
                                                fontWeight = FontWeight.Medium,
                                                color = palette.foreground,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            Text(
                                                strings.datesGoogleChangeCalendar,
                                                fontSize = 12.sp,
                                                color = palette.mutedForeground,
                                            )
                                        }
                                        Icon(
                                            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                                            contentDescription = strings.datesGoogleChooseDefaultCalendar,
                                            tint = palette.mutedForeground,
                                            modifier = Modifier.size(20.dp),
                                        )
                                    }
                                    calendarError?.let { error ->
                                        Text(error, fontSize = 12.sp, color = palette.destructive)
                                    }
                                }
                                GoogleCard {
                                    GoogleSectionHeading(strings.datesGoogleSyncSection)
                                    Text(
                                        strings.datesGoogleSyncHint,
                                        fontSize = 12.sp,
                                        color = palette.mutedForeground,
                                    )
                                    if (busy == "sync") {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            LoadingIndicator(size = 16.dp)
                                            Text(
                                                strings.datesGoogleSyncing,
                                                fontSize = 12.sp,
                                                color = palette.mutedForeground,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                else -> Unit
            }
            Spacer(Modifier.size(12.dp))
        }
        val connection = current?.connection
        val mode = current?.let { dateGoogleSettingsMode(it) }
        when {
            current == null && loadError != null -> BottomActionDock(
                navigationBarsPadding = false,
                testTag = "google-settings-dock",
                actions = listOf(
                    primaryDockAction(
                        label = strings.tryAgain,
                        onClick = {
                            loadError = null
                            loaded = false
                            scope.launch { loadStatus(announceConnect = false) }
                        },
                        testTag = "google-settings-retry",
                    ),
                ),
            )
            mode == DateGoogleSettingsMode.NOT_CONNECTED -> BottomActionDock(
                navigationBarsPadding = false,
                testTag = "google-settings-dock",
                actions = listOf(
                    primaryDockAction(
                        label = strings.datesGoogleConnect,
                        onClick = ::startConnect,
                        enabled = busy == null,
                        testTag = "google-settings-connect",
                    ),
                ),
            )
            connection != null && (mode == DateGoogleSettingsMode.CONNECTED || mode == DateGoogleSettingsMode.NEEDS_REAUTH) -> {
                BottomActionDock(
                    navigationBarsPadding = false,
                    testTag = "google-settings-dock",
                    leading = listOf(
                        destructiveDockAction(
                            label = strings.datesGoogleDisconnect,
                            onClick = { confirmDisconnect = true },
                            enabled = busy == null,
                            icon = Icons.AutoMirrored.Filled.ExitToApp,
                            iconOnly = true,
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
                            primaryDockAction(
                                label = if (busy == "sync") strings.datesGoogleSyncing else strings.datesGoogleSyncNow,
                                onClick = ::syncNow,
                                enabled = busy == null,
                                icon = Icons.Filled.Refresh,
                                testTag = "google-settings-sync",
                            ),
                        )
                    },
                )
            }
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
 * Compact secondary action for the event's Google Calendar block: a tonal
 * outlined row aligned to the section start with the official Google mark and
 * a readable label. The screen's only primary stays in the bottom dock.
 */
@Composable
private fun GoogleEventAction(
    label: String,
    onClick: () -> Unit,
    testTag: String,
    enabled: Boolean = true,
) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(13.dp)
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 44.dp)
            .testTag(testTag)
            .clip(shape)
            .background(
                if (enabled) palette.accent.copy(alpha = 0.10f) else palette.muted,
                shape,
            )
            .border(1.dp, palette.accent.copy(alpha = 0.34f), shape)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        GoogleCalendarLogo(
            size = 22.dp,
            testTag = "$testTag-logo",
        )
        Text(
            label,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (enabled) palette.foreground else palette.mutedForeground,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Icon(
            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = palette.mutedForeground,
            modifier = Modifier.size(18.dp),
        )
    }
}

private fun googleEventStateText(
    mode: DateGoogleEventMode,
    sync: DateGoogleEventSync,
    strings: Strings,
): String = when (mode) {
    DateGoogleEventMode.PENDING -> strings.datesGoogleWaitingSync
    DateGoogleEventMode.ERROR -> sync.lastError?.let { dateGoogleLastErrorText(it, strings) }
        ?: strings.datesGoogleErrorSyncFailed
    DateGoogleEventMode.NEEDS_REAUTH -> strings.datesGoogleNeedsReconnect
    DateGoogleEventMode.SYNCED -> strings.datesGoogleEventSynced
    else -> strings.datesGoogleInCalendar
}

/**
 * Tidy status card for a selected event, matching the Google Calendar
 * settings screen: logo, calendar, account, state and last sync.
 */
@Composable
private fun GoogleEventStatusCard(
    connection: DateGoogleConnection?,
    sync: DateGoogleEventSync,
    mode: DateGoogleEventMode,
    timezone: String,
    locale: String,
    strings: Strings,
) {
    val palette = LocalPalette.current
    val problem = mode == DateGoogleEventMode.NEEDS_REAUTH || mode == DateGoogleEventMode.ERROR
    GoogleCard {
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            GoogleCalendarLogo(
                size = 28.dp,
                contentDescription = strings.datesGoogleTitle,
                testTag = "google-event-logo",
            )
            Column(
                Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    strings.datesGoogleInCalendar,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.foreground,
                )
                Text(
                    sync.calendarLabel,
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            GoogleStatusBadge(problem)
        }
        HorizontalDivider(thickness = 1.dp, color = palette.border)
        GoogleInfoRow(
            strings.datesGoogleAccount,
            connection?.googleAccountEmail ?: strings.datesGoogleUnknownAccount,
        )
        GoogleInfoRow(
            strings.datesGoogleStatus,
            googleEventStateText(mode, sync, strings),
            destructive = problem,
        )
        GoogleInfoRow(
            strings.datesGoogleLastSync,
            sync.lastSyncedAt?.let { formatInstantLabel(it, timezone, locale) }
                ?: strings.datesGoogleNever,
        )
    }
}

/**
 * Per-event Google Calendar section in the event detail: not configured,
 * not connected (opens the settings/connect flow), connected and not selected
 * (chooser → sync), selected (In Google Calendar status card + change
 * calendar + stop syncing) and the pending/error/needs_reauth states. Events
 * imported from Google are already linked by the import flow: they show their
 * status and only offer stopping the caller's sync. Every action here is
 * secondary/outlined so the bottom dock's Edit stays the screen's only
 * primary action.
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
                        GoogleEventStatusCard(
                            connection = current.connection,
                            sync = current.sync,
                            mode = mode,
                            timezone = timezone,
                            locale = locale,
                            strings = strings,
                        )
                    }
                    Text(
                        strings.datesGoogleNeedsReauth,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.destructive,
                    )
                    GoogleEventAction(
                        label = strings.datesGoogleReconnect,
                        onClick = onOpenGoogleSettings,
                        testTag = "google-event-reconnect",
                    )
                    if (current.sync.selected) {
                        ActionDockRow(
                            leading = listOf(
                                destructiveDockAction(
                                    label = strings.datesGoogleStopSyncing,
                                    onClick = { confirmStop = true },
                                    enabled = !busy,
                                    testTag = "google-event-stop",
                                ),
                            ),
                        )
                    }
                } else {
                    when (mode) {
                        DateGoogleEventMode.NOT_CONFIGURED -> Text(
                            strings.datesGoogleUnavailable,
                            fontSize = 13.sp,
                            color = palette.mutedForeground,
                        )
                        DateGoogleEventMode.NOT_CONNECTED -> {
                            Text(strings.datesGoogleEventIntro, fontSize = 13.sp, color = palette.foreground)
                            GoogleEventAction(
                                label = strings.datesGoogleConnect,
                                onClick = onOpenGoogleSettings,
                                testTag = "google-event-connect",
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
                                GoogleEventAction(
                                    label = strings.datesGoogleSyncEvent,
                                    onClick = { chooserOpen = true },
                                    enabled = !busy,
                                    testTag = "google-event-sync",
                                )
                            }
                        }
                        DateGoogleEventMode.PENDING,
                        DateGoogleEventMode.SYNCED,
                        DateGoogleEventMode.ERROR -> {
                            GoogleEventStatusCard(
                                connection = current.connection,
                                sync = current.sync,
                                mode = mode,
                                timezone = timezone,
                                locale = locale,
                                strings = strings,
                            )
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
