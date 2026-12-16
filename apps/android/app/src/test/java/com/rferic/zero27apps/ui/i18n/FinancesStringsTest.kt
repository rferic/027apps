package com.rferic.zero27apps.ui.i18n

import org.junit.Assert.assertEquals
import org.junit.Test

class FinancesStringsTest {
    @Test
    fun `every shipped locale translates every Finances string`() {
        val english = financesEnglish.keys
        for (locale in listOf("es", "ca", "gl", "pt", "it", "fr", "de", "eu")) {
            val overrides = financesLocaleOverrides[locale]
            requireNotNull(overrides) { "missing locale $locale" }
            assertEquals("missing Finances strings in $locale", english, overrides.keys)
        }
    }

    @Test
    fun `every shipped locale carries the extraction progress hint`() {
        for (locale in listOf("en", "es", "ca", "gl", "eu", "pt", "fr", "it", "de")) {
            val hint = financesStrings(locale)["financesExtractingHint"]
            require(!hint.isNullOrBlank()) { "missing extraction hint in $locale" }
        }
    }

    @Test
    fun `the Spanish file-size message is the exact pre-upload copy`() {
        assertEquals(
            "El fichero supera los 4 MB. Divídelo por meses o expórtalo en CSV.",
            financesStrings("es").getValue("financesFileTooBig"),
        )
    }
}
