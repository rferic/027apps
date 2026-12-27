package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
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
import java.util.concurrent.CopyOnWriteArrayList
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Presupuestos tab navigation, report summary link and bank-filter budget reloads. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesBudgetsTabTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    private fun budgetsJson(month: String) = """
        {"account_id":"a1","currency":"EUR","month":"$month","budgets":[
          {"group_key":"food","month":"$month","amount_minor":50000,"spent_minor":42500,
           "remaining_minor":7500,"percent":85,"status":"warning"}
        ]}
    """.trimIndent()

    private fun engine(
        banksJson: String,
        budgetParams: MutableList<Map<String, String>>,
    ): MockEngine = MockEngine { request ->
        val path = request.url.encodedPath
        val params = request.url.parameters.names().associateWith { name ->
            request.url.parameters[name].orEmpty()
        }
        val body = when {
            path == "/api/v1/finances/accounts" -> """
                {"accounts":[
                  {"id":"a1","name":"Familia","base_currency":"EUR","role":"owner","bank_accounts":$banksJson}
                ]}
            """.trimIndent()
            path == "/api/v1/finances/envelopes" -> """{"envelopes":[]}"""
            path == "/api/v1/finances/categories" -> "{}"
            path == "/api/v1/finances/imports" -> """{"imports":[]}"""
            path == "/api/v1/finances/accounts/a1/members" -> """{"members":[]}"""
            path == "/api/v1/currencies" ->
                """{"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true}]}"""
            path == "/api/v1/finances/report" -> {
                """{"from":"2026-01-01","to":"2026-12-31","group_by":"category","currencies":["EUR"]}"""
            }
            path == "/api/v1/finances/budgets" -> {
                budgetParams += params
                val month = params["month"].orEmpty().ifBlank { "2026-12" }
                budgetsJson(month)
            }
            else -> "{}"
        }
        respond(
            content = body,
            status = HttpStatusCode.OK,
            headers = headersOf(HttpHeaders.ContentType, "application/json"),
        )
    }

    private fun setContent(engine: MockEngine) {
        val api = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        FinancesScreen(api = api, userId = "u1", locale = "es", onBack = {})
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun enterGroup() {
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-group-a1").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag("finances-group-a1").performClick()
        compose.waitForIdle()
    }

    @Test
    fun budgetsTabManagesBudgetsReloadsOnBankChangeAndReportLinksToIt() {
        val budgetParams = CopyOnWriteArrayList<Map<String, String>>()
        val banks = """[{"id":"b1","name":"Nómina"},{"id":"b2","name":"Ahorro"}]"""
        setContent(engine(banks, budgetParams))
        enterGroup()

        compose.onNodeWithTag("finances-tab-budgets")
            .performSemanticsAction(SemanticsActions.OnClick)
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-budget-row-food").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Presupuestos").assertExists()
        compose.onNodeWithTag("finances-budget-add").assertExists()
        compose.onNodeWithTag("finances-budget-edit-food").assertExists()
        compose.onNodeWithTag("finances-budget-remove-food").assertExists()
        compose.onNodeWithTag("finances-bank-filter").assertExists()
        assertTrue(
            budgetParams.any { it["account_id"] == "a1" && it["bank_account_id"].orEmpty().isEmpty() },
        )

        // Changing the shared bank filter refreshes the budget progress with the new scope.
        compose.onNodeWithTag("finances-bank-filter").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-picker-b2").performClick()
        compose.waitForIdle()
        // The recorded request only proves it was sent; wait for the response to
        // reach the view model and the reloaded row to render before asserting.
        compose.waitUntil(timeoutMillis = 5_000) {
            budgetParams.any { it["account_id"] == "a1" && it["bank_account_id"] == "b2" } &&
                compose.onAllNodesWithTag("finances-budget-row-food").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag("finances-budget-row-food").assertExists()

        // The report only summarises budgets and links to the Presupuestos tab.
        compose.onNodeWithTag("finances-tab-report").performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-budget-summary-row-food").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag("finances-budget-summary-row-food").assertExists()
        assertTrue(compose.onAllNodesWithTag("finances-budget-add").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("finances-budget-edit-food").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("finances-budget-remove-food").fetchSemanticsNodes().isEmpty())
        compose.onNodeWithTag("finances-budgets-summary-link").performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-budget-row-food").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag("finances-budget-add").assertExists()
    }

    @Test
    fun budgetsTabHidesTheBankFilterWithOneBankAccount() {
        val budgetParams = CopyOnWriteArrayList<Map<String, String>>()
        val banks = """[{"id":"b1","name":"Nómina"}]"""
        setContent(engine(banks, budgetParams))
        enterGroup()
        compose.onNodeWithTag("finances-tab-budgets")
            .performSemanticsAction(SemanticsActions.OnClick)
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-budget-row-food").fetchSemanticsNodes().isNotEmpty()
        }
        assertTrue(compose.onAllNodesWithTag("finances-bank-filter").fetchSemanticsNodes().isEmpty())
        assertTrue(budgetParams.all { it["bank_account_id"].orEmpty().isEmpty() })
    }
}
