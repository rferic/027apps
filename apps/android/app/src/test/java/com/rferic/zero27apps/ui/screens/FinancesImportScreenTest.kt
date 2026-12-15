package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesBankAccountDto
import com.rferic.zero27apps.data.FinancesConfirmResponse
import com.rferic.zero27apps.data.FinancesImportDto
import com.rferic.zero27apps.data.FinancesReviewDto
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
import io.ktor.http.headersOf
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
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
        val vm = FinancesViewModel()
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
        compose.onNodeWithText("Extraer extracto").assertIsNotEnabled()
    }

    @Test
    fun reviewShowsTheChosenAccountAndBankAccount() {
        val vm = viewModel()
        vm.openReview(reviewDto(), "key-1")
        setContent(vm)

        compose.onNodeWithText("Revisar extracto").assertExists()
        compose.onNodeWithText("Destino de la importación").assertExists()
        compose.onNodeWithText("Cuenta: Familia · Cuenta bancaria: Nómina").assertExists()
    }

    @Test
    fun successShowsTheChosenAccountAndBankAccount() {
        val vm = viewModel()
        vm.openReview(reviewDto(), "key-1")
        vm.reviewConfirmed(FinancesConfirmResponse(importId = "imp-1", created = 2))
        setContent(vm)

        compose.onNodeWithText("Importación completada").assertExists()
        compose.onNodeWithText("Destino de la importación").assertExists()
        compose.onNodeWithText("Cuenta: Familia · Cuenta bancaria: Nómina").assertExists()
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

        compose.onNodeWithText("Cuenta: Familia · Cuenta bancaria: Nómina").assertExists()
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

        compose.onNodeWithText("Aún no hay cuentas. Crea una para empezar a importar extractos.").assertExists()
        compose.onNodeWithText("Crear cuenta").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Nueva cuenta").assertExists()
        compose.onAllNodes(hasSetTextAction())[0].performTextInput("Personal")
        compose.waitForIdle()
        clickDialogAction("Crear cuenta")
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

        compose.onNodeWithText("Un lector puede ver esta cuenta, pero no puede importar extractos.").assertExists()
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

        compose.onNodeWithText("Crear cuenta").performClick()
        compose.waitForIdle()
        compose.onAllNodes(hasSetTextAction())[0].performTextInput("Personal")
        compose.waitForIdle()
        clickDialogAction("Crear cuenta")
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
}
