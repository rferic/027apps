package com.rferic.zero27apps.ui.screens

import android.app.Application
import android.os.Looper
import androidx.compose.foundation.layout.fillMaxSize
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesBankAccountDto
import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesCatalogueGroupDto
import com.rferic.zero27apps.data.FinancesCatalogueLeafDto
import com.rferic.zero27apps.data.FinancesChecksumCheckDto
import com.rferic.zero27apps.data.FinancesChecksumDto
import com.rferic.zero27apps.data.FinancesConfirmResponse
import com.rferic.zero27apps.data.FinancesImportDto
import com.rferic.zero27apps.data.FinancesReviewDto
import com.rferic.zero27apps.data.FinancesReviewRowDto
import com.rferic.zero27apps.data.FinancesExtractionRunner
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.OutgoingContent
import io.ktor.http.headersOf
import kotlinx.coroutines.CompletableDeferred
import org.junit.After
import org.junit.Before
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The import flow always shows and sends both associations: the shared account
 * and the bank account. Switching the account in the upload card updates the
 * bank list and the module-level selection.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesImportScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    @Before
    fun resetExtractionRunner() {
        // The coordinator is process-scoped; each test starts from Idle.
        FinancesExtractionRunner.shared.reset()
    }

    @After
    fun tearDownExtractionRunner() {
        FinancesExtractionRunner.shared.reset()
    }

    private fun api(): ApiClient {
        val engine = MockEngine { request ->
            val body = when (request.url.encodedPath) {
                "/api/v1/finances/imports" -> """{"imports":[]}"""
                "/api/v1/finances/members" -> """{"members":[]}"""
                else -> "{}"
            }
            respond(
                content = body,
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        return ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
    }

    private fun viewModel(): FinancesViewModel {
        // A fresh coordinator per ViewModel keeps direct ViewModels from
        // leaking a collector into another test.
        val vm = FinancesViewModel(FinancesExtractionRunner())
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
        return vm
    }

    private fun setContent(vm: FinancesViewModel) {
        setContent(vm, api())
    }

    private fun setContent(vm: FinancesViewModel, client: ApiClient) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        FinancesImportContent(
                            api = client,
                            vm = vm,
                            strings = strings,
                            locale = "es",
                            onViewMovements = {},
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun reviewDto() = FinancesReviewDto(
        accountId = "a1",
        bankAccountId = "b1",
        periodStart = "2026-11-01",
        periodEnd = "2026-11-30",
        currency = "EUR",
        reviewToken = "token",
    )

    @Test
    fun choosingAnotherAccountUpdatesTheBankListAndTheSharedSelection() {
        val vm = viewModel()
        setContent(vm)

        compose.onNodeWithText("Familia").assertExists()
        compose.onNodeWithText("Nómina").assertExists()

        compose.onNodeWithText("Familia").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Ahorros").performClick()
        compose.waitForIdle()

        assertEquals("a2", vm.selectedAccountId)
        compose.onNodeWithText("Cuenta ahorro").assertExists()
        compose.onNodeWithText("Nómina").assertDoesNotExist()
    }

    @Test
    fun extractStaysDisabledWithoutAFile() {
        val vm = viewModel()
        setContent(vm)

        compose.onNodeWithText("Familia").assertExists()
        compose.onNodeWithText("Nómina").assertExists()
        compose.onNodeWithText("Analizar extracto").assertIsNotEnabled()
    }

    private fun reviewJson() =
        """
        {"format":"pdf","account_id":"a1","bank_account_id":"b1",
         "period_start":"2026-11-01","period_end":"2026-11-30","currency":"EUR",
         "rows":[],"row_count":0,"checksum":{"status":"ok","ok":true,"ack_required":false},
         "checksum_ok":true,"checksum_ack_required":false,"profile_detected":false,
         "warnings":[],"dropped_rows":0,"review_token":"token",
         "token_expires_at":"2026-12-15T12:00:00Z"}
        """.trimIndent()

    @Test
    fun extractionSurvivesFinancesScreenCompositionRecreationWithViewModelStoreOwner() {
        val requested = CompletableDeferred<Unit>()
        val gate = CompletableDeferred<Unit>()
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            when {
                request.method == HttpMethod.Post && path == "/api/v1/finances/extract" -> {
                    requested.complete(Unit)
                    gate.await()
                    reply(reviewJson())
                }
                path == "/api/v1/finances/accounts" -> reply(
                    """{"accounts":[{"id":"a1","name":"Familia","base_currency":"EUR","role":"owner",
                       "bank_accounts":[{"id":"b1","name":"Nómina"}]}]}""",
                )
                path == "/api/v1/finances/envelopes" -> reply("""{"envelopes":[]}""")
                path == "/api/v1/finances/categories" -> reply("{}")
                path == "/api/v1/finances/imports" -> reply("""{"imports":[]}""")
                path == "/api/v1/finances/accounts/a1/members" -> reply("""{"members":[]}""")
                path == "/api/v1/currencies" ->
                    reply("""{"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true}]}""")
                else -> reply("{}")
            }
        }
        val client = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        var visible by mutableStateOf(true)
        var startAction by mutableStateOf<String?>("import")
        var owner: ViewModelStoreOwner? = null
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        owner = LocalViewModelStoreOwner.current
                        if (visible) {
                            FinancesScreen(
                                api = client,
                                userId = "u1",
                                locale = "es",
                                startAction = startAction,
                                onStartConsumed = {},
                                onBack = {},
                                initialGroupId = "a1",
                            )
                        }
                    }
                }
            }
        }
        compose.waitForIdle()
        val vm = ViewModelProvider(owner!!).get("finances-u1", FinancesViewModel::class.java)
        compose.waitUntil(timeoutMillis = 5_000) { vm.accounts.isNotEmpty() }
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("Analizar extracto").fetchSemanticsNodes().isNotEmpty()
        }
        vm.setPickedFile(FinancesPickedFile("extracto.pdf", "application/pdf", byteArrayOf(1, 2, 3)))
        compose.waitForIdle()
        compose.onNodeWithText("Analizar extracto").performClick()
        compose.waitForIdle()
        assertTrue(vm.extracting)

        // Leaving and recreating the Finances screen (Activity recreation)
        // resolves the same Activity-scoped ViewModel and keeps the request.
        compose.runOnIdle {
            visible = false
            startAction = null
        }
        compose.waitForIdle()
        gate.complete(Unit)
        waitForMain { vm.review != null }

        compose.runOnIdle { visible = true }
        compose.waitForIdle()
        assertTrue(ViewModelProvider(owner!!).get("finances-u1", FinancesViewModel::class.java) === vm)
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("Revisar extracto").fetchSemanticsNodes().isNotEmpty()
        }
        assertEquals("token", vm.review?.reviewToken)
    }

    /**
     * viewModelScope resumes on Dispatchers.Main; Robolectric pauses the main
     * looper, so drain it while waiting for the ViewModel coroutine result.
     */
    private fun waitForMain(timeoutMillis: Long = 5_000, condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + timeoutMillis
        while (!condition() && System.currentTimeMillis() < deadline) {
            Shadows.shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        Shadows.shadowOf(Looper.getMainLooper()).idle()
        compose.waitForIdle()
        assertTrue("condition not met within ${timeoutMillis}ms", condition())
    }

    @Test
    fun extractionKeepsRunningWhenTheCompositionIsDisposedAndShowsTheReview() {
        val requested = CompletableDeferred<Unit>()
        val gate = CompletableDeferred<Unit>()
        val engine = MockEngine { request ->
            when {
                request.method == HttpMethod.Post && request.url.encodedPath == "/api/v1/finances/extract" -> {
                    requested.complete(Unit)
                    gate.await()
                    reply(reviewJson())
                }
                request.url.encodedPath == "/api/v1/finances/imports" -> reply("""{"imports":[]}""")
                request.url.encodedPath == "/api/v1/finances/members" -> reply("""{"members":[]}""")
                else -> reply("{}")
            }
        }
        val client = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        val vm = viewModel()
        vm.setPickedFile(FinancesPickedFile("extracto.pdf", "application/pdf", byteArrayOf(1, 2, 3)))
        var visible by mutableStateOf(true)
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        if (visible) {
                            FinancesImportContent(
                                api = client,
                                vm = vm,
                                strings = strings,
                                locale = "es",
                                onViewMovements = {},
                            )
                        }
                    }
                }
            }
        }
        compose.waitForIdle()
        compose.onNodeWithText("Analizar extracto").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-extract-button").assertIsNotEnabled()
        compose.onNodeWithTag("finances-extract-progress").assertExists()
        compose.onNodeWithTag("finances-extract-progress-spinner").assertExists()
        assertTrue(vm.extracting)

        // Dispose the UI composition, as lock/background rotation or Activity
        // recreation does: the in-flight extraction must keep running.
        compose.runOnIdle { visible = false }
        compose.waitForIdle()
        compose.onNodeWithText("Analizando extracto…").assertDoesNotExist()
        assertTrue(vm.extracting)

        compose.runOnIdle { visible = true }
        compose.waitForIdle()
        compose.onNodeWithTag("finances-extract-button").assertIsNotEnabled()
        compose.onNodeWithTag("finances-extract-progress").assertExists()

        gate.complete(Unit)
        waitForMain { vm.review != null }
        compose.onNodeWithText("Revisar extracto").assertExists()
        assertNull(vm.pickedFile)
        assertEquals(
            1,
            engine.requestHistory.count { it.url.encodedPath == "/api/v1/finances/extract" },
        )
    }

    @Test
    fun extractionShowsTheAiProgressHintWhileExtractingAndHidesItOtherwise() {
        val requested = CompletableDeferred<Unit>()
        val gate = CompletableDeferred<Unit>()
        val engine = MockEngine { request ->
            when {
                request.method == HttpMethod.Post && request.url.encodedPath == "/api/v1/finances/extract" -> {
                    requested.complete(Unit)
                    gate.await()
                    reply(reviewJson())
                }
                request.url.encodedPath == "/api/v1/finances/imports" -> reply("""{"imports":[]}""")
                request.url.encodedPath == "/api/v1/finances/members" -> reply("""{"members":[]}""")
                else -> reply("{}")
            }
        }
        val client = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        val vm = viewModel()
        vm.setPickedFile(FinancesPickedFile("extracto.pdf", "application/pdf", byteArrayOf(1, 2, 3)))
        setContent(vm, client)
        compose.onNodeWithText(strings.financesExtractingHint).assertDoesNotExist()

        compose.onNodeWithText("Analizar extracto").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-extract-button").assertIsNotEnabled()
        compose.onNodeWithTag("finances-extract-progress").assertExists()
        compose.onNodeWithText(strings.financesExtractingHint).assertExists()
        assertTrue(vm.extracting)

        gate.complete(Unit)
        waitForMain { vm.review != null }
        compose.onNodeWithText("Revisar extracto").assertExists()
        compose.onNodeWithTag("finances-extract-progress").assertDoesNotExist()
        compose.onNodeWithText(strings.financesExtractingHint).assertDoesNotExist()
    }

    @Test
    fun extractionProgressModalShowsTheCurrentBatchOfChunks() {
        val gate = CompletableDeferred<Unit>()
        val partStarted = CompletableDeferred<Unit>()
        val engine = MockEngine { request ->
            when (request.url.encodedPath) {
                "/api/v1/finances/extractions" -> reply(
                    """
                    {"mode":"chunked","extraction_id":"e1","plan_token":"plan",
                     "expires_at":"2026-11-08T10:30:00Z","chunk_count":3,
                     "chunks":[{"index":0,"text":"chunk-0"},{"index":1,"text":"chunk-1"},{"index":2,"text":"chunk-2"}]}
                    """.trimIndent(),
                )
                "/api/v1/finances/extractions/part" -> {
                    val body = (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString()
                    val index = if (body.contains("\"index\":1")) 1 else if (body.contains("\"index\":2")) 2 else 0
                    if (index == 1) partStarted.complete(Unit)
                    if (index != 0) gate.await()
                    reply("""{"index":$index,"outcome":{"answers":[]},"part_token":"p$index","expires_at":"x"}""")
                }
                "/api/v1/finances/extractions/complete" -> reply(reviewJson())
                "/api/v1/finances/imports" -> reply("""{"imports":[]}""")
                "/api/v1/finances/members" -> reply("""{"members":[]}""")
                else -> reply("{}")
            }
        }
        val client = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        val vm = viewModel()
        vm.setPickedFile(
            FinancesPickedFile(
                "extracto.csv",
                "text/csv",
                "Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00".toByteArray(),
            ),
        )
        setContent(vm, client)
        compose.onNodeWithText("Analizar extracto").performClick()
        waitForMain { vm.extractionState == FinancesExtractionState.Extracting(1, 3) }
        compose.onNodeWithText("Interpretando lote 2 de 3").assertExists()
        compose.onNodeWithTag("finances-extract-progress").assertExists()
        gate.complete(Unit)
        waitForMain { vm.review != null }
        compose.onNodeWithText("Interpretando lote 2 de 3").assertDoesNotExist()
    }

    @Test
    fun extractionErrorSurvivesCompositionRecreationAndCanBeDismissed() {
        val engine = MockEngine { request ->
            when {
                request.url.encodedPath == "/api/v1/finances/extract" -> reply(
                    """{"error":{"code":"ai_unavailable","message":"AI provider unavailable"}}""",
                    HttpStatusCode.ServiceUnavailable,
                )
                request.url.encodedPath == "/api/v1/finances/imports" -> reply("""{"imports":[]}""")
                request.url.encodedPath == "/api/v1/finances/members" -> reply("""{"members":[]}""")
                else -> reply("{}")
            }
        }
        val client = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        val vm = viewModel()
        vm.setPickedFile(FinancesPickedFile("extracto.pdf", "application/pdf", byteArrayOf(1, 2, 3)))
        var visible by mutableStateOf(true)
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        if (visible) {
                            FinancesImportContent(
                                api = client,
                                vm = vm,
                                strings = strings,
                                locale = "es",
                                onViewMovements = {},
                            )
                        }
                    }
                }
            }
        }
        compose.waitForIdle()
        compose.onNodeWithText("Analizar extracto").performClick()

        waitForMain { vm.extractError != null }
        compose.onNodeWithText(strings.financesErrorAiUnavailable).assertExists()
        compose.onNodeWithTag("finances-extract-progress").assertDoesNotExist()
        compose.onNodeWithText("Analizar extracto").assertIsEnabled()
        assertNotNull(vm.pickedFile)

        compose.runOnIdle { visible = false }
        compose.waitForIdle()
        compose.runOnIdle { visible = true }
        compose.waitForIdle()

        compose.onNodeWithText(strings.financesErrorAiUnavailable).assertExists()
        compose.onNodeWithText("Analizar extracto").assertIsEnabled()
        compose.onNodeWithText(strings.close).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesErrorAiUnavailable).assertDoesNotExist()
    }

    @Test
    fun reviewShowsTheChosenAccountAndBankAccount() {
        val vm = viewModel()
        vm.openReview(reviewDto(), "key-1")
        setContent(vm)

        val period = strings.financesPeriod
            .replace("{from}", formatDay("2026-11-01", "es"))
            .replace("{to}", formatDay("2026-11-30", "es"))
        compose.onNodeWithText("Revisar extracto").assertExists()
        compose.onNodeWithTag("finances-review-meta").assertExists()
        compose.onNodeWithText("Familia · Nómina · $period").assertExists()
        compose.onNodeWithText("Destino de la importación").assertDoesNotExist()
        compose.onNodeWithTag("finances-discard-review").assertExists()
    }

    @Test
    fun reviewChecksumOkShrinksToACompactLineThatExpandsTheDetailTable() {
        val vm = viewModel()
        vm.openReview(
            okChecksumReview(listOf(rowDto("r1", "COMPRA MERCADONA"))),
            "key-1",
        )
        setContent(vm)

        compose.onNodeWithTag("finances-checksum-ok").assertExists()
        compose.onNodeWithTag("finances-checksum-details").assertDoesNotExist()
        compose.onNodeWithText(
            "${strings.financesChecksumTitle}: ${strings.financesChecksumOkMessage}",
        ).assertExists()
        compose.onNodeWithTag("finances-checksum-ok-toggle").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-checksum-details").assertExists()
    }

    @Test
    fun reviewChecksumMismatchKeepsTheFullAcknowledgementCard() {
        val vm = viewModel()
        vm.openReview(
            reviewDto().copy(
                rows = listOf(rowDto("r1", "COMPRA MERCADONA")),
                checksum = FinancesChecksumDto(
                    status = "mismatch",
                    ok = false,
                    ackRequired = true,
                    checks = listOf(
                        FinancesChecksumCheckDto(
                            key = "balance",
                            declared = 100000,
                            calculated = 120000,
                            difference = 20000,
                            ok = false,
                        ),
                    ),
                ),
                checksumOk = false,
                checksumAckRequired = true,
                rowCount = 1,
            ),
            "key-1",
        )
        setContent(vm)

        compose.onNodeWithTag("finances-checksum-full").assertExists()
        compose.onNodeWithTag("finances-checksum-ok").assertDoesNotExist()
        compose.onNodeWithText(strings.financesAckMismatch).assertExists()
        compose.onNodeWithText("${strings.financesBalanceChange}").assertExists()
    }

    @Test
    fun step1BlockersSummaryIsCompactAndTheConceptCardStartsOnTheFirstScreen() {
        val vm = viewModel()
        val rows = (0 until 12).flatMap { conceptIndex ->
            (0 until 20).map { rowIndex ->
                rowDto(
                    id = "c$conceptIndex-r$rowIndex",
                    concept = "CONCEPTO $conceptIndex",
                    categoryKey = null,
                )
            }
        }
        vm.openReview(okChecksumReview(rows), "key-1")
        setContent(vm)

        // The old red card and its heading are gone; one compact summary line
        // and the first concept card are visible without scrolling.
        compose.onNodeWithTag("finances-blockers-card").assertDoesNotExist()
        compose.onNodeWithText(strings.financesReviewBlockingTitle).assertDoesNotExist()
        compose.onNodeWithTag("finances-blocking-summary").assertExists()
        val rootHeight = compose.onRoot().fetchSemanticsNode().boundsInRoot.height
        val firstCard = compose.onNodeWithTag("finances-concept-card-debit:concepto 0")
        firstCard.assertExists()
        val cardBounds = firstCard.fetchSemanticsNode().boundsInRoot
        assertTrue(
            "first concept card top ${cardBounds.top} must be within the first screen of $rootHeight",
            cardBounds.top < rootHeight * 0.65f,
        )
    }

    @Test
    fun step2SummaryIsCompactAndExpandsAllTheBreakdownDetails() {
        val vm = viewModel()
        vm.openReview(
            okChecksumReview(listOf(rowDto("r1", "COMPRA MERCADONA"))),
            "key-1",
        )
        vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) }
        setContent(vm)

        compose.onNodeWithTag("finances-review-summary").assertExists()
        compose.onNodeWithTag("finances-review-summary-chips").assertExists()
        compose.onNodeWithTag("finances-review-summary-toggle").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("${strings.financesCurrency}: ${vm.review!!.currency}").assertExists()
        compose.onNodeWithText("${strings.financesReviewNewRows}: 1").assertExists()
        val firstCard = compose.onNodeWithTag("finances-concept-card-debit:compra mercadona")
        val rootHeight = compose.onRoot().fetchSemanticsNode().boundsInRoot.height
        assertTrue(
            "first confirm concept card top ${firstCard.fetchSemanticsNode().boundsInRoot.top} must be within the first screen of $rootHeight",
            firstCard.fetchSemanticsNode().boundsInRoot.top < rootHeight * 0.75f,
        )
    }

    @Test
    fun allAlreadyImportedExtractionShowsNoticeOnUploadAndNoReview() {
        val vm = viewModel()
        vm.openReview(
            reviewDto().copy(alreadyImportedCount = 3, alreadyImportedAll = true),
            "key-1",
        )
        setContent(vm)

        assertNull(vm.review)
        compose.onNodeWithText("Este extracto ya fue importado: sus 3 movimientos ya existen.").assertExists()
        compose.onNodeWithText(strings.financesImportTitle.uppercase()).assertExists()
        compose.onNodeWithText("Revisar extracto").assertDoesNotExist()
    }

    @Test
    fun partialAlreadyImportedReviewShowsSkippedNoticeInBothSteps() {
        val vm = viewModel()
        vm.openReview(
            okChecksumReview(listOf(rowDto("r1", "COMPRA MERCADONA")))
                .copy(alreadyImportedCount = 2, alreadyImportedAll = false),
            "key-1",
        )
        setContent(vm)

        compose.onNodeWithText("Se omitieron 2 movimientos que ya estaban importados.").assertExists()
        compose.onNodeWithText(strings.financesReviewContinue).performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Se omitieron 2 movimientos que ya estaban importados.").assertExists()
        compose.onNodeWithText(strings.financesReviewSummaryTitle).assertExists()
    }

    @Test
    fun successShowsTheChosenAccountAndBankAccount() {
        val vm = viewModel()
        vm.openReview(reviewDto(), "key-1")
        vm.reviewConfirmed(FinancesConfirmResponse(importId = "imp-1", created = 2))
        setContent(vm)

        compose.onNodeWithText("Importación completada").assertExists()
        compose.onNodeWithText("Destino de la importación").assertExists()
        compose.onNodeWithText("Grupo: Familia · Cuenta bancaria: Nómina").assertExists()
    }

    @Test
    fun historyRowShowsTheSharedAccountAndTheBankAccount() {
        val vm = viewModel()
        val item = FinancesImportDto(
            id = "imp-1",
            accountId = "a1",
            bankAccountId = "b1",
            periodStart = "2026-10-01",
            periodEnd = "2026-10-31",
            movementsCreated = 38,
            movementsSkipped = 2,
            checksumOk = true,
        )
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        HistoryRow(vm, item)
                    }
                }
            }
        }
        compose.waitForIdle()

        compose.onNodeWithText("Grupo: Familia · Cuenta bancaria: Nómina").assertExists()
        compose.onNodeWithText("38 creados · 2 omitidos").assertExists()
    }

    private fun clickDialogAction(text: String) {
        compose.onNode(
            hasText(text) and hasClickAction() and hasAnyAncestor(isDialog()),
        ).performClick()
        compose.waitForIdle()
    }

    private fun MockRequestHandleScope.reply(
        body: String,
        status: HttpStatusCode = HttpStatusCode.OK,
    ) = respond(
        content = body,
        status = status,
        headers = headersOf(HttpHeaders.ContentType, "application/json"),
    )

    private fun accountsJson(
        accountId: String,
        name: String,
        role: String = "owner",
        banks: List<Pair<String, String>> = emptyList(),
    ): String {
        val bankJson = banks.joinToString(",") { (id, bankName) ->
            """{"id":"$id","name":"$bankName"}"""
        }
        return """{"accounts":[{"id":"$accountId","name":"$name","base_currency":"EUR","role":"$role","bank_accounts":[$bankJson]}]}"""
    }

    @Test
    fun emptyAccountsOffersCreateAccountAndPreselectsIt() {
        val vm = FinancesViewModel()
        val engine = MockEngine { request ->
            when {
                request.method == HttpMethod.Get && request.url.encodedPath == "/api/v1/finances/accounts" ->
                    reply(accountsJson("a9", "Personal"))
                request.method == HttpMethod.Post && request.url.encodedPath == "/api/v1/finances/accounts" ->
                    reply(
                        """{"account":{"id":"a9","name":"Personal","base_currency":"EUR","role":"owner","bank_accounts":[]}}""",
                        HttpStatusCode.Created,
                    )
                else -> reply("""{"imports":[],"members":[],"envelopes":[]}""")
            }
        }
        val client = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        setContent(vm, client)

        compose.onNodeWithText("Aún no hay grupos. Crea uno para empezar a importar extractos.").assertExists()
        compose.onNodeWithText("Crear grupo").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Nuevo grupo").assertExists()
        compose.onAllNodes(hasSetTextAction())[0].performTextInput("Personal")
        compose.waitForIdle()
        clickDialogAction("Crear grupo")
        compose.waitUntil(timeoutMillis = 5_000) { vm.selectedAccountId == "a9" && vm.accounts.any { it.id == "a9" } }

        assertEquals("a9", vm.selectedAccountId)
        assertEquals(listOf("a9"), vm.accounts.map { it.id })
        compose.onNodeWithText("Personal").assertExists()
        compose.onNodeWithText("Añadir cuenta bancaria").assertExists()
    }

    @Test
    fun inlineAddBankAccountRefreshesAndPreselectsTheNewBank() {
        val vm = FinancesViewModel()
        vm.accounts = listOf(FinancesAccountDto(id = "a1", name = "Familia", role = "owner"))
        vm.selectedAccountId = "a1"
        var bankAdded = false
        val engine = MockEngine { request ->
            when {
                request.method == HttpMethod.Get && request.url.encodedPath == "/api/v1/finances/accounts" -> {
                    val body = if (bankAdded) {
                        accountsJson("a1", "Familia", banks = listOf("b1" to "Nómina"))
                    } else {
                        accountsJson("a1", "Familia")
                    }
                    reply(body)
                }
                request.method == HttpMethod.Post &&
                    request.url.encodedPath == "/api/v1/finances/accounts/a1/bank-accounts" -> {
                    bankAdded = true
                    reply(
                        """{"bank_account":{"id":"b1","name":"Nómina","kind":"checking","currency":"EUR"}}""",
                        HttpStatusCode.Created,
                    )
                }
                else -> reply("""{"imports":[],"members":[],"envelopes":[]}""")
            }
        }
        val client = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        setContent(vm, client)

        compose.onNodeWithText("Añadir cuenta bancaria").performClick()
        compose.waitForIdle()
        compose.onNode(hasText("Familia") and hasAnyAncestor(isDialog())).assertExists()

        compose.onAllNodes(hasSetTextAction())[0].performTextInput("Nómina")
        compose.waitForIdle()
        clickDialogAction("Añadir cuenta bancaria")
        compose.waitUntil(timeoutMillis = 5_000) {
            vm.selectedAccount?.bankAccounts?.any { it.id == "b1" } == true
        }

        assertTrue(bankAdded)
        assertEquals(listOf("b1"), vm.selectedAccount?.bankAccounts?.map { it.id })
        compose.onNodeWithText("Nómina").assertExists()
    }

    @Test
    fun viewerSeesNoAddBankAccountAction() {
        val vm = FinancesViewModel()
        vm.accounts = listOf(FinancesAccountDto(id = "a1", name = "Familia", role = "viewer"))
        vm.selectedAccountId = "a1"
        setContent(vm)

        compose.onNodeWithText("Un lector puede ver este grupo, pero no puede importar extractos.").assertExists()
        compose.onNodeWithText("Sin cuentas bancarias").assertExists()
        compose.onNodeWithText("Añadir cuenta bancaria").assertDoesNotExist()
    }

    @Test
    fun createAccountShowsTheApiErrorInTheSheet() {
        val vm = FinancesViewModel()
        val engine = MockEngine { request ->
            when {
                request.method == HttpMethod.Post && request.url.encodedPath == "/api/v1/finances/accounts" ->
                    reply(
                        """{"error":{"code":"validation_failed","message":"The currency is not enabled","details":{"reason":"currency_not_enabled"}}}""",
                        HttpStatusCode.BadRequest,
                    )
                else -> reply("""{"accounts":[],"imports":[],"members":[],"envelopes":[]}""")
            }
        }
        val client = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        setContent(vm, client)

        compose.onNodeWithText("Crear grupo").performClick()
        compose.waitForIdle()
        compose.onAllNodes(hasSetTextAction())[0].performTextInput("Personal")
        compose.waitForIdle()
        clickDialogAction("Crear grupo")
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("Esa moneda no está habilitada en esta instancia.")
                .fetchSemanticsNodes().isNotEmpty()
        }
        assertTrue(vm.accounts.isEmpty())
    }

    @Test
    fun bankSelectorOffersAddingAnotherBankAccount() {
        val vm = viewModel()
        setContent(vm)

        compose.onNodeWithText("Nómina").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("+ Añadir cuenta bancaria").performClick()
        compose.waitForIdle()

        compose.onNode(hasText("Familia") and hasAnyAncestor(isDialog())).assertExists()
        compose.onAllNodes(hasSetTextAction()).fetchSemanticsNodes().let { nodes ->
            assertTrue("bank account form has its fields open", nodes.isNotEmpty())
        }
    }

    @Composable
    private fun HistoryRow(vm: FinancesViewModel, item: FinancesImportDto) {
        val palette = LocalPalette.current
        ImportRow(
            item = item,
            accountName = vm.accounts.firstOrNull { it.id == item.accountId }?.name,
            bankName = vm.accounts
                .firstOrNull { it.id == item.accountId }
                ?.bankAccounts
                ?.firstOrNull { it.id == item.bankAccountId }
                ?.name,
            strings = strings,
            locale = "es",
            muted = palette.mutedForeground,
            palette = palette,
        )
    }

    private fun rowDto(
        id: String,
        concept: String,
        categoryKey: String? = "food.groceries",
    ) = FinancesReviewRowDto(
        rowId = id,
        occurredOn = "2026-11-04",
        amountMinor = -4250,
        concept = concept,
        categoryKey = categoryKey,
        nature = "one_off",
        recurring = "no",
        costType = "variable",
        beneficiary = "household",
        reimbursable = "no",
        confidence = "high",
    )

    private fun okChecksumReview(rows: List<FinancesReviewRowDto>): FinancesReviewDto =
        reviewDto().copy(
            rows = rows,
            checksum = FinancesChecksumDto(status = "ok", ok = true, ackRequired = false),
            checksumOk = true,
            checksumAckRequired = false,
            rowCount = rows.size,
        )

    @Test
    fun fallbackNoticeShowsInEveryReviewStepOnlyWhenTheWarningIsPresent() {
        val vm = viewModel()
        vm.openReview(
            okChecksumReview(
                listOf(
                    FinancesReviewRowDto(
                        rowId = "r1",
                        occurredOn = "2026-11-04",
                        amountMinor = -4250,
                        concept = "BIZUM A MARIA",
                        normalizedConcept = "bizum a maria",
                        categoryKey = null,
                        nature = null,
                        recurring = null,
                        costType = null,
                        beneficiary = null,
                        reimbursable = null,
                        categoryVariable = true,
                        confidence = "medium",
                    ),
                ),
            ).copy(warnings = listOf("deterministic_fallback")),
            "key-1",
        )
        setContent(vm)

        compose.onNodeWithTag("finances-review-fallback-warning").assertExists()
        compose.onNodeWithText(strings.financesReviewFallbackNotice).assertExists()
        compose.onNodeWithText(strings.financesReviewContinue).assertIsEnabled().performClick()
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesReviewStepConfirm3).assertExists()
        compose.onNodeWithTag("finances-review-fallback-warning").assertExists()
        compose.onNodeWithText(strings.financesReviewContinueIndividual).assertIsEnabled().performClick()
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesReviewStepIndividual3).assertExists()
        compose.onNodeWithTag("finances-review-fallback-warning").assertExists()
        compose.onNodeWithText(strings.financesReviewFallbackNotice).assertExists()
    }

    @Test
    fun fallbackNoticeIsHiddenWhenTheWarningIsAbsent() {
        val vm = viewModel()
        vm.openReview(okChecksumReview(listOf(rowDto("r1", "COMPRA MERCADONA"))), "key-1")
        setContent(vm)

        compose.onNodeWithTag("finances-review-fallback-warning").assertDoesNotExist()
        compose.onNodeWithText(strings.financesReviewContinue).performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-review-fallback-warning").assertDoesNotExist()
    }

    @Test
    fun reviewStartsAtStep1AndConfirmSendsTheExpectedStateFromStep2() {
        val vm = viewModel()
        vm.openReview(okChecksumReview(listOf(rowDto("r1", "SIN CATEGORIA", categoryKey = null))), "key-1")
        var confirmCalls = 0
        var confirmBody: String? = null
        val engine = MockEngine { request ->
            when {
                request.method == HttpMethod.Post && request.url.encodedPath == "/api/v1/finances/imports" -> {
                    confirmCalls += 1
                    confirmBody = (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString()
                    reply("""{"import_id":"imp-1","created":1,"skipped":[]}""")
                }
                request.url.encodedPath == "/api/v1/finances/imports" -> reply("""{"imports":[]}""")
                request.url.encodedPath == "/api/v1/finances/members" -> reply("""{"members":[]}""")
                else -> reply("{}")
            }
        }
        val client = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        setContent(vm, client)

        compose.onNodeWithText(strings.financesReviewStepBlockers).assertExists()
        compose.onNodeWithText(strings.financesMissingCategoryHint.replace("{count}", "1")).assertExists()
        compose.onNodeWithText(strings.financesReviewContinue).assertIsNotEnabled()
        compose.onNodeWithText(strings.financesConfirmImport).assertDoesNotExist()

        compose.runOnIdle {
            vm.updateReview {
                it.withCategory("r1", "food.groceries").withUpdatedRow("r1") { row ->
                    row.copy(beneficiary = "children")
                }
            }
        }
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesReviewContinue).assertIsEnabled()
        compose.onNodeWithText(strings.financesReviewContinue).performClick()
        compose.waitForIdle()

        compose.onNodeWithText(strings.financesReviewStepConfirm).assertExists()
        compose.onNodeWithText(strings.financesReviewSummaryTitle).assertExists()
        compose.onNodeWithText(strings.financesReviewMovementsToCreate, substring = true).assertExists()
        compose.onNodeWithText(strings.financesReviewBack).performClick()
        compose.waitForIdle()
        assertEquals(FINANCES_REVIEW_STEP_BLOCKERS, vm.review?.step)
        assertEquals("children", vm.review?.rows?.single()?.beneficiary)
        assertEquals("food.groceries", vm.review?.rows?.single()?.categoryKey)

        compose.onNodeWithText(strings.financesReviewContinue).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesConfirmImport).assertIsEnabled().performClick()
        waitForMain { vm.review?.result != null }

        assertEquals(1, confirmCalls)
        assertNotNull(confirmBody)
        assertTrue(confirmBody!!.contains("\"category_key\":\"food.groceries\""))
        assertTrue(confirmBody!!.contains("\"beneficiary\":\"children\""))
        compose.onNodeWithText(strings.financesImportComplete).assertExists()
    }

    @Test
    fun reviewShowsOnlyBlockingRowsInStep1AndNonBlockingRowsInStep2() {
        val vm = viewModel()
        vm.openReview(
            okChecksumReview(
                listOf(
                    rowDto("r1", "SIN CATEGORIA", categoryKey = null),
                    rowDto("r2", "COMPLETA", categoryKey = "food.groceries"),
                ),
            ),
            "key-1",
        )
        setContent(vm)

        compose.onNodeWithText("${strings.financesReviewBlockingConcepts}: 1").assertExists()
        compose.onNodeWithText("SIN CATEGORIA").assertExists()
        compose.onNodeWithText("COMPLETA").assertDoesNotExist()
        compose.onNodeWithText(strings.financesReviewContinue).assertIsNotEnabled()

        compose.runOnIdle { vm.updateReview { it.withCategory("r1", "food.groceries") } }
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesReviewBlockingConcepts, substring = true).assertDoesNotExist()
        compose.onNodeWithText("SIN CATEGORIA").assertDoesNotExist()
        compose.onNodeWithText(strings.financesReviewNoBlockers).assertExists()
        compose.onNodeWithText(strings.financesReviewContinue).assertIsEnabled().performClick()
        compose.waitForIdle()

        compose.onNodeWithText(strings.financesReviewStepConfirm).assertExists()
        compose.onNodeWithText("${strings.financesReviewConceptsToConfirm}: 2").assertExists()
        compose.onNodeWithText("SIN CATEGORIA").assertExists()
        compose.onNodeWithTag("finances-review-list").performScrollToNode(hasText("COMPLETA"))
        compose.waitForIdle()
        compose.onNodeWithText("COMPLETA").assertExists()
        compose.onNodeWithText(strings.financesConfirmImport).assertIsEnabled()
    }

    @Test
    fun step2ListsNonBlockingRowsAndBlocksConfirmWhenAnEditCreatesABlocker() {
        val vm = viewModel()
        vm.openReview(
            okChecksumReview(listOf(rowDto("r1", "UNO"), rowDto("r2", "DOS"))),
            "key-1",
        )
        setContent(vm)

        compose.onNodeWithText("UNO").assertDoesNotExist()
        compose.onNodeWithText(strings.financesReviewNoBlockers).assertExists()
        compose.onNodeWithText(strings.financesReviewContinue).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesReviewStepConfirm).assertExists()
        compose.onNodeWithText("${strings.financesReviewConceptsToConfirm}: 2").assertExists()
        compose.onNodeWithText("UNO").assertExists()
        compose.onNodeWithTag("finances-review-list").performScrollToNode(hasText("DOS"))
        compose.waitForIdle()
        compose.onNodeWithText("DOS").assertExists()

        compose.runOnIdle {
            vm.updateReview { it.withUpdatedRow("r1") { row -> row.copy(categoryKey = null) } }
        }
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesReviewBlockedNotice).assertExists()
        compose.onNodeWithText("UNO").assertDoesNotExist()
        compose.onNodeWithText("${strings.financesReviewConceptsToConfirm}: 1").assertExists()
        compose.onNodeWithText("DOS").assertExists()
        compose.onNodeWithText(strings.financesConfirmImport).assertIsNotEnabled()

        compose.onNodeWithText(strings.financesReviewBack).performClick()
        compose.waitForIdle()
        assertEquals(FINANCES_REVIEW_STEP_BLOCKERS, vm.review?.step)
        compose.onNodeWithText("${strings.financesReviewBlockingConcepts}: 1").assertExists()
        compose.onNodeWithText("UNO").assertExists()
        compose.onNodeWithText("DOS").assertDoesNotExist()
    }

    @Test
    fun reviewChecksumMismatchBlocksContinueAndTheStepSurvivesRecreation() {
        val vm = viewModel()
        vm.openReview(
            reviewDto().copy(
                rows = listOf(rowDto("r1", "COMPRA MERCADONA")),
                checksum = FinancesChecksumDto(status = "mismatch", ok = false, ackRequired = true),
                checksumOk = false,
                checksumAckRequired = true,
                rowCount = 1,
            ),
            "key-1",
        )
        var visible by mutableStateOf(true)
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        if (visible) {
                            FinancesImportContent(
                                api = api(),
                                vm = vm,
                                strings = strings,
                                locale = "es",
                                onViewMovements = {},
                            )
                        }
                    }
                }
            }
        }
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesAckMismatch).assertExists()
        compose.onNodeWithText(strings.financesReviewContinue).assertIsNotEnabled()

        compose.onNodeWithText(strings.financesAckMismatch).performClick()
        compose.waitForIdle()
        assertTrue(vm.review?.acknowledged == true)
        compose.onNodeWithText(strings.financesReviewContinue).assertIsEnabled().performClick()
        compose.waitForIdle()
        assertEquals(FINANCES_REVIEW_STEP_CONFIRM, vm.review?.step)
        compose.onNodeWithText(strings.financesReviewStepConfirm).assertExists()

        compose.runOnIdle { visible = false }
        compose.waitForIdle()
        compose.runOnIdle { visible = true }
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesReviewStepConfirm).assertExists()
        compose.onNodeWithText(strings.financesReviewSummaryTitle).assertExists()
        compose.onNodeWithText(strings.financesReviewBack).assertExists()
    }

    @Test
    fun reviewGroupsBlockingConceptAndResolvesEveryOccurrenceFromOneCard() {
        val vm = viewModel()
        vm.openReview(
            okChecksumReview(
                listOf(
                    rowDto("r1", "COMPRA MERCADONA", categoryKey = null),
                    rowDto("r2", "COMPRA MERCADONA", categoryKey = null),
                ),
            ),
            "key-1",
        )
        setContent(vm)

        compose.onNodeWithText("${strings.financesReviewBlockingConcepts}: 1").assertExists()
        compose.onAllNodesWithText("COMPRA MERCADONA").fetchSemanticsNodes().let { nodes ->
            assertTrue("concept card is visible", nodes.isNotEmpty())
        }
        compose.onNodeWithText(strings.financesReviewContinue).assertIsNotEnabled()
        compose.runOnIdle {
            vm.updateReview { it.withConceptCategory("debit:compra mercadona", "food.groceries") }
        }
        compose.waitForIdle()
        assertTrue(vm.review?.rows?.all { it.categoryKey == "food.groceries" } == true)
        compose.onNodeWithText(strings.financesReviewContinue).assertIsEnabled().performClick()
        compose.waitForIdle()

        compose.onNodeWithText(strings.financesReviewStepConfirm).assertExists()
        compose.onNodeWithText("${strings.financesReviewConceptsToConfirm}: 1").assertExists()
        compose.onNodeWithText(strings.financesLearnRule).assertExists()
        compose.onNodeWithText(strings.financesConfirmImport).assertIsEnabled()
        compose.onNodeWithText(strings.financesReviewContinueIndividual).assertDoesNotExist()
    }

    @Test
    fun mixedProposalOffersIndividualResolutionAndRoutesToStep3() {
        val vm = viewModel()
        vm.openReview(
            okChecksumReview(
                listOf(
                    rowDto("r1", "COMPRA MERCADONA", categoryKey = "food.groceries"),
                    rowDto("r2", "COMPRA MERCADONA", categoryKey = "vehicle.fuel"),
                ),
            ),
            "key-1",
        )
        setContent(vm)

        compose.onAllNodesWithText(strings.financesReviewMixedProposal).fetchSemanticsNodes().let { nodes ->
            assertTrue("mixed warning is visible", nodes.isNotEmpty())
        }
        compose.onNodeWithText(strings.financesReviewContinue).assertIsNotEnabled()
        compose.onNodeWithText(strings.financesReviewResolveIndividually).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesReviewContinue).assertIsEnabled().performClick()
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesReviewContinueIndividual).assertIsEnabled().performClick()
        compose.waitForIdle()

        compose.onNodeWithText(strings.financesReviewStepIndividual3).assertExists()
        compose.onNodeWithText(strings.financesReviewIndividualNote).assertExists()
        compose.onNodeWithText(strings.financesReviewReviewByConcept).assertExists()
        compose.onNodeWithText(strings.financesConfirmImport).assertIsEnabled()
    }

    @Test
    fun variableConceptGoesToStep3ValidatesItsMovementsAndOffersRememberControl() {
        val vm = viewModel()
        vm.openReview(
            okChecksumReview(
                listOf(
                    FinancesReviewRowDto(
                        rowId = "r1",
                        occurredOn = "2026-11-04",
                        amountMinor = -4250,
                        concept = "BIZUM A MARIA",
                        normalizedConcept = "bizum a maria",
                        categoryKey = null,
                        nature = null,
                        recurring = null,
                        costType = null,
                        beneficiary = null,
                        reimbursable = null,
                        categoryVariable = true,
                        confidence = "medium",
                    ),
                ),
            ),
            "key-1",
        )
        setContent(vm)

        compose.onNodeWithText(strings.financesReviewContinue).assertIsEnabled().performClick()
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesReviewStepConfirm3).assertExists()
        compose.onNodeWithText(strings.financesReviewContinueIndividual).assertIsEnabled().performClick()
        compose.waitForIdle()

        compose.onNodeWithText(strings.financesReviewStepIndividual3).assertExists()
        compose.onNodeWithText(strings.financesVariableConcept).assertExists()
        compose.onNodeWithText(strings.financesRememberCategory).assertExists()
        compose.onNodeWithText(strings.financesConfirmImport).assertIsNotEnabled()
        compose.runOnIdle { vm.updateReview { it.withCategory("r1", "food.groceries") } }
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesConfirmImport).assertIsEnabled()
        assertTrue(buildConfirmBody(vm.review!!).rows.all { it.learnRule == false })
    }

    @Test
    fun noRecordConceptMovesToStep3AndTogglingBackReturnsToStep2PreservingEdits() {
        val vm = viewModel()
        vm.openReview(okChecksumReview(listOf(rowDto("r1", "COMPRA MERCADONA"))), "key-1")
        setContent(vm)

        compose.onNodeWithText(strings.financesReviewContinue).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesLearnRule).assertExists()
        val key = financesConceptKey(vm.review!!.rows.single())
        compose.runOnIdle {
            vm.updateReview {
                it.withUpdatedConcept(key) { row -> row.copy(beneficiary = "children") }
                    .toggleConceptLearnRule(key)
            }
        }
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesReviewStepConfirm3).assertExists()
        compose.onNodeWithText(strings.financesReviewContinueIndividual).assertIsEnabled().performClick()
        compose.waitForIdle()

        compose.onNodeWithText(strings.financesReviewStepIndividual3).assertExists()
        compose.onNodeWithText(strings.financesReviewDoNotRemember).assertExists()
        compose.onNodeWithText(strings.financesReviewBack).performClick()
        compose.waitForIdle()
        assertEquals("children", vm.review?.rows?.single()?.beneficiary)
        compose.runOnIdle {
            vm.updateReview { it.toggleConceptLearnRule(key) }
        }
        compose.waitForIdle()
        assertEquals(FINANCES_REVIEW_STEP_CONFIRM, vm.review?.step)
        assertEquals("children", vm.review?.rows?.single()?.beneficiary)
        compose.onNodeWithText(strings.financesLearnRule).assertExists()
    }
    private fun testCatalogue() = FinancesCatalogueDto(
        locale = "es",
        groups = listOf(FinancesCatalogueGroupDto(key = "food", label = "Comida")),
        leaves = listOf(
            FinancesCatalogueLeafDto(
                key = "food.groceries",
                groupKey = "food",
                label = "Supermercado",
            ),
        ),
    )

    private fun dialogButton(text: String) =
        compose.onNode(hasText(text) and hasAnyAncestor(isDialog()))

    @Test
    fun conceptEditOpensInAFullScreenModalAndDisablesSaveWhileIncomplete() {
        val vm = viewModel()
        vm.catalogue = testCatalogue()
        vm.openReview(
            okChecksumReview(listOf(rowDto("r1", "COMPRA MERCADONA", categoryKey = null))),
            "key-1",
        )
        setContent(vm)
        val key = financesConceptKey(vm.review!!.rows.single())
        compose.onNodeWithTag("finances-edit-category").assertDoesNotExist()
        compose.onNodeWithTag("finances-edit-dialog").assertDoesNotExist()

        compose.onNodeWithTag("finances-concept-edit-$key").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-dialog").assertExists()
        compose.onNodeWithTag("finances-edit-category").assertExists()
        dialogButton(strings.save).assertIsNotEnabled()

        compose.onNodeWithTag("finances-edit-category").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-category-food.groceries").performClick()
        compose.waitForIdle()
        assertTrue(vm.review!!.rows.all { it.categoryKey == null })
        dialogButton(strings.save).assertIsEnabled().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-dialog").assertDoesNotExist()
        assertEquals("food.groceries", vm.review?.rows?.single()?.categoryKey)
    }

    @Test
    fun conceptEditCancelDiscardsAndSaveAppliesPatchToEveryOccurrence() {
        val vm = viewModel()
        vm.catalogue = testCatalogue()
        vm.openReview(
            okChecksumReview(
                listOf(
                    rowDto("r1", "COMPRA MERCADONA"),
                    rowDto("r2", "COMPRA MERCADONA"),
                ),
            ),
            "key-1",
        )
        vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) }
        setContent(vm)
        val key = financesConceptKey(vm.review!!.rows.first())
        compose.onNodeWithTag("finances-concept-card-$key").assertExists()
        compose.onNodeWithTag("finances-edit-beneficiary").assertDoesNotExist()

        compose.onNodeWithTag("finances-concept-edit-$key").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-beneficiary").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-picker-children").performClick()
        compose.waitForIdle()
        dialogButton(strings.cancel).performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-dialog").assertDoesNotExist()
        assertTrue(vm.review!!.rows.all { it.beneficiary == "household" })

        compose.onNodeWithTag("finances-concept-edit-$key").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-beneficiary").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-picker-children").performClick()
        compose.waitForIdle()
        dialogButton(strings.save).performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-dialog").assertDoesNotExist()
        assertTrue(vm.review!!.rows.all { it.beneficiary == "children" })
    }

    @Test
    fun individualMovementEditOpensModalSavesOneRowAndCancelDiscards() {
        val vm = viewModel()
        vm.catalogue = testCatalogue()
        vm.openReview(
            okChecksumReview(
                listOf(
                    rowDto("r1", "COMPRA MERCADONA"),
                    rowDto("r2", "COMPRA MERCADONA"),
                ),
            ),
            "key-1",
        )
        val key = financesConceptKey(vm.review!!.rows.first())
        vm.updateReview {
            it.withIndividualConcept(key)
                .withStep(FINANCES_REVIEW_STEP_CONFIRM)
                .withStep(FINANCES_REVIEW_STEP_INDIVIDUAL)
        }
        setContent(vm)
        compose.onNodeWithTag("finances-edit-category").assertDoesNotExist()
        compose.onNodeWithTag("finances-row-edit-r1").assertExists()

        compose.onNodeWithTag("finances-row-edit-r1").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-dialog").assertExists()
        compose.onNodeWithTag("finances-edit-beneficiary").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-picker-me").performClick()
        compose.waitForIdle()
        dialogButton(strings.cancel).performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-dialog").assertDoesNotExist()
        assertEquals("household", vm.review!!.rows.first { it.rowId == "r1" }.beneficiary)

        compose.onNodeWithTag("finances-row-edit-r1").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-beneficiary").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-picker-children").performClick()
        compose.waitForIdle()
        dialogButton(strings.save).performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-dialog").assertDoesNotExist()
        assertEquals("children", vm.review!!.rows.first { it.rowId == "r1" }.beneficiary)
        assertEquals("household", vm.review!!.rows.first { it.rowId == "r2" }.beneficiary)
    }

    @Test
    fun confirmingShowsBlockingProgressOverlayUntilFailureClosesIt() {
        val gate = CompletableDeferred<Unit>()
        val engine = MockEngine { request ->
            when {
                request.method == HttpMethod.Post &&
                    request.url.encodedPath == "/api/v1/finances/imports" -> {
                    gate.await()
                    reply(
                        """{"error":{"code":"conflict","message":"review expired","details":{"reason":"review_expired"}}}""",
                        HttpStatusCode.Conflict,
                    )
                }
                request.url.encodedPath == "/api/v1/finances/imports" -> reply("""{"imports":[]}""")
                request.url.encodedPath == "/api/v1/finances/members" -> reply("""{"members":[]}""")
                else -> reply("{}")
            }
        }
        val client = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        val vm = viewModel()
        vm.openReview(okChecksumReview(listOf(rowDto("r1", "COMPRA MERCADONA"))), "key-1")
        vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) }
        setContent(vm, client)
        compose.onNodeWithText(strings.financesConfirmImport).performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-confirm-progress").assertExists()
        assertTrue(vm.review?.submitting == true)

        gate.complete(Unit)
        waitForMain { vm.error != null }
        compose.onNodeWithTag("finances-confirm-progress").assertDoesNotExist()
        assertNotNull(vm.error)
    }

    private fun largeRows(
        conceptCount: Int,
        totalRows: Int,
        categoryVariable: Boolean = false,
    ): List<FinancesReviewRowDto> = (0 until totalRows).map { index ->
        val conceptIndex = index % conceptCount
        rowDto(
            id = "r-$index",
            concept = "CONCEPTO $conceptIndex",
            categoryKey = "food.groceries",
        ).copy(
            occurredOn = "2026-11-${((index % 28) + 1).toString().padStart(2, '0')}",
            amountMinor = -1000L - index,
            categoryVariable = categoryVariable,
        )
    }

    private fun conceptCardCount(): Int = compose.onAllNodes(
        SemanticsMatcher("concept card tag") { node ->
            node.config.getOrNull(SemanticsProperties.TestTag)
                ?.startsWith("finances-concept-card-") == true
        },
        useUnmergedTree = true,
    ).fetchSemanticsNodes().size

    private fun individualGroupCount(): Int = compose.onAllNodes(
        SemanticsMatcher("individual group tag") { node ->
            node.config.getOrNull(SemanticsProperties.TestTag)
                ?.startsWith("finances-individual-group-") == true
        },
        useUnmergedTree = true,
    ).fetchSemanticsNodes().size

    @Test
    fun seeMovementsOpensModalWithoutInlineExpansionAndCloses() {
        val vm = viewModel()
        vm.openReview(
            okChecksumReview(
                listOf(
                    rowDto("r1", "COMPRA MERCADONA"),
                    rowDto("r2", "COMPRA MERCADONA"),
                ),
            ),
            "key-1",
        )
        vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) }
        setContent(vm)
        val key = financesConceptKey(vm.review!!.rows.first())

        compose.onNodeWithTag("finances-movements-dialog").assertDoesNotExist()
        compose.onNodeWithTag("review-row-r1").assertDoesNotExist()
        compose.onNodeWithTag("finances-concept-movements-$key").performScrollTo().performClick()
        compose.waitForIdle()

        compose.onNodeWithTag("finances-movements-dialog").assertExists()
        compose.onNode(hasTestTag("review-row-r1") and hasAnyAncestor(isDialog())).assertExists()
        compose.onAllNodes(hasText("COMPRA MERCADONA") and hasAnyAncestor(isDialog()))
            .onFirst()
            .assertExists()
        compose.onNode(
            hasText(strings.financesMovementsCount.replace("{count}", "2"), substring = true) and
                hasAnyAncestor(isDialog()),
        ).assertExists()

        compose.onAllNodes(isToggleable() and hasAnyAncestor(isDialog())).onFirst().performClick()
        compose.waitForIdle()
        assertTrue(vm.review!!.rows.any { !it.selected })
        compose.onNodeWithTag("finances-movements-dialog").assertExists()

        compose.onNodeWithTag("finances-movements-close").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-movements-dialog").assertDoesNotExist()
        compose.onNodeWithTag("review-row-r1").assertDoesNotExist()

        compose.onNodeWithTag("finances-concept-movements-$key").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-movements-dialog").assertExists()
        compose.onNodeWithTag("finances-movements-close-button").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-movements-dialog").assertDoesNotExist()
    }

    @Test
    fun largeReviewRendersConceptCardsLazilyAndVolverReactsImmediately() {
        val vm = viewModel()
        vm.openReview(okChecksumReview(largeRows(conceptCount = 150, totalRows = 375)), "key-1")
        vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) }
        setContent(vm)

        compose.onNodeWithText(strings.financesReviewStepConfirm).assertExists()
        val shown = conceptCardCount()
        assertTrue("lazy list composes only visible cards, not $shown", shown in 1 until 150)
        compose.onNodeWithTag("finances-review-list")
            .performScrollToNode(hasTestTag("finances-concept-card-debit:concepto 149"))
        compose.waitForIdle()
        compose.onNodeWithTag("finances-concept-card-debit:concepto 149").assertExists()
        assertTrue("lazy list still composes only visible cards", conceptCardCount() < 150)

        compose.onNodeWithText(strings.financesReviewBack).performClick()
        compose.waitForIdle()
        assertEquals(FINANCES_REVIEW_STEP_BLOCKERS, vm.review?.step)
        compose.onNodeWithText(strings.financesReviewStepBlockers).assertExists()
        compose.onNodeWithTag("finances-no-blockers-note").assertExists()
        assertEquals(0, conceptCardCount())
    }

    @Test
    fun largeReviewVolverFromStepThreeReturnsToStepTwo() {
        val vm = viewModel()
        vm.openReview(
            okChecksumReview(
                largeRows(conceptCount = 80, totalRows = 240, categoryVariable = true),
            ),
            "key-1",
        )
        vm.updateReview {
            it.withStep(FINANCES_REVIEW_STEP_CONFIRM).withStep(FINANCES_REVIEW_STEP_INDIVIDUAL)
        }
        setContent(vm)

        compose.onNodeWithText(strings.financesReviewStepIndividual3).assertExists()
        val shown = individualGroupCount()
        assertTrue("step 3 renders only visible individual groups, not $shown", shown in 1 until 80)
        compose.onNodeWithText(strings.financesReviewBack).performClick()
        compose.waitForIdle()
        assertEquals(FINANCES_REVIEW_STEP_CONFIRM, vm.review?.step)
        compose.onNodeWithText(strings.financesReviewStepConfirm3).assertExists()
    }

    @Test
    fun confirmShowsProgressImmediatelyBuildsTheBodyAndNeverSubmitsTwice() {
        val gate = CompletableDeferred<Unit>()
        var confirmCalls = 0
        var confirmBody: String? = null
        val engine = MockEngine { request ->
            when {
                request.method == HttpMethod.Post &&
                    request.url.encodedPath == "/api/v1/finances/imports" -> {
                    confirmCalls += 1
                    confirmBody = (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString()
                    gate.await()
                    reply("""{"import_id":"imp-1","created":2,"skipped":[]}""")
                }
                request.url.encodedPath == "/api/v1/finances/imports" -> reply("""{"imports":[]}""")
                else -> reply("{}")
            }
        }
        val client = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        val vm = viewModel()
        vm.openReview(
            okChecksumReview(
                listOf(
                    rowDto("r1", "COMPRA MERCADONA"),
                    rowDto("r2", "CAFE"),
                ),
            ),
            "key-1",
        )
        vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) }
        setContent(vm, client)

        compose.onNodeWithText(strings.financesConfirmImport).performClick()
        compose.onNodeWithTag("finances-confirm-progress").assertExists()
        assertTrue(vm.review?.submitting == true)
        compose.onNodeWithTag("finances-confirm-button").assertIsNotEnabled()
        assertFalse(vm.setReviewSubmitting())

        waitForMain { confirmCalls == 1 && confirmBody != null }
        assertNotNull(confirmBody)
        assertTrue(confirmBody!!.contains("\"r1\""))
        assertTrue(confirmBody!!.contains("\"r2\""))
        assertEquals(1, confirmCalls)

        gate.complete(Unit)
        waitForMain { vm.review?.result != null }
        compose.onNodeWithTag("finances-confirm-progress").assertDoesNotExist()
        assertEquals(1, confirmCalls)
    }

}
