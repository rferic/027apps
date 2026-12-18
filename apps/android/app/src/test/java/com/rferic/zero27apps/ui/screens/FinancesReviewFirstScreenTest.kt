package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onRoot
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesBankAccountDto
import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesCatalogueGroupDto
import com.rferic.zero27apps.data.FinancesCatalogueLeafDto
import com.rferic.zero27apps.data.FinancesChecksumDto
import com.rferic.zero27apps.data.FinancesExtractionRunner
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
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** At 360x800 the review chrome stays compact and the first concept card is on screen. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w360dp-h800dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesReviewFirstScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    private fun api(): ApiClient {
        val engine = MockEngine {
            respond(
                content = "{}",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        return ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
    }

    private fun viewModel(): FinancesViewModel {
        val vm = FinancesViewModel(FinancesExtractionRunner())
        vm.accounts = listOf(
            FinancesAccountDto(
                id = "a1",
                name = "Familia",
                bankAccounts = listOf(FinancesBankAccountDto(id = "b1", name = "Nómina")),
            ),
        )
        vm.selectedAccountId = "a1"
        vm.catalogue = FinancesCatalogueDto(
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
        return vm
    }

    private fun row(concept: String, index: Int, categoryKey: String?): FinancesReviewRowDto =
        FinancesReviewRowDto(
            rowId = "r-$index",
            occurredOn = "2026-11-04",
            amountMinor = -1000,
            concept = concept,
            categoryKey = categoryKey,
            nature = if (categoryKey == null) null else "one_off",
            recurring = if (categoryKey == null) null else "no",
            costType = if (categoryKey == null) null else "variable",
            beneficiary = if (categoryKey == null) null else "household",
            reimbursable = if (categoryKey == null) null else "no",
            confidence = "high",
        )

    private fun renderReview(vm: FinancesViewModel) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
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
        compose.waitForIdle()
    }

    private fun openReview(rows: List<FinancesReviewRowDto>): FinancesViewModel {
        val vm = viewModel()
        vm.openReview(
            FinancesReviewDto(
                accountId = "a1",
                bankAccountId = "b1",
                periodStart = "2026-11-01",
                periodEnd = "2026-11-30",
                currency = "EUR",
                rows = rows,
                rowCount = rows.size,
                checksum = FinancesChecksumDto(status = "ok", ok = true, ackRequired = false),
                checksumOk = true,
                checksumAckRequired = false,
                reviewToken = "token",
            ),
            "key-1",
        )
        return vm
    }

    @Test
    fun blockingConceptCardIsVisibleOnTheFirstScreenWith244Rows() {
        // 244 uncategorised rows grouped into 12 concepts (the screenshot case).
        val rows = (0 until 244).map { index ->
            row("CONCEPTO ${index % 12}", index, categoryKey = null)
        }
        val vm = openReview(rows)
        renderReview(vm)

        compose.onNodeWithTag("finances-review-title").assertExists()
        compose.onNodeWithTag("finances-review-meta").assertExists()
        compose.onNodeWithTag("finances-memory-note").assertExists()
        compose.onNodeWithTag("finances-checksum-ok").assertExists()
        compose.onNodeWithTag("finances-blocking-summary").assertExists()
        val rootHeight = compose.onRoot().fetchSemanticsNode().boundsInRoot.height
        val firstCard = compose.onNodeWithTag("finances-concept-card-debit:concepto 0")
        firstCard.assertExists()
        val top = firstCard.fetchSemanticsNode().boundsInRoot.top
        assertTrue(
            "first blocking concept card top $top must be on screen within $rootHeight",
            top < rootHeight * 0.55f,
        )
    }

    @Test
    fun confirmConceptCardIsVisibleOnTheFirstScreenAtStep2() {
        val rows = (0 until 244).map { index ->
            row("CONCEPTO ${index % 12}", index, categoryKey = "food.groceries")
        }
        val vm = openReview(rows)
        vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) }
        renderReview(vm)

        compose.onNodeWithTag("finances-review-summary").assertExists()
        compose.onNodeWithTag("finances-review-summary-chips").assertExists()
        val rootHeight = compose.onRoot().fetchSemanticsNode().boundsInRoot.height
        val firstCard = compose.onNodeWithTag("finances-concept-card-debit:concepto 0")
        firstCard.assertExists()
        val top = firstCard.fetchSemanticsNode().boundsInRoot.top
        assertTrue(
            "first confirm concept card top $top must be on screen within $rootHeight",
            top < rootHeight * 0.6f,
        )
    }
}
