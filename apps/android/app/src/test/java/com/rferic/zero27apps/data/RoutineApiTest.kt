package com.rferic.zero27apps.data

import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.TextContent
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The Routines slice of the REST client: paths, DTO shapes, idempotency and error details. */
class RoutineApiTest {
    private fun client(engine: MockEngine) =
        ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })

    private val routineJson = """{
      "id":"r1","title":"Vitamin","category":"medication","times":["09:00","21:00"],
      "weekdays":[1,2,3,4,5,6,7],"startDate":"2026-06-01","endDate":null,"tz":"Europe/Madrid",
      "defaultAlarmMode":"full_screen","soundEnabled":true,"vibrateEnabled":true,"notes":"with food",
      "pausedAt":null,"state":"active",
      "participants":[{"userId":"u1","displayName":"Ana","isCreator":true,"alarmMode":"inherit","courtesyPush":true}],
      "myPreference":{"alarmMode":"inherit","courtesyPush":true},"createdBy":"u1","lastEditedBy":null,
      "lastEditedAt":null,"createdAt":"2026-06-01T08:00:00Z","updatedAt":"2026-06-01T08:00:00Z",
      "nextOccurrence":{"date":"2026-06-15","time":"09:00","scheduledAt":"2026-06-15T07:00:00Z"},
      "today":{"total":2,"done":1,"skipped":0,"missed":0,"pending":1}
    }"""

    @Test
    fun `parses routines list with camelCase fields, next occurrence and today counts`() = runTest {
        val api = client(MockEngine { request ->
            assertEquals("/api/v1/routines", request.url.encodedPath)
            respond("""{"routines":[$routineJson]}""", HttpStatusCode.OK, headersOf(HttpHeaders.ContentType, "application/json"))
        })
        val routines = api.routines()
        val routine = routines.single()
        assertEquals("r1", routine.id)
        assertEquals(listOf("09:00", "21:00"), routine.times)
        assertEquals("Europe/Madrid", routine.tz)
        assertEquals("Ana", routine.participants.single().displayName)
        assertTrue(routine.participants.single().isCreator)
        assertEquals("inherit", routine.myPreference.alarmMode)
        assertEquals("2026-06-15", routine.nextOccurrence?.date)
        assertEquals(2, routine.today?.total)
    }

    @Test
    fun `parses today occurrences with snake_case state and personal snooze`() = runTest {
        val api = client(MockEngine { request ->
            assertEquals("/api/v1/routines/today", request.url.encodedPath)
            respond(
                """{"date":"2026-06-15","occurrences":[{"routine_id":"r1","title":"Vitamin","category":"medication",
                   "date":"2026-06-15","time":"09:00","scheduled_at":"2026-06-15T07:00:00Z","state":"pending",
                   "occurrence_id":null,"resolved_by":null,"resolved_by_name":null,"resolved_at":null,
                   "my":{"snooze_count":1,"snoozed_until":"2026-06-15T07:10:00Z","dismissed_at":null}}]}""",
                HttpStatusCode.OK,
                headersOf(HttpHeaders.ContentType, "application/json"),
            )
        })
        val today = api.routineToday()
        assertEquals("2026-06-15", today.date)
        val row = today.occurrences.single()
        assertEquals("pending", row.state)
        assertNull(row.occurrenceId)
        assertEquals(1, row.my.snoozeCount)
        assertEquals("2026-06-15T07:10:00Z", row.my.snoozedUntil)
    }

    @Test
    fun `create and update send the body with an idempotency key`() = runTest {
        val captured = mutableListOf<Triple<HttpMethod, String, String>>()
        val keys = mutableListOf<String?>()
        val api = client(MockEngine { request ->
            captured += Triple(request.method, request.url.encodedPath, (request.body as? TextContent)?.text.orEmpty())
            keys += request.headers["Idempotency-Key"]
            respond("""{"routine":$routineJson}""", HttpStatusCode.OK, headersOf(HttpHeaders.ContentType, "application/json"))
        })
        val body = buildJsonObject {
            put("title", "Vitamin")
            put("times", kotlinx.serialization.json.JsonArray(listOf(kotlinx.serialization.json.JsonPrimitive("09:00"))))
            put("endDate", JsonNull)
        }
        api.routineCreate(body, idempotencyKey = "create-key")
        api.routineUpdate("r1", body, idempotencyKey = "update-key")
        assertEquals("/api/v1/routines", captured[0].second)
        assertEquals("/api/v1/routines/r1", captured[1].second)
        assertEquals(HttpMethod.Patch, captured[1].first)
        assertEquals(listOf("create-key", "update-key"), keys)
        assertTrue(captured[0].third.contains("\"endDate\":null"))
    }

    @Test
    fun `resolve sends marked_at and keeps the queue idempotency key`() = runTest {
        var body = ""
        var key: String? = null
        var path = ""
        val api = client(MockEngine { request ->
            path = request.url.encodedPath
            key = request.headers["Idempotency-Key"]
            body = (request.body as? TextContent)?.text.orEmpty()
            respond(
                """{"occurrence":{"routine_id":"r1","title":"Vitamin","category":"medication","date":"2026-06-15",
                   "time":"09:00","scheduled_at":"2026-06-15T07:00:00Z","state":"done","resolved_by":"u1",
                   "resolved_at":"2026-06-15T06:00:00Z","my":{"snooze_count":0}}}""",
                HttpStatusCode.OK,
                headersOf(HttpHeaders.ContentType, "application/json"),
            )
        })
        val row = api.routineResolve("r1", "2026-06-15", "09:00", "done", markedAt = "2026-06-15T06:00:00Z", idempotencyKey = "k-resolve")
        assertEquals("/api/v1/routines/r1/occurrences/resolve", path)
        assertEquals("k-resolve", key)
        assertTrue(body.contains("\"marked_at\":\"2026-06-15T06:00:00Z\""))
        assertEquals("done", row.state)
    }

    @Test
    fun `snooze and dismiss parse the personal state`() = runTest {
        val api = client(MockEngine { request ->
            when {
                request.url.encodedPath.endsWith("/snooze") -> respond(
                    """{"occurrence":{"routine_id":"r1","title":"Vitamin","category":"medication","date":"2026-06-15",
                       "time":"09:00","scheduled_at":"2026-06-15T07:00:00Z","state":"pending","my":{"snooze_count":1,
                       "snoozed_until":"2026-06-15T07:10:00Z","dismissed_at":null}},"my":{"snooze_count":1,
                       "snoozed_until":"2026-06-15T07:10:00Z","dismissed_at":null},"remaining":2}""",
                    HttpStatusCode.OK,
                    headersOf(HttpHeaders.ContentType, "application/json"),
                )
                else -> respond(
                    """{"occurrence":{"routine_id":"r1","title":"Vitamin","category":"medication","date":"2026-06-15",
                       "time":"09:00","scheduled_at":"2026-06-15T07:00:00Z","state":"pending","my":{"snooze_count":0,
                       "snoozed_until":null,"dismissed_at":"2026-06-15T06:30:00Z"}},"my":{"snooze_count":0,
                       "snoozed_until":null,"dismissed_at":"2026-06-15T06:30:00Z"}}""",
                    HttpStatusCode.OK,
                    headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
        })
        val snooze = api.routineSnooze("r1", "2026-06-15", "09:00", idempotencyKey = "s1")
        assertEquals(2, snooze.remaining)
        assertEquals(1, snooze.my.snoozeCount)
        val dismiss = api.routineDismiss("r1", "2026-06-15", "09:00", idempotencyKey = "d1")
        assertEquals("2026-06-15T06:30:00Z", dismiss.my.dismissedAt)
    }

    @Test
    fun `catalogue, candidates, history and preferences parse their envelopes`() = runTest {
        val api = client(MockEngine { request ->
            val path = request.url.encodedPath
            val response = when {
                path.endsWith("/categories") -> """{"locale":"es","categories":[{"key":"medication","label":"Medicación / salud","sort_order":1,"color":"sky","icon":"pill"}]}"""
                path.endsWith("/participant-candidates") -> """{"candidates":[{"id":"u2","displayName":"Marta"}]}"""
                path.endsWith("/history") -> """{"history":[{"id":"h1","routine_id":"r1","occurrence_date":"2026-06-15","scheduled_time":"09:00","from_state":null,"to_state":"done","actor_id":"u1","actor_name":"Ana","source":"manual","note":null,"created_at":"2026-06-15T06:00:00Z"}],"nextCursor":null}"""
                path.endsWith("/preferences") -> """{"routine":$routineJson}"""
                else -> """{"routine":$routineJson}"""
            }
            respond(response, HttpStatusCode.OK, headersOf(HttpHeaders.ContentType, "application/json"))
        })
        val catalogue = api.routineCategories("es")
        assertEquals("Medicación / salud", catalogue.categories.single().label)
        assertEquals("pill", catalogue.categories.single().icon)
        assertEquals("Marta", api.routineCandidates("mar").single().displayName)
        val history = api.routineHistory("r1")
        assertEquals("done", history.history.single().toState)
        assertNull(history.history.single().fromState)
        val preferred = api.routinePreferences("r1", buildJsonObject { put("alarm_mode", "none") })
        assertEquals("r1", preferred.id)
    }

    @Test
    fun `a 409 occurrence_closed exposes the winner details to the queue`() = runTest {
        val api = client(MockEngine {
            respond(
                """{"error":{"code":"occurrence_closed","message":"closed","details":{"state":"skipped","resolved_by":"u2","resolved_at":"2026-06-15T06:05:00Z"}}}""",
                HttpStatusCode.Conflict,
                headersOf(HttpHeaders.ContentType, "application/json"),
            )
        })
        val error = runCatching { api.routineResolve("r1", "2026-06-15", "09:00", "done") }.exceptionOrNull() as ApiException
        assertEquals("occurrence_closed", error.code)
        assertEquals(409, error.status)
        val details: JsonObject? = error.payload
        assertNotNull(details)
        assertEquals("skipped", details?.get("state")?.jsonPrimitive?.content)
        assertEquals("u2", details?.get("resolved_by")?.jsonPrimitive?.content)
    }
}
