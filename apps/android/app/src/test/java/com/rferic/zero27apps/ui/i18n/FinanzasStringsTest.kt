package com.rferic.zero27apps.ui.i18n

import org.junit.Assert.assertEquals
import org.junit.Test

class FinanzasStringsTest {
    @Test
    fun `every shipped locale translates every Finanzas string`() {
        val english = finanzasEnglish.keys
        for (locale in listOf("es", "ca", "gl", "pt", "it", "fr", "de", "eu")) {
            val overrides = finanzasLocaleOverrides[locale]
            requireNotNull(overrides) { "missing locale $locale" }
            assertEquals("missing Finanzas strings in $locale", english, overrides.keys)
        }
    }

    @Test
    fun `the Spanish file-size message is the exact pre-upload copy`() {
        assertEquals(
            "El fichero supera los 4 MB. Divídelo por meses o expórtalo en CSV.",
            finanzasStrings("es").getValue("finanzasFileTooBig"),
        )
    }
}
