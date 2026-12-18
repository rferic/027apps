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

class FinancesBudgetsApiTest {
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
    fun `loads budgets for an account and optional month`() = runTest {
        val engine = jsonOk(
            """
            {"account_id":"$account","currency":"EUR","month":"2026-12","budgets":[
              {"group_key":"food","month":"2026-12","amount_minor":50000,"spent_minor":42500,
               "remaining_minor":7500,"percent":85,"status":"warning"}
            ]}
            """,
        )
        val response = client(engine).financesBudgets(account, "2026-12")
        assertEquals("EUR", response.currency)
        assertEquals("2026-12", response.month)
        assertEquals("food", response.budgets.single().groupKey)
        assertEquals(85, response.budgets.single().percent)
        assertEquals("warning", response.budgets.single().status)
        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Get, request.method)
        assertEquals("/api/v1/finances/budgets", request.url.encodedPath)
        assertEquals(account, request.url.parameters["account_id"])
        assertEquals("2026-12", request.url.parameters["month"])
    }

    @Test
    fun `omits the month when not requested`() = runTest {
        val engine = jsonOk("""{"account_id":"$account","currency":"EUR","month":"2026-12","budgets":[]}""")
        client(engine).financesBudgets(account)
        val request = engine.requestHistory.single()
        assertEquals(account, request.url.parameters["account_id"])
        assertNull(request.url.parameters["month"])
    }

    @Test
    fun `upserts a budget with a PUT and amount_minor body`() = runTest {
        val engine = jsonOk(
            """
            {"budget":{"account_id":"$account","group_key":"food","amount_minor":50000,
             "created_by":null,"updated_by":null,"created_at":"2026-12-15T10:00:00Z",
             "updated_at":"2026-12-15T10:00:00Z"}}
            """,
        )
        val budget = client(engine).financesUpsertBudget(account, "food", 50000)
        assertEquals("food", budget.groupKey)
        assertEquals(50000L, budget.amountMinor)
        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Put, request.method)
        assertEquals("/api/v1/finances/budgets/food", request.url.encodedPath)
        assertEquals(account, request.url.parameters["account_id"])
        val body = Json.parseToJsonElement(
            (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
        ).jsonObject
        assertEquals("50000", body["amount_minor"]?.jsonPrimitive?.content)
    }

    @Test
    fun `deletes a budget with a DELETE and treats 204 as success`() = runTest {
        val engine = MockEngine { request ->
            respond(
                content = "",
                status = HttpStatusCode.NoContent,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        client(engine).financesDeleteBudget(account, "food")
        val request = engine.requestHistory.single()
        assertEquals(HttpMethod.Delete, request.method)
        assertEquals("/api/v1/finances/budgets/food", request.url.encodedPath)
        assertEquals(account, request.url.parameters["account_id"])
    }

    @Test
    fun `confirm response parses budget_alerts`() = runTest {
        val engine = jsonOk(
            """
            {"import_id":"i1","created":2,"skipped":[],"budget_alerts":[
              {"group_key":"food","month":"2026-12","amount_minor":50000,"spent_minor":42500,
               "percent":85,"status":"warning"},
              {"group_key":"leisure","month":"2026-12","amount_minor":20000,"spent_minor":22000,
               "percent":110,"status":"exceeded"}
            ]}
            """,
        )
        val response = client(engine).financesConfirm(
            FinancesConfirmBody(reviewToken = "token", rows = emptyList()),
            "key",
        )
        assertEquals(2, response.budgetAlerts.size)
        assertEquals("leisure", response.budgetAlerts.last().groupKey)
        assertEquals(110, response.budgetAlerts.last().percent)
        assertEquals("exceeded", response.budgetAlerts.last().status)
    }
}
