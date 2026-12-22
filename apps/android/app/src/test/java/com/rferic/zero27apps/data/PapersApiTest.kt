package com.rferic.zero27apps.data

import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.TextContent
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Contract of the Android Papers client against `/api/v1/papers` (sprint 28
 * T10): filters, detail projection, create/edit bodies including clearing a
 * date with an explicit null, renewal, archive, alerts switch, holders and
 * catalogue. The module has no file routes: nothing here sends or reads file
 * bytes or attachments.
 */
class PapersApiTest {
    private val id = "11111111-1111-4111-8111-111111111111"
    private val holderId = "22222222-2222-4222-8222-222222222222"

    private fun client(engine: MockEngine): ApiClient =
        ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })

    private fun json(body: String, status: HttpStatusCode = HttpStatusCode.OK) = MockEngine { req ->
        respond(
            content = body,
            status = status,
            headers = headersOf(HttpHeaders.ContentType, "application/json"),
        )
    }

    private fun documentJson(
        idValue: String = id,
        state: String = "pending",
        expires: String? = "2027-01-15",
        events: String? = null,
    ): String {
        val eventPart = if (events == null) "null" else events
        return """{"document":{"id":"$idValue","holder_id":"$holderId","holder_name":"Ana",
            "category_key":"vehicle.insurance","category_label":"Seguro de vehículo",
            "category_color":"rose","category_icon":"shield",
            "group_key":"vehicle","group_label":"Vehículo",
            "group_color":"indigo","group_icon":"car","subject":"Coche","issuer":"Mapfre",
            "number_last4":"678Z","issued_on":"2025-01-02","expires_on":"$expires",
            "state":"$state","visibility":"household","archived_at":null,"renewed_at":null,
            "alerts_enabled":false,"days_left":30,"expiry_status":"due_30","band_days":30,
            "expiry_label":"Caduca en 30 días","band_label":"≤ 30 días",
            "created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z"},
            "event_link":$eventPart}"""
    }

    @Test
    fun `list sends category, group, sort and locale filters and parses the projection`() = runTest {
        var url: io.ktor.http.Url? = null
        val engine = MockEngine { req ->
            url = req.url
            respond(
                content = """{"documents":[{"id":"$id","holder_id":"$holderId","holder_name":"Ana",
                    "category_key":"vehicle.insurance","category_label":"Seguro de vehículo",
                    "category_color":"rose","category_icon":"shield",
                    "group_key":"vehicle","group_label":"Vehículo",
                    "group_color":"indigo","group_icon":"car","subject":"Coche","issuer":null,
                    "number_last4":"678Z","issued_on":null,"expires_on":"2027-01-15",
                    "state":"pending","visibility":"household","archived_at":null,"renewed_at":null,
                    "alerts_enabled":true,"days_left":30,"expiry_status":"due_30","band_days":30,
                    "expiry_label":"Caduca en 30 días","band_label":"≤ 30 días",
                    "created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z"}],
                    "next_cursor":"next"}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val page = client(engine).paperList(
            categoryKey = "vehicle.insurance",
            groupKey = "vehicle",
            sort = "category",
            locale = "es",
            holderId = holderId,
            q = "coche de ana",
        )

        assertEquals("/api/v1/papers", url!!.encodedPath)
        assertEquals(HttpMethod.Get, engine.requestHistory.single().method)
        assertEquals("vehicle.insurance", url!!.parameters["category_key"])
        assertEquals("vehicle", url!!.parameters["group_key"])
        assertEquals("category", url!!.parameters["sort"])
        assertEquals("es", url!!.parameters["locale"])
        assertEquals(holderId, url!!.parameters["holder_id"])
        assertEquals("coche de ana", url!!.parameters["q"])
        assertNull(url!!.parameters["include_archived"])
        val document = page.documents.single()
        assertEquals("Seguro de vehículo", document.categoryLabel)
        assertEquals("rose", document.categoryColor)
        assertEquals("shield", document.categoryIcon)
        assertEquals("Vehículo", document.groupLabel)
        assertEquals("indigo", document.groupColor)
        assertEquals("car", document.groupIcon)
        assertEquals("678Z", document.numberLast4)
        assertEquals(30, document.daysLeft)
        assertEquals("due_30", document.expiryStatus)
        assertEquals(30, document.bandDays)
        assertTrue(document.alertsEnabled)
        assertEquals("next", page.nextCursor)
        assertEquals("Ana", document.holderName)
    }

    @Test
    fun `categories and holders come from their routes with the locale`() = runTest {
        val paths = mutableListOf<String>()
        val engine = MockEngine { req ->
            paths += req.url.toString()
            val content = when {
                req.url!!.encodedPath.endsWith("/categories") ->
                    """{"categories":[{"key":"personal.dni","group_key":"personal",
                        "sort_order":1,"label":"DNI","is_fallback":false,
                        "color":"sky","icon":"id-card"}],
                        "groups":[{"key":"personal","label":"Personal","sort_order":1,
                        "color":"sky","icon":"user"}],"locale":"es"}"""
                req.url!!.encodedPath.endsWith("/holders") && req.method == HttpMethod.Get ->
                    """{"holders":[{"id":"$holderId","display_name":"Ana","user_id":null,
                        "archived_at":null,"document_count":2}],"next_cursor":null}"""
                else ->
                    """{"holder":{"id":"$holderId","display_name":"Luis","user_id":null,
                        "archived_at":null,"created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z"}}"""
            }
            respond(
                content = content,
                status = if (req.method == HttpMethod.Post) HttpStatusCode.Created else HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = client(engine)

        val catalogue = api.paperCategories("es")
        assertEquals("DNI", catalogue.categories.single().label)
        assertEquals("sky", catalogue.categories.single().color)
        assertEquals("id-card", catalogue.categories.single().icon)
        assertEquals("Personal", catalogue.groups.single().label)
        assertEquals("sky", catalogue.groups.single().color)
        assertEquals("user", catalogue.groups.single().icon)
        val holders = api.paperHolders("es")
        assertEquals("Ana", holders.single().displayName)
        assertEquals(2, holders.single().documentCount)
        val created = api.paperHolderCreate("Luis")
        assertEquals("Luis", created.displayName)

        assertTrue(paths[0].contains("/api/v1/papers/categories"))
        assertTrue(paths[0].contains("locale=es"))
        assertTrue(paths[1].contains("/api/v1/papers/holders"))
        assertTrue(paths[2].contains("/api/v1/papers/holders"))
        assertEquals(HttpMethod.Post, engine.requestHistory[2].method)
        val body = (engine.requestHistory[2].body as TextContent).text
        assertTrue(body.contains("\"display_name\":\"Luis\""))
    }

    @Test
    fun `detail parses the event link and null means events are unavailable`() = runTest {
        var path: String? = null
        val engine = MockEngine { req ->
            path = req.url!!.encodedPath
            val content = if (path!!.endsWith("null")) "" else documentJson(
                events = """{"status":"linked","synced_expires_on":"2027-01-15","last_error":null,
                    "dismissed_at":null,"removal_requested_at":null}""",
            )
            respond(
                content = content,
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val detail = client(engine).paper(id)
        assertEquals("/api/v1/papers/$id", path)
        assertEquals("linked", detail.eventLink?.status)
        assertEquals("2027-01-15", detail.eventLink?.syncedExpiresOn)

        val none = client(json(documentJson(events = null))).paper(id)
        assertNull(none.eventLink)
    }

    @Test
    fun `create posts the mandatory holder and category with an idempotency key`() = runTest {
        var bodyText = ""
        var key = ""
        val engine = MockEngine { req ->
            bodyText = (req.body as TextContent).text
            key = req.headers["Idempotency-Key"] ?: ""
            respond(
                content = documentJson(
                    events = """{"status":"offered","synced_expires_on":null,"last_error":null,
                        "dismissed_at":null,"removal_requested_at":null}""",
                ),
                status = HttpStatusCode.Created,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val response = client(engine).paperCreate(
            DocumentCreateBody(
                holderId = holderId,
                categoryKey = "personal.dni",
                subject = "Ana",
                expiresOn = "2027-01-15",
                alertsEnabled = true,
            ),
        )

        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Post, request.method)
        assertEquals("/api/v1/papers", request.url!!.encodedPath)
        assertTrue(key.isNotBlank())
        assertTrue(bodyText.contains("\"holder_id\":\"$holderId\""))
        assertTrue(bodyText.contains("\"category_key\":\"personal.dni\""))
        assertTrue(bodyText.contains("\"subject\":\"Ana\""))
        assertTrue(bodyText.contains("\"expires_on\":\"2027-01-15\""))
        assertTrue(bodyText.contains("\"alerts_enabled\":true"))
        assertFalse(bodyText.contains("issuer"))
        assertEquals("offered", response.eventLink?.status)
    }

    @Test
    fun `update sends an explicit null to clear a date and can switch alerts off`() = runTest {
        var bodyText = ""
        val engine = MockEngine { req ->
            bodyText = (req.body as TextContent).text
            respond(
                content = documentJson(events = """{"status":"offered","synced_expires_on":null,
                    "last_error":null,"dismissed_at":null,"removal_requested_at":null}"""),
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        client(engine).paperUpdate(
            id,
            DocumentUpdateBody(
                categoryKey = "vehicle.inspection",
                subject = JsonPrimitive("ITV"),
                expiresOn = JsonNull,
                alertsEnabled = false,
            ),
        )

        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Patch, request.method)
        assertEquals("/api/v1/papers/$id", request.url!!.encodedPath)
        assertTrue(bodyText.contains("\"category_key\":\"vehicle.inspection\""))
        assertTrue(bodyText.contains("\"subject\":\"ITV\""))
        assertTrue(bodyText.contains("\"expires_on\":null"))
        assertTrue(bodyText.contains("\"alerts_enabled\":false"))
        assertFalse(bodyText.contains("number"))
        assertFalse(bodyText.contains("issued_on"))
    }

    @Test
    fun `renewal sends the action and only sends expires_on for finish`() = runTest {
        val bodies = mutableListOf<String>()
        val engine = MockEngine { req ->
            bodies += (req.body as TextContent).text
            respond(
                content = """{"cycle":{"id":"c1","document_id":"$id","expires_before":"2027-01-15",
                    "expires_after":"2029-01-15","started_on":"2026-12-21","finished_on":"2026-12-21",
                    "actor_id":"$holderId","created_at":"2026-12-21T00:00:00Z"},
                    "document":{"id":"$id","state":"renewed","expires_on":"2029-01-15",
                    "renewed_at":"2026-12-21T00:00:00Z","archived_at":null}}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = client(engine)

        val start = api.paperRenewal(id, "start")
        val finish = api.paperRenewal(id, "finish", "2029-01-15")

        assertEquals(HttpMethod.Post, engine.requestHistory.first().method)
        assertEquals("/api/v1/papers/$id/renewal", engine.requestHistory.first().url!!.encodedPath)
        assertTrue(bodies[0].contains("\"action\":\"start\""))
        assertFalse(bodies[0].contains("expires_on"))
        assertTrue(bodies[1].contains("\"action\":\"finish\""))
        assertTrue(bodies[1].contains("\"expires_on\":\"2029-01-15\""))
        assertEquals("renewed", finish.document.state)
        assertEquals("2029-01-15", start.cycle.expiresAfter)
    }

    @Test
    fun `archive, alerts and delete use their own routes`() = runTest {
        val seen = mutableListOf<Pair<HttpMethod, String>>()
        val bodies = mutableListOf<String>()
        val engine = MockEngine { req ->
            seen += req.method to req.url!!.encodedPath
            (req.body as? TextContent)?.let { bodies += it.text }
            when {
                req.method == HttpMethod.Delete &&
                    req.url!!.encodedPath.endsWith("/$id") -> respond("", HttpStatusCode.NoContent)
                req.url!!.encodedPath.endsWith("/archive") -> respond(
                    """{"document":{"id":"$id","archived":true,"archived_at":"2026-12-21T00:00:00Z",
                        "expires_on":null,"renewed_at":null,"state":"pending"}}""",
                    HttpStatusCode.OK,
                    headersOf(HttpHeaders.ContentType, "application/json"),
                )
                else -> respond(
                    documentJson(),
                    HttpStatusCode.OK,
                    headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
        }
        val api = client(engine)

        val archived = api.paperArchive(id, true)
        val enabled = api.paperEnableAlerts(id)
        val disabled = api.paperDisableAlerts(id)
        api.paperDelete(id)

        assertTrue(archived.document.archived)
        assertNotNull(enabled.document)
        assertNotNull(disabled.document)
        assertEquals(
            listOf(
                HttpMethod.Post to "/api/v1/papers/$id/archive",
                HttpMethod.Post to "/api/v1/papers/$id/event",
                HttpMethod.Delete to "/api/v1/papers/$id/event",
                HttpMethod.Delete to "/api/v1/papers/$id",
            ),
            seen,
        )
        assertTrue(bodies[0].contains("\"archived\":true"))
        assertTrue(bodies[1].contains("{}"))
    }

    @Test
    fun `event link failures surface their domain code`() = runTest {
        val engine = MockEngine {
            respond(
                content = """{"error":{"code":"event_link_sync_failed","message":"failed"}}""",
                status = HttpStatusCode.Conflict,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val error = runCatching { client(engine).paperDisableAlerts(id) }.exceptionOrNull()
        assertTrue(error is ApiException)
        assertEquals("event_link_sync_failed", (error as ApiException).code)
        assertEquals(409, (error as ApiException).status)
    }

    @Test
    fun `the papers client defines no attachment or file route`() {
        val source = listOf(
            "src/main/java/com/rferic/zero27apps/data/ApiClient.kt",
            "app/src/main/java/com/rferic/zero27apps/data/ApiClient.kt",
            "apps/android/app/src/main/java/com/rferic/zero27apps/data/ApiClient.kt",
        ).map { File(it) }.firstOrNull { it.isFile }?.readText() ?: error("ApiClient not found")
        assertFalse(Regex("/papers/[^\"\\n]*/file").containsMatchIn(source))
        // Finances legitimately uploads statement files over multipart; Papers
        // stays metadata-only, so only its own client section must avoid it.
        val papersStart = source.indexOf("// --- Papers module")
        assertTrue(papersStart >= 0)
        val papersSource = source.substring(papersStart)
        assertFalse(Regex("/papers/[^\"\\n]*/file").containsMatchIn(papersSource))
        assertFalse(papersSource.contains("multipart", ignoreCase = true))
        val dtos = listOf(
            "src/main/java/com/rferic/zero27apps/data/DocumentDtos.kt",
            "app/src/main/java/com/rferic/zero27apps/data/DocumentDtos.kt",
            "apps/android/app/src/main/java/com/rferic/zero27apps/data/DocumentDtos.kt",
        ).map { File(it) }.firstOrNull { it.isFile }?.readText() ?: error("DocumentDtos not found")
        assertFalse(Regex("@SerialName\\(\"[^\"]*(file|attachment)").containsMatchIn(dtos))
        assertFalse(Regex("\\bval\\s+(attachments?|files?)\\s*:").containsMatchIn(dtos))
    }
}
