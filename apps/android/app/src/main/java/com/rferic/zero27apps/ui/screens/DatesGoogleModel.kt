package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.DateGoogleCalendarDto
import com.rferic.zero27apps.data.DateGoogleConnectionDto
import com.rferic.zero27apps.data.DateGoogleEventResponse
import com.rferic.zero27apps.data.DateGoogleEventSyncDto
import com.rferic.zero27apps.data.DateGoogleStatusResponse
import com.rferic.zero27apps.data.DateGoogleSyncResponse
import com.rferic.zero27apps.ui.i18n.Strings

/**
 * Pure rules of the Dates ⇄ Google Calendar integration in the app: the
 * connection/sync envelopes the API returns, the screen modes derived from
 * them, the calendar chooser options (same rules as the panel/PWA) and the
 * bounded error-code → translated-message mapping. Kept free of Compose and
 * networking so every rule is unit-tested without a device.
 */

internal data class DateGoogleConnection(
    val googleAccountEmail: String? = null,
    val calendarId: String = "primary",
    val calendarSummary: String? = null,
    val status: String = "connected",
    val lastSyncAt: String? = null,
    val lastError: String? = null,
) {
    val needsReauth: Boolean get() = status == "needs_reauth"
    val calendarLabel: String
        get() = calendarSummary?.takeIf { it.isNotBlank() } ?: calendarId
}

internal data class DateGoogleCalendar(
    val id: String,
    val summary: String,
    val primary: Boolean = false,
)

internal data class DateGoogleEventSync(
    val selected: Boolean = false,
    val calendarId: String? = null,
    val calendarSummary: String? = null,
    val googleEventId: String? = null,
    val status: String = "not_selected",
    val lastError: String? = null,
    val lastSyncedAt: String? = null,
) {
    val calendarLabel: String
        get() = calendarSummary?.takeIf { it.isNotBlank() } ?: calendarId.orEmpty()
}

internal data class DateGoogleStatus(
    val configured: Boolean = false,
    val connection: DateGoogleConnection? = null,
)

internal data class DateGoogleEventState(
    val configured: Boolean = false,
    val connection: DateGoogleConnection? = null,
    val sync: DateGoogleEventSync = DateGoogleEventSync(),
)

internal fun toDateGoogleConnection(dto: DateGoogleConnectionDto?): DateGoogleConnection? =
    dto?.let {
        DateGoogleConnection(
            googleAccountEmail = it.googleAccountEmail?.takeIf { value -> value.isNotBlank() },
            calendarId = it.calendarId,
            calendarSummary = it.calendarSummary?.takeIf { value -> value.isNotBlank() },
            status = it.status,
            lastSyncAt = it.lastSyncAt?.takeIf { value -> value.isNotBlank() },
            lastError = it.lastError?.takeIf { value -> value.isNotBlank() },
        )
    }

internal fun toDateGoogleStatus(response: DateGoogleStatusResponse): DateGoogleStatus =
    DateGoogleStatus(
        configured = response.configured,
        connection = toDateGoogleConnection(response.connection),
    )

internal fun toDateGoogleCalendars(list: List<DateGoogleCalendarDto>): List<DateGoogleCalendar> =
    list.filter { it.id.isNotBlank() }.map {
        DateGoogleCalendar(
            id = it.id,
            summary = it.summary.trim().ifBlank { it.id },
            primary = it.primary,
        )
    }

internal fun toDateGoogleEventSync(dto: DateGoogleEventSyncDto?): DateGoogleEventSync =
    dto?.let {
        DateGoogleEventSync(
            selected = it.selected,
            calendarId = it.calendarId?.takeIf { value -> value.isNotBlank() },
            calendarSummary = it.calendarSummary?.takeIf { value -> value.isNotBlank() },
            googleEventId = it.googleEventId?.takeIf { value -> value.isNotBlank() },
            status = it.status,
            lastError = it.lastError?.takeIf { value -> value.isNotBlank() },
            lastSyncedAt = it.lastSyncedAt?.takeIf { value -> value.isNotBlank() },
        )
    } ?: DateGoogleEventSync()

internal fun toDateGoogleEventState(response: DateGoogleEventResponse): DateGoogleEventState =
    DateGoogleEventState(
        configured = response.configured,
        connection = toDateGoogleConnection(response.connection),
        sync = toDateGoogleEventSync(response.sync),
    )

internal enum class DateGoogleSettingsMode { NOT_CONFIGURED, NOT_CONNECTED, CONNECTED, NEEDS_REAUTH }

internal fun dateGoogleSettingsMode(status: DateGoogleStatus): DateGoogleSettingsMode = when {
    !status.configured -> DateGoogleSettingsMode.NOT_CONFIGURED
    status.connection == null -> DateGoogleSettingsMode.NOT_CONNECTED
    status.connection.needsReauth -> DateGoogleSettingsMode.NEEDS_REAUTH
    else -> DateGoogleSettingsMode.CONNECTED
}

internal enum class DateGoogleEventMode {
    NOT_CONFIGURED,
    NOT_CONNECTED,
    NEEDS_REAUTH,
    NOT_SELECTED,
    PENDING,
    SYNCED,
    ERROR,
}

internal fun dateGoogleEventMode(state: DateGoogleEventState): DateGoogleEventMode = when {
    !state.configured -> DateGoogleEventMode.NOT_CONFIGURED
    state.connection == null -> DateGoogleEventMode.NOT_CONNECTED
    state.connection.needsReauth || state.sync.status == "needs_reauth" -> DateGoogleEventMode.NEEDS_REAUTH
    state.sync.selected && state.sync.status == "error" -> DateGoogleEventMode.ERROR
    state.sync.selected && state.sync.status == "pending" -> DateGoogleEventMode.PENDING
    state.sync.selected -> DateGoogleEventMode.SYNCED
    else -> DateGoogleEventMode.NOT_SELECTED
}

