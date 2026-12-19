package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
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
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Review cards and edit dialogs show category icons/colour, attribute chips and searchable pickers. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesReviewClarityTest {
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

    private fun catalogue() = FinancesCatalogueDto(
        locale = "es",
        groups = listOf(
            FinancesCatalogueGroupDto(
                key = "food",
                label = "Alimentación",
                colorSlot = "amber",
                icon = "bowl",
            ),
            FinancesCatalogueGroupDto(
                key = "trabajo",
                label = "Trabajo",
                colorSlot = "violet",
                icon = "briefcase",
            ),
        ),
        leaves = listOf(
            FinancesCatalogueLeafDto(
                key = "food.groceries",
                groupKey = "food",
                label = "Supermercado",
                icon = "shopping-cart",
            ),
            FinancesCatalogueLeafDto(
                key = "trabajo.training",
                groupKey = "trabajo",
                label = "Formación",
                icon = "graduation-cap",
            ),
        ),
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
        vm.catalogue = catalogue()
        return vm
    }

    private fun rowDto(
        id: String = "r1",
        concept: String = "COMPRA MERCADONA",
        categoryKey: String? = "food.groceries",
        nature: String? = "one_off",
        recurring: String? = "no",
        costType: String? = "variable",
        beneficiary: String? = "household",
        reimbursable: String? = "no",
    ) = FinancesReviewRowDto(
        rowId = id,
        occurredOn = "2026-11-04",
        amountMinor = -4250,
        concept = concept,
        normalizedConcept = concept.lowercase(),
        categoryKey = categoryKey,
        nature = nature,
        recurring = recurring,
        costType = costType,
        beneficiary = beneficiary,
        reimbursable = reimbursable,
        confidence = "high",
    )

    private fun openReview(vm: FinancesViewModel, rows: List<FinancesReviewRowDto>, step: Int? = null) {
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
        if (step != null) vm.updateReview { it.withStep(step) }
    }

    private fun render(vm: FinancesViewModel) {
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

    private fun dialogButton(text: String) =
        compose.onNode(hasText(text) and hasAnyAncestor(isDialog()))

    @Test
    fun conceptCardShowsCategoryChipWithIconAndEveryLabelledAttributeChip() {
        val vm = viewModel()
        openReview(
            vm,
            listOf(rowDto()),
            step = FINANCES_REVIEW_STEP_CONFIRM,
        )
        render(vm)
        val prefix = "finances-concept-classification-debit:compra mercadona"
        compose.onNodeWithTag("$prefix-category").assertExists()
        compose.onNodeWithTag("$prefix-category-icon", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("$prefix-category").assertTextContains("Supermercado", substring = true)
        for (field in listOf("nature", "recurring", "cost-type", "beneficiary", "reimbursable", "envelope")) {
            compose.onNodeWithTag("$prefix-attr-$field").assertExists()
        }
        compose.onNodeWithTag("$prefix-attr-nature")
            .assertTextContains("Naturaleza:", substring = true)
        compose.onNodeWithTag("$prefix-attr-nature")
            .assertTextContains(strings.financesNatureOneOff, substring = true)
        compose.onNodeWithTag("$prefix-attr-beneficiary")
            .assertTextContains("Beneficiario:", substring = true)
        compose.onNodeWithTag("$prefix-attr-envelope")
            .assertTextContains("Sobre:", substring = true)
    }

    @Test
    fun uncategorisedCardShowsVisibleWarningChip() {
        val vm = viewModel()
        openReview(
            vm,
            listOf(
                rowDto(
                    concept = "SIN CATEGORIA",
                    categoryKey = null,
                    nature = null,
                    recurring = null,
                    costType = null,
                    beneficiary = null,
                    reimbursable = null,
                ),
            ),
        )
        render(vm)
        val prefix = "finances-concept-classification-debit:sin categoria"
        compose.onNodeWithTag("$prefix-category").assertTextContains("Sin categoría", substring = true)
        compose.onNodeWithTag("$prefix-category-warning", useUnmergedTree = true).assertExists()
    }

    @Test
    fun editDialogShowsClassificationChipsAndLocksSubscriptionRecurrenceAndCost() {
        val vm = viewModel()
        openReview(vm, listOf(rowDto()), step = FINANCES_REVIEW_STEP_CONFIRM)
        render(vm)
        val key = financesConceptKey(vm.review!!.rows.single())
        compose.onNodeWithTag("finances-concept-edit-$key").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-dialog").assertExists()
        compose.onNodeWithTag("finances-edit-classification-category")
            .assertTextContains("Supermercado", substring = true)
        compose.onNodeWithTag("finances-edit-classification-category-icon", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("finances-edit-category").assertExists()

        compose.onNodeWithTag("finances-edit-nature").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-picker-subscription").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-recurring")
            .assertTextContains(strings.financesYesSubscription, substring = true)
        compose.onNodeWithTag("finances-edit-cost-type")
            .assertTextContains(strings.financesFixedSubscription, substring = true)
        compose.onNodeWithTag("finances-edit-subscription-hint").assertExists()
        compose.onNodeWithText(strings.financesSubscriptionHint).assertExists()
        compose.onNodeWithTag("finances-edit-classification-attr-recurring")
            .assertTextContains(strings.financesYesSubscription, substring = true)

        // Recurrence and cost are locked while the nature is subscription.
        compose.onNodeWithTag("finances-edit-recurring").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-picker-yes").assertDoesNotExist()
        compose.onNodeWithTag("finances-edit-cost-type").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-picker-fixed").assertDoesNotExist()

        dialogButton(strings.save).performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-dialog").assertDoesNotExist()
        val saved = vm.review!!.rows.single()
        assertEquals("subscription", saved.nature)
        assertEquals("yes", saved.recurring)
        assertEquals("fixed", saved.costType)
    }

    @Test
    fun categoryPickerSearchesAccentAndCaseInsensitivelyHidesEmptyGroupsAndClear() {
        val vm = viewModel()
        openReview(vm, listOf(rowDto()), step = FINANCES_REVIEW_STEP_CONFIRM)
        render(vm)
        val key = financesConceptKey(vm.review!!.rows.single())
        compose.onNodeWithTag("finances-concept-edit-$key").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-edit-category").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-category-search").assertExists()
        compose.onNodeWithTag("finances-category-food.groceries").assertExists()
        compose.onNodeWithTag("finances-category-unchanged").assertExists()

        compose.onNodeWithTag("finances-category-search").performTextInput("FORMACION")
        compose.waitForIdle()
        compose.onNodeWithTag("finances-category-trabajo.training").assertExists()
        compose.onNodeWithTag("finances-category-food.groceries").assertDoesNotExist()
        compose.onNodeWithTag("finances-category-group-food").assertDoesNotExist()
        compose.onNodeWithTag("finances-category-empty").assertDoesNotExist()

        compose.onNodeWithTag("finances-category-search-clear").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-category-food.groceries").assertExists()

        compose.onNodeWithTag("finances-category-search").performTextInput("zzz")
        compose.waitForIdle()
        compose.onNodeWithTag("finances-category-empty").assertExists()
        compose.onNodeWithText(strings.financesCategorySearchEmpty).assertExists()
        compose.onNodeWithTag("finances-category-unchanged").assertExists()

        compose.onNodeWithTag("finances-category-search-clear").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-category-search").performTextInput("formacion")
        compose.waitForIdle()
        compose.onNodeWithTag("finances-category-trabajo.training").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-category-search").assertDoesNotExist()
        compose.onNodeWithTag("finances-edit-category")
            .assertTextContains("Formación", substring = true)
        dialogButton(strings.save).performClick()
        compose.waitForIdle()
        assertEquals("trabajo.training", vm.review!!.rows.single().categoryKey)
    }

    @Test
    fun individualStepDefaultsToPendingMovementsAndMarksWhatIsMissing() {
        val vm = viewModel()
        val rows = listOf(
            rowDto(
                id = "r1",
                concept = "BIZUM A MARIA",
                categoryKey = null,
                nature = null,
                recurring = null,
                costType = null,
                beneficiary = null,
                reimbursable = null,
            ).copy(categoryVariable = true),
            rowDto(
                id = "r2",
                concept = "BIZUM A MARIA",
                nature = null,
            ).copy(categoryVariable = true),
            rowDto(id = "r3", concept = "BIZUM A MARIA").copy(categoryVariable = true),
        )
        openReview(vm, rows, step = FINANCES_REVIEW_STEP_CONFIRM)
        val key = financesConceptKey(vm.review!!.rows.first())
        vm.updateReview {
            it.withIndividualConcept(key).withStep(FINANCES_REVIEW_STEP_INDIVIDUAL)
        }
        render(vm)
        compose.onNodeWithTag("finances-individual-pending-jump").assertExists()
        compose.onNodeWithText("Pendientes (2)", substring = true).assertExists()
        compose.onNodeWithText("Todos (3)", substring = true).assertExists()
        compose.onNodeWithTag("review-row-r1").assertExists()
        compose.onNodeWithTag("review-row-r2").assertExists()
        compose.onNodeWithTag("finances-row-missing-r1").assertExists()
        compose.onNodeWithTag("finances-row-missing-r2").assertExists()
        compose.onNodeWithTag("review-row-r3").assertDoesNotExist()

        compose.onNodeWithTag("finances-individual-show-all").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("review-row-r3").assertExists()
        compose.onNodeWithTag("finances-individual-pending-jump").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("review-row-r3").assertDoesNotExist()
        compose.onNodeWithTag("review-row-r1").assertExists()
    }

    @Test
    fun individualMovementCardShowsClassificationChipsInStepThree() {
        val vm = viewModel()
        openReview(vm, listOf(rowDto()), step = FINANCES_REVIEW_STEP_CONFIRM)
        val key = financesConceptKey(vm.review!!.rows.single())
        vm.updateReview {
            it.withIndividualConcept(key).withStep(FINANCES_REVIEW_STEP_INDIVIDUAL)
        }
        render(vm)
        compose.onNodeWithTag("finances-row-classification-r1-category")
            .assertTextContains("Supermercado", substring = true)
        compose.onNodeWithTag("finances-row-classification-r1-attr-nature")
            .assertTextContains(strings.financesNatureOneOff, substring = true)
    }
}
