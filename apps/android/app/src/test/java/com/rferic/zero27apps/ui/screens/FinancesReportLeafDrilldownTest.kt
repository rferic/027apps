package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.espresso.Espresso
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

/** Report drill-down from a category group into one leaf subcategory with active filters. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesReportLeafDrilldownTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val strings = AppStrings.es

    private val catalogueJson = """
        {"locale":"es",
         "groups":[{"key":"vehicle","label":"Vehículo","sort_order":1,"color_slot":"orange","icon":"car"}],
         "leaves":[
           {"key":"vehicle.fuel","group_key":"vehicle","direction":"expense","label":"Combustible","sort_order":1,"icon":"fuel"},
           {"key":"vehicle.maintenance","group_key":"vehicle","direction":"expense","label":"Mantenimiento","sort_order":2,"icon":"wrench"}
         ]}
    """.trimIndent()

    private fun reportJson(categories: String): String {
        val isLeaf = categories == "vehicle.fuel"
        val isGroup = categories == "vehicle"
        val personal = when {
            isLeaf -> 6000
            isGroup -> 8000
            else -> 10000
        }
        val leaves = if (isLeaf) {
            """[{"category_key":"vehicle.fuel","label":"Combustible","amount_minor":6000,"movement_count":3}]"""
        } else {
            """[
              {"category_key":"vehicle.fuel","label":"Combustible","amount_minor":6000,"movement_count":3},
              {"category_key":"vehicle.maintenance","label":"Mantenimiento","amount_minor":2000,"movement_count":1}
            ]""".trimIndent()
        }
        val groupAmount = if (isLeaf) 6000 else 8000
        val groupCount = if (isLeaf) 3 else 4
        val monthly = if (isLeaf) {
            """[{"month":"2026-01","total_minor":6000,"by_group":[{"key":"vehicle","amount_minor":6000,"count":3}]}]"""
        } else {
            """[{"month":"2026-01","total_minor":8000,"by_group":[{"key":"vehicle","amount_minor":8000,"count":4}]}]"""
        }
        return """
            {"from":"2026-01-01","to":"2026-12-31","group_by":"category",
             "personal_total_minor":$personal,
             "category_groups":[
               {"key":"vehicle","label":"Vehículo","amount_minor":$groupAmount,"movement_count":$groupCount,
                "leaves":$leaves}
             ],
             "monthly_categories":$monthly,
             "by_cost_type":[{"key":"fixed","amount_minor":$personal,"count":3}],
             "currencies":["EUR"]}
        """.trimIndent()
    }

    private fun engine(reportParams: MutableList<Map<String, String>>): MockEngine = MockEngine { request ->
        val path = request.url.encodedPath
        val params = request.url.parameters.names().associateWith { name ->
            request.url.parameters[name].orEmpty()
        }
        val body = when {
            path == "/api/v1/finances/accounts" -> """
                {"accounts":[
                  {"id":"a1","name":"Familia","base_currency":"EUR","role":"owner","bank_accounts":[]}
                ]}
            """.trimIndent()
            path == "/api/v1/finances/envelopes" -> """{"envelopes":[]}"""
            path == "/api/v1/finances/categories" -> catalogueJson
            path == "/api/v1/finances/imports" -> """{"imports":[]}"""
            path == "/api/v1/finances/accounts/a1/members" -> """{"members":[]}"""
            path == "/api/v1/currencies" ->
                """{"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true}]}"""
            path == "/api/v1/finances/report" -> {
                reportParams += params
                reportJson(params["categories"].orEmpty())
            }
            path == "/api/v1/finances/budgets" ->
                """{"account_id":"a1","currency":"EUR","month":"2026-12","budgets":[]}"""
            path == "/api/v1/finances/movements" -> """{"movements":[],"total":0}"""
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

    private fun waitForTag(tag: String) {
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag(tag).fetchSemanticsNodes().isNotEmpty()
        }
    }

    private fun enterReport() {
        waitForTag("finances-group-a1")
        compose.onNodeWithTag("finances-group-a1").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-tab-report").performClick()
        compose.waitForIdle()
        waitForTag("finances-report-category-vehicle")
    }

    private fun clickDialog(text: String) {
        compose.onNode(hasText(text) and hasAnyAncestor(isDialog()))
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
    }

    private fun clickDialogButton(text: String) {
        compose.onNode(hasText(text) and hasAnyAncestor(isDialog()))
            .performClick()
        compose.waitForIdle()
    }

    @Test
    fun leafDrilldownFetchesWithTheLeafKeyAndActiveFiltersThenReturnsToGroupAndReport() {
        val reportParams = mutableListOf<Map<String, String>>()
        setContent(engine(reportParams))
        enterReport()

        // Apply an active filter before drilling into the group and its leaf.
        compose.onNodeWithTag("finances-filters-open").performClick()
        compose.waitForIdle()
        clickDialog("Suscripción")
        clickDialogButton("Aplicar")
        compose.waitUntil(timeoutMillis = 5_000) {
            reportParams.any { it["nature"] == "subscription" && it["categories"].orEmpty().isEmpty() }
        }

        compose.onNodeWithTag("finances-report-category-vehicle").performScrollTo().performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            reportParams.any { it["categories"] == "vehicle" && it["nature"] == "subscription" }
        }
        waitForTag("finances-report-leaf-vehicle.fuel")
        assertTrue(
            "the leaf is not fetched before tapping it",
            reportParams.none { it["categories"] == "vehicle.fuel" },
        )

        compose.onNodeWithTag("finances-report-leaf-vehicle.fuel").performScrollTo().performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            reportParams.any { it["categories"] == "vehicle.fuel" && it["nature"] == "subscription" }
        }
        val leafFetch = reportParams.last { it["categories"] == "vehicle.fuel" }
        assertTrue(leafFetch["account_id"] == "a1")
        assertTrue(leafFetch["nature"] == "subscription")
        assertTrue(leafFetch["group_by"] == "category")
        assertTrue(leafFetch["locale"] == "es")

        waitForTag("finances-report-leaf-total")
        waitForTag("finances-report-leaf-share")
        waitForTag("finances-report-leaf-count")
        waitForTag("finances-report-monthly-month-2026-01")
        // Inside a leaf, the monthly trend legend and breakdown name the
        // subcategory instead of its parent group.
        assertTrue(
            "legend names the leaf",
            compose.onAllNodes(
                hasAnyAncestor(hasTestTag("finances-report-monthly-legend")) and
                    hasText("Combustible"),
                useUnmergedTree = true,
            ).fetchSemanticsNodes().isNotEmpty(),
        )
        compose.onNodeWithTag("finances-report-monthly-month-2026-01", useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodes(
                hasAnyAncestor(hasTestTag("finances-report-monthly-detail-segment-vehicle")) and
                    hasText("Combustible"),
                useUnmergedTree = true,
            ).fetchSemanticsNodes().isNotEmpty()
        }

        // Back returns to the group detail first, then to the full report.
        compose.onNodeWithTag("finances-report-back").performClick()
        compose.waitForIdle()
        waitForTag("finances-report-leaf-vehicle.fuel")
        assertTrue(compose.onAllNodesWithTag("finances-report-leaf-total").fetchSemanticsNodes().isEmpty())

        compose.onNodeWithTag("finances-report-back").performClick()
        compose.waitForIdle()
        waitForTag("finances-report-category-vehicle")
        assertTrue(compose.onAllNodesWithTag("finances-report-leaf-vehicle.fuel").fetchSemanticsNodes().isEmpty())

        // Re-entering the group does not restore the previous leaf selection.
        compose.onNodeWithTag("finances-report-category-vehicle").performScrollTo().performClick()
        compose.waitForIdle()
        waitForTag("finances-report-leaf-vehicle.fuel")
        assertTrue(compose.onAllNodesWithTag("finances-report-leaf-total").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun systemBackReturnsFromLeafToGroupAndThenToTheFullReport() {
        val reportParams = mutableListOf<Map<String, String>>()
        setContent(engine(reportParams))
        enterReport()

        compose.onNodeWithTag("finances-report-category-vehicle").performScrollTo().performClick()
        compose.waitForIdle()
        waitForTag("finances-report-leaf-vehicle.fuel")
        compose.onNodeWithTag("finances-report-leaf-vehicle.fuel").performScrollTo().performClick()
        compose.waitForIdle()
        waitForTag("finances-report-leaf-total")

        Espresso.pressBack()
        compose.waitForIdle()
        waitForTag("finances-report-leaf-vehicle.fuel")
        assertTrue(compose.onAllNodesWithTag("finances-report-leaf-total").fetchSemanticsNodes().isEmpty())

        Espresso.pressBack()
        compose.waitForIdle()
        waitForTag("finances-report-category-vehicle")
        assertTrue(compose.onAllNodesWithTag("finances-report-leaf-vehicle.fuel").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun leafSelectionResetsWhenTheFilterHidesTheLeaf() {
        val reportParams = mutableListOf<Map<String, String>>()
        setContent(engine(reportParams))
        enterReport()

        compose.onNodeWithTag("finances-report-category-vehicle").performScrollTo().performClick()
        compose.waitForIdle()
        waitForTag("finances-report-leaf-vehicle.fuel")
        compose.onNodeWithTag("finances-report-leaf-vehicle.fuel").performScrollTo().performClick()
        compose.waitForIdle()
        waitForTag("finances-report-leaf-total")

        // Keep only the maintenance leaf in the category filter: fuel is no longer
        // visible in the group detail, so the leaf selection resets there.
        compose.onNodeWithTag("finances-filters-open").performClick()
        compose.waitForIdle()
        clickDialog("Mantenimiento")
        clickDialogButton("Aplicar")
        compose.waitUntil(timeoutMillis = 5_000) {
            reportParams.any {
                it["categories"] == "vehicle.maintenance" && it["nature"].orEmpty().isEmpty()
            }
        }
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("finances-report-leaf-total").fetchSemanticsNodes().isEmpty()
        }
        waitForTag("finances-report-leaf-vehicle.maintenance")
        assertTrue(compose.onAllNodesWithTag("finances-report-leaf-vehicle.fuel").fetchSemanticsNodes().isEmpty())
    }
}
