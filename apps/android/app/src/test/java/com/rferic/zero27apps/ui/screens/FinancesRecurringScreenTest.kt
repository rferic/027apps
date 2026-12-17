package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesCatalogueGroupDto
import com.rferic.zero27apps.data.FinancesCatalogueLeafDto
import com.rferic.zero27apps.data.FinancesExtractionRunner
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import java.util.Collections
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesRecurringScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    private val catalogue = FinancesCatalogueDto(
        groups = listOf(
            FinancesCatalogueGroupDto("leisure", "Ocio", 1, "violet", "sparkles"),
            FinancesCatalogueGroupDto("vehicle", "Vehículo", 2, "orange", "car"),
            FinancesCatalogueGroupDto("utilities", "Suministros", 3, "cyan", "plug"),
        ),
        leaves = listOf(
            FinancesCatalogueLeafDto("leisure.subscriptions", "leisure", "expense", "Streaming y suscripciones", 1, "tv"),
            FinancesCatalogueLeafDto("vehicle.insurance", "vehicle", "expense", "Seguro del vehículo", 2, "shield-check"),
            FinancesCatalogueLeafDto("utilities.water", "utilities", "expense", "Agua", 3, "droplet"),
        ),
    )

    private val seriesJson = """
        {"account_id":"a1","currency":"EUR","monthly_total_minor":3299,
         "annual_total_minor":39588,"series":[
          {"series_key":"netflix","label":"NETFLIX.COM","category_key":"leisure.subscriptions",
           "group_key":"leisure","source":"detected","status":"detected","confirmed":false,
           "muted":false,"frequency":"monthly","typical_interval_days":30,
           "occurrence_count":3,"first_seen_on":"2026-09-15","last_seen_on":"2026-11-15",
           "next_estimated_on":"2026-12-15","last_amount_minor":1299,
           "average_amount_minor":1299,"monthly_cost_minor":1299,
           "annual_cost_minor":15588,"price_changed":false,"price_trend":"stable"},
          {"series_key":"seguro coche","label":"SEGURO COCHE","category_key":"vehicle.insurance",
           "group_key":"vehicle","source":"marked","status":"confirmed","confirmed":true,
           "muted":false,"frequency":"annual","typical_interval_days":365,
           "occurrence_count":1,"first_seen_on":"2026-03-10","last_seen_on":"2026-03-10",
           "next_estimated_on":"2027-03-10","last_amount_minor":13000,
           "average_amount_minor":12000,"monthly_cost_minor":1000,
           "annual_cost_minor":12000,"price_changed":true,"price_trend":"increase"},
          {"series_key":"agua","label":"AGUA","category_key":"utilities.water",
           "group_key":"utilities","source":"detected","status":"muted","confirmed":false,
           "muted":true,"frequency":"monthly","typical_interval_days":30,
           "occurrence_count":2,"first_seen_on":"2026-09-20","last_seen_on":"2026-10-20",
           "next_estimated_on":"2026-11-20","last_amount_minor":1000,
           "average_amount_minor":1000,"monthly_cost_minor":1000,
           "annual_cost_minor":12000,"price_changed":false,"price_trend":"stable"}
        ]}
    """.trimIndent()

    private fun api(
        requests: MutableList<Pair<HttpMethod, String>>,
    ): ApiClient {
        val engine = MockEngine { request ->
            requests.add(request.method to request.url.encodedPath)
            val path = request.url.encodedPath
            val body: String
            val status: HttpStatusCode
            when {
                request.method == HttpMethod.Get && path == "/api/v1/finances/recurring" -> {
                    body = seriesJson
                    status = HttpStatusCode.OK
                }
                request.method == HttpMethod.Put && path.startsWith("/api/v1/finances/recurring/") -> {
                    body = """{"override":{"account_id":"a1","series_key":"netflix","status":"confirmed",
                        "updated_by":null,"created_at":"2026-12-17T10:00:00Z",
                        "updated_at":"2026-12-17T10:00:00Z"}}"""
                    status = HttpStatusCode.OK
                }
                request.method == HttpMethod.Delete && path.startsWith("/api/v1/finances/recurring/") -> {
                    body = ""
                    status = HttpStatusCode.NoContent
                }
                else -> {
                    body = "{}"
                    status = HttpStatusCode.OK
                }
            }
            respond(content = body, status = status, headers = headersOf(HttpHeaders.ContentType, "application/json"))
        }
        return ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
    }

    private fun viewModel(role: String): FinancesViewModel =
        FinancesViewModel(FinancesExtractionRunner()).also {
            it.catalogue = catalogue
            it.accounts = listOf(FinancesAccountDto(id = "a1", name = "Familia", role = role))
            it.selectedAccountId = "a1"
        }

    private fun setContent(content: @androidx.compose.runtime.Composable () -> Unit) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        content()
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun waitForRows() {
        compose.waitUntil(5_000) {
            compose.onAllNodesWithTag("finances-recurring-row-netflix").fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
    }

    @Test
    fun editorSeesSummaryRowsBadgesAndActions() {
        val requests = Collections.synchronizedList(mutableListOf<Pair<HttpMethod, String>>())
        val vm = viewModel("owner")
        setContent {
            FinancesRecurringContent(api(requests), vm, strings, "es")
        }
        waitForRows()

        compose.onNodeWithTag("finances-recurring-summary").assertExists()
        compose.onNodeWithTag("finances-recurring-row-netflix").assertExists()
        compose.onNodeWithTag("finances-recurring-row-seguro coche").assertExists()
        compose.onNodeWithTag("finances-recurring-row-agua").assertExists()
        compose.onNodeWithText("Gastos recurrentes").assertExists()
        compose.onNodeWithText("NETFLIX.COM").assertExists()
        compose.onNodeWithText("Detectado").assertExists()
        compose.onNodeWithText("Confirmado").assertExists()
        compose.onNodeWithText("Silenciado").assertExists()
        compose.onNodeWithText("Precio subido").assertExists()
        compose.onNodeWithText("Estimado").assertExists()
        compose.onNodeWithTag("finances-recurring-confirm-netflix").assertExists()
        compose.onNodeWithTag("finances-recurring-mute-netflix").assertExists()
        assertTrue(
            compose.onAllNodesWithTag("finances-recurring-confirm-seguro coche")
                .fetchSemanticsNodes().isEmpty(),
        )
        compose.onNodeWithTag("finances-recurring-mute-seguro coche").assertExists()
        compose.onNodeWithTag("finances-recurring-restore-agua").assertExists()
        assertTrue(
            compose.onAllNodesWithTag("finances-recurring-mute-agua")
                .fetchSemanticsNodes().isEmpty(),
        )
        assertTrue(requests.any { it.first == HttpMethod.Get && it.second == "/api/v1/finances/recurring" })
    }

    @Test
    fun viewerSeesTheReadOnlyNoteWithoutActions() {
        val requests = Collections.synchronizedList(mutableListOf<Pair<HttpMethod, String>>())
        val vm = viewModel("viewer")
        setContent {
            FinancesRecurringContent(api(requests), vm, strings, "es")
        }
        waitForRows()

        compose.onNodeWithTag("finances-recurring-viewer-note").assertExists()
        compose.onNodeWithTag("finances-recurring-row-netflix").assertExists()
        assertTrue(compose.onAllNodesWithTag("finances-recurring-confirm-netflix").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("finances-recurring-mute-netflix").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("finances-recurring-restore-agua").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun editorConfirmsMutesAndRestoresSeries() {
        val requests = Collections.synchronizedList(mutableListOf<Pair<HttpMethod, String>>())
        val vm = viewModel("member")
        setContent {
            FinancesRecurringContent(api(requests), vm, strings, "es")
        }
        waitForRows()

        compose.onNodeWithTag("finances-recurring-confirm-netflix").performScrollTo().performClick()
        compose.waitUntil(5_000) { requests.any { it.first == HttpMethod.Put } }
        assertTrue(
            requests.any {
                it.first == HttpMethod.Put && it.second == "/api/v1/finances/recurring/netflix"
            },
        )
        compose.waitUntil(5_000) {
            requests.count { it.first == HttpMethod.Get } >= 2
        }
        compose.waitForIdle()

        compose.onNodeWithTag("finances-recurring-mute-seguro coche").performScrollTo().performClick()
        compose.waitUntil(5_000) {
            requests.count { it.first == HttpMethod.Put } >= 2
        }
        compose.waitUntil(5_000) {
            requests.count { it.first == HttpMethod.Get } >= 3
        }
        compose.waitForIdle()

        compose.onNodeWithTag("finances-recurring-restore-agua").performScrollTo().performClick()
        compose.waitUntil(5_000) { requests.any { it.first == HttpMethod.Delete } }
        assertTrue(
            requests.any {
                it.first == HttpMethod.Delete && it.second == "/api/v1/finances/recurring/agua"
            },
        )
    }
}
