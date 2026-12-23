package com.rferic.zero27apps.papers.local

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PaperQrCropModelTest {
    private val json = Json {
        encodeDefaults = false
        explicitNulls = false
        ignoreUnknownKeys = true
    }

    @Test
    fun `crop serializes normalized bounds and rotation and round trips`() {
        val crop = PaperQrCrop(left = 0.1f, top = 0.2f, right = 0.6f, bottom = 0.8f, rotation = 90)
        val encoded = json.encodeToString(PaperQrCrop.serializer(), crop)
        assertTrue(encoded.contains("\"left\":0.1"))
        assertTrue(encoded.contains("\"rotation\":90"))
        assertEquals(crop, json.decodeFromString(PaperQrCrop.serializer(), encoded))

        val upright = encoded.replace(",\"rotation\":90", "")
        val decoded = json.decodeFromString(PaperQrCrop.serializer(), upright)
        assertEquals(crop.copy(rotation = 0), decoded)
    }

    @Test
    fun `sanitized clamps bounds and drops empty or non-finite rects`() {
        val clamped = PaperQrCrop(-0.2f, -0.1f, 1.4f, 1.2f, 450).sanitized()
        assertEquals(PaperQrCrop(0f, 0f, 1f, 1f, 90), clamped)

        assertNull(PaperQrCrop(0.5f, 0.5f, 0.5f, 0.8f).sanitized())
        assertNull(PaperQrCrop(0.5f, 0.8f, 0.9f, 0.2f).sanitized())
        assertNull(PaperQrCrop(Float.NaN, 0.1f, 0.9f, 0.9f).sanitized())
        assertNull(PaperQrCrop(0.1f, 0.1f, Float.POSITIVE_INFINITY, 0.9f).sanitized())
        assertEquals(0, PaperQrCrop(0.1f, 0.1f, 0.9f, 0.9f, 45).sanitized()?.rotation)
    }

    @Test
    fun `legacy attachment json without qr crop still decodes and new json stores it`() {
        val legacy = json.decodeFromString(
            PaperAttachment.serializer(),
            """{"documentId":"doc-1","attachmentId":"att-1","kind":"photo","mime":"image/jpeg","size":10,"createdAt":1,"qr":true}""",
        )
        assertTrue(legacy.qr)
        assertNull(legacy.qrCrop)

        val crop = PaperQrCrop(0.2f, 0.3f, 0.7f, 0.8f, 180)
        val withCrop = legacy.copy(qrCrop = crop)
        val encoded = json.encodeToString(PaperAttachment.serializer(), withCrop)
        assertTrue(encoded.contains("\"qrCrop\""))
        assertEquals(withCrop, json.decodeFromString(PaperAttachment.serializer(), encoded))

        val plain = legacy.copy(qr = false, qrCrop = null)
        val encodedPlain = json.encodeToString(PaperAttachment.serializer(), plain)
        assertFalse(encodedPlain.contains("\"qrCrop\""))
    }
}
