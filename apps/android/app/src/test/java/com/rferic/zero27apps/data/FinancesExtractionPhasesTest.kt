package com.rferic.zero27apps.data

import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.screens.FinancesExtractionState
import com.rferic.zero27apps.ui.screens.FinancesPickedFile
import com.rferic.zero27apps.ui.screens.financesExtractionTitle
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.OutgoingContent
import io.ktor.http.headersOf
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Stateless extraction phases: DTO shapes, orchestration, retries, fallback and progress. */
class FinancesExtractionPhasesTest {
    private val account = "11111111-1111-4111-8111-111111111111"
    private val bank = "22222222-2222-4222-8222-222222222222"
    private val reviewJson =
        """{"format":"csv","account_id":"$account","bank_account_id":"$bank",
           "period_start":"2026-11-01","period_end":"2026-11-30","currency":"EUR",
           "rows":[],"row_count":0,"warnings":[],"review_token":"token",
           "token_expires_at":"2026-12-15T12:00:00Z"}"""
    private val fallbackReviewJson =
        """{"format":"csv","account_id":"$account","bank_account_id":"$bank",
           "period_start":"2026-11-01","period_end":"2026-11-30","currency":"EUR",
           "rows":[],"row_count":0,"warnings":["deterministic_fallback"],"review_token":"token",
           "token_expires_at":"2026-12-15T12:00:00Z"}"""

    private fun client(engine: MockEngine, customBase: String = "https://example.test") = ApiClient(
        baseUrl = customBase,
        engine = engine,
        token = { "token" },
        refresh = { RefreshResult.Rejected },
    )

    private fun MockRequestHandleScope.json(body: String, status: HttpStatusCode = HttpStatusCode.OK) = respond(
        content = body,
        status = status,
        headers = headersOf(HttpHeaders.ContentType, "application/json"),
    )

