package com.rferic.zero27apps.ui.screens

import android.app.Application
import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.espresso.Espresso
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
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.CompletableDeferred
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Hardware/system Back closes an edit modal by discarding, never by saving. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesImportModalBackTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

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

    private fun rowDto(id: String) = FinancesReviewRowDto(
        rowId = id,
        occurredOn = "2026-11-04",
        amountMinor = -4250,
        concept = "COMPRA MERCADONA",
        categoryKey = "food.groceries",
        nature = "one_off",
        recurring = "no",
        costType = "variable",
        beneficiary = "household",
        reimbursable = "no",
        confidence = "high",
    )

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

    @Test
    fun backDiscardsTheEditDraftWithoutSaving() {
        val vm = viewModel()
        vm.openReview(
            FinancesReviewDto(
                accountId = "a1",
                bankAccountId = "b1",
                periodStart = "2026-11-01",
                periodEnd = "2026-11-30",
                currency = "EUR",
                rows = listOf(rowDto("r1")),
                rowCount = 1,
                checksum = FinancesChecksumDto(status = "ok", ok = true, ackRequired = false),
                checksumOk = true,
                checksumAckRequired = false,
                reviewToken = "token",
            ),
            "key-1",
        )
        vm.updateReview { it.withStep(FINANCES_REVIEW_STEP_CONFIRM) }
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
        val key = financesConceptKey(vm.review!!.rows.single())
        compose.onNodeWithTag("finances-concept-edit-$key").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-dialog").assertIsDisplayed()
        compose.onNodeWithTag("finances-edit-beneficiary").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-picker-children").performClick()
        compose.waitForIdle()

        Espresso.pressBack()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-dialog").assertDoesNotExist()
        assertEquals("household", vm.review!!.rows.single().beneficiary)
    }
    @Test
    fun backDoesNotDismissTheBlockingExtractionOverlay() {
        val gate = CompletableDeferred<Unit>()
        val engine = MockEngine { request ->
            when {
                request.method == HttpMethod.Post &&
                    request.url.encodedPath == "/api/v1/finances/extract" -> {
                    gate.await()
                    respond(
                        content = """{"format":"pdf","account_id":"a1","bank_account_id":"b1",
                            "period_start":"2026-11-01","period_end":"2026-11-30","currency":"EUR",
                            "rows":[],"row_count":0,
                            "checksum":{"status":"ok","ok":true,"ack_required":false},
                            "checksum_ok":true,"checksum_ack_required":false,
                            "warnings":[],"dropped_rows":0,"review_token":"token",
                            "token_expires_at":"2026-12-15T12:00:00Z"}""",
                        status = HttpStatusCode.OK,
                        headers = headersOf(HttpHeaders.ContentType, "application/json"),
                    )
                }
                else -> respond(
                    content = "{}",
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
        }
        val client = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        val vm = viewModel()
        vm.setPickedFile(FinancesPickedFile("extracto.pdf", "application/pdf", byteArrayOf(1, 2, 3)))
        vm.startExtraction(
            api = client,
            accountId = "a1",
            bankAccountId = "b1",
            strings = strings,
        )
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
        assertTrue(vm.extracting)
        compose.onNodeWithTag("finances-extract-progress").assertIsDisplayed()

        Espresso.pressBack()
        compose.waitForIdle()
        assertTrue(vm.extracting)
        compose.onNodeWithTag("finances-extract-progress").assertIsDisplayed()

        gate.complete(Unit)
        val deadline = System.currentTimeMillis() + 5_000
        while (vm.review == null && System.currentTimeMillis() < deadline) {
            Shadows.shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        Shadows.shadowOf(Looper.getMainLooper()).idle()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-extract-progress").assertDoesNotExist()
    }

}
