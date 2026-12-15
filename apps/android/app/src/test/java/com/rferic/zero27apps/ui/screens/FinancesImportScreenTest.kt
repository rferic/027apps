package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesBankAccountDto
import com.rferic.zero27apps.data.FinancesConfirmResponse
import com.rferic.zero27apps.data.FinancesImportDto
import com.rferic.zero27apps.data.FinancesReviewDto
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The import flow always shows and sends both associations: the shared account
 * and the bank account. Switching the account in the upload card updates the
 * bank list and the module-level selection.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesImportScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    private fun api(): ApiClient {
        val engine = MockEngine { request ->
            val body = when (request.url.encodedPath) {
                "/api/v1/finances/imports" -> """{"imports":[]}"""
                "/api/v1/finances/members" -> """{"members":[]}"""
                else -> "{}"
            }
            respond(
                content = body,
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        return ApiClient("https://example.test", engine, { null }, { RefreshResult.Rejected })
    }

    private fun viewModel(): FinancesViewModel {
        val vm = FinancesViewModel()
        vm.accounts = listOf(
            FinancesAccountDto(
                id = "a1",
                name = "Familia",
                bankAccounts = listOf(FinancesBankAccountDto(id = "b1", name = "Nómina")),
            ),
            FinancesAccountDto(
                id = "a2",
                name = "Ahorros",
                bankAccounts = listOf(FinancesBankAccountDto(id = "b2", name = "Cuenta ahorro")),
            ),
        )
        vm.selectedAccountId = "a1"
        return vm
    }

    private fun setContent(vm: FinancesViewModel) {
        val client = api()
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
    }

    private fun reviewDto() = FinancesReviewDto(
        accountId = "a1",
        bankAccountId = "b1",
        periodStart = "2026-11-01",
        periodEnd = "2026-11-30",
        currency = "EUR",
        reviewToken = "token",
    )

    @Test
    fun choosingAnotherAccountUpdatesTheBankListAndTheSharedSelection() {
        val vm = viewModel()
        setContent(vm)

        compose.onNodeWithText("Familia").assertExists()
        compose.onNodeWithText("Nómina").assertExists()

        compose.onNodeWithText("Familia").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Ahorros").performClick()
        compose.waitForIdle()

        assertEquals("a2", vm.selectedAccountId)
        compose.onNodeWithText("Cuenta ahorro").assertExists()
        compose.onNodeWithText("Nómina").assertDoesNotExist()
    }

    @Test
    fun extractStaysDisabledWithoutAFile() {
        val vm = viewModel()
        setContent(vm)

        compose.onNodeWithText("Familia").assertExists()
        compose.onNodeWithText("Nómina").assertExists()
        compose.onNodeWithText("Extraer extracto").assertIsNotEnabled()
    }

    @Test
    fun reviewShowsTheChosenAccountAndBankAccount() {
        val vm = viewModel()
        vm.openReview(reviewDto(), "key-1")
        setContent(vm)

        compose.onNodeWithText("Revisar extracto").assertExists()
        compose.onNodeWithText("Destino de la importación").assertExists()
        compose.onNodeWithText("Cuenta: Familia · Cuenta bancaria: Nómina").assertExists()
    }

    @Test
    fun successShowsTheChosenAccountAndBankAccount() {
        val vm = viewModel()
        vm.openReview(reviewDto(), "key-1")
        vm.reviewConfirmed(FinancesConfirmResponse(importId = "imp-1", created = 2))
        setContent(vm)

        compose.onNodeWithText("Importación completada").assertExists()
        compose.onNodeWithText("Destino de la importación").assertExists()
        compose.onNodeWithText("Cuenta: Familia · Cuenta bancaria: Nómina").assertExists()
    }

    @Test
    fun historyRowShowsTheSharedAccountAndTheBankAccount() {
        val vm = viewModel()
        val item = FinancesImportDto(
            id = "imp-1",
            accountId = "a1",
            bankAccountId = "b1",
            periodStart = "2026-10-01",
            periodEnd = "2026-10-31",
            movementsCreated = 38,
            movementsSkipped = 2,
            checksumOk = true,
        )
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        HistoryRow(vm, item)
                    }
                }
            }
        }
        compose.waitForIdle()

        compose.onNodeWithText("Cuenta: Familia · Cuenta bancaria: Nómina").assertExists()
        compose.onNodeWithText("38 creados · 2 omitidos").assertExists()
    }

    @Composable
    private fun HistoryRow(vm: FinancesViewModel, item: FinancesImportDto) {
        val palette = LocalPalette.current
        ImportRow(
            item = item,
            accountName = vm.accounts.firstOrNull { it.id == item.accountId }?.name,
            bankName = vm.accounts
                .firstOrNull { it.id == item.accountId }
                ?.bankAccounts
                ?.firstOrNull { it.id == item.bankAccountId }
                ?.name,
            strings = strings,
            locale = "es",
            muted = palette.mutedForeground,
            palette = palette,
        )
    }
}
