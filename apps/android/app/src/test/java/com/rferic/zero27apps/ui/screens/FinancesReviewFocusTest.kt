package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesBudgetAlertDto
import com.rferic.zero27apps.data.FinancesConfirmResponse
import com.rferic.zero27apps.data.FinancesReviewDto
import com.rferic.zero27apps.data.FinancesReviewRowDto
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
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Import is a general action inside a group, never a tab; Back inside it keeps review safety. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesReviewFocusTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    private fun api(reportCalls: MutableList<Unit> = mutableListOf()): ApiClient {
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val body = when {
                path == "/api/v1/finances/accounts" -> """
                    {"accounts":[{"id":"a1","name":"Familia","base_currency":"EUR","role":"owner",
                       "bank_accounts":[{"id":"b1","name":"Nómina"}]}]}
                """.trimIndent()
                path == "/api/v1/finances/envelopes" -> """{"envelopes":[]}"""
                path == "/api/v1/finances/categories" -> "{}"
                path == "/api/v1/finances/imports" -> """{"imports":[]}"""
                path == "/api/v1/finances/accounts/a1/members" -> """{"members":[]}"""
                path == "/api/v1/finances/report" -> {
                    reportCalls += Unit
                    """{"from":"2026-01-01","to":"2026-12-31","group_by":"category","currencies":["EUR"]}"""
                }
                path == "/api/v1/finances/budgets" -> """
                    {"account_id":"a1","currency":"EUR","month":"2026-12","budgets":[]}
                """.trimIndent()
                path == "/api/v1/finances/movements" -> """{"movements":[],"total":0}"""
                path == "/api/v1/currencies" ->
                    """{"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true}]}"""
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

    private fun reviewDto() = FinancesReviewDto(
        accountId = "a1",
        bankAccountId = "b1",
        periodStart = "2026-11-01",
        periodEnd = "2026-11-30",
        currency = "EUR",
        rows = listOf(
            FinancesReviewRowDto(
                rowId = "r1",
                occurredOn = "2026-11-04",
                amountMinor = -4250,
                concept = "COMPRA MERCADONA",
                categoryKey = null,
                confidence = "high",
            ),
        ),
        rowCount = 1,
        checksumOk = true,
        checksumAckRequired = false,
        reviewToken = "token",
        tokenExpiresAt = "2099-01-01T00:00:00.000Z",
    )

    private fun openScreen(
        startAction: String? = null,
        reportCalls: MutableList<Unit> = mutableListOf(),
    ): FinancesViewModel {
        var owner: ViewModelStoreOwner? = null
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        owner = LocalViewModelStoreOwner.current
                        FinancesScreen(
                            api = api(reportCalls),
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
        compose.waitForIdle()
        val vm = ViewModelProvider(owner!!).get("finances-u1", FinancesViewModel::class.java)
        compose.waitUntil(timeoutMillis = 5_000) { vm.accounts.isNotEmpty() }
        compose.waitForIdle()
        return vm
    }

    private fun waitForTag(tag: String) {
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag(tag).fetchSemanticsNodes().isNotEmpty()
        }
    }

    @Test
    fun importButtonOpensTheDestinationAndBackReturnsToThePreviousTab() {
        openScreen()
        waitForTag("finances-tab-movements")
        compose.onNodeWithTag("finances-tab-budgets").performClick()
        waitForTag("finances-budgets-month-next")

        compose.onNodeWithTag("finances-open-import").performClick()
        waitForTag("finances-extract-button")
        // The import destination has no module tabs and no general import button.
        compose.onNodeWithTag("finances-tab-budgets").assertDoesNotExist()
        compose.onNodeWithTag("finances-tab-import").assertDoesNotExist()
        compose.onNodeWithTag("finances-open-import").assertDoesNotExist()

        compose.onNodeWithContentDescription(strings.back).performClick()
        waitForTag("finances-budgets-month-next")
        compose.onNodeWithTag("finances-open-import").assertExists()
        compose.onNodeWithTag("finances-extract-button").assertDoesNotExist()
    }

    @Test
    fun importDeepLinkOpensTheDestinationDirectlyWithNoTabs() {
        openScreen(startAction = "finances_import")
        waitForTag("finances-extract-button")
        compose.onNodeWithTag("finances-tab-movements").assertDoesNotExist()
        compose.onNodeWithTag("finances-tab-import").assertDoesNotExist()
        compose.onNodeWithTag("finances-open-import").assertDoesNotExist()

        compose.onNodeWithContentDescription(strings.back).performClick()
        waitForTag("finances-tab-movements")
        compose.onNodeWithTag("finances-open-import").assertExists()
    }

    @Test
    fun backFromAnActiveReviewSavesTheDraftAndReturnsToThePreviousTab() {
        val vm = openScreen()
        waitForTag("finances-tab-movements")
        compose.onNodeWithTag("finances-tab-budgets").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-open-import").performClick()
        waitForTag("finances-extract-button")

        compose.runOnIdle { vm.openReview(reviewDto(), "key-1") }
        compose.waitForIdle()
        compose.onNodeWithTag("finances-review-title").assertExists()
        compose.onNodeWithTag("finances-tab-budgets").assertDoesNotExist()
        compose.onNodeWithTag("finances-open-import").assertDoesNotExist()

        // Back keeps the review saved and returns to the previous tab.
        compose.onNodeWithContentDescription(strings.back).performClick()
        compose.waitForIdle()
        assertEquals(null, vm.review)
        waitForTag("finances-tab-budgets")
        compose.onNodeWithTag("finances-open-import").assertExists()

        // Reopening Import restores the saved review draft.
        compose.onNodeWithTag("finances-open-import").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-review-title").assertExists()
        assertNotNull(vm.review)
    }

    @Test
    fun resultActionsSwitchTabsAndCloseTheImportDestination() {
        val vm = openScreen()
        waitForTag("finances-tab-movements")
        compose.onNodeWithTag("finances-open-import").performClick()
        waitForTag("finances-extract-button")
        compose.runOnIdle { vm.openReview(reviewDto(), "key-1") }
        compose.waitForIdle()
        compose.runOnIdle {
            vm.reviewConfirmed(
                FinancesConfirmResponse(
                    importId = "imp-1",
                    created = 1,
                    budgetAlerts = listOf(
                        FinancesBudgetAlertDto(groupKey = "food", month = "2026-11", status = "warning"),
                    ),
                ),
            )
        }
        compose.waitForIdle()
        assertNotNull(vm.review?.result)
        compose.onNodeWithText(strings.financesImportComplete).assertExists()
        compose.onNodeWithTag("finances-tab-movements").assertDoesNotExist()

        compose.onNodeWithTag("finances-budget-alerts-view").performClick()
        compose.waitForIdle()
        waitForTag("finances-tab-budgets")
        assertEquals(null, vm.review)
        compose.onNodeWithTag("finances-open-import").assertExists()
    }

    @Test
    fun resultViewMovementsSwitchesToMovementsAndClosesImport() {
        val vm = openScreen()
        waitForTag("finances-tab-movements")
        compose.onNodeWithTag("finances-open-import").performClick()
        waitForTag("finances-extract-button")
        compose.runOnIdle { vm.openReview(reviewDto(), "key-1") }
        compose.waitForIdle()
        compose.runOnIdle {
            vm.reviewConfirmed(FinancesConfirmResponse(importId = "imp-1", created = 1))
        }
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesViewMovements).performClick()
        compose.waitForIdle()
        waitForTag("finances-tab-movements")
        assertEquals(null, vm.review)
        compose.onNodeWithTag("finances-open-import").assertExists()
    }

    @Test
    fun reviewFocusHidesChromeAndDiscardShowsTheUploadStateWithBackOnly() {
        val vm = openScreen()
        waitForTag("finances-tab-movements")
        compose.onNodeWithTag("finances-open-import").performClick()
        waitForTag("finances-extract-button")

        compose.runOnIdle { vm.openReview(reviewDto(), "key-1") }
        compose.waitForIdle()
        compose.onNodeWithTag("finances-review-title").assertExists()
        compose.onNodeWithTag("finances-review-step-chip").assertExists()
        compose.onNodeWithTag("finances-discard-review").assertExists()
        compose.onNodeWithTag("finances-change-group").assertDoesNotExist()
        compose.onNodeWithTag("finances-tab-movements").assertDoesNotExist()
        compose.onNodeWithTag("finances-tab-import").assertDoesNotExist()
        compose.onNodeWithTag("finances-open-import").assertDoesNotExist()

        compose.onNodeWithTag("finances-discard-review").performClick()
        compose.waitForIdle()
        compose.onNode(
            hasText(strings.financesDiscardReview) and hasClickAction() and hasAnyAncestor(isDialog()),
        ).performClick()
        compose.waitForIdle()

        assertEquals(null, vm.review)
        // After discarding, the import subpage keeps only the module header
        // with Back and no tabs row; Back returns to the module tabs.
        compose.onNodeWithTag("finances-tab-movements").assertDoesNotExist()
        compose.onNodeWithTag("finances-open-import").assertDoesNotExist()
        compose.onNodeWithTag("finances-extract-button").assertExists()
        compose.onNodeWithContentDescription(strings.back).performClick()
        waitForTag("finances-tab-movements")
        compose.onNodeWithTag("finances-open-import").assertExists()
    }
}
