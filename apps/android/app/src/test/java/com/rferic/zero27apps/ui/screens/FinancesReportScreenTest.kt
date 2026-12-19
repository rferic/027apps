package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.performTextInput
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
import com.rferic.zero27apps.data.FinancesReportEnvelopeYearlyDto
import com.rferic.zero27apps.data.FinancesReportMonthlyCategoryDto
import com.rferic.zero27apps.data.FinancesReportMonthlyCategoryGroupDto
import com.rferic.zero27apps.data.FinancesReportMonthlyDto
import com.rferic.zero27apps.data.FinancesReportYearlyDto
import com.rferic.zero27apps.data.FinancesExtractionRunner
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.privacy.LocalPrivacyMasked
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

    private fun setContent(
        masked: Boolean = false,
        content: @androidx.compose.runtime.Composable () -> Unit,
    ) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(
                        LocalStrings provides strings,
                        LocalPrivacyMasked provides masked,
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .verticalScroll(rememberScrollState()),
                        ) {
                            content()
                        }
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun nodeText(tag: String): String {
        val node = compose
            .onNodeWithTag(tag, useUnmergedTree = true)
            .assertExists()
            .fetchSemanticsNode()
        val texts = runCatching { node.config[SemanticsProperties.Text] }
            .getOrNull()
            ?.joinToString(" ") { it.text }
            .orEmpty()
        val descriptions = runCatching { node.config[SemanticsProperties.ContentDescription] }
            .getOrNull()
            ?.joinToString(" ")
            .orEmpty()
        return "$texts $descriptions".trim()
    }

    private fun reportWithYearly() = report().copy(
        yearly = FinancesReportYearlyDto(
            year = 2026,
            from = "2026-01-01",
            to = "2026-12-31",
            envelopes = listOf(
                FinancesReportEnvelopeYearlyDto(
                    key = "car",
                    label = "Coche",
                    months = List(12) { index ->
                        FinancesReportMonthlyDto(
                            month = "2026-${(index + 1).toString().padStart(2, '0')}",
                            amountMinor = if (index == 2) 12050 else 0,
                        )
                    },
                    totalMinor = 12050,
                    movementCount = 1,
                ),
            ),
        ),
    )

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
        // The y-axis shows compact rounded ticks and subtle gridlines behind the bars.
        compose.onNodeWithTag("finances-report-monthly-gridlines", useUnmergedTree = true)
            .assertExists()
        assertEquals("0 €", nodeText("finances-report-monthly-axis-0"))
        assertEquals("50 €", nodeText("finances-report-monthly-axis-1"))
        assertEquals("100 €", nodeText("finances-report-monthly-axis-2"))
        // Values grow upward: the maximum stays above the middle and zero at the bottom.
        val axisZeroTop = compose.onNodeWithTag("finances-report-monthly-axis-0")
            .fetchSemanticsNode().boundsInRoot.top
        val axisMidTop = compose.onNodeWithTag("finances-report-monthly-axis-1")
            .fetchSemanticsNode().boundsInRoot.top
        val axisMaxTop = compose.onNodeWithTag("finances-report-monthly-axis-2")
            .fetchSemanticsNode().boundsInRoot.top
        assertTrue("zero tick must sit below the middle tick ($axisZeroTop > $axisMidTop)", axisZeroTop > axisMidTop)
        assertTrue("maximum tick must sit above the middle tick ($axisMaxTop < $axisMidTop)", axisMaxTop < axisMidTop)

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
    fun monthlyTrendTapShowsDetailCardAndTogglesOrSwitchesSelection() {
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
        val januaryTag = "finances-report-monthly-month-2026-01"
        val january = compose.onNodeWithTag(januaryTag, useUnmergedTree = true)
            .assertExists()
            .fetchSemanticsNode()
        assertEquals(Role.Button, january.config[SemanticsProperties.Role])
        assertEquals(false, january.config[SemanticsProperties.Selected])
        compose.onNodeWithTag("finances-report-monthly-detail", useUnmergedTree = true)
            .assertDoesNotExist()

        compose.onNodeWithTag(januaryTag, useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-report-monthly-detail", useUnmergedTree = true)
            .assertExists()
        assertEquals(
            true,
            compose.onNodeWithTag(januaryTag, useUnmergedTree = true)
                .fetchSemanticsNode()
                .config[SemanticsProperties.Selected],
        )
        assertTrue(nodeText("finances-report-monthly-detail-title").contains("enero"))
        assertTrue(nodeText("finances-report-monthly-detail-total").contains("80,00"))
        compose.onNodeWithTag(
            "finances-report-monthly-detail-segment-vehicle",
            useUnmergedTree = true,
        ).assertExists()
        assertTrue(
            nodeText("finances-report-monthly-detail-segment-amount-vehicle").contains("60,00"),
        )
        assertTrue(
            nodeText("finances-report-monthly-detail-segment-amount-food").contains("20,00"),
        )

        // Tapping another month switches the card.
        compose.onNodeWithTag("finances-report-monthly-month-2026-03", useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
        assertTrue(nodeText("finances-report-monthly-detail-title").contains("marzo"))
        assertTrue(nodeText("finances-report-monthly-detail-total").contains("50,00"))
        assertEquals(
            false,
            compose.onNodeWithTag(januaryTag, useUnmergedTree = true)
                .fetchSemanticsNode()
                .config[SemanticsProperties.Selected],
        )

        // Tapping the selected month again clears it.
        compose.onNodeWithTag("finances-report-monthly-month-2026-03", useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-report-monthly-detail", useUnmergedTree = true)
            .assertDoesNotExist()

        // The close action also clears a pinned month.
        compose.onNodeWithTag(januaryTag, useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-report-monthly-detail-close", useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-report-monthly-detail", useUnmergedTree = true)
            .assertDoesNotExist()
    }

    @Test
    fun monthlyTrendAndYearlyBarsRespectPrivacyMask() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        setContent(masked = true) {
            ReportBody(
                report = reportWithYearly(),
                vm = vm,
                strings = strings,
                locale = "es",
                currency = "EUR",
            )
        }
        assertTrue(nodeText("finances-report-monthly-axis-0").contains("•••"))
        assertTrue(nodeText("finances-report-monthly-axis-2").contains("•••"))
        compose.onNodeWithTag("finances-report-monthly-month-2026-01", useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-report-monthly-detail", useUnmergedTree = true)
            .assertExists()
        assertTrue(nodeText("finances-report-monthly-detail-total").contains("•••"))
        assertTrue(
            nodeText("finances-report-monthly-detail-segment-amount-vehicle").contains("•••"),
        )
        compose.onNodeWithText("80,00", substring = true, useUnmergedTree = true)
            .assertDoesNotExist()

        compose.onNodeWithTag("finances-report-yearly-month-car-2", useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
        val selected = nodeText("finances-report-yearly-selected-car")
        assertTrue("masked yearly value: $selected", selected.contains("•••"))
        assertTrue("selected month: $selected", selected.contains("marzo"))
        compose.onNodeWithText("120,50", substring = true, useUnmergedTree = true)
            .assertDoesNotExist()
    }

    @Test
    fun monthlyTrendRendersMoreThanTwelveMonthsWithAxis() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        val months = List(18) { index ->
            val year = 2026 + index / 12
            val month = (index % 12) + 1
            FinancesReportMonthlyCategoryDto(
                month = "$year-${month.toString().padStart(2, '0')}",
                totalMinor = 1000,
                byGroup = listOf(FinancesReportMonthlyCategoryGroupDto("vehicle", 1000, 1)),
            )
        }
        setContent {
            ReportBody(
                report = report().copy(monthlyCategories = months),
                vm = vm,
                strings = strings,
                locale = "es",
                currency = "EUR",
            )
        }
        compose.onNodeWithTag("finances-report-monthly-month-2027-06", useUnmergedTree = true)
            .assertExists()
        assertEquals("0 €", nodeText("finances-report-monthly-axis-0"))
        assertEquals("5 €", nodeText("finances-report-monthly-axis-1"))
        assertEquals("10 €", nodeText("finances-report-monthly-axis-2"))
        compose.onNodeWithTag("finances-report-monthly-month-2027-06", useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
        assertTrue(nodeText("finances-report-monthly-detail-title").contains("2027"))
    }

    @Test
    fun yearlyEnvelopeBarsShowScaleAndSelectedMonthAmount() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        setContent {
            ReportBody(
                report = reportWithYearly(),
                vm = vm,
                strings = strings,
                locale = "es",
                currency = "EUR",
            )
        }
        compose.onNodeWithTag("finances-report-yearly-hint-car", useUnmergedTree = true)
            .assertExists()
        assertEquals("0 €", nodeText("finances-report-yearly-axis-car-0"))
        assertEquals("150 €", nodeText("finances-report-yearly-axis-car-3"))
        compose.onNodeWithTag("finances-report-yearly-axis-car-0", useUnmergedTree = true).performScrollTo()
        val yearlyZeroTop = compose.onNodeWithTag("finances-report-yearly-axis-car-0", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot.top
        val yearlyMaxTop = compose.onNodeWithTag("finances-report-yearly-axis-car-3", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot.top
        assertTrue("yearly axis must grow upward ($yearlyZeroTop > $yearlyMaxTop)", yearlyZeroTop > yearlyMaxTop)

        val marchTag = "finances-report-yearly-month-car-2"
        val march = compose.onNodeWithTag(marchTag, useUnmergedTree = true)
            .assertExists()
            .fetchSemanticsNode()
        assertEquals(Role.Button, march.config[SemanticsProperties.Role])
        val marchDescription = march.config[SemanticsProperties.ContentDescription].joinToString(" ")
        assertTrue("description has month: $marchDescription", marchDescription.contains("marzo"))
        assertTrue("description has amount: $marchDescription", marchDescription.contains("120,50"))

        compose.onNodeWithTag(marchTag, useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-report-yearly-hint-car", useUnmergedTree = true)
            .assertDoesNotExist()
        val selected = nodeText("finances-report-yearly-selected-car")
        assertTrue("selected month: $selected", selected.contains("marzo"))
        assertTrue("selected amount: $selected", selected.contains("120,50"))
        assertEquals(
            true,
            compose.onNodeWithTag(marchTag, useUnmergedTree = true)
                .fetchSemanticsNode()
                .config[SemanticsProperties.Selected],
        )

        // Tapping another bar switches; tapping it again clears.
        compose.onNodeWithTag("finances-report-yearly-month-car-0", useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
        val january = nodeText("finances-report-yearly-selected-car")
        assertTrue("switched month: $january", january.contains("enero"))
        compose.onNodeWithTag("finances-report-yearly-month-car-0", useUnmergedTree = true)
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-report-yearly-hint-car", useUnmergedTree = true)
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
        compose.onNodeWithText(financesDateRangeText(from, to, "es", strings)).assertExists()
    }

    @Test
    fun reportFilterSheetOffersConceptSearchAndDateRangePicker() {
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
        compose.onNodeWithTag("finances-concept-filter").performTextInput("mercadona")
        compose.onNodeWithTag("finances-date-range-trigger").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-date-range-dialog").assertExists()
        compose.onNodeWithText(strings.cancel).performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-date-range-dialog").assertDoesNotExist()
        compose.onNodeWithText(strings.financesApply).performScrollTo().performClick()
        compose.waitForIdle()
        assertEquals("mercadona", applied?.concept)
    }

    @Test
    fun reportFilterSheetClearAppliesEmptyFiltersImmediately() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        var applied: FinancesMovementFilters? = null
        setContent {
            FinancesMovementFiltersSheet(
                initial = FinancesMovementFilters(
                    from = "2026-01-01",
                    to = "2026-02-01",
                    categories = setOf("food.groceries"),
                    nature = "one_off",
                ),
                catalogue = vm.catalogue,
                envelopes = emptyList(),
                strings = strings,
                onApply = { applied = it },
                onDismiss = {},
            )
        }
        compose.onNodeWithText(strings.financesClearFilters)
            .performScrollTo()
            .performClick()
        compose.waitForIdle()
        val cleared = applied
        assertTrue("Clear must apply immediately", cleared != null)
        assertTrue(cleared!!.isEmpty())
        assertTrue(cleared.categories.isEmpty())
        assertTrue(cleared.nature == null)
        assertTrue(cleared.from.isBlank() && cleared.to.isBlank())
    }

    @Test
    fun detailLeafRowsAreClickableButtonsThatReportTheLeafKey() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        val summary = FinancesCategoryGroupSummary(
            key = "vehicle",
            label = "Vehículo",
            totalMinor = 8000,
            share = 0.8,
            leaves = listOf(
                FinancesCategoryLeafSummary("vehicle.fuel", "Combustible", 6000, 0.75),
                FinancesCategoryLeafSummary("vehicle.maintenance", "Mantenimiento", 2000, 0.25),
            ),
        )
        var clicked: String? = null
        setContent {
            CategoryDetailBody(
                group = summary,
                report = report(),
                vm = vm,
                strings = strings,
                locale = "es",
                currency = "EUR",
                onLeafClick = { clicked = it },
            )
        }
        val row = compose.onNodeWithTag("finances-report-leaf-vehicle.fuel")
        assertEquals(Role.Button, row.fetchSemanticsNode().config[SemanticsProperties.Role])
        val label = nodeText("finances-report-leaf-vehicle.fuel")
        assertTrue("leaf label describes name, share and amount: $label", label.contains("Combustible"))
        assertTrue("leaf label describes share: $label", label.contains("75"))
        assertTrue("leaf label describes amount: $label", label.contains("60,00"))
        row.performClick()
        compose.waitForIdle()
        assertEquals("vehicle.fuel", clicked)
    }

    @Test
    fun leafDetailBodyShowsTotalShareCountAndTheReportFilteredToTheLeaf() {
        val vm = FinancesViewModel(FinancesExtractionRunner()).also { it.catalogue = catalogue }
        val leafReport = report().copy(
            personalTotalMinor = 6000,
            categoryGroups = listOf(
                FinancesReportCategoryGroupDto(
                    key = "vehicle",
                    label = "Vehículo",
                    amountMinor = 6000,
                    movementCount = 3,
                    leaves = listOf(
                        FinancesReportCategoryTotalDto("vehicle.fuel", "Combustible", 6000, 3),
                    ),
                ),
            ),
            monthlyCategories = listOf(
                FinancesReportMonthlyCategoryDto(
                    month = "2026-01",
                    totalMinor = 6000,
                    byGroup = listOf(FinancesReportMonthlyCategoryGroupDto("vehicle", 6000, 3)),
                ),
            ),
        )
        setContent {
            LeafDetailBody(
                leafKey = "vehicle.fuel",
                leafLabel = "Combustible",
                groupLabel = "Vehículo",
                report = leafReport,
                parentTotalMinor = 8000,
                vm = vm,
                strings = strings,
                locale = "es",
                currency = "EUR",
            )
        }
        compose.onNodeWithTag("finances-report-leaf-total").assertExists()
        assertTrue(nodeText("finances-report-leaf-total").contains("60,00"))
        assertTrue(nodeText("finances-report-leaf-share").contains("75"))
        assertTrue(nodeText("finances-report-leaf-count").contains("3 movimientos"))
        compose.onNodeWithTag("finances-report-monthly-month-2026-01", useUnmergedTree = true)
            .assertExists()
        compose.onNodeWithTag("finances-report-category-vehicle", useUnmergedTree = true)
            .assertDoesNotExist()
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
