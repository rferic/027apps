package com.rferic.zero27apps.ui.papers

import com.rferic.zero27apps.papers.local.PaperExportImportError
import com.rferic.zero27apps.papers.local.PaperImportSummary
import com.rferic.zero27apps.ui.i18n.AppStrings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PaperExportImportMessagesTest {
    private val locales = listOf(
        AppStrings.en,
        AppStrings.es,
        AppStrings.ca,
        AppStrings.it,
        AppStrings.fr,
        AppStrings.de,
        AppStrings.pt,
        AppStrings.gl,
        AppStrings.eu,
    )

    @Test
    fun `every export-import error has a message in the nine locales`() {
        for (locale in locales) {
            for (error in PaperExportImportError.entries) {
                assertTrue(error.name, error.userMessage(locale).isNotBlank())
            }
        }
    }

    @Test
    fun `import summary reports restored, unmatched and skipped files`() {
        val full = paperImportSummaryLines(
            PaperImportSummary(restored = 2, unmatched = 1, skipped = 3),
            AppStrings.es,
        )
        assertEquals(
            listOf(
                "Archivos restaurados: 2",
                "Archivos sin documento visible (omitidos): 1",
                "Archivos omitidos (ya existían o superan el límite): 3",
            ),
            full,
        )
        val noneMatched = paperImportSummaryLines(
            PaperImportSummary(restored = 0, unmatched = 4, skipped = 0),
            AppStrings.en,
        )
        assertEquals(
            listOf(
                "Restored files: 0",
                "Files without a matching document (skipped): 4",
            ),
            noneMatched,
        )
    }

    @Test
    fun `import summary classifies clean success, partial and failure`() {
        assertEquals(
            PaperImportResultKind.SUCCESS,
            paperImportResult(PaperImportSummary(restored = 2, unmatched = 0, skipped = 0)).kind,
        )
        assertEquals(
            PaperImportResultKind.PARTIAL,
            paperImportResult(PaperImportSummary(restored = 2, unmatched = 1, skipped = 0)).kind,
        )
        assertEquals(
            PaperImportResultKind.PARTIAL,
            paperImportResult(PaperImportSummary(restored = 0, unmatched = 0, skipped = 2)).kind,
        )
        val failure = paperImportFailure("No se pudo leer")
        assertEquals(PaperImportResultKind.FAILURE, failure.kind)
        assertEquals("No se pudo leer", failure.error)
        assertTrue(failure.summary == null)
    }

    @Test
    fun `export success uses the exported count placeholder`() {
        val line = paperExportSuccessLine(3, AppStrings.es)
        assertEquals("Archivos exportados: 3", line)
        assertEquals("Exported files: 3", paperExportSuccessLine(3, AppStrings.en))
    }
}
