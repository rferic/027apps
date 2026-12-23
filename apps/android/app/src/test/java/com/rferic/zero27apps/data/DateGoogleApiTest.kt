package com.rferic.zero27apps.data

import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.respondError
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.TextContent
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Dates ⇄ Google Calendar slice of the REST client: every route under
 * `/api/v1/dates/google` and the per-event `/api/v1/dates/{id}/google`,
 * with the bearer header, body shape and bounded error envelope.
 */
class DateGoogleApiTest {
    private class Call(
        val method: String,
        val path: String,
        val authorization: String?,
        val body: String?,
    )

    private fun mock(
        body: String,
        status: HttpStatusCode = HttpStatusCode.OK,
        calls: MutableList<Call> = mutableListOf(),
    ): ApiClient {
        val engine = MockEngine { request ->
            val raw = request.body
            val text = when (raw) {
                is TextContent -> raw.text
                else -> raw.toString().takeIf { it != "EmptyContent" }
            }
            calls += Call(
                method = request.method.value,
                path = request.url.encodedPath,
                authorization = request.headers[HttpHeaders.Authorization],
                body = text,
            )
            respond(
                content = body,
                status = status,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        return ApiClient("https://example.test", engine, { "token-1" }, { RefreshResult.Rejected })
    }

    @Test
    fun `status parses configuration and the safe connection view`() = runTest {
        val calls = mutableListOf<Call>()
        val api = mock(
            """
            {"configured":true,"redirectUri":"https://example.test/api/v1/dates/google/callback",
             "connection":{"googleAccountEmail":"ana@example.com","calendarId":"family-1",
               "calendarSummary":"Familia","status":"connected","lastSyncAt":"2026-12-23T10:00:00.000Z","lastError":null}}
            """.trimIndent(),
            calls = calls,
        )
        val status = api.datesGoogleStatus()
        assertTrue(status.configured)
        assertEquals("https://example.test/api/v1/dates/google/callback", status.redirectUri)
        assertEquals("ana@example.com", status.connection?.googleAccountEmail)
        assertEquals("family-1", status.connection?.calendarId)
        assertEquals("Familia", status.connection?.calendarSummary)
        assertEquals("connected", status.connection?.status)
        assertEquals("2026-12-23T10:00:00.000Z", status.connection?.lastSyncAt)
        assertNull(status.connection?.lastError)
        assertEquals("GET", calls.single().method)
        assertEquals("/api/v1/dates/google/status", calls.single().path)
        assertEquals("Bearer token-1", calls.single().authorization)
    }

    @Test
    fun `status handles not configured and needs_reauth states`() = runTest {
        val off = mock("""{"configured":false,"connection":null}""").datesGoogleStatus()
        assertFalse(off.configured)
        assertNull(off.connection)

        val reauth = mock(
            """{"configured":true,"connection":{"googleAccountEmail":null,"calendarId":"primary",
               "calendarSummary":null,"status":"needs_reauth","lastSyncAt":null,"lastError":"reauth_required"}}""",
        ).datesGoogleStatus()
        assertEquals("needs_reauth", reauth.connection?.status)
        assertEquals("reauth_required", reauth.connection?.lastError)
    }

    @Test
    fun `connect posts with the bearer and parses the auth url`() = runTest {
        val calls = mutableListOf<Call>()
        val api = mock(
            """{"authUrl":"https://accounts.google.com/o/oauth2/v2/auth?state=s1","redirectUri":"https://example.test/cb"}""",
            calls = calls,
        )
        val response = api.datesGoogleConnect()
        assertEquals("https://accounts.google.com/o/oauth2/v2/auth?state=s1", response.authUrl)
        assertEquals("POST", calls.single().method)
        assertEquals("/api/v1/dates/google/connect", calls.single().path)
        assertEquals("Bearer token-1", calls.single().authorization)
    }

    @Test
    fun `calendars parses writable entries and calendar selection posts the chosen id`() = runTest {
        val listCalls = mutableListOf<Call>()
        val calendarsApi = mock(
            """{"calendars":[
                {"id":"ana@example.com","summary":"Ana","primary":true,"accessRole":"owner"},
                {"id":"family-1","summary":"Familia","primary":false,"accessRole":"writer"}]}""",
            calls = listCalls,
        )
        val calendars = calendarsApi.datesGoogleCalendars()
        assertEquals(2, calendars.size)
        assertEquals("ana@example.com", calendars.first().id)
        assertTrue(calendars.first().primary)
        assertEquals("writer", calendars.last().accessRole)
        assertEquals("/api/v1/dates/google/calendars", listCalls.single().path)

        val selectCalls = mutableListOf<Call>()
        val selectApi = mock(
            """{"connection":{"googleAccountEmail":"ana@example.com","calendarId":"family-1",
               "calendarSummary":"Familia","status":"connected","lastSyncAt":null,"lastError":null}}""",
            calls = selectCalls,
        )
        val connection = selectApi.datesGoogleSelectCalendar("family-1")
        assertEquals("family-1", connection?.calendarId)
        assertEquals("POST", selectCalls.single().method)
        assertEquals("/api/v1/dates/google/calendar", selectCalls.single().path)
        val body = Json.parseToJsonElement(selectCalls.single().body!!).jsonObject
        assertEquals("family-1", body["calendarId"]?.jsonPrimitive?.content)
        assertEquals("Bearer token-1", selectCalls.single().authorization)
    }

    @Test
    fun `sync now parses the outcome and the refreshed connection`() = runTest {
        val calls = mutableListOf<Call>()
        val api = mock(
            """{"result":{"status":"synced","pushed":1,"pulled":2,"deleted":0,"lastError":null},
               "connection":{"googleAccountEmail":"ana@example.com","calendarId":"family-1",
                 "calendarSummary":"Familia","status":"connected","lastSyncAt":"2026-12-23T10:05:00.000Z","lastError":null}}""",
            calls = calls,
        )
        val response = api.datesGoogleSyncNow()
        assertEquals("synced", response.result?.status)
        assertEquals(1, response.result?.pushed)
        assertEquals(2, response.result?.pulled)
        assertEquals("2026-12-23T10:05:00.000Z", response.connection?.lastSyncAt)
        assertEquals("POST", calls.single().method)
        assertEquals("/api/v1/dates/google/sync", calls.single().path)
    }

    @Test
    fun `disconnect posts and reports whether a connection was removed`() = runTest {
        val calls = mutableListOf<Call>()
        val api = mock("""{"disconnected":true}""", calls = calls)
        assertTrue(api.datesGoogleDisconnect())
        assertEquals("POST", calls.single().method)
        assertEquals("/api/v1/dates/google/disconnect", calls.single().path)
    }

    @Test
    fun `per-event google routes use GET, POST with body and DELETE`() = runTest {
        val calls = mutableListOf<Call>()
        val eventBody = """
            {"configured":true,
             "connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":null,
               "status":"connected","lastSyncAt":null,"lastError":null},
             "sync":{"selected":true,"calendarId":"family-1","calendarSummary":"Familia","googleEventId":"g-1",
               "status":"synced","lastError":null,"lastSyncedAt":"2026-12-23T10:00:00.000Z"}}
        """.trimIndent()
        val engine = MockEngine { request ->
            val raw = request.body
            val text = when (raw) {
                is TextContent -> raw.text
                else -> null
            }
            calls += Call(request.method.value, request.url.encodedPath, request.headers[HttpHeaders.Authorization], text)
            respond(eventBody, HttpStatusCode.OK, headersOf(HttpHeaders.ContentType, "application/json"))
        }
        val api = ApiClient("https://example.test", engine, { "token-1" }, { RefreshResult.Rejected })

        val state = api.dateGoogle("ev-1")
        assertTrue(state.configured)
        assertEquals("ana@example.com", state.connection?.googleAccountEmail)
        assertEquals(true, state.sync?.selected)
        assertEquals("family-1", state.sync?.calendarId)
        assertEquals("synced", state.sync?.status)
        assertEquals("g-1", state.sync?.googleEventId)
        assertEquals("2026-12-23T10:00:00.000Z", state.sync?.lastSyncedAt)

        val selected = api.dateGoogleSelect("ev-1", "family-1")
        assertEquals(true, selected.sync?.selected)
        val defaultSelect = api.dateGoogleSelect("ev-1")
        assertEquals(true, defaultSelect.sync?.selected)
        val removed = api.dateGoogleUnselect("ev-1")
        assertEquals("synced", removed.sync?.status)

        assertEquals(listOf(
            "GET /api/v1/dates/ev-1/google",
            "POST /api/v1/dates/ev-1/google",
            "POST /api/v1/dates/ev-1/google",
            "DELETE /api/v1/dates/ev-1/google",
        ), calls.map { "${it.method} ${it.path}" })
        assertTrue(calls.all { it.authorization == "Bearer token-1" })
        val withCalendar = Json.parseToJsonElement(calls[1].body!!).jsonObject
        assertEquals("family-1", withCalendar["calendarId"]?.jsonPrimitive?.content)
        val withoutCalendar = Json.parseToJsonElement(calls[2].body!!).jsonObject
        assertTrue(withoutCalendar.keys.isEmpty())
    }

    @Test
    fun `maps the door error envelope including the conflict reason`() = runTest {
        val conflict = ApiClient(
            "https://example.test",
            MockEngine {
                respondError(
                    HttpStatusCode.Conflict,
                    """{"error":{"code":"conflict","message":"Reconnect Google Calendar","details":{"reason":"needs_reauth"}}}""",
                    headersOf(HttpHeaders.ContentType, "application/json"),
                )
            },
            { "token-1" },
            { RefreshResult.Rejected },
        )
        val error = runCatching { conflict.dateGoogleSelect("ev-1", "family-1") }.exceptionOrNull() as ApiException
        assertEquals("conflict", error.code)
        assertEquals("needs_reauth", error.reason)
        assertEquals(409, error.status)

        val validation = ApiClient(
            "https://example.test",
            MockEngine {
                respondError(
                    HttpStatusCode.UnprocessableEntity,
                    """{"error":{"code":"validation_failed","message":"Choose one of your writable calendars","details":{"field":"calendarId"}}}""",
                    headersOf(HttpHeaders.ContentType, "application/json"),
                )
            },
            { "token-1" },
            { RefreshResult.Rejected },
        )
        val invalid = runCatching { validation.dateGoogleSelect("ev-1", "nope") }.exceptionOrNull() as ApiException
        assertEquals("validation_failed", invalid.code)
        assertEquals(422, invalid.status)
    }
}
