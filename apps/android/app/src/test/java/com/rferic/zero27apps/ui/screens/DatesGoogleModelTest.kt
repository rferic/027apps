package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.DateGoogleCalendarDto
import com.rferic.zero27apps.data.DateGoogleConnectionDto
import com.rferic.zero27apps.data.DateGoogleEventResponse
import com.rferic.zero27apps.data.DateGoogleEventSyncDto
import com.rferic.zero27apps.data.DateGoogleStatusResponse
import com.rferic.zero27apps.data.DateGoogleSyncResponse
import com.rferic.zero27apps.data.DateGoogleSyncResultDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Pure rules of the Google Calendar settings and per-event opt-in: envelope
 * mapping, connection/event modes, chooser options and the bounded error
 * codes translated in every shipped locale.
 */
class DatesGoogleModelTest {
    private val strings = AppStrings.es

    private fun connection(
        status: String = "connected",
        calendarId: String = "primary",
        calendarSummary: String? = "Ana",
    ) = DateGoogleConnection(
        googleAccountEmail = "ana@example.com",
        calendarId = calendarId,
        calendarSummary = calendarSummary,
        status = status,
    )

    private fun eventState(
        configured: Boolean = true,
        connection: DateGoogleConnection? = connection(),
        sync: DateGoogleEventSync = DateGoogleEventSync(),
    ) = DateGoogleEventState(configured = configured, connection = connection, sync = sync)

    @Test
    fun `maps status and event envelopes from the API DTOs`() {
        val status = toDateGoogleStatus(
            DateGoogleStatusResponse(
                configured = true,
                redirectUri = "https://example.test/cb",
                connection = DateGoogleConnectionDto(
                    googleAccountEmail = "ana@example.com",
                    calendarId = "family-1",
                    calendarSummary = "Familia",
                    status = "needs_reauth",
                    lastSyncAt = "2026-12-23T10:00:00.000Z",
                    lastError = "reauth_required",
                ),
            ),
        )
        assertTrue(status.configured)
        assertTrue(status.connection!!.needsReauth)
        assertEquals("Familia", status.connection!!.calendarLabel)
        assertEquals("reauth_required", status.connection!!.lastError)

        val event = toDateGoogleEventState(
            DateGoogleEventResponse(
                configured = true,
                connection = null,
                sync = DateGoogleEventSyncDto(
                    selected = true,
                    calendarId = "family-1",
                    calendarSummary = null,
                    status = "pending",
                    lastError = "google_error_500",
                ),
            ),
        )
        assertTrue(event.configured)
        assertNull(event.connection)
        assertTrue(event.sync.selected)
        assertEquals("family-1", event.sync.calendarLabel)
        assertEquals("google_error_500", event.sync.lastError)

        // Missing/blank values become neutral defaults instead of throwing.
        val empty = toDateGoogleEventState(DateGoogleEventResponse())
        assertFalse(empty.configured)
        assertFalse(empty.sync.selected)
        assertEquals("not_selected", empty.sync.status)
        assertEquals("", empty.sync.calendarLabel)
    }

    @Test
    fun `maps calendar list with fallback summaries and primary flag`() {
        val calendars = toDateGoogleCalendars(
            listOf(
                DateGoogleCalendarDto(id = "ana@example.com", summary = "Ana", primary = true, accessRole = "owner"),
                DateGoogleCalendarDto(id = "family-1", summary = " ", primary = false, accessRole = "writer"),
                DateGoogleCalendarDto(id = "", summary = "Ignored", primary = false, accessRole = "reader"),
            ),
        )
        assertEquals(2, calendars.size)
        assertTrue(calendars[0].primary)
        assertEquals("family-1", calendars[1].summary)
    }

    @Test
    fun `settings mode covers not configured, disconnected, connected and needs_reauth`() {
        assertEquals(
            DateGoogleSettingsMode.NOT_CONFIGURED,
            dateGoogleSettingsMode(DateGoogleStatus(configured = false, connection = null)),
        )
        assertEquals(
            DateGoogleSettingsMode.NOT_CONNECTED,
            dateGoogleSettingsMode(DateGoogleStatus(configured = true, connection = null)),
        )
        assertEquals(
            DateGoogleSettingsMode.CONNECTED,
            dateGoogleSettingsMode(DateGoogleStatus(configured = true, connection = connection())),
        )
        assertEquals(
            DateGoogleSettingsMode.NEEDS_REAUTH,
            dateGoogleSettingsMode(DateGoogleStatus(configured = true, connection = connection(status = "needs_reauth"))),
        )
    }

