package com.rferic.zero27apps.ui.papers

import com.rferic.zero27apps.papers.local.PaperQrClassifier
import com.rferic.zero27apps.papers.local.PaperQrKind
import com.rferic.zero27apps.ui.i18n.AppStrings
import org.junit.Assert.assertEquals
import org.junit.Test

class PaperQrMessagesTest {
    @Test
    fun `type labels cover web, wallet, text, boarding pass and rejected schemes`() {
        val es = AppStrings.es
        val en = AppStrings.en
        assertEquals("Enlace web", paperQrTypeLabel(PaperQrClassifier.classify("https://example.com"), es))
        assertEquals("Web link", paperQrTypeLabel(PaperQrClassifier.classify("https://example.com"), en))
        assertEquals(
            "Google Wallet save link",
            paperQrTypeLabel(PaperQrClassifier.classify("https://pay.google.com/gp/v/save/x"), en),
        )
        assertEquals("Texto", paperQrTypeLabel(PaperQrClassifier.classify("hello"), es))
        assertEquals(
            "Boarding pass (BCBP)",
            paperQrTypeLabel(
                PaperQrClassifier.classify("M1ANA/DEMO E1MADBCN" + "0".repeat(50)),
                en,
            ),
        )
        assertEquals(
            "Enlace no admitido",
            paperQrTypeLabel(PaperQrClassifier.classify("file:///etc/passwd"), es),
        )
    }

    @Test
    fun `confirmation bodies carry the host placeholder in every locale`() {
        val locales = listOf(
            AppStrings.en, AppStrings.es, AppStrings.ca, AppStrings.gl, AppStrings.eu,
            AppStrings.pt, AppStrings.fr, AppStrings.it, AppStrings.de,
        )
        for (strings in locales) {
            val open = strings.paperQrOpenConfirmBody.replace("{host}", "example.com")
            assertEquals(true, open.contains("example.com"))
            val wallet = strings.paperQrWalletConfirmBody.replace("{host}", "pay.google.com")
            assertEquals(true, wallet.contains("pay.google.com"))
        }
    }

    @Test
    fun `plain text kind is not confused with unsupported schemes`() {
        assertEquals(PaperQrKind.TEXT, PaperQrClassifier.classify("Time: 10:30").kind)
    }
}
