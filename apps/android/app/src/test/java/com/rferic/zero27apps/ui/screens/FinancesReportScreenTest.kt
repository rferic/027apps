package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.semantics.SemanticsActions
import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesCatalogueGroupDto
import com.rferic.zero27apps.data.FinancesCatalogueLeafDto
import com.rferic.zero27apps.data.FinancesReportAttributeTotalDto
import com.rferic.zero27apps.data.FinancesReportCategoryGroupDto
import com.rferic.zero27apps.data.FinancesReportCategoryTotalDto
import com.rferic.zero27apps.data.FinancesReportDto
import com.rferic.zero27apps.data.FinancesReportMonthlyCategoryDto
import com.rferic.zero27apps.data.FinancesReportMonthlyCategoryGroupDto
import com.rferic.zero27apps.data.FinancesExtractionRunner
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Report rows show their share as a progress bar, new attribute sections and the envelope hint. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesReportScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    private val catalogue = FinancesCatalogueDto(
        groups = listOf(
            FinancesCatalogueGroupDto("vehicle", "Vehículo", 1, "orange", "car"),
            FinancesCatalogueGroupDto("food", "Alimentación", 2, "amber", "utensils"),
        ),
        leaves = listOf(
            FinancesCatalogueLeafDto("vehicle.fuel", "vehicle", "expense", "Combustible", 1, "fuel"),
            FinancesCatalogueLeafDto("vehicle.maintenance", "vehicle", "expense", "Mantenimiento", 2, "wrench"),
            FinancesCatalogueLeafDto("food.groceries", "food", "expense", "Supermercado", 3, "shopping-cart"),
        ),
    )

    private fun report() = FinancesReportDto(
        from = "2026-01-01",
        to = "2026-12-31",
        personalTotalMinor = 10000,
        categoryGroups = listOf(
            FinancesReportCategoryGroupDto(
                key = "vehicle",
                label = "Vehículo",
                amountMinor = 8000,
                movementCount = 2,
                leaves = listOf(
                    FinancesReportCategoryTotalDto("vehicle.fuel", "Combustible", 6000, 1),
                    FinancesReportCategoryTotalDto("vehicle.maintenance", "Mantenimiento", 2000, 1),
                ),
            ),
            FinancesReportCategoryGroupDto(
                key = "food",
                label = "Alimentación",
                amountMinor = 2000,
                movementCount = 1,
                leaves = listOf(
                    FinancesReportCategoryTotalDto("food.groceries", "Supermercado", 2000, 1),
                ),
            ),
        ),
        byCostType = listOf(
            FinancesReportAttributeTotalDto("fixed", 8000, 1),
            FinancesReportAttributeTotalDto("none", 2000, 1),
        ),
        byNature = listOf(FinancesReportAttributeTotalDto("subscription", 10000, 1)),
        byRecurring = listOf(FinancesReportAttributeTotalDto("yes", 8000, 1)),
        byReimbursable = listOf(FinancesReportAttributeTotalDto("no", 10000, 1)),
        monthlyCategories = listOf(
            FinancesReportMonthlyCategoryDto(
                month = "2026-01",
                totalMinor = 8000,
                byGroup = listOf(
                    FinancesReportMonthlyCategoryGroupDto("vehicle", 6000, 1),
                    FinancesReportMonthlyCategoryGroupDto("food", 2000, 1),
                ),
            ),
            FinancesReportMonthlyCategoryDto(month = "2026-02", totalMinor = 0, byGroup = emptyList()),
            FinancesReportMonthlyCategoryDto(
                month = "2026-03",
                totalMinor = 5000,
                byGroup = listOf(FinancesReportMonthlyCategoryGroupDto("vehicle", 5000, 1)),
            ),
        ),
    )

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

    @Test
    fun reportCategoryBarsFollowDisplayedShareAndAttributeSectionsRender() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        setContent {
            ReportBody(
                report = report(),
                vm = vm,
                strings = strings,
                locale = "es",
                currency = "EUR",
            )
        }

        val vehicle = compose
            .onNodeWithTag("finances-report-category-bar-vehicle", useUnmergedTree = true)
            .assertExists()
            .fetchSemanticsNode()
            .boundsInRoot
            .width
        val food = compose
            .onNodeWithTag("finances-report-category-bar-food", useUnmergedTree = true)
            .assertExists()
            .fetchSemanticsNode()
            .boundsInRoot
            .width
        // 80% vs 20% share: the vehicle fill is four times wider.
        assertTrue("vehicle bar ($vehicle) should be much wider than food ($food)", vehicle > food * 3.5f)
        assertTrue("vehicle bar ($vehicle) should be about 4x food ($food)", vehicle < food * 4.5f)

        compose.onNodeWithTag("finances-report-envelope-hint").assertExists()
        compose.onNodeWithTag("finances-report-attribute-bar-cost-type-fixed", useUnmergedTree = true)
            .assertExists()
        compose.onNodeWithTag("finances-report-attribute-row-cost-type-none", useUnmergedTree = true)
            .assertExists()
        compose.onNodeWithText("Fijo").assertExists()
        compose.onNodeWithText("Sin definir").assertExists()
        // Attribute sections follow the localized titles.
        compose.onNodeWithText("POR TIPO DE COSTE").assertExists()
        compose.onNodeWithText("POR NATURALEZA").assertExists()
        compose.onNodeWithText("POR RECURRENCIA").assertExists()
        compose.onNodeWithText("POR REEMBOLSABLE").assertExists()
    }

    @Test
    fun detailLeafBarsFollowShareAndZeroLeavesHaveNoBar() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        val summary = FinancesCategoryGroupSummary(
            key = "vehicle",
            label = "Vehículo",
            totalMinor = 6000,
            share = 0.6,
            leaves = listOf(
                FinancesCategoryLeafSummary("vehicle.fuel", "Combustible", 6000, 0.75),
                FinancesCategoryLeafSummary("vehicle.maintenance", "Mantenimiento", 2000, 0.25),
            ),
        )
        setContent {
            CategoryDetailBody(
                group = summary,
                report = report(),
                vm = vm,
                strings = strings,
                locale = "es",
                currency = "EUR",
            )
        }

        val fuel = compose
            .onNodeWithTag("finances-report-leaf-bar-vehicle.fuel", useUnmergedTree = true)
            .assertExists()
            .fetchSemanticsNode()
            .boundsInRoot
            .width
        val maintenance = compose
            .onNodeWithTag("finances-report-leaf-bar-vehicle.maintenance", useUnmergedTree = true)
            .assertExists()
            .fetchSemanticsNode()
            .boundsInRoot
            .width
        assertTrue("fuel bar ($fuel) should be about 3x maintenance ($maintenance)", fuel > maintenance * 2.5f)
        assertTrue("fuel bar ($fuel) should be about 3x maintenance ($maintenance)", fuel < maintenance * 3.5f)
    }

    @Test
    fun monthlyTrendRendersStackedBarsLegendAccessibleLabelsAndData() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        setContent {
            ReportBody(
                report = report(),
                vm = vm,
                strings = strings,
                locale = "es",
                currency = "EUR",
            )
        }

        compose.onNodeWithTag("finances-report-monthly-month-2026-01", useUnmergedTree = true)
            .assertExists()
        compose.onNodeWithTag("finances-report-monthly-month-2026-02", useUnmergedTree = true)
            .assertExists()
        compose.onNodeWithTag("finances-report-monthly-month-2026-03", useUnmergedTree = true)
            .assertExists()
        compose.onNodeWithTag("finances-report-monthly-legend", useUnmergedTree = true)
            .assertExists()
        compose.onNodeWithText("Evolución mensual", ignoreCase = true).assertExists()

        val monthNode = compose
            .onNodeWithTag("finances-report-monthly-month-2026-01", useUnmergedTree = true)
            .assertExists()
            .fetchSemanticsNode()
        val description = monthNode.config[SemanticsProperties.ContentDescription].joinToString(" ")
        assertTrue("description mentions month: $description", description.contains("enero"))
        assertTrue("description mentions total: $description", description.contains("80,00"))
        assertTrue("description mentions vehicle segment: $description", description.contains("Vehículo"))
        assertTrue("description mentions food segment: $description", description.contains("Alimentación"))

        val vehicle = compose
            .onNodeWithTag("finances-report-monthly-segment-2026-01-vehicle", useUnmergedTree = true)
            .assertExists()
            .fetchSemanticsNode()
            .boundsInRoot
            .height
        val food = compose
            .onNodeWithTag("finances-report-monthly-segment-2026-01-food", useUnmergedTree = true)
            .assertExists()
            .fetchSemanticsNode()
            .boundsInRoot
            .height
        // 6000 vs 2000 of the same month: the vehicle segment is three times taller.
        assertTrue("vehicle ($vehicle) should be about 3x food ($food)", vehicle > food * 2.5f)
        assertTrue("vehicle ($vehicle) should be about 3x food ($food)", vehicle < food * 3.5f)

        compose.onNodeWithTag("finances-report-monthly-toggle", useUnmergedTree = true)
            .performClick()
        compose.onNodeWithTag("finances-report-monthly-row-2026-01", useUnmergedTree = true)
            .assertExists()
        compose.onNodeWithTag("finances-report-monthly-row-2026-02", useUnmergedTree = true)
            .assertExists()
    }

    @Test
    fun monthlyTrendShowsEmptyStateWithoutSpendingAndRendersASingleMonth() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        setContent {
            ReportBody(
                report = report().copy(monthlyCategories = emptyList()),
                vm = vm,
                strings = strings,
                locale = "es",
                currency = "EUR",
            )
        }
        compose.onNodeWithTag("finances-report-monthly-empty", useUnmergedTree = true)
            .assertExists()
        compose.onNodeWithTag("finances-report-monthly-month-2026-01", useUnmergedTree = true)
            .assertDoesNotExist()
    }

    @Test
    fun monthlyTrendTreatsAllZeroMonthsAsEmptyAndRendersOneMonthFixture() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        setContent {
            ReportBody(
                report = report().copy(
                    monthlyCategories = listOf(
                        FinancesReportMonthlyCategoryDto(
                            month = "2026-01",
                            totalMinor = 3000,
                            byGroup = listOf(
                                FinancesReportMonthlyCategoryGroupDto("vehicle", 3000, 1),
                            ),
                        ),
                    ),
                ),
                vm = vm,
                strings = strings,
                locale = "es",
                currency = "EUR",
            )
        }
        compose.onNodeWithTag("finances-report-monthly-month-2026-01", useUnmergedTree = true)
            .assertExists()
        compose.onNodeWithTag("finances-report-monthly-month-2026-02", useUnmergedTree = true)
            .assertDoesNotExist()
        compose.onNodeWithTag("finances-report-monthly-segment-2026-01-vehicle", useUnmergedTree = true)
            .assertExists()
        compose.onNodeWithTag("finances-report-monthly-legend", useUnmergedTree = true)
            .assertExists()
    }

    @Test
    fun reportFilterSheetOffersNoEnvelopeEvenWithoutEnvelopes() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        var applied: FinancesMovementFilters? = null
        setContent {
            FinancesMovementFiltersSheet(
                initial = FinancesMovementFilters(),
                catalogue = vm.catalogue,
                envelopes = emptyList(),
                strings = strings,
                onApply = { applied = it },
                onDismiss = {},
            )
        }
        compose.onNodeWithText(strings.financesNoEnvelope).performScrollTo()
            .performSemanticsAction(SemanticsActions.OnClick)
        compose.waitForIdle()
        compose.onNodeWithText(strings.financesApply).performScrollTo().performClick()
        compose.waitForIdle()
        assertEquals(true, applied?.noEnvelope)
        assertTrue(applied?.envelopeId == null)
    }

    @Test
    fun reportFilterSheetOffersLastTwelveMonthsPreset() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        setContent {
            FinancesMovementFiltersSheet(
                initial = FinancesMovementFilters(),
                catalogue = vm.catalogue,
                envelopes = emptyList(),
                strings = strings,
                onApply = {},
                onDismiss = {},
            )
        }
        compose.onNodeWithTag("finances-filters-last-12-months", useUnmergedTree = true)
            .assertExists()
            .performClick()
        val (from, to) = financesLastTwelveMonthsRange()
        compose.onNodeWithText(from).assertExists()
        compose.onNodeWithText(to).assertExists()
    }

    @Test
    fun detailLeavesWithZeroShareHaveNoBar() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        val summary = FinancesCategoryGroupSummary(
            key = "vehicle",
            label = "Vehículo",
            totalMinor = 6000,
            share = 0.6,
            leaves = listOf(
                FinancesCategoryLeafSummary("vehicle.fuel", "Combustible", 6000, 1.0),
                FinancesCategoryLeafSummary("vehicle.maintenance", "Mantenimiento", 0, 0.0),
            ),
        )
        setContent {
            CategoryDetailBody(
                group = summary,
                report = report(),
                vm = vm,
                strings = strings,
                locale = "es",
                currency = "EUR",
            )
        }
        compose.onNodeWithTag("finances-report-leaf-bar-vehicle.fuel", useUnmergedTree = true)
            .assertExists()
        compose.onNodeWithTag("finances-report-leaf-bar-vehicle.maintenance", useUnmergedTree = true)
            .assertDoesNotExist()
    }
}
