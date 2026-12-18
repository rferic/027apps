package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Bank accounts tab, default Movements entry and read-only viewer behaviour. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesBankAccountsTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    private fun engine(
        accountsJson: String,
        movementParams: MutableList<Map<String, String>>,
        reportParams: MutableList<Map<String, String>>,
    ): MockEngine = MockEngine { request ->
        val path = request.url.encodedPath
        val params = request.url.parameters.names().associateWith { name ->
            request.url.parameters[name].orEmpty()
        }
        val body = when {
            path == "/api/v1/finances/accounts" -> """{"accounts":$accountsJson}"""
            path == "/api/v1/finances/envelopes" -> """{"envelopes":[]}"""
            path == "/api/v1/finances/categories" -> "{}"
            path == "/api/v1/finances/imports" -> """{"imports":[]}"""
            path == "/api/v1/finances/accounts/a1/members" -> """{"members":[]}"""
            path == "/api/v1/currencies" ->
                """{"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true}]}"""
            path == "/api/v1/finances/movements" -> {
                movementParams += params
                """{"movements":[],"total":0}"""
            }
            path == "/api/v1/finances/report" -> {
                reportParams += params
                """{"from":"2026-01-01","to":"2026-12-31","group_by":"category","currencies":["EUR"]}"""
            }
            else -> "{}"
        }
        respond(
            content = body,
            status = HttpStatusCode.OK,
            headers = headersOf(HttpHeaders.ContentType, "application/json"),
        )
    }

    private fun setContent(
        api: ApiClient,
        initialGroupId: String? = null,
        onInitialGroupConsumed: () -> Unit = {},
    ) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        FinancesScreen(
                            api = api,
                            userId = "u1",
                            locale = "es",
                            onBack = {},
                            initialGroupId = initialGroupId,
                            onInitialGroupConsumed = onInitialGroupConsumed,
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun enterGroup(accountId: String = "a1") {
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-group-$accountId").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag("finances-group-$accountId").performClick()
        compose.waitForIdle()
    }

    @Test
    fun enteringGroupOpensMovementsAndBankAccountsTabIsReadOnlyForViewer() {
        val movementParams = mutableListOf<Map<String, String>>()
        val reportParams = mutableListOf<Map<String, String>>()
        val accounts = """
            [{"id":"a1","name":"Familia","base_currency":"EUR","role":"viewer","bank_accounts":[
              {"id":"b1","name":"Nómina","institution":"CaixaBank","kind":"checking","currency":"EUR",
               "iban_last4":"1234","statement_reminder_enabled":true}
            ]}]
        """.trimIndent()
        val api = ApiClient("https://example.test", engine(accounts, movementParams, reportParams), { "token" }, { RefreshResult.Rejected })
        setContent(api)
        enterGroup()

        compose.waitUntil(timeoutMillis = 5_000) {
            movementParams.any { it["account_id"] == "a1" }
        }
        assertTrue(compose.onAllNodesWithTag("finances-tab-home").fetchSemanticsNodes().isEmpty())
        compose.onNodeWithText("Movimientos").assertExists()

        compose.onNodeWithTag("finances-tab-bank-accounts").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-bank-b1").assertExists()
        compose.onNodeWithText("Nómina").assertExists()
        compose.onNodeWithText("CaixaBank · Corriente · EUR · ····1234").assertExists()
        compose.onNodeWithTag("finances-bank-reminder-b1").assertIsNotEnabled()
        compose.onNodeWithTag("finances-add-bank").assertDoesNotExist()

        compose.onNodeWithTag("finances-bank-goto-report").performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            reportParams.any { it["account_id"] == "a1" }
        }
        compose.onNodeWithTag("finances-tab-bank-accounts").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-bank-goto-movements").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Movimientos").assertExists()
    }

    @Test
    fun viewerWithNoBanksSeesTheReadOnlyEmptyStateWithoutAddAction() {
        val movementParams = mutableListOf<Map<String, String>>()
        val reportParams = mutableListOf<Map<String, String>>()
        val accounts = """
            [{"id":"a1","name":"Familia","base_currency":"EUR","role":"viewer","bank_accounts":[]}]
        """.trimIndent()
        val api = ApiClient("https://example.test", engine(accounts, movementParams, reportParams), { "token" }, { RefreshResult.Rejected })
        setContent(api)
        enterGroup()
        compose.onNodeWithTag("finances-tab-bank-accounts").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-no-bank-accounts").assertExists()
        compose.onNodeWithText("Sin cuentas bancarias").assertExists()
        compose.onNodeWithTag("finances-add-bank").assertDoesNotExist()
    }

    @Test
    fun deepLinkOpensTheGroupOnMovementsByDefault() {
        val movementParams = mutableListOf<Map<String, String>>()
        val reportParams = mutableListOf<Map<String, String>>()
        val accounts = """
            [{"id":"a1","name":"Familia","base_currency":"EUR","role":"owner","bank_accounts":[
              {"id":"b1","name":"Nómina"},{"id":"b2","name":"Ahorro"}
            ]}]
        """.trimIndent()
        val api = ApiClient("https://example.test", engine(accounts, movementParams, reportParams), { "token" }, { RefreshResult.Rejected })
        var consumed = false
        setContent(api, initialGroupId = "a1", onInitialGroupConsumed = { consumed = true })
        compose.waitUntil(timeoutMillis = 5_000) { consumed }
        compose.waitUntil(timeoutMillis = 5_000) {
            movementParams.any { it["account_id"] == "a1" }
        }
        assertTrue(compose.onAllNodesWithTag("finances-tab-home").fetchSemanticsNodes().isEmpty())
        compose.onNodeWithText("Movimientos").assertExists()
    }

    @Test
    fun membersTabKeepsInviteAndLeaveControlsForAnOwner() {
        val movementParams = mutableListOf<Map<String, String>>()
        val reportParams = mutableListOf<Map<String, String>>()
        val accounts = """
            [{"id":"a1","name":"Familia","base_currency":"EUR","role":"owner","bank_accounts":[]}]
        """.trimIndent()
        val api = ApiClient("https://example.test", engine(accounts, movementParams, reportParams), { "token" }, { RefreshResult.Rejected })
        setContent(api)
        enterGroup()
        compose.onNodeWithTag("finances-tab-members").performScrollTo().performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("Añadir miembro").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Salir del grupo").assertExists()
    }
}