    @Test
    fun `event mode reflects configured, connection, selection and sync status`() {
        assertEquals(DateGoogleEventMode.NOT_CONFIGURED, dateGoogleEventMode(eventState(configured = false)))
        assertEquals(DateGoogleEventMode.NOT_CONNECTED, dateGoogleEventMode(eventState(connection = null)))
        assertEquals(
            DateGoogleEventMode.NEEDS_REAUTH,
            dateGoogleEventMode(eventState(connection = connection(status = "needs_reauth"))),
        )
        assertEquals(
            DateGoogleEventMode.NEEDS_REAUTH,
            dateGoogleEventMode(
                eventState(sync = DateGoogleEventSync(selected = true, status = "needs_reauth")),
            ),
        )
        assertEquals(DateGoogleEventMode.NOT_SELECTED, dateGoogleEventMode(eventState()))
        assertEquals(
            DateGoogleEventMode.PENDING,
            dateGoogleEventMode(eventState(sync = DateGoogleEventSync(selected = true, status = "pending"))),
        )
        assertEquals(
            DateGoogleEventMode.SYNCED,
            dateGoogleEventMode(eventState(sync = DateGoogleEventSync(selected = true, status = "synced"))),
        )
        assertEquals(
            DateGoogleEventMode.ERROR,
            dateGoogleEventMode(eventState(sync = DateGoogleEventSync(selected = true, status = "error"))),
        )
    }

    @Test
    fun `calendar chooser options mirror the panel rules and labels`() {
        val calendars = listOf(
            DateGoogleCalendar("ana@example.com", "Ana", primary = true),
            DateGoogleCalendar("family-1", "Familia"),
        )
        val options = dateGoogleCalendarOptions(calendars, connection(), null)
        assertEquals(listOf("ana@example.com", "family-1"), options.map { it.id })
        assertEquals("Ana (Principal)", dateGoogleCalendarLabel(options[0], strings))
        assertEquals("Familia", dateGoogleCalendarLabel(options[1], strings))

        // Empty writable list falls back to the connection calendar.
        val fallback = dateGoogleCalendarOptions(emptyList(), connection(calendarId = "primary", calendarSummary = null), null)
        assertEquals(listOf("primary"), fallback.map { it.id })
        assertEquals("primary", fallback.single().summary)

        // A selected event's calendar missing from the list is appended.
        val withSync = dateGoogleCalendarOptions(
            calendars,
            connection(),
            DateGoogleEventSync(selected = true, calendarId = "old-cal", calendarSummary = "Antiguo"),
        )
        assertEquals(listOf("ana@example.com", "family-1", "old-cal"), withSync.map { it.id })
        assertEquals("Antiguo", withSync.last().summary)

        // Chooser default: event calendar, else connection calendar, else first option.
        assertEquals("family-1", dateGoogleChooserDefault(connection(), DateGoogleEventSync(selected = true, calendarId = "family-1"), options))
        assertEquals("ana@example.com", dateGoogleChooserDefault(connection(), null, options))
        assertEquals("first", dateGoogleChooserDefault(null, null, listOf(DateGoogleCalendar("first", "First"))))
        assertNull(dateGoogleChooserDefault(null, null, emptyList()))
    }

    @Test
    fun `default calendar display name uses summaries and translates primary`() {
        val calendars = listOf(
            DateGoogleCalendar("primary", "Personal"),
            DateGoogleCalendar("family-1", "Familia"),
        )
        assertEquals("Ana", dateGoogleCalendarDisplayName(connection(calendarSummary = "Ana"), calendars, strings))
        assertEquals(
            "Personal",
            dateGoogleCalendarDisplayName(connection(calendarId = "primary", calendarSummary = null), calendars, strings),
        )
        assertEquals(
            "Principal",
            dateGoogleCalendarDisplayName(connection(calendarId = "primary", calendarSummary = null), emptyList(), strings),
        )
        assertEquals(
            "Familia",
            dateGoogleCalendarDisplayName(connection(calendarId = "family-1", calendarSummary = null), calendars, strings),
        )
        assertEquals(
            "family-9",
            dateGoogleCalendarDisplayName(connection(calendarId = "family-9", calendarSummary = null), calendars, strings),
        )
    }

    @Test
    fun `status label and error mapping translate the bounded codes`() {
        assertEquals("Conectado", dateGoogleStatusLabel(connection(), strings))
        assertEquals("Necesita reconexión", dateGoogleStatusLabel(connection(status = "needs_reauth"), strings))

        assertEquals(strings.datesGoogleUnavailable, dateGoogleErrorText("conflict", "not_configured", strings))
        assertEquals(strings.datesGoogleNeedsReauth, dateGoogleErrorText("conflict", "needs_reauth", strings))
        assertEquals(strings.datesGoogleNeedsReauth, dateGoogleErrorText("reauth_required", null, strings))
        assertEquals(strings.datesGoogleErrorInvalidCalendar, dateGoogleErrorText("validation_failed", null, strings))
        assertEquals(strings.datesGoogleErrorInvalidCalendar, dateGoogleErrorText("invalid_calendar", null, strings))
        assertEquals(strings.datesGoogleErrorBusy, dateGoogleErrorText("conflict", "busy", strings))
        assertEquals(strings.datesGoogleErrorNotConnected, dateGoogleErrorText("not_connected", null, strings))
        assertEquals(strings.datesNotFound, dateGoogleErrorText("not_found", null, strings))
        assertEquals(strings.datesGoogleErrorSyncFailed, dateGoogleErrorText("internal", null, strings))
        assertEquals(strings.failureNetwork, dateGoogleErrorText("network_error", null, strings))
        assertEquals(strings.datesErrorGeneric, dateGoogleErrorText("something_else", null, strings))
        assertEquals(
            strings.datesGoogleErrorForbidden,
            dateGoogleApiErrorText(ApiException("forbidden", 403), strings),
        )
        assertEquals(
            strings.datesGoogleErrorBusy,
            dateGoogleApiErrorText(ApiException("conflict", 409, "A sync is already running", reason = "busy"), strings),
        )
    }

