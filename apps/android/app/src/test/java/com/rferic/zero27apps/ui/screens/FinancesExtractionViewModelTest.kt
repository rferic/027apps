package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesBankAccountDto
import com.rferic.zero27apps.data.FinancesExtractionRunner
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** The ViewModel delegates extraction to the application-scoped coordinator and mirrors its state. */
@OptIn(ExperimentalCoroutinesApi::class)
class FinancesExtractionViewModelTest {
    private val strings = AppStrings.es
    private lateinit var runner: FinancesExtractionRunner
    private val reviewJson =
        """
        {"format":"pdf","account_id":"a1","bank_account_id":"b1",
         "period_start":"2026-11-01","period_end":"2026-11-30","currency":"EUR",
         "rows":[],"row_count":0,"checksum":{"status":"ok","ok":true,"ack_required":false},
         "checksum_ok":true,"checksum_ack_required":false,"profile_detected":false,
         "warnings":[],"dropped_rows":0,"review_token":"token",
         "token_expires_at":"2026-12-15T12:00:00Z"}
        """.trimIndent()
    private val errorJson =
        """{"error":{"code":"ai_unavailable","message":"AI provider unavailable"}}"""

    @Before
    fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        runner = FinancesExtractionRunner()
    }

    @After
    fun tearDown() {
        runner.reset()
        Dispatchers.resetMain()
    }

    private fun viewModel() = FinancesViewModel(runner)

    private fun pickedFile() =
        FinancesPickedFile("extracto.pdf", "application/pdf", byteArrayOf(1, 2, 3))

    private fun client(engine: MockEngine) = ApiClient(
        baseUrl = "https://example.test",
        engine = engine,
        token = { "token" },
        refresh = { RefreshResult.Rejected },
    )

    private fun MockRequestHandleScope.json(body: String, status: HttpStatusCode = HttpStatusCode.OK) = respond(
        content = body,
        status = status,
        headers = headersOf(HttpHeaders.ContentType, "application/json"),
    )

    private fun waitUntil(timeoutMillis: Long = 5_000, condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + timeoutMillis
        while (!condition() && System.currentTimeMillis() < deadline) Thread.sleep(10)
        assertTrue("condition not met within ${timeoutMillis}ms", condition())
    }

    @Test
    fun `extraction continues after the UI scope is cancelled and opens the review`() {
        val requested = CompletableDeferred<Unit>()
        val gate = CompletableDeferred<Unit>()
        val engine = MockEngine {
            requested.complete(Unit)
            gate.await()
            json(reviewJson)
        }
        val vm = viewModel()
        vm.setPickedFile(pickedFile())

        val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
        uiScope.launch { vm.startExtraction(client(engine), "a1", "b1", strings) }
        runBlocking { withTimeout(5_000) { requested.await() } }
        assertTrue(vm.extracting)
        assertNull(vm.review)

        // The old implementation launched from the composition scope: cancelling
        // that scope must not cancel the ViewModel-owned request.
        uiScope.cancel()
        gate.complete(Unit)

        waitUntil { vm.review != null && !vm.extracting }
        assertEquals("token", vm.review?.reviewToken)
        assertEquals("a1", vm.review?.accountId)
        assertEquals("b1", vm.review?.bankAccountId)
        assertEquals(FinancesExtractionState.Idle, vm.extractionState)
        assertNull(vm.pickedFile)
        assertEquals(1, engine.requestHistory.size)
    }

    @Test
    fun `repeated clicks while extracting send only one request`() {
        val requested = CompletableDeferred<Unit>()
        val gate = CompletableDeferred<Unit>()
        val calls = AtomicInteger(0)
        val engine = MockEngine {
            calls.incrementAndGet()
            requested.complete(Unit)
            gate.await()
            json(reviewJson)
        }
        val api = client(engine)
        val vm = viewModel()
        vm.setPickedFile(pickedFile())

        vm.startExtraction(api, "a1", "b1", strings)
        runBlocking { withTimeout(5_000) { requested.await() } }
        vm.startExtraction(api, "a1", "b1", strings)
        vm.startExtraction(api, "a1", "b1", strings)
        assertEquals(1, calls.get())

        gate.complete(Unit)
        waitUntil { vm.review != null && !vm.extracting }
        assertEquals(1, calls.get())
        assertEquals(1, engine.requestHistory.size)
    }

    @Test
    fun `failure is stored with the picked file kept and a retry delivers the review`() {
        val fail = java.util.concurrent.atomic.AtomicBoolean(true)
        val engine = MockEngine {
            if (fail.get()) {
                json(errorJson, HttpStatusCode.ServiceUnavailable)
            } else {
                json(reviewJson)
            }
        }
        val api = client(engine)
        val vm = viewModel()
        vm.setPickedFile(pickedFile())
        vm.startExtraction(api, "a1", "b1", strings)

        waitUntil { !vm.extracting && vm.extractError != null }
        assertEquals(strings.financesErrorAiUnavailable, vm.extractError)
        assertEquals(FinancesExtractionState.Failed(strings.financesErrorAiUnavailable), vm.extractionState)
        assertNull(vm.review)
        assertNotNull(vm.pickedFile)

        fail.set(false)
        vm.startExtraction(api, "a1", "b1", strings)
        waitUntil { vm.review != null && !vm.extracting }
        assertNull(vm.extractError)
        assertEquals(FinancesExtractionState.Idle, vm.extractionState)
        assertNull(vm.pickedFile)
        assertEquals(2, engine.requestHistory.size)
    }

    @Test
    fun `changing the selected account while extracting does not corrupt the review`() {
        val requested = CompletableDeferred<Unit>()
        val gate = CompletableDeferred<Unit>()
        val engine = MockEngine {
            requested.complete(Unit)
            gate.await()
            json(reviewJson)
        }
        val vm = viewModel()
        vm.accounts = listOf(
            FinancesAccountDto(
                id = "a1",
                name = "Familia",
                bankAccounts = listOf(FinancesBankAccountDto(id = "b1", name = "Nómina")),
            ),
            FinancesAccountDto(
                id = "a2",
                name = "Ahorros",
                bankAccounts = listOf(FinancesBankAccountDto(id = "b2", name = "Cuenta ahorro")),
            ),
        )
        vm.selectedAccountId = "a1"
        vm.setPickedFile(pickedFile())
        vm.startExtraction(client(engine), "a1", "b1", strings)
        runBlocking { withTimeout(5_000) { requested.await() } }

        vm.selectAccount("a2")
        gate.complete(Unit)

        waitUntil { vm.review != null && !vm.extracting }
        assertEquals("a2", vm.selectedAccountId)
        assertEquals("a1", vm.review?.accountId)
        assertEquals("b1", vm.review?.bankAccountId)
        assertNull(vm.extractError)
    }

    @Test
    fun `starting without a picked file sends nothing`() {
        val calls = AtomicInteger(0)
        val engine = MockEngine {
            calls.incrementAndGet()
            json(reviewJson)
        }
        val vm = viewModel()
        vm.startExtraction(client(engine), "a1", "b1", strings)

        assertEquals(0, calls.get())
        assertEquals(FinancesExtractionState.Idle, vm.extractionState)
        assertNull(vm.review)
    }

    @Test
    fun `a new view model picks up a running extraction and the review opens once`() {
        val requested = CompletableDeferred<Unit>()
        val gate = CompletableDeferred<Unit>()
        val engine = MockEngine {
            requested.complete(Unit)
            gate.await()
            json(reviewJson)
        }
        val api = client(engine)
        val first = viewModel()
        first.setPickedFile(pickedFile())
        first.startExtraction(api, "a1", "b1", strings)
        runBlocking { withTimeout(5_000) { requested.await() } }

        val second = viewModel()
        waitUntil { second.extracting }

        gate.complete(Unit)
        waitUntil { first.review != null || second.review != null }
        waitUntil { !first.extracting && !second.extracting }
        assertEquals(1, listOf(first, second).count { it.review != null })
        assertEquals("token", (first.review ?: second.review)?.reviewToken)
        assertEquals(1, engine.requestHistory.size)
    }

    @Test
    fun `chunked extraction mirrors batch progress for the modal title`() {
        val gate = CompletableDeferred<Unit>()
        val engine = MockEngine { request ->
            when (request.url.encodedPath) {
                "/api/v1/finances/extractions" -> json(
                    """
                    {"mode":"chunked","extraction_id":"e1","plan_token":"plan",
                     "expires_at":"2026-11-08T10:30:00Z","chunk_count":2,
                     "chunks":[{"index":0,"text":"chunk-0"},{"index":1,"text":"chunk-1"}]}
                    """.trimIndent(),
                )
                "/api/v1/finances/extractions/part" -> {
                    val body = (request.body as io.ktor.http.content.OutgoingContent.ByteArrayContent)
                        .bytes().decodeToString()
                    if (body.contains("\"index\":1")) gate.await()
                    val index = if (body.contains("\"index\":1")) 1 else 0
                    json("""{"index":$index,"outcome":{"answers":[]},"part_token":"p$index","expires_at":"x"}""")
                }
                "/api/v1/finances/extractions/complete" -> json(reviewJson)
                else -> json("{}")
            }
        }
        val vm = viewModel()
        vm.setPickedFile(
            FinancesPickedFile(
                "extracto.csv",
                "text/csv",
                "Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00".toByteArray(),
            ),
        )
        vm.startExtraction(client(engine), "a1", "b1", strings)
        waitUntil { vm.extractionState == FinancesExtractionState.Extracting(completed = 1, total = 2) }
        assertEquals(
            "Interpretando lote 2 de 2",
            financesExtractionTitle(vm.extractionState, strings),
        )
        gate.complete(Unit)
        waitUntil { vm.review != null && !vm.extracting }
        assertEquals("token", vm.review?.reviewToken)
    }

    @Test
    fun `dismissing the extraction error returns to idle`() {
        val engine = MockEngine { json(errorJson, HttpStatusCode.ServiceUnavailable) }
        val vm = viewModel()
        vm.setPickedFile(pickedFile())
        vm.startExtraction(client(engine), "a1", "b1", strings)
        waitUntil { vm.extractError != null }

        vm.clearExtractionError()
        assertEquals(FinancesExtractionState.Idle, vm.extractionState)
        assertNull(vm.extractError)
    }
}
