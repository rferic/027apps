package com.rferic.zero27apps.ui.papers

import com.rferic.zero27apps.papers.local.PaperAttachmentError
import com.rferic.zero27apps.papers.local.PaperAttachmentMimes
import com.rferic.zero27apps.ui.i18n.AppStrings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PaperAttachmentMessagesTest {
    @Test
    fun `every error has a message in English and Spanish`() {
        for (error in PaperAttachmentError.entries) {
            assertTrue(error.name, error.userMessage(AppStrings.en).isNotBlank())
            assertTrue(error.name, error.userMessage(AppStrings.es).isNotBlank())
        }
    }

    @Test
    fun `localized file labels and lock warning match the spec copy`() {
        val es = AppStrings.es
        assertEquals("Hacer foto", es.paperAttachmentTakePhoto)
        assertEquals("Elegir archivo", es.paperAttachmentChooseFile)
        assertEquals(
            "Configura un bloqueo de pantalla para guardar archivos",
            es.paperAttachmentScreenLockRequired,
        )
        assertEquals(
            "Configura un bloqueo de pantalla para guardar archivos",
            PaperAttachmentError.SCREEN_LOCK_REQUIRED.userMessage(es),
        )
        assertEquals("Solo se admiten fotos, imágenes y archivos PDF", es.paperAttachmentTypeUnsupported)
        assertTrue(es.paperAttachmentPhotoCount.contains("{count}"))
        assertEquals("3", es.paperAttachmentPhotoCount.replace("{count}", "3").substringAfter(": "))
        assertEquals("Enviar documento", es.paperAttachmentShare)
        assertEquals(
            "Este documento no tiene archivos para enviar",
            PaperAttachmentError.NO_ATTACHMENTS.userMessage(es),
        )
        assertEquals(
            "No hay ninguna app disponible para enviar archivos",
            PaperAttachmentError.NO_SHARE_TARGET.userMessage(es),
        )
    }

    @Test
    fun `file warnings never mention the server or uploading`() {
        val forbidden = Regex("subir|servidor|upload|server", RegexOption.IGNORE_CASE)
        for (error in PaperAttachmentError.entries) {
            val english = error.userMessage(AppStrings.en)
            val spanish = error.userMessage(AppStrings.es)
            assertFalse(english, forbidden.containsMatchIn(english))
            assertFalse(spanish, forbidden.containsMatchIn(spanish))
        }
        assertFalse(
            PaperAttachmentMimes.PDF.startsWith("image/"),
        )
    }
}