/**
 * Events imported from Google Calendar are created by the import flow already
 * selected and linked; offering a fresh "sync this event" would push a second
 * copy from scratch. Other visible events (local or source-projected) follow
 * the explicit per-event opt-in.
 */
internal fun dateGoogleEventCanSelect(kind: String): Boolean = kind != "google"

/** Calendars offered by the chooser: the writable list plus fallbacks when absent. */
internal fun dateGoogleCalendarOptions(
    calendars: List<DateGoogleCalendar>,
    connection: DateGoogleConnection?,
    sync: DateGoogleEventSync?,
): List<DateGoogleCalendar> {
    val options = calendars.toMutableList()
    if (options.isEmpty() && connection != null) {
        options += DateGoogleCalendar(connection.calendarId, connection.calendarLabel, false)
    }
    val currentId = sync?.calendarId
    if (currentId != null && options.none { it.id == currentId }) {
        options += DateGoogleCalendar(currentId, sync.calendarSummary ?: currentId, false)
    }
    return options
}

internal fun dateGoogleCalendarLabel(calendar: DateGoogleCalendar, strings: Strings): String =
    if (calendar.primary) "${calendar.summary} (${strings.datesGooglePrimary})" else calendar.summary

/**
 * Friendly name of the connection's default calendar: the stored summary,
 * else the summary from `/calendars` for that id, else the localized "Primary"
 * for Google's `primary` id. Never the raw `primary` id.
 */
internal fun dateGoogleCalendarDisplayName(
    connection: DateGoogleConnection,
    calendars: List<DateGoogleCalendar>,
    strings: Strings,
): String {
    connection.calendarSummary?.takeIf { it.isNotBlank() }?.let { return it }
    calendars.firstOrNull { it.id == connection.calendarId }?.summary?.takeIf { it.isNotBlank() }?.let { return it }
    return if (connection.calendarId == "primary") strings.datesGooglePrimary else connection.calendarId
}

/** Pre-selected calendar in the chooser: the event's own calendar, else the connection default. */
internal fun dateGoogleChooserDefault(
    connection: DateGoogleConnection?,
    sync: DateGoogleEventSync?,
    options: List<DateGoogleCalendar>,
): String? {
    val preferred = sync?.calendarId ?: connection?.calendarId
    if (preferred != null && options.any { it.id == preferred }) return preferred
    return options.firstOrNull()?.id ?: preferred
}

internal fun dateGoogleStatusLabel(connection: DateGoogleConnection, strings: Strings): String =
    if (connection.needsReauth) strings.datesGoogleNeedsReconnect else strings.datesGoogleConnected

/** Bounded API codes (and the door's conflict `reason`) → translated message. */
internal fun dateGoogleErrorText(code: String?, reason: String?, strings: Strings): String =
    when (reason ?: code) {
        "not_configured" -> strings.datesGoogleUnavailable
        "needs_reauth", "reauth_required", "invalid_grant" -> strings.datesGoogleNeedsReauth
        "missing_refresh_token" -> strings.datesGoogleErrorMissingRefreshToken
        "invalid_state", "missing_code", "exchange_failed" -> strings.datesGoogleErrorConnection
        "encryption_unavailable" -> strings.datesGoogleErrorEncryption
        "invalid_calendar", "validation_failed" -> strings.datesGoogleErrorInvalidCalendar
        "not_connected" -> strings.datesGoogleErrorNotConnected
        "not_found" -> strings.datesNotFound
        "busy" -> strings.datesGoogleErrorBusy
        "sync_failed", "failed", "internal" -> strings.datesGoogleErrorSyncFailed
        "network_error" -> strings.failureNetwork
        "maintenance" -> strings.datesGoogleErrorMaintenance
        "rate_limited" -> strings.datesGoogleErrorRateLimited
        "forbidden", "insufficient_scope" -> strings.datesGoogleErrorForbidden
        else -> strings.datesErrorGeneric
    }

internal fun dateGoogleApiErrorText(error: ApiException, strings: Strings): String =
    dateGoogleErrorText(error.code, error.reason, strings)

/**
 * `connection.lastError` / `selection.lastError` are stored raw codes (e.g.
 * `reauth_required`, `google_error_500`); known codes get translated text and
 * unknown ones are shown verbatim, the same rule as the web client.
 */
internal fun dateGoogleLastErrorText(code: String, strings: Strings): String {
    val mapped = dateGoogleErrorText(code, null, strings)
    return if (mapped == strings.datesErrorGeneric) code else mapped
}

internal data class DateGoogleSyncOutcome(val message: String, val error: Boolean)

internal fun dateGoogleSyncOutcome(
    response: DateGoogleSyncResponse,
    strings: Strings,
): DateGoogleSyncOutcome = when (response.result?.status) {
    "synced" -> DateGoogleSyncOutcome(strings.datesGoogleSyncDone, error = false)
    "needs_reauth" -> DateGoogleSyncOutcome(strings.datesGoogleNeedsReauth, error = true)
    "busy" -> DateGoogleSyncOutcome(strings.datesGoogleErrorBusy, error = true)
    else -> DateGoogleSyncOutcome(strings.datesGoogleErrorSyncFailed, error = true)
}
