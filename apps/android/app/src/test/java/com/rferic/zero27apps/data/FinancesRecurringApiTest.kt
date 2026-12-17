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
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FinancesRecurringApiTest {
    private val account = "11111111-1111-4111-8111-111111111111"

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

    @Test
    fun `loads recurring series for an account and optional muted ones`() = runTest {
        val engine = jsonOk(
            """
            {"account_id":"$account","currency":"EUR","monthly_total_minor":2299,
             "annual_total_minor":27588,"series":[
              {"series_key":"netflix","label":"NETFLIX.COM","category_key":"leisure.subscriptions",
               "group_key":"leisure","source":"detected","status":"detected","confirmed":false,
               "muted":false,"frequency":"monthly","typical_interval_days":30,
               "occurrence_count":3,"first_seen_on":"2026-09-15","last_seen_on":"2026-11-15",
               "next_estimated_on":"2026-12-15","last_amount_minor":1299,
               "average_amount_minor":1299,"monthly_cost_minor":1299,
               "annual_cost_minor":15588,"price_changed":false,"price_trend":"stable"}
            ]}
            """,
        )
        val response = client(engine).financesRecurring(account, includeMuted = true)
        assertEquals("EUR", response.currency)
        assertEquals(2299L, response.monthlyTotalMinor)
        assertEquals(27588L, response.annualTotalMinor)
        assertEquals("netflix", response.series.single().seriesKey)
        assertEquals("monthly", response.series.single().frequency)
        assertEquals(1299L, response.series.single().monthlyCostMinor)
        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Get, request.method)
        assertEquals("/api/v1/finances/recurring", request.url.encodedPath)
        assertEquals(account, request.url.parameters["account_id"])
        assertEquals("true", request.url.parameters["include_muted"])
    }

    @Test
    fun `omits include_muted by default`() = runTest {
        val engine = jsonOk(
            """{"account_id":"$account","currency":"EUR","monthly_total_minor":0,
                "annual_total_minor":0,"series":[]}""",
        )
        client(engine).financesRecurring(account)
        val request = engine.requestHistory.single()
        assertEquals(account, request.url.parameters["account_id"])
        assertNull(request.url.parameters["include_muted"])
    }

    @Test
    fun `confirms or mutes a series with a PUT and status body`() = runTest {
        val engine = jsonOk(
            """
            {"override":{"account_id":"$account","series_key":"seguro coche","status":"confirmed",
             "updated_by":null,"created_at":"2026-12-17T10:00:00Z","updated_at":"2026-12-17T10:00:00Z"}}
            """,
        )
        val override = client(engine).financesSetRecurringStatus(account, "seguro coche", "confirmed")
        assertEquals("seguro coche", override.seriesKey)
        assertEquals("confirmed", override.status)
        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Put, request.method)
        assertEquals("/api/v1/finances/recurring/seguro%20coche", request.url.encodedPath)
        assertEquals(account, request.url.parameters["account_id"])
        val body = Json.parseToJsonElement(
            (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
        ).jsonObject
        assertEquals("confirmed", body["status"]?.jsonPrimitive?.content)
    }

    @Test
    fun `restores a series with a DELETE and treats 204 as success`() = runTest {
        val engine = MockEngine {
            respond(
                content = "",
                status = HttpStatusCode.NoContent,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        client(engine).financesClearRecurringStatus(account, "netflix")
        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Delete, request.method)
        assertEquals("/api/v1/finances/recurring/netflix", request.url.encodedPath)
        assertEquals(account, request.url.parameters["account_id"])
    }
}
