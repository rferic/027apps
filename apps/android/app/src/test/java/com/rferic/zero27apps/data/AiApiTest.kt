package com.rferic.zero27apps.data

import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.OutgoingContent
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Contract of the AI administration endpoints as the Android client reads and sends them. */
class AiApiTest {
    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
        encodeDefaults = false
    }
    private val connectorId = "11111111-1111-4111-8111-111111111111"

    private fun client(engine: MockEngine) = ApiClient(
        "https://example.test",
        engine,
        { "token" },
        { RefreshResult.Rejected },
    )

    private fun jsonOk(body: String) = MockEngine {
        respond(
            content = body,
            status = HttpStatusCode.OK,
            headers = headersOf(HttpHeaders.ContentType, "application/json"),
        )
    }

    private fun bodyOf(request: io.ktor.client.request.HttpRequestData): JsonObject =
        json.parseToJsonElement(
            (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
        ).jsonObject

    private val connectorJson = """
        {"id":"$connectorId","name":"Casa","provider":"openai","apiKeyLast4":"wxyz",
         "keyStatus":"ok","status":"active","statusChangedAt":null,"lastTestAt":"2026-12-14T10:00:00Z",
         "lastTestOk":true,"lastTestError":null,"monthlyCapMicros":5000000,"billingCurrency":"EUR",
         "zeroRetentionConfirmedAt":"2026-12-01T10:00:00Z","zeroRetentionConfirmedBy":"u1","sortOrder":0,
         "archivedAt":null,"createdBy":"u1","createdAt":"2026-12-01T10:00:00Z",
         "updatedAt":"2026-12-14T10:00:00Z","monthlySpentMicros":1250000,"referenced":true,
         "referencedAsPrimary":false}
    """.trimIndent()

    @Test
    fun `lists masked connectors with their spend and references`() = runTest {
        val engine = jsonOk("""{"connectors":[$connectorJson]}""")
        val connectors = client(engine).adminAiConnectors()
        val connector = connectors.single()
        assertEquals("Casa", connector.name)
        assertEquals("openai", connector.provider)
        assertEquals("wxyz", connector.apiKeyLast4)
        assertEquals("ok", connector.keyStatus)
        assertEquals(5_000_000L, connector.monthlyCapMicros)
        assertEquals(1_250_000L, connector.monthlySpentMicros)
        assertTrue(connector.referenced)
        assertFalse(connector.referencedAsPrimary)
        assertTrue(connector.archivedAt == null)
        // The response never carries a key field; only the masked fragment exists.
        assertFalse(connectorJson.contains("sk-"))
        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Get, request.method)
        assertEquals("/api/v1/settings/ai/connectors", request.url.encodedPath)
    }

    @Test
    fun `creates a connector with the zero retention confirmation`() = runTest {
        val engine = MockEngine {
            respond(
                content = """{"connector":$connectorJson}""",
                status = HttpStatusCode.Created,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val created = client(engine).adminCreateAiConnector(
            AiConnectorCreateBody(
                name = "Casa",
                provider = "openai",
                apiKey = "sk-live-0123456789abcdefwxyz",
                monthlyCapMicros = 5_000_000,
                billingCurrency = "EUR",
                zeroRetentionConfirmed = true,
            ),
        )
        assertEquals("Casa", created.name)
        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Post, request.method)
        assertEquals("/api/v1/settings/ai/connectors", request.url.encodedPath)
        val body = bodyOf(request)
        assertEquals("Casa", body["name"]?.jsonPrimitive?.content)
        assertEquals("openai", body["provider"]?.jsonPrimitive?.content)
        assertEquals("sk-live-0123456789abcdefwxyz", body["api_key"]?.jsonPrimitive?.content)
        assertEquals(5_000_000L, body["monthly_cap_micros"]?.jsonPrimitive?.long)
        assertEquals("EUR", body["billing_currency"]?.jsonPrimitive?.content)
        assertEquals("true", body["zero_retention_confirmed"]?.jsonPrimitive?.content)
    }

    @Test
    fun `updates a connector and an explicit null clears the monthly cap`() = runTest {
        val engine = jsonOk("""{"connector":$connectorJson}""")
        client(engine).adminUpdateAiConnector(
            connectorId,
            AiConnectorUpdateBody(
                name = "Casa",
                monthlyCapMicros = JsonNull,
                billingCurrency = "EUR",
            ),
        )
        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Patch, request.method)
        assertEquals("/api/v1/settings/ai/connectors/$connectorId", request.url.encodedPath)
        val body = bodyOf(request)
        assertEquals("Casa", body["name"]?.jsonPrimitive?.content)
        assertEquals("EUR", body["billing_currency"]?.jsonPrimitive?.content)
        assertTrue("monthly_cap_micros must be present as null", body.containsKey("monthly_cap_micros"))
        assertTrue(body["monthly_cap_micros"] is JsonNull)
        assertFalse(body.containsKey("api_key"))
    }

    @Test
    fun `restoring sends only archived false`() = runTest {
        val engine = jsonOk("""{"connector":$connectorJson}""")
        client(engine).adminUpdateAiConnector(connectorId, AiConnectorUpdateBody(archived = false))
        val body = bodyOf(engine.requestHistory.single())
        assertEquals(setOf("archived"), body.keys)
        assertEquals("false", body["archived"]?.jsonPrimitive?.content)
    }

    @Test
    fun `archives a connector and reads the in-use references`() = runTest {
        val engine = jsonOk(
            """
            {"connector":$connectorJson,"archived":true,"inUse":true,
             "references":{"primary":false,"fallbacks":["$connectorId"]}}
            """,
        )
        val result = client(engine).adminArchiveAiConnector(connectorId)
        assertTrue(result.archived)
        assertTrue(result.inUse)
        assertEquals(listOf(connectorId), result.references.fallbacks)
        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Delete, request.method)
        assertEquals("/api/v1/settings/ai/connectors/$connectorId", request.url.encodedPath)
    }

    @Test
    fun `tests a connector and reads the probe outcome`() = runTest {
        val engine = jsonOk(
            """{"connector":$connectorJson,"test":{"ok":false,"error":"test_failed","latencyMs":412}}""",
        )
        val result = client(engine).adminTestAiConnector(connectorId)
        assertFalse(result.test.ok)
        assertEquals("test_failed", result.test.error)
        assertEquals(412L, result.test.latencyMs)
        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Post, request.method)
        assertEquals("/api/v1/settings/ai/connectors/$connectorId/test", request.url.encodedPath)
    }

    @Test
    fun `loads the model catalogue with provider snake case fields`() = runTest {
        val engine = jsonOk(
            """
            {"provider":"openai","source":"curated","models":[
              {"model":"gpt-5-nano","label":"GPT-5 Nano","input_price_micros_per_mtok":50000,
               "output_price_micros_per_mtok":400000,"max_input_tokens":400000,
               "max_output_tokens":128000,"recommended":true},
              {"model":"gpt-4.1-mini","label":"GPT-4.1 mini"}
            ]}
            """,
        )
        val catalog = client(engine).adminAiConnectorModels(connectorId)
        assertEquals("openai", catalog.provider)
        assertEquals("curated", catalog.source)
        assertTrue(catalog.isCurated())
        val first = catalog.models.first()
        assertEquals("gpt-5-nano", first.model)
        assertEquals(50_000L, first.inputPriceMicrosPerMtok)
        assertEquals(400_000L, first.outputPriceMicrosPerMtok)
        assertEquals(400_000L, first.maxInputTokens)
        assertEquals(128_000L, first.maxOutputTokens)
        assertEquals(true, first.recommended)
        val second = catalog.models.last()
        assertNull(second.inputPriceMicrosPerMtok)
        assertEquals("/api/v1/settings/ai/connectors/$connectorId/models", engine.requestHistory.single().url.encodedPath)
    }

    @Test
    fun `loads the usage report with filters and pagination`() = runTest {
        val engine = jsonOk(
            """
            {"rows":[{"id":"u1","connectorId":"$connectorId","model":"gpt-5-nano",
               "connectorName":"Casa","connectorProvider":"openai","billingCurrency":"EUR",
               "moduleKey":"finances","operation":"extract_statement","inputTokens":1200,
               "outputTokens":300,"estimatedMicros":216000,"costMicros":180000,"outcome":"ok",
               "createdAt":"2026-12-14T10:00:00Z"}],
             "total":51,
             "modules":["finances"],
             "connectors":[{"id":"$connectorId","name":"Casa","provider":"openai"}],
             "monthly":{"since":"2026-12-01T00:00:00Z","byConnector":[
                {"connectorId":"$connectorId","connectorName":"Casa","connectorProvider":"openai",
                 "billingCurrency":"EUR","calls":3,"inputTokens":3600,"outputTokens":900,
                 "estimatedMicros":648000,"costMicros":540000}],
               "byModule":[{"moduleKey":"finances","calls":3,"inputTokens":3600,"outputTokens":900,
                 "estimatedMicros":648000,"costMicros":540000}]},
             "limit":50,"offset":50}
            """,
        )
        val report = client(engine).adminAiUsage(
            AiUsageQuery(
                moduleKey = "finances",
                connectorId = connectorId,
                outcome = "ok",
                limit = 50,
                offset = 50,
            ),
        )
        assertEquals(1, report.rows.size)
        val row = report.rows.single()
        assertEquals("extract_statement", row.operation)
        assertEquals(1200L, row.inputTokens)
        assertEquals(300L, row.outputTokens)
        assertEquals(216_000L, row.estimatedMicros)
        assertEquals("ok", row.outcome)
        assertEquals(51, report.total)
        assertEquals(3L, report.monthly.byConnector.single().calls)
        assertEquals("finances", report.monthly.byModule.single().moduleKey)
        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Get, request.method)
        assertEquals("/api/v1/settings/ai/usage", request.url.encodedPath)
        assertEquals("finances", request.url.parameters["module_key"])
        assertEquals(connectorId, request.url.parameters["connector_id"])
        assertEquals("ok", request.url.parameters["outcome"])
        assertEquals("50", request.url.parameters["offset"])
    }

    @Test
    fun `usage query omits default limit and empty filters`() {
        val query = AiUsageQuery()
        assertEquals("/api/v1/settings/ai/usage", query.path())
        val filtered = AiUsageQuery(moduleKey = "finances", outcome = "cap_blocked", offset = 50)
        assertEquals(
            "/api/v1/settings/ai/usage?module_key=finances&outcome=cap_blocked&offset=50",
            filtered.path(),
        )
    }

    @Test
    fun `error envelopes keep the reason for archive refusals`() = runTest {
        val engine = MockEngine {
            respond(
                content = """
                    {"error":{"code":"conflict","message":"primary without fallback",
                     "details":{"reason":"connector_is_primary_without_fallback"}}}
                """.trimIndent(),
                status = HttpStatusCode.Conflict,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val error = runCatching { client(engine).adminArchiveAiConnector(connectorId) }.exceptionOrNull()
        assertTrue(error is ApiException)
        val api = error as ApiException
        assertEquals("conflict", api.code)
        assertEquals("connector_is_primary_without_fallback", api.reason)
    }
}
