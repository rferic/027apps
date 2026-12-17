package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.FinancesCatalogueDto
import com.rferic.zero27apps.data.FinancesCatalogueGroupDto
import com.rferic.zero27apps.data.FinancesCatalogueLeafDto
import com.rferic.zero27apps.data.FinancesRecurringSeriesDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FinancesRecurringStateTest {
    private val strings = AppStrings.es

    private val catalogue = FinancesCatalogueDto(
        groups = listOf(
            FinancesCatalogueGroupDto("leisure", "Ocio", 1, "violet", "sparkles"),
            FinancesCatalogueGroupDto("utilities", "Suministros", 2, "cyan", "plug"),
        ),
        leaves = listOf(
            FinancesCatalogueLeafDto("leisure.subscriptions", "leisure", "expense", "Streaming y suscripciones", 1, "tv"),
            FinancesCatalogueLeafDto("utilities.water", "utilities", "expense", "Agua", 2, "droplet"),
        ),
    )

    private fun series(overrides: FinancesRecurringSeriesDto.() -> FinancesRecurringSeriesDto = { this }) =
        FinancesRecurringSeriesDto(
            seriesKey = "netflix",
            label = "NETFLIX.COM",
            categoryKey = "leisure.subscriptions",
            groupKey = "leisure",
            source = "detected",
            status = "detected",
            occurrenceCount = 3,
            frequency = "monthly",
            priceChanged = false,
            priceTrend = "stable",
            nextEstimatedOn = "2026-12-15",
        ).overrides()

    @Test
    fun `labels frequencies, statuses and price trends in the profile locale`() {
        assertEquals("Semanal", financesRecurringFrequencyLabel("weekly", strings))
        assertEquals("Cada 2 semanas", financesRecurringFrequencyLabel("biweekly", strings))
        assertEquals("Mensual", financesRecurringFrequencyLabel("monthly", strings))
        assertEquals("Cada 3 meses", financesRecurringFrequencyLabel("quarterly", strings))
        assertEquals("Anual", financesRecurringFrequencyLabel("annual", strings))

        assertEquals("Detectado", financesRecurringStatusLabel("detected", strings))
        assertEquals("Confirmado", financesRecurringStatusLabel("confirmed", strings))
        assertEquals("Silenciado", financesRecurringStatusLabel("muted", strings))
        assertEquals("Marcado", financesRecurringSourceLabel("marked", strings))
        assertEquals("Detectado", financesRecurringSourceLabel("detected", strings))

        assertNull(financesRecurringPriceTrendLabel(series(), strings))
        assertEquals(
            "Precio subido",
            financesRecurringPriceTrendLabel(
                series {
                    copy(priceChanged = true, priceTrend = "increase")
                },
                strings,
            ),
        )
        assertEquals(
            "Precio bajado",
            financesRecurringPriceTrendLabel(
                series {
                    copy(priceChanged = true, priceTrend = "decrease")
                },
                strings,
            ),
        )
    }

    @Test
    fun `labels categories, occurrences and estimates`() {
        val subscription = series()
        assertEquals(
            "Streaming y suscripciones",
            financesRecurringCategoryLabel(subscription, catalogue, strings),
        )
        assertEquals(
            "Suministros",
            financesRecurringCategoryLabel(
                subscription.copy(categoryKey = "utilities.unknown", groupKey = "utilities"),
                catalogue,
                strings,
            ),
        )
        assertEquals("3 ocurrencias", financesRecurringOccurrencesText(3, strings))
        assertFalse(financesRecurringIsEstimated(subscription))
        assertTrue(financesRecurringIsEstimated(subscription.copy(source = "marked", occurrenceCount = 1)))
        assertFalse(financesRecurringIsEstimated(subscription.copy(source = "marked", occurrenceCount = 2)))
    }

    @Test
    fun `formats the estimated next date in the locale and falls back on malformed text`() {
        assertEquals("15 dic 2026", financesRecurringDateText("2026-12-15", "es"))
        assertEquals("not-a-date", financesRecurringDateText("not-a-date", "es"))
    }
}