    @Test
    fun `stored last-error codes are translated when known and shown raw otherwise`() {
        assertEquals(strings.datesGoogleNeedsReauth, dateGoogleLastErrorText("reauth_required", strings))
        assertEquals(strings.datesGoogleErrorSyncFailed, dateGoogleLastErrorText("sync_failed", strings))
        assertEquals("google_error_500", dateGoogleLastErrorText("google_error_500", strings))
    }

    @Test
    fun `sync outcome maps synced, needs_reauth, busy and failure`() {
        fun outcome(status: String) = dateGoogleSyncOutcome(
            DateGoogleSyncResponse(result = DateGoogleSyncResultDto(status = status)),
            strings,
        )
        assertEquals(DateGoogleSyncOutcome(strings.datesGoogleSyncDone, error = false), outcome("synced"))
        assertEquals(DateGoogleSyncOutcome(strings.datesGoogleNeedsReauth, error = true), outcome("needs_reauth"))
        assertEquals(DateGoogleSyncOutcome(strings.datesGoogleErrorBusy, error = true), outcome("busy"))
        assertEquals(DateGoogleSyncOutcome(strings.datesGoogleErrorSyncFailed, error = true), outcome("error"))
    }

    @Test
    fun `imported google events cannot be offered a fresh sync`() {
        assertFalse(dateGoogleEventCanSelect("google"))
        assertTrue(dateGoogleEventCanSelect("reminder"))
        assertTrue(dateGoogleEventCanSelect("source"))
        assertTrue(dateGoogleEventCanSelect("birthday"))
    }

    @Test
    fun `every shipped locale has the google calendar strings`() {
        val locales = listOf(
            AppStrings.en, AppStrings.es, AppStrings.ca, AppStrings.gl, AppStrings.eu,
            AppStrings.pt, AppStrings.fr, AppStrings.it, AppStrings.de,
        )
        for (locale in locales) {
            val values = listOf(
                locale.datesGoogleTitle,
                locale.datesGoogleUnavailable,
                locale.datesGoogleIntro,
                locale.datesGoogleConnect,
                locale.datesGoogleConnectBrowser,
                locale.datesGoogleBrowserError,
                locale.datesGoogleConnectedOk,
                locale.datesGoogleAccount,
                locale.datesGoogleUnknownAccount,
                locale.datesGoogleStatus,
                locale.datesGoogleConnected,
                locale.datesGoogleNeedsReconnect,
                locale.datesGoogleNeedsReauth,
                locale.datesGoogleReconnect,
                locale.datesGoogleDefaultCalendar,
                locale.datesGoogleChooseCalendar,
                locale.datesGoogleCalendarSaved,
                locale.datesGoogleCalendarHint,
                locale.datesGoogleCalendarChangeHint,
                locale.datesGoogleChooseDefaultCalendar,
                locale.datesGoogleDefaultCalendarHint,
                locale.datesGoogleSyncSection,
                locale.datesGoogleSyncHint,
                locale.datesGooglePrimary,
                locale.datesGoogleLastSync,
                locale.datesGoogleNever,
                locale.datesGoogleLastError,
                locale.datesGoogleSyncNow,
                locale.datesGoogleSyncing,
                locale.datesGoogleSyncDone,
                locale.datesGoogleDisconnect,
                locale.datesGoogleDisconnectConfirm,
                locale.datesGoogleDisconnected,
                locale.datesGoogleOnlySelected,
                locale.datesGoogleEventIntro,
                locale.datesGoogleInCalendar,
                locale.datesGoogleWaitingSync,
                locale.datesGoogleSyncEvent,
                locale.datesGoogleSyncEventSubmit,
                locale.datesGoogleChangeCalendar,
                locale.datesGoogleSaveCalendar,
                locale.datesGoogleStopSyncing,
                locale.datesGoogleStopConfirm,
                locale.datesGoogleUnselected,
                locale.datesGoogleEventSynced,
                locale.datesGoogleImported,
                locale.datesGoogleErrorMissingRefreshToken,
                locale.datesGoogleErrorConnection,
                locale.datesGoogleErrorEncryption,
                locale.datesGoogleErrorInvalidCalendar,
                locale.datesGoogleErrorNotConnected,
                locale.datesGoogleErrorBusy,
                locale.datesGoogleErrorSyncFailed,
                locale.datesGoogleErrorMaintenance,
                locale.datesGoogleErrorRateLimited,
                locale.datesGoogleErrorForbidden,
                locale.datesKindGoogle,
            )
            assertTrue(values.all { it.isNotBlank() })
            assertTrue(locale.datesGoogleLastError.contains("{error}"))
        }
    }
}
