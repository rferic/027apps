package com.rferic.zero27apps.data

import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.respondError
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Dates module's slice of the REST client: `/api/v1/dates` parsing of the
 * three time shapes, participants, reminders, source references and candidates,
 * plus the write routes the app uses (create with idempotency, patch, delete
 * and leave).
 */
class DateApiTest {
    private fun json(body: String, status: HttpStatusCode = HttpStatusCode.OK) = MockEngine {
        respond(
            content = body,
            status = status,
            headers = headersOf(HttpHeaders.ContentType, "application/json"),
        )
    }

    private fun client(engine: MockEngine) = ApiClient(
        "https://example.test",
        engine,
        { "token" },
        { RefreshResult.Rejected },
    )

    @Test
    fun `parses the event resource with its reminders, participants and source reference`() = runTest {
        val engine = json(
            """
            {"event":{
              "id":"ev-1","title":"Dentist","kind":"reminder","recurrence":"none",
              "allDay":false,"startsOn":null,"endsOn":null,
              "startsAt":"2026-12-25T09:00:00.000Z","endsAt":"2026-12-25T10:00:00.000Z",
              "tz":"Europe/Madrid","notes":"Bring card",
              "reminders":[{"value":2,"unit":"hours"}],
              "participants":[{"id":"p1","displayName":"Ana","userId":"u-2","sortOrder":0}],
              "source":{"moduleKey":"papers","recordId":"d-1","field":"expires_on"},
              "created_by":"u-1","last_edited_by":"u-2",
              "last_edited_at":"2026-12-20T10:00:00.000Z",
              "created_at":"2026-12-19T08:00:00.000Z","updated_at":"2026-12-20T10:00:00.000Z"
            }}
            """.trimIndent(),
        )
        val event = client(engine).dateDetail("ev-1")

        assertEquals("Dentist", event.title)
        assertEquals("reminder", event.kind)
        assertFalse(event.allDay)
        assertEquals("2026-12-25T10:00:00.000Z", event.endsAt)
        assertEquals("Europe/Madrid", event.tz)
        assertEquals(2, event.reminders.single().value)
        assertEquals("hours", event.reminders.single().unit)
        assertEquals("Ana", event.participants.single().displayName)
        assertEquals("u-2", event.participants.single().userId)
        assertEquals("papers", event.source?.moduleKey)
        assertEquals("expires_on", event.source?.field)
        assertEquals("u-1", event.createdBy)
        assertEquals("u-2", event.lastEditedBy)
        assertEquals("2026-12-20T10:00:00.000Z", event.lastEditedAt)
    }

