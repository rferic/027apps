package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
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
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Group-first entry and the shared bank-account filter inside a group. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesGroupEntryTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    private fun engine(
        banksJson: String,
        reportParams: MutableList<Map<String, String>>,
        movementParams: MutableList<Map<String, String>>,
    ): MockEngine = MockEngine { request ->
        val path = request.url.encodedPath
        val params = request.url.parameters.names().associateWith { name ->
            request.url.parameters[name].orEmpty()
        }
        val body = when {
            path == "/api/v1/finances/accounts" -> """
                {"accounts":[
                  {"id":"a1","name":"Familia","base_currency":"EUR","role":"owner","bank_accounts":$banksJson},
                  {"id":"a2","name":"Personal","base_currency":"EUR","role":"viewer","bank_accounts":[]}
                ]}
            """.trimIndent()
            path == "/api/v1/finances/envelopes" -> """{"envelopes":[]}"""
            path == "/api/v1/finances/categories" -> "{}"
            path == "/api/v1/finances/imports" -> """{"imports":[]}"""
            path == "/api/v1/finances/accounts/a1/members" -> """{"members":[]}"""
            path == "/api/v1/currencies" ->
                """{"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true}]}"""
            path == "/api/v1/finances/report" -> {
                reportParams += params
                """{"from":"2026-01-01","to":"2026-12-31","group_by":"category","currencies":["EUR"]}"""
            }
            path == "/api/v1/finances/budgets" -> {
                val month = params["month"].orEmpty().ifBlank { "2026-12" }
                """{"account_id":"a1","currency":"EUR","month":"$month","budgets":[]}"""
            }
            path == "/api/v1/finances/movements" -> {
                movementParams += params
                """{"movements":[],"total":0}"""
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

    @Test
    fun groupEntryShowsChooserAndBankFilterOnlyWithTwoBanksThenReloadsViews() {
        val reportParams = mutableListOf<Map<String, String>>()
        val movementParams = mutableListOf<Map<String, String>>()
        val banks = """
            [{"id":"b1","name":"Nómina"},{"id":"b2","name":"Ahorro"}]
        """.trimIndent()
        setContent(engine(banks, reportParams, movementParams))

        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-group-a1").fetchSemanticsNodes().isNotEmpty()
        }
        // Module root is the group chooser: no tabs or filter until entering a group.
        assertTrue(compose.onAllNodesWithText("Personal").fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodesWithTag("finances-bank-filter").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithText("Informe").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("finances-open-import").fetchSemanticsNodes().isEmpty())

        compose.onNodeWithTag("finances-group-a1").performClick()
        compose.waitForIdle()
        // Entering a group lands on its Movements tab by default.
        compose.waitUntil(timeoutMillis = 5_000) {
            movementParams.any { it["account_id"] == "a1" && it["bank_account_id"].orEmpty().isEmpty() }
        }
        assertTrue(compose.onAllNodesWithTag("finances-tab-home").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("finances-tab-bank-accounts").fetchSemanticsNodes().isNotEmpty())
        compose.onNodeWithTag("finances-open-import").assertExists()
        compose.onNodeWithTag("finances-bank-filter").assertExists()

        compose.onNodeWithTag("finances-bank-filter").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-picker-b2").performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            movementParams.any { it["account_id"] == "a1" && it["bank_account_id"] == "b2" }
        }

        compose.onNodeWithTag("finances-tab-report").performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            reportParams.any { it["account_id"] == "a1" && it["bank_account_id"] == "b2" }
        }
        compose.onNodeWithTag("finances-bank-filter").assertExists()

        // The same bank filter persists while moving inside the group's data views.
        compose.onNodeWithTag("finances-tab-movements").performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            movementParams.any { it["account_id"] == "a1" && it["bank_account_id"] == "b2" }
        }
        compose.onNodeWithTag("finances-bank-filter").assertExists()

        // Going back to the group list clears the workspace and the filter.
        compose.onNodeWithTag("finances-change-group").performClick()
        compose.waitForIdle()
        assertTrue(compose.onAllNodesWithTag("finances-bank-filter").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("finances-group-a1").fetchSemanticsNodes().isNotEmpty())
    }

    @Test
    fun bankFilterIsHiddenWithASingleBankAccount() {
        val reportParams = mutableListOf<Map<String, String>>()
        val movementParams = mutableListOf<Map<String, String>>()
        val banks = """[{"id":"b1","name":"Nómina"}]"""
        setContent(engine(banks, reportParams, movementParams))

        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-group-a1").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag("finances-group-a1").performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            movementParams.any { it["account_id"] == "a1" }
        }
        compose.onNodeWithTag("finances-tab-report").performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            reportParams.any { it["account_id"] == "a1" }
        }
        assertFalse(
            "one bank account must not show the filter",
            compose.onAllNodesWithTag("finances-bank-filter").fetchSemanticsNodes().isNotEmpty(),
        )
        assertTrue(reportParams.none { it["bank_account_id"].orEmpty().isNotEmpty() })
    }
}
