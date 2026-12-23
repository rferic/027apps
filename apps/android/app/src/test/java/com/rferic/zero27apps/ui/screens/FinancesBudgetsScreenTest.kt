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
import androidx.compose.ui.test.performTextInput
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesBudgetAlertDto
import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesCatalogueGroupDto
import com.rferic.zero27apps.data.FinancesConfirmResponse
import com.rferic.zero27apps.data.FinancesExtractionRunner
import com.rferic.zero27apps.data.FinancesReviewDto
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
class FinancesBudgetsScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    private val catalogue = FinancesCatalogueDto(
        groups = listOf(
            FinancesCatalogueGroupDto("food", "Alimentación", 1, "amber", "utensils"),
            FinancesCatalogueGroupDto("leisure", "Ocio", 2, "violet", "sparkles"),
            FinancesCatalogueGroupDto("home", "Hogar", 3, "teal", "house"),
        ),
    )

    private fun budgetsJson(month: String) = """
        {"account_id":"a1","currency":"EUR","month":"$month","budgets":[
          {"group_key":"food","month":"$month","amount_minor":50000,"spent_minor":42500,
           "remaining_minor":7500,"percent":85,"status":"warning"},
          {"group_key":"leisure","month":"$month","amount_minor":20000,"spent_minor":22000,
           "remaining_minor":-2000,"percent":110,"status":"exceeded"}
        ]}
    """.trimIndent()

    private fun api(
        requests: MutableList<Pair<HttpMethod, String>>,
        emptyBudgets: Boolean = false,
    ): ApiClient {
        val engine = MockEngine { request ->
            requests.add(request.method to request.url.encodedPath)
            val month = request.url.parameters["month"] ?: "2026-12"
            val path = request.url.encodedPath
            val body: String
            val status: HttpStatusCode
            when {
                request.method == HttpMethod.Get && path == "/api/v1/finances/budgets" -> {
                    body = if (emptyBudgets) {
                        """{"account_id":"a1","currency":"EUR","month":"$month","budgets":[]}"""
                    } else {
                        budgetsJson(month)
                    }
                    status = HttpStatusCode.OK
                }
                request.method == HttpMethod.Put && path.startsWith("/api/v1/finances/budgets/") -> {
                    body = """{"budget":{"account_id":"a1","group_key":"home","amount_minor":5000,
                        "created_by":null,"updated_by":null,"created_at":"2026-12-01T10:00:00Z",
                        "updated_at":"2026-12-01T10:00:00Z"}}"""
                    status = HttpStatusCode.OK
                }
                request.method == HttpMethod.Delete && path.startsWith("/api/v1/finances/budgets/") -> {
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
            compose.onAllNodesWithTag("finances-budget-row-food").fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
    }

    @Test
    fun progressRowsRenderThresholdStatesAndFillWidths() {
        val requests = Collections.synchronizedList(mutableListOf<Pair<HttpMethod, String>>())
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        val account = FinancesAccountDto(id = "a1", name = "Familia", role = "owner")
        setContent {
            FinancesBudgetsSection(account, api(requests), vm, strings, "es")
        }
        waitForRows()

        compose.onNodeWithTag("finances-budget-row-food").assertExists()
        compose.onNodeWithTag("finances-budget-row-leisure").assertExists()
        compose.onNodeWithText("85% · Aviso").assertExists()
        compose.onNodeWithText("110% · Superado").assertExists()
        val foodFill = compose.onNodeWithTag("finances-budget-fill-food", useUnmergedTree = true)
            .fetchSemanticsNode().boundsInRoot.width
        val leisureFill = compose.onNodeWithTag("finances-budget-fill-leisure", useUnmergedTree = true)
            .fetchSemanticsNode().boundsInRoot.width
        assertTrue("food fill ($foodFill) should be narrower than leisure fill ($leisureFill)", foodFill < leisureFill)
        compose.onNodeWithTag("finances-budget-add").assertExists()
        compose.onNodeWithTag("finances-budget-edit-food").assertExists()
        compose.onNodeWithTag("finances-budget-remove-food").assertExists()
    }

    @Test
    fun tabShowsEmptyStateAndOpensTheAddForm() {
        val requests = Collections.synchronizedList(mutableListOf<Pair<HttpMethod, String>>())
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        val account = FinancesAccountDto(id = "a1", name = "Familia", role = "owner")
        setContent {
            FinancesBudgetsContent(account, api(requests, emptyBudgets = true), vm, strings, "es")
        }
        compose.waitUntil(5_000) {
            compose.onAllNodesWithTag("finances-budgets-empty").fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
        compose.onNodeWithTag("finances-budgets-empty").assertExists()
        compose.onNodeWithTag("finances-budget-add").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-budget-form").assertExists()
        compose.onNodeWithTag("finances-budget-cancel").performClick()
        compose.waitForIdle()
        assertTrue(compose.onAllNodesWithTag("finances-budget-form").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun reportSummaryIsReadOnlyAndLinksToTheBudgetsTab() {
        val requests = Collections.synchronizedList(mutableListOf<Pair<HttpMethod, String>>())
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        val account = FinancesAccountDto(id = "a1", name = "Familia", role = "owner")
        var opened = false
        setContent {
            FinancesBudgetsSummary(
                account = account,
                api = api(requests),
                vm = vm,
                strings = strings,
                locale = "es",
                onViewBudgets = { opened = true },
            )
        }
        compose.waitUntil(5_000) {
            compose.onAllNodesWithTag("finances-budget-summary-row-food").fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
        compose.onNodeWithTag("finances-budget-summary-row-food").assertExists()
        compose.onNodeWithTag("finances-budget-summary-row-leisure").assertExists()
        compose.onNodeWithText("85% · Aviso").assertExists()
        compose.onNodeWithText("110% · Superado").assertExists()
        assertTrue(compose.onAllNodesWithTag("finances-budget-add").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("finances-budget-edit-food").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("finances-budget-remove-food").fetchSemanticsNodes().isEmpty())
        compose.onNodeWithTag("finances-budgets-summary-link").performClick()
        compose.waitForIdle()
        assertTrue(opened)
    }

    @Test
    fun reportSummaryShowsAnEmptyHintAndLinkWhenThereAreNoBudgets() {
        val requests = Collections.synchronizedList(mutableListOf<Pair<HttpMethod, String>>())
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        val account = FinancesAccountDto(id = "a1", name = "Familia", role = "owner")
        setContent {
            FinancesBudgetsSummary(
                account = account,
                api = api(requests, emptyBudgets = true),
                vm = vm,
                strings = strings,
                locale = "es",
                onViewBudgets = {},
            )
        }
        compose.waitUntil(5_000) {
            compose.onAllNodesWithTag("finances-budgets-summary-empty").fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
        compose.onNodeWithTag("finances-budgets-summary-empty").assertExists()
        compose.onNodeWithTag("finances-budgets-summary-link").assertExists()
        compose.onNodeWithText("Aún no hay presupuestos.").assertExists()
    }

    @Test
    fun viewerSeesProgressWithoutEditingControls() {
        val requests = Collections.synchronizedList(mutableListOf<Pair<HttpMethod, String>>())
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        val account = FinancesAccountDto(id = "a1", name = "Familia", role = "viewer")
        setContent {
            FinancesBudgetsSection(account, api(requests), vm, strings, "es")
        }
        waitForRows()

        compose.onNodeWithTag("finances-budgets-viewer-note").assertExists()
        compose.onNodeWithTag("finances-budget-row-food").assertExists()
        assertTrue(compose.onAllNodesWithTag("finances-budget-add").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("finances-budget-edit-food").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag("finances-budget-remove-food").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun editorValidatesTheAmountAndSavesOrRemovesABudget() {
        val requests = java.util.concurrent.CopyOnWriteArrayList<Pair<HttpMethod, String>>()
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        val account = FinancesAccountDto(id = "a1", name = "Familia", role = "owner")
        setContent {
            FinancesBudgetsSection(account, api(requests), vm, strings, "es")
        }
        waitForRows()

        compose.onNodeWithTag("finances-budget-add").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-budget-form").assertExists()
        compose.onNodeWithTag("finances-budget-form-amount").performTextInput("0")
        compose.onNodeWithTag("finances-budget-save").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-budget-form-error").assertExists()
        assertTrue(requests.none { it.first == HttpMethod.Put })

        compose.onNodeWithTag("finances-budget-form-amount").performTextInput(".50")
        compose.onNodeWithTag("finances-budget-save").performClick()
        compose.waitUntil(5_000) { requests.any { it.first == HttpMethod.Put } }
        assertTrue(requests.any { it.first == HttpMethod.Put && it.second.endsWith("/budgets/home") })

        // The save response closes the form and enables the remove button;
        // waiting only for the request left the click on a still-disabled button.
        compose.waitUntil(10_000) {
            compose.onAllNodesWithTag("finances-budget-form").fetchSemanticsNodes().isEmpty()
        }
        compose.waitForIdle()
        compose.onNodeWithTag("finances-budget-remove-food").performClick()
        compose.waitUntil(10_000) { requests.any { it.first == HttpMethod.Delete } }
        assertTrue(requests.any { it.first == HttpMethod.Delete && it.second.endsWith("/budgets/food") })
    }

    @Test
    fun importResultListsBudgetAlertsAndOpensMonthlyBudgets() {
        var openedBudgets = false
        val api = api(Collections.synchronizedList(mutableListOf<Pair<HttpMethod, String>>()))
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        vm.openReview(
            FinancesReviewDto(
                accountId = "a1",
                bankAccountId = "b1",
                periodStart = "2026-12-01",
                periodEnd = "2026-12-31",
                currency = "EUR",
                reviewToken = "token",
            ),
            "key",
        )
        vm.reviewConfirmed(
            FinancesConfirmResponse(
                importId = "i1",
                created = 2,
                budgetAlerts = listOf(
                    FinancesBudgetAlertDto("food", "2026-12", 50000, 42500, 85, "warning"),
                    FinancesBudgetAlertDto("leisure", "2026-12", 20000, 22000, 110, "exceeded"),
                ),
            ),
        )
        setContent {
            FinancesImportContent(
                api = api,
                vm = vm,
                strings = strings,
                locale = "es",
                onViewMovements = {},
                onViewBudgets = { openedBudgets = true },
            )
        }

        compose.onNodeWithTag("finances-budget-alerts").assertExists()
        compose.onNodeWithText("Avisos de presupuesto").assertExists()
        compose.onNodeWithText("Alimentación: 85 % (Aviso)").assertExists()
        compose.onNodeWithText("Ocio: 110 % (Superado)").assertExists()
        compose.onNodeWithTag("finances-budget-alerts-view").performClick()
        compose.waitForIdle()
        assertTrue(openedBudgets)
    }
}