    private fun bodyJson(request: io.ktor.client.request.HttpRequestData): String =
        (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString()

    private fun planJson(chunkCount: Int = 2): String = """
        {"mode":"chunked","extraction_id":"e1","plan_token":"plan-token",
         "expires_at":"2026-11-08T10:30:00Z","chunk_count":$chunkCount,
         "chunks":[${(0 until chunkCount).joinToString(",") { """{"index":$it,"text":"chunk-$it"}""" }}]}
    """.trimIndent()

    private fun picked(name: String = "extracto.csv", bytes: ByteArray = "Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00".toByteArray()) =
        FinancesPickedFile(name, "text/csv", bytes)

    @Test
    fun `plan, part, complete and deterministic fallback use the documented API shapes`() = runBlocking {
        val engine = MockEngine { request ->
            when (request.url.encodedPath) {
                "/api/v1/finances/extractions" -> {
                    assertEquals(HttpMethod.Post, request.method)
                    assertTrue(request.body.contentType?.toString().orEmpty().startsWith("multipart/form-data"))
                    json(planJson(1))
                }
                "/api/v1/finances/extractions/part" -> {
                    val body = Json.parseToJsonElement(bodyJson(request)).jsonObject
                    assertEquals("plan-token", body["plan_token"]?.jsonPrimitive?.content)
                    assertEquals("0", body["index"]?.jsonPrimitive?.content)
                    assertEquals("chunk-0", body["text"]?.jsonPrimitive?.content)
                    json(
                        """{"index":0,"outcome":{"answers":[{"connectorId":"c","model":"m",
                             "part":{"rows":[],"nullable":null}}],"other":null},
                             "part_token":"part-token","expires_at":"2026-11-08T10:30:00Z"}""",
                    )
                }
                "/api/v1/finances/extractions/complete" -> {
                    val body = Json.parseToJsonElement(bodyJson(request)).jsonObject
                    assertEquals("plan-token", body["plan_token"]?.jsonPrimitive?.content)
                    val part = body["parts"]!!.jsonArray.single().jsonObject
                    assertEquals("0", part["index"]?.jsonPrimitive?.content)
                    assertEquals("part-token", part["part_token"]?.jsonPrimitive?.content)
                    val outcome = part["outcome"]!!.jsonObject
                    assertEquals("null", outcome["other"].toString())
                    assertTrue(part["outcome"].toString().contains("\"nullable\":null"))
                    json(reviewJson)
                }
                "/api/v1/finances/extract" -> {
                    assertEquals("1", request.url.parameters["deterministic"])
                    json(fallbackReviewJson)
                }
                else -> error("unexpected path ${request.url.encodedPath}")
            }
        }
        val api = client(engine)
        val plan = api.financesExtractionPlan(account, bank, "extracto.csv", "text/csv", byteArrayOf(1))
        assertEquals("chunked", plan.mode)
        assertEquals(1, plan.chunkCount)
        assertEquals("chunk-0", plan.chunks.single().text)

        val part = api.financesExtractionPart("plan-token", 0, "chunk-0")
        assertEquals("part-token", part.partToken)
        assertTrue(part.outcome.toString().contains("\"other\":null"))

        val complete = api.financesExtractionComplete(
            "plan-token",
            listOf(FinancesExtractionPartResultDto(0, part.outcome, part.partToken)),
        )
        assertEquals("token", complete.reviewToken)

        val fallback = api.financesExtract(account, bank, "extracto.csv", "text/csv", byteArrayOf(1), deterministic = true)
        assertEquals(listOf("deterministic_fallback"), fallback.warnings)
    }

    @Test
    fun `plan baseline is kept as raw JSON and echoed to complete`() = runBlocking {
        val baselineJson =
            """{"rows":[{"source_row":2,"occurred_on":"2026-09-01","concept":"A","amount_minor":-100,"balance_after_minor":0,"currency":"EUR"}],"metadata":{"opening_balance_minor":null,"closing_balance_minor":null,"total_in_minor":null,"total_out_minor":null,"period_start":null,"period_end":null}}"""
        var completeBaseline: JsonElement? = null
        val engine = MockEngine { request ->
            when (request.url.encodedPath) {
                "/api/v1/finances/extractions" -> json(
                    """{"mode":"chunked","extraction_id":"e1","plan_token":"plan-token",
                       "expires_at":"2026-11-08T10:30:00Z","chunk_count":1,
                       "chunks":[{"index":0,"text":"chunk-0"}],"baseline":$baselineJson}""",
                )
                "/api/v1/finances/extractions/complete" -> {
                    val body = Json.parseToJsonElement(bodyJson(request)).jsonObject
                    completeBaseline = body["baseline"]
                    json(reviewJson)
                }
                else -> error("unexpected path ${request.url.encodedPath}")
            }
        }
        val api = client(engine)
        val plan = api.financesExtractionPlan(account, bank, "extracto.csv", "text/csv", byteArrayOf(1))
        assertEquals(Json.parseToJsonElement(baselineJson), plan.baseline)
        api.financesExtractionComplete(
            "plan-token",
            listOf(FinancesExtractionPartResultDto(0, Json.parseToJsonElement("""{"answers":[]}"""), "part")),
            plan.baseline,
        )
        assertEquals(Json.parseToJsonElement(baselineJson), completeBaseline)
    }

    @Test
    fun `orchestration runs plan, bounded parts with one retry, and complete in phase order`() = runBlocking {
        val partCalls = AtomicInteger(0)
        val retriedIndex = AtomicInteger(0)
        var completeCalled = false
        val progress = mutableListOf<Pair<Int, Int>>()
        val engine = MockEngine { request ->
            when (request.url.encodedPath) {
                "/api/v1/finances/extractions" -> json(planJson(2))
                "/api/v1/finances/extractions/part" -> {
                    val body = Json.parseToJsonElement(bodyJson(request)).jsonObject
                    val index = body["index"]!!.jsonPrimitive.content.toInt()
                    partCalls.incrementAndGet()
                    if (index == 1 && retriedIndex.getAndIncrement() == 0) {
                        json("""{"error":{"code":"internal","message":"unavailable"}}""", HttpStatusCode.ServiceUnavailable)
                    } else {
                        json(
                            """{"index":$index,"outcome":{"answers":[]},"part_token":"part-$index","expires_at":"2026-11-08T10:30:00Z"}""",
                        )
                    }
                }
                "/api/v1/finances/extractions/complete" -> {
                    completeCalled = true
                    val body = Json.parseToJsonElement(bodyJson(request)).jsonObject
                    val order = body["parts"]!!.jsonArray.map { it.jsonObject["index"]!!.jsonPrimitive.content.toInt() }
                    assertEquals(listOf(0, 1), order)
                    json(reviewJson)
                }
                else -> error("unexpected path ${request.url.encodedPath}")
            }
        }
        val review = extractFinancesStatement(client(engine), account, bank, picked()) { completed, total ->
            progress.add(completed to total)
        }
        assertEquals("token", review.reviewToken)
        assertTrue(completeCalled)
        assertEquals(3, partCalls.get())
        assertEquals(listOf(0 to 2, 1 to 2, 2 to 2), progress)
    }

    @Test
    fun `part concurrency stays bounded to three in flight`() = runBlocking {
        val started = AtomicInteger(0)
        val peak = AtomicInteger(0)
        val active = AtomicInteger(0)
        val gates = ConcurrentHashMap<Int, CompletableDeferred<Unit>>()
        val engine = MockEngine { request ->
            when (request.url.encodedPath) {
                "/api/v1/finances/extractions" -> json(planJson(5))
                "/api/v1/finances/extractions/part" -> {
                    val body = Json.parseToJsonElement(bodyJson(request)).jsonObject
                    val index = body["index"]!!.jsonPrimitive.content.toInt()
                    val now = active.incrementAndGet()
                    peak.updateAndGet { maxOf(it, now) }
                    started.incrementAndGet()
                    gates.getOrPut(index) { CompletableDeferred() }.await()
                    active.decrementAndGet()
                    json(
                        """{"index":$index,"outcome":{"answers":[]},"part_token":"part-$index","expires_at":"2026-11-08T10:30:00Z"}""",
                    )
                }
                "/api/v1/finances/extractions/complete" -> json(reviewJson)
                else -> error("unexpected path ${request.url.encodedPath}")
            }
        }
        val result = async(Dispatchers.Default) {
            extractFinancesStatement(client(engine), account, bank, picked())
        }
        withTimeout(5_000) {
            while (started.get() < 3) kotlinx.coroutines.delay(5)
        }
        assertEquals(3, started.get())
        assertEquals(3, peak.get())
        gates.getValue(0).complete(Unit)
        withTimeout(5_000) {
            while (started.get() < 4) kotlinx.coroutines.delay(5)
        }
        assertEquals(4, started.get())
        assertEquals(3, peak.get())
        for (index in 1 until 5) {
            withTimeout(5_000) {
                while (!gates.containsKey(index)) kotlinx.coroutines.delay(5)
            }
            gates.getValue(index).complete(Unit)
        }
        assertEquals("token", result.await().reviewToken)
        assertTrue(peak.get() <= 3)
    }

    @Test
    fun `permanent part failure falls back to deterministic extract and PDF skips the plan`() = runBlocking {
        val paths = mutableListOf<String>()
        val engine = MockEngine { request ->
            paths.add(request.url.encodedPath + (request.url.encodedQuery.takeIf { it.isNotEmpty() }?.let { "?$it" } ?: ""))
            when (request.url.encodedPath) {
                "/api/v1/finances/extractions" -> json(planJson(1))
                "/api/v1/finances/extractions/part" ->
                    json("""{"error":{"code":"conflict","message":"x","details":{"reason":"ai_unavailable"}}}""", HttpStatusCode.Conflict)
                "/api/v1/finances/extractions/complete" -> error("complete should not run")
                "/api/v1/finances/extract" -> json(fallbackReviewJson)
                else -> error("unexpected path ${request.url.encodedPath}")
            }
        }
        val api = client(engine)
        val review = extractFinancesStatement(api, account, bank, picked())
        assertEquals(listOf("deterministic_fallback"), review.warnings)
        assertEquals(
            listOf(
                "/api/v1/finances/extractions",
                "/api/v1/finances/extractions/part",
                "/api/v1/finances/extractions/part",
                "/api/v1/finances/extract?deterministic=1",
            ),
            paths,
        )

        paths.clear()
        val pdfEngine = MockEngine { request ->
            paths.add(request.url.encodedPath)
            json(reviewJson)
        }
        extractFinancesStatement(client(pdfEngine), account, bank, picked("extracto.pdf", "%PDF-1.4".toByteArray()))
        assertEquals(listOf("/api/v1/finances/extract"), paths)
    }

    @Test
    fun `runner reports batch progress and maps completion failures`() = runBlocking {
        val runner = FinancesExtractionRunner(scope = kotlinx.coroutines.CoroutineScope(Dispatchers.Default), startForegroundService = {})
        val partGate = CompletableDeferred<Unit>()
        val engine = MockEngine { request ->
            when (request.url.encodedPath) {
                "/api/v1/finances/extractions" -> json(planJson(2))
                "/api/v1/finances/extractions/part" -> {
                    partGate.await()
                    val body = Json.parseToJsonElement(bodyJson(request)).jsonObject
                    val index = body["index"]!!.jsonPrimitive.content.toInt()
                    json("""{"index":$index,"outcome":{"answers":[]},"part_token":"p$index","expires_at":"x"}""")
                }
                "/api/v1/finances/extractions/complete" -> json(reviewJson)
                else -> error("unexpected path ${request.url.encodedPath}")
            }
        }
        assertTrue(runner.start(client(engine), account, bank, picked(), AppStrings.es))
        withTimeout(5_000) {
            while (runner.status.value !is FinancesExtractionStatus.Running ||
                (runner.status.value as FinancesExtractionStatus.Running).total != 2
            ) kotlinx.coroutines.delay(5)
        }
        assertEquals(FinancesExtractionStatus.Running(0, 2), runner.status.value)
        partGate.complete(Unit)
        withTimeout(5_000) {
            while (runner.status.value !is FinancesExtractionStatus.Success) kotlinx.coroutines.delay(5)
        }
        assertTrue(runner.status.value is FinancesExtractionStatus.Success)
    }

    @Test
    fun `completion failure is surfaced with the mapped extraction error`() = runBlocking {
        val runner = FinancesExtractionRunner(scope = kotlinx.coroutines.CoroutineScope(Dispatchers.Default), startForegroundService = {})
        val engine = MockEngine { request ->
            when (request.url.encodedPath) {
                "/api/v1/finances/extractions" -> json(planJson(1))
                "/api/v1/finances/extractions/part" ->
                    json("""{"index":0,"outcome":{"answers":[]},"part_token":"p0","expires_at":"x"}""")
                "/api/v1/finances/extractions/complete" ->
                    json(
                        """{"error":{"code":"conflict","message":"State conflict","details":{"reason":"extraction_expired"}}}""",
                        HttpStatusCode.Conflict,
                    )
                else -> error("unexpected path ${request.url.encodedPath}")
            }
        }
        assertTrue(runner.start(client(engine), account, bank, picked(), AppStrings.es))
        withTimeout(5_000) {
            while (runner.status.value !is FinancesExtractionStatus.Failed) kotlinx.coroutines.delay(5)
        }
        val failed = runner.status.value as FinancesExtractionStatus.Failed
        assertEquals("extraction_expired", failed.code)
        assertEquals(AppStrings.es.financesErrorExtractionExpired, failed.message)
    }

    @Test
    fun `cancelling a run leaves it idle and never completes`() = runBlocking {
        val runner = FinancesExtractionRunner(scope = kotlinx.coroutines.CoroutineScope(Dispatchers.Default), startForegroundService = {})
        val partRequested = CompletableDeferred<Unit>()
        val never = CompletableDeferred<Unit>()
        val completeCalled = AtomicInteger(0)
        val engine = MockEngine { request ->
            when (request.url.encodedPath) {
                "/api/v1/finances/extractions" -> json(planJson(1))
                "/api/v1/finances/extractions/part" -> {
                    partRequested.complete(Unit)
                    never.await()
                    json("""{"index":0,"outcome":{"answers":[]},"part_token":"p0","expires_at":"x"}""")
                }
                "/api/v1/finances/extractions/complete" -> {
                    completeCalled.incrementAndGet()
                    json(reviewJson)
                }
                else -> error("unexpected path ${request.url.encodedPath}")
            }
        }
        assertTrue(runner.start(client(engine), account, bank, picked(), AppStrings.es))
        withTimeout(5_000) { partRequested.await() }
        runner.reset()
        assertEquals(FinancesExtractionStatus.Idle, runner.status.value)
        assertNull(runner.consumeResult())
        kotlinx.coroutines.delay(50)
        assertEquals(0, completeCalled.get())
    }

    @Test
    fun `batch title renders while chunks run and falls back to the generic copy`() {
        val es = AppStrings.es
        assertEquals(
            "Interpretando lote 2 de 5",
            financesExtractionTitle(FinancesExtractionState.Extracting(completed = 1, total = 5), es),
        )
        assertEquals(
            es.financesExtracting,
            financesExtractionTitle(FinancesExtractionState.Extracting(), es),
        )
        assertEquals(es.financesExtracting, financesExtractionTitle(FinancesExtractionState.Idle, es))
    }
}
