package com.rferic.zero27apps.data

import com.rferic.zero27apps.ui.screens.FinancesPickedFile
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.OutgoingContent
import io.ktor.http.headersOf
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FinancesExtractionResumeTest {
    private class FakeCheckpoint : FinancesExtractionCheckpoint {
        var plan: FinancesExtractionPlanDto? = null
        val partSnapshots = mutableListOf<List<Int>>()
        var resets = 0
        var planSaved = 0
        override fun savePlan(plan: FinancesExtractionPlanDto) {
            this.plan = plan
            planSaved += 1
        }
        override fun saveParts(parts: List<FinancesExtractionPartResultDto>) {
            partSnapshots += parts.map { it.index }
        }
        override fun resetProgress() {
            resets += 1
            plan = null
            partSnapshots.clear()
        }
    }

    private fun plan(expires: String = "2099-01-01T00:00:00.000Z") = FinancesExtractionPlanDto(
        mode = "chunked",
        extractionId = "e1",
        planToken = "plan-token",
        expiresAt = expires,
        chunkCount = 2,
        chunks = listOf(
            FinancesExtractionPlanChunkDto(0, "chunk-0"),
            FinancesExtractionPlanChunkDto(1, "chunk-1"),
        ),
    )

    private fun part(index: Int) = FinancesExtractionPartResultDto(
        index = index,
        outcome = JsonPrimitive("ok-$index"),
        partToken = "part-$index",
    )

    private fun client(engine: MockEngine) = ApiClient(
        baseUrl = "https://example.test",
        engine = engine,
        token = { "token" },
        refresh = { RefreshResult.Rejected },
    )

    private fun csv() = FinancesPickedFile(
        name = "extracto.csv",
        mime = "text/csv",
        bytes = "Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00".toByteArray(),
    )

    @Test
    fun `resume skips the plan and finished chunks and only interprets the missing part`() = runBlocking {
        val partIndexes = mutableListOf<Int>()
        var completeBody = ""
        val engine = MockEngine { request ->
            val body = (request.body as? OutgoingContent.ByteArrayContent)?.bytes()?.decodeToString().orEmpty()
            when (request.url.encodedPath) {
                "/api/v1/finances/extractions" -> error("plan must not be requested again")
                "/api/v1/finances/extractions/part" -> {
                    val index = Regex("\"index\":(\\d+)").find(body)!!.groupValues[1].toInt()
                    partIndexes += index
                    respond(
                        content = """{"index":$index,"outcome":{"answers":[]},"part_token":"new-part-$index","expires_at":"2099-01-01T00:00:00.000Z"}""",
                        status = HttpStatusCode.OK,
                        headers = headersOf(HttpHeaders.ContentType, "application/json"),
                    )
                }
                "/api/v1/finances/extractions/complete" -> {
                    completeBody = body
                    respond(
                        content = """{"format":"csv","account_id":"a1","bank_account_id":"b1","period_start":"2026-11-01","period_end":"2026-11-30","currency":"EUR","rows":[],"row_count":0,"checksum":{"status":"ok","ok":true,"ack_required":false},"checksum_ok":true,"checksum_ack_required":false,"profile_detected":false,"warnings":[],"dropped_rows":0,"review_token":"t","token_expires_at":"2099-01-01T00:00:00.000Z"}""",
                        status = HttpStatusCode.OK,
                        headers = headersOf(HttpHeaders.ContentType, "application/json"),
                    )
                }
                else -> error("unexpected path ${request.url.encodedPath}")
            }
        }
        val checkpoint = FakeCheckpoint()
        val progress = mutableListOf<Pair<Int, Int>>()
        val review = extractFinancesStatement(
            api = client(engine),
            accountId = "a1",
            bankAccountId = "b1",
            file = csv(),
            onProgress = { completed, total -> progress += completed to total },
            resume = FinancesExtractionResume(plan = plan(), parts = listOf(part(0))),
            checkpoint = checkpoint,
        )

        assertEquals("t", review.reviewToken)
        assertEquals(listOf(1), partIndexes)
        assertEquals(0, checkpoint.planSaved)
        assertEquals(listOf(listOf(0, 1)), checkpoint.partSnapshots)
        assertTrue(progress.contains(1 to 2))
        assertTrue(progress.contains(2 to 2))
        assertTrue(completeBody.contains("new-part-1"))
        assertTrue(completeBody.contains("part-0"))
        assertFalse(completeBody.contains("\"index\":0,\"outcome\":null"))
    }

    @Test
    fun `an expired saved plan is reset and a fresh plan is requested`() = runBlocking {
        val calls = mutableListOf<String>()
        val engine = MockEngine { request ->
            calls += request.url.encodedPath
            when (request.url.encodedPath) {
                "/api/v1/finances/extractions" -> respond(
                    content = """{"mode":"chunked","extraction_id":"e2","plan_token":"new-plan","expires_at":"2099-01-01T00:00:00.000Z","chunk_count":1,"chunks":[{"index":0,"text":"chunk-0"}]}""",
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
                "/api/v1/finances/extractions/part" -> respond(
                    content = """{"index":0,"outcome":{"answers":[]},"part_token":"new-part-0","expires_at":"2099-01-01T00:00:00.000Z"}""",
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
                "/api/v1/finances/extractions/complete" -> respond(
                    content = """{"format":"csv","account_id":"a1","bank_account_id":"b1","period_start":"2026-11-01","period_end":"2026-11-30","currency":"EUR","rows":[],"row_count":0,"checksum":{"status":"ok","ok":true,"ack_required":false},"checksum_ok":true,"checksum_ack_required":false,"profile_detected":false,"warnings":[],"dropped_rows":0,"review_token":"new","token_expires_at":"2099-01-01T00:00:00.000Z"}""",
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
                else -> error("unexpected path")
            }
        }
        val checkpoint = FakeCheckpoint()
        val review = extractFinancesStatement(
            api = client(engine),
            accountId = "a1",
            bankAccountId = "b1",
            file = csv(),
            resume = FinancesExtractionResume(plan = plan(expires = "2000-01-01T00:00:00.000Z"), parts = listOf(part(0))),
            checkpoint = checkpoint,
        )

        assertEquals("new", review.reviewToken)
        assertEquals(listOf("/api/v1/finances/extractions", "/api/v1/finances/extractions/part", "/api/v1/finances/extractions/complete"), calls)
        assertEquals(1, checkpoint.resets)
        assertEquals(1, checkpoint.planSaved)
        assertEquals(1, checkpoint.plan?.chunkCount)
    }
}