    @Test
    fun `parses the event category projection and the closed catalogue endpoint`() = runTest {
        var path = ""
        val engine = MockEngine { request ->
            path = request.url.encodedPath + "?" + request.url.encodedQuery
            respond(
                """
                {"event":{"id":"ev-1","title":"Luz","kind":"bill",
                  "category":{"key":"bill","group_key":"home_life","color":"amber","icon":"receipt",
                              "group_color":"amber","group_icon":"home"},
                  "allDay":true,"startsOn":"2026-12-25","startsAt":"2026-12-25T08:00:00Z",
                  "tz":"Europe/Madrid","reminders":[],"participants":[]}}
                """.trimIndent(),
                HttpStatusCode.OK,
                headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val event = client(engine).dateDetail("ev-1")
        assertEquals("/api/v1/dates/ev-1?", path)
        assertEquals("amber", event.category?.color)
        assertEquals("receipt", event.category?.icon)
        assertEquals("home_life", event.category?.groupKey)
        assertEquals("amber", event.category?.groupColor)
        assertEquals("home", event.category?.groupIcon)

        var cataloguePath = ""
        val catalogueApi = ApiClient(
            "https://example.test",
            MockEngine { request ->
                cataloguePath = request.url.encodedPath + "?" + request.url.encodedQuery
                respond(
                    """
                    {"locale":"es",
                     "groups":[{"key":"family","label":"Familia","sort_order":1,"color":"rose","icon":"users"}],
                     "categories":[{"key":"birthday","group_key":"family","label":"Cumpleaños","sort_order":1,
                                    "color":"rose","icon":"cake"}],
                     "source":{"key":"source","label":"Evento enlazado","color":"slate","icon":"link"}}
                    """.trimIndent(),
                    HttpStatusCode.OK,
                    headersOf(HttpHeaders.ContentType, "application/json"),
                )
            },
            { "token" },
            { RefreshResult.Rejected },
        )
        val catalogue = catalogueApi.dateCategories("es")
        assertEquals("/api/v1/dates/categories?locale=es", cataloguePath)
        assertEquals("es", catalogue.locale)
        assertEquals("Cumpleaños", catalogue.categories.single().label)
        assertEquals("rose", catalogue.categories.single().color)
        assertEquals("cake", catalogue.categories.single().icon)
        assertEquals("Evento enlazado", catalogue.source?.label)
    }

    @Test
    fun `parses upcoming and range lists, including an all-day event without a time`() = runTest {
        val body = """
            {"events":[
              {"id":"ev-1","title":"Birthday","kind":"birthday","recurrence":"yearly",
               "allDay":true,"startsOn":"1985-04-12","endsOn":null,
               "startsAt":"2027-04-12T07:00:00.000Z","endsAt":null,"tz":"Europe/Madrid",
               "reminders":[],"participants":[],"source":null}
            ]}
        """.trimIndent()
        var path = ""
        val engine = MockEngine { request ->
            path = request.url.encodedPath + "?" + request.url.encodedQuery
            respond(body, HttpStatusCode.OK, headersOf(HttpHeaders.ContentType, "application/json"))
        }
        val api = client(engine)
        val upcoming = api.datesUpcoming()
        assertEquals("/api/v1/dates/upcoming?", path)
        assertTrue(upcoming.single().allDay)
        assertEquals("1985-04-12", upcoming.single().startsOn)
        assertNull(upcoming.single().endsAt)

        val bounded = api.datesUpcoming(30)
        assertEquals("/api/v1/dates/upcoming?days=30", path)
        assertEquals(1, bounded.size)

        val range = api.datesRange("2026-12-01", "2026-12-31")
        assertEquals("/api/v1/dates?from=2026-12-01&to=2026-12-31", path)
        assertEquals(1, range.size)
    }

    @Test
    fun `creates with an Idempotency-Key and parses the returned event`() = runTest {
        var method: HttpMethod? = null
        var key: String? = null
        var sent: JsonObject? = null
        val engine = MockEngine { request ->
            method = request.method
            key = request.headers["Idempotency-Key"]
            sent = kotlinx.serialization.json.Json.parseToJsonElement(
                (request.body as io.ktor.http.content.TextContent).text,
            ).jsonObject
            respond(
                """{"event":{"id":"ev-2","title":"Dentist","kind":"reminder","allDay":false,
                   "startsAt":"2026-12-25T09:00:00Z","tz":"Europe/Madrid","reminders":[],"participants":[]}}""",
                HttpStatusCode.Created,
                headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val body = buildJsonObject {
            put("title", "Dentist")
            put("kind", "reminder")
            put("allDay", false)
            put("startsAt", "2026-12-25T09:00:00Z")
        }
        val created = client(engine).datesCreate(body)

        assertEquals(HttpMethod.Post, method)
        assertNotNull(key)
        assertTrue(key!!.isNotBlank())
        assertEquals("Dentist", sent!!["title"]?.jsonPrimitive?.content)
        assertEquals("ev-2", created.id)
    }

    @Test
    fun `updates with PATCH, deletes and leaves through their routes`() = runTest {
        val seen = mutableListOf<String>()
        val engine = MockEngine { request ->
            seen += "${request.method.value} ${request.url.encodedPath}"
            when {
                request.method == HttpMethod.Patch -> respond(
                    """{"event":{"id":"ev-1","title":"Renamed","kind":"reminder","allDay":true,
                       "startsOn":"2026-12-25","startsAt":"2026-12-25T08:00:00Z","tz":"Europe/Madrid",
                       "reminders":[],"participants":[]}}""",
                    HttpStatusCode.OK,
                    headersOf(HttpHeaders.ContentType, "application/json"),
                )
                else -> respond("", HttpStatusCode.NoContent)
            }
        }
        val api = client(engine)
        val updated = api.datesUpdate("ev-1", buildJsonObject { put("title", "Renamed") })
        assertEquals("Renamed", updated.title)
        assertTrue(updated.allDay)
        api.datesDelete("ev-1")
        api.datesLeave("ev-1")

        assertEquals(
            listOf("PATCH /api/v1/dates/ev-1", "DELETE /api/v1/dates/ev-1", "POST /api/v1/dates/ev-1/leave"),
            seen,
        )
    }

    @Test
    fun `maps the domain errors of leave and source edits to their codes`() = runTest {
        val owner = client(MockEngine { respondError(HttpStatusCode.Conflict, """{"error":{"code":"owner_cannot_leave","message":"owner"}}""") })
        val error = runCatching { owner.datesLeave("ev-1") }.exceptionOrNull() as ApiException
        assertEquals("owner_cannot_leave", error.code)
        assertEquals(409, error.status)

        val source = client(MockEngine { respondError(HttpStatusCode.Conflict, """{"error":{"code":"source_managed","message":"managed"}}""") })
        val managed = runCatching { source.datesUpdate("ev-1", buildJsonObject { put("allDay", true) }) }
            .exceptionOrNull() as ApiException
        assertEquals("source_managed", managed.code)
    }

    @Test
    fun `parses participant candidates and sends the search query`() = runTest {
        var query = ""
        val engine = MockEngine { request ->
            query = request.url.encodedQuery
            respond(
                """{"candidates":[{"id":"u-2","displayName":"Ana"}]}""",
                HttpStatusCode.OK,
                headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val candidates = client(engine).dateParticipantCandidates("ana")
        assertEquals("q=ana", query)
        assertEquals("u-2", candidates.single().id)
        assertEquals("Ana", candidates.single().displayName)
    }

    @Test
    fun `range query url-encodes its dates and optional kind`() = runTest {
        var query = ""
        val engine = MockEngine { request ->
            query = request.url.encodedQuery
            respond("""{"events":[]}""", HttpStatusCode.OK, headersOf(HttpHeaders.ContentType, "application/json"))
        }
        client(engine).datesRange("2026-12-01", "2026-12-31", "birthday")
        assertEquals("from=2026-12-01&to=2026-12-31&kind=birthday", query)
    }
}
