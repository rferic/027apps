package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.ui.i18n.AppStrings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The power period is an API token (`monthly`), never what the reader sees.
 * The settings sheet used to paint it raw; this is the single mapping both the
 * group header and the sheet must use, in every shipped language.
 */
class PowerPeriodNameTest {
    @Test
    fun eachPeriodReadsInTheUsersLanguage() {
        val es = AppStrings.es
        assertEquals("Semanal", powerPeriodName("weekly", es))
        assertEquals("Mensual", powerPeriodName("monthly", es))
        assertEquals("Anual", powerPeriodName("yearly", es))
        assertEquals("Sin fin", powerPeriodName("infinite", es))
    }

    @Test
    fun theMappingIsTranslatedInEveryLanguage() {
        val catalogs = listOf(
            AppStrings.es,
            AppStrings.en,
            AppStrings.ca,
            AppStrings.pt,
            AppStrings.fr,
            AppStrings.it,
            AppStrings.de,
            AppStrings.gl,
            AppStrings.eu,
        )
        for (strings in catalogs) {
            for (period in listOf("weekly", "monthly", "yearly", "infinite")) {
                val name = powerPeriodName(period, strings)
                requireNotNull(name) { "no name for $period" }
                require(name != period) { "raw token leaked for $period" }
            }
        }
    }

    @Test
    fun anUnknownPeriodIsNotInvented() {
        assertNull(powerPeriodName("fortnightly", AppStrings.es))
        assertNull(powerPeriodName(null, AppStrings.es))
    }
}
