package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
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

/** Every group tab lives in one sliding row at a narrow 320 dp width. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w320dp-h800dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesNarrowTabsTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    private fun api(): ApiClient {
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val month = request.url.parameters["month"].orEmpty().ifBlank { "2026-12" }
            val body = when {
                path == "/api/v1/finances/accounts" -> """
                    {"accounts":[
                      {"id":"a1","name":"Familia","base_currency":"EUR","role":"owner","bank_accounts":[
                        {"id":"b1","name":"Nómina"}
                      ]}
                    ]}
                """.trimIndent()
                path == "/api/v1/finances/envelopes" -> """{"envelopes":[]}"""
                path == "/api/v1/finances/categories" -> "{}"
                path == "/api/v1/finances/imports" -> """{"imports":[]}"""
                path == "/api/v1/finances/accounts/a1/members" -> """{"members":[]}"""
                path == "/api/v1/currencies" ->
                    """{"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true}]}"""
                path == "/api/v1/finances/budgets" -> """
                    {"account_id":"a1","currency":"EUR","month":"$month","budgets":[
                      {"group_key":"food","month":"$month","amount_minor":50000,"spent_minor":42500,
                       "remaining_minor":7500,"percent":85,"status":"warning"}
                    ]}
                """.trimIndent()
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

    @Test
    fun allGroupTabsSlideInOneRowAndReachEveryTab() {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        FinancesScreen(api = api(), userId = "u1", locale = "es", onBack = {})
                    }
                }
            }
        }
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-group-a1").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag("finances-group-a1").performClick()
        compose.waitForIdle()

        val tabs = listOf(
            "movements",
            "report",
            "budgets",
            "recurring",
            "bank-accounts",
            "members",
        )
        assertTrue(compose.onAllNodesWithTag("finances-tab-home").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("finances-tab-import").fetchSemanticsNodes().isEmpty())
        // Import is a general action inside the group, not a seventh tab.
        compose.onNodeWithTag("finances-open-import").assertIsDisplayed()
        val first = compose.onNodeWithTag("finances-tab-movements").fetchSemanticsNode().boundsInRoot
        compose.onNodeWithTag("finances-tab-movements").assertIsDisplayed()
        val second = compose.onNodeWithTag("finances-tab-report").fetchSemanticsNode().boundsInRoot
        compose.onNodeWithTag("finances-tab-report").assertIsDisplayed()
        assertTrue(
            "the first tabs must share one row (${first.top} vs ${second.top})",
            kotlin.math.abs(first.top - second.top) <= 1f,
        )
        for (tab in tabs) {
            assertTrue(
                "tab $tab must exist in the sliding row",
                compose.onAllNodesWithTag("finances-tab-$tab").fetchSemanticsNodes().isNotEmpty(),
            )
        }
        // The last tab starts off the 320 dp viewport; sliding reveals it in the same row.
        compose.onNodeWithTag("finances-tab-members").assertIsNotDisplayed()
        // Entering the group starts on Movimientos, not on a Home tab.
        assertTrue(
            compose.onAllNodesWithText("Movimientos").fetchSemanticsNodes().isNotEmpty(),
        )

        // Tabs beyond the viewport slide into view and open their screen.
        compose.onNodeWithTag("finances-tab-members").performScrollTo().assertIsDisplayed()
        val last = compose.onNodeWithTag("finances-tab-members").fetchSemanticsNode().boundsInRoot
        assertTrue(
            "scrolled tab must stay on the single row (${last.top} vs ${first.top})",
            kotlin.math.abs(last.top - first.top) <= 1f,
        )
        compose.onNodeWithTag("finances-tab-budgets").performScrollTo().performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-budget-row-food").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag("finances-budget-add").assertIsDisplayed()
    }
}
