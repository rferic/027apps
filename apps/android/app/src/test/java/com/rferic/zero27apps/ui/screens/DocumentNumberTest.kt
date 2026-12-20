package com.rferic.zero27apps.ui.screens

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DocumentNumberTest {
    @Test
    fun `masked number shows only the last four characters`() {
        assertEquals("•••• 678Z", maskedDocumentNumber("678Z"))
        assertNull(maskedDocumentNumber(null))
        assertNull(maskedDocumentNumber(""))
        assertNull(maskedDocumentNumber("   "))
    }

    @Test
    fun `normalization matches the server and the field cap is 40`() {
        assertEquals("AB 1234 Z", normalizeDocumentNumberInput("  ab\t1234  z "))
        assertEquals("12345678Z", normalizeDocumentNumberInput("12345678z"))
        assertNull(normalizeDocumentNumberInput("   "))
        assertEquals(40, DOCUMENT_NUMBER_MAX_LENGTH)
    }
}
