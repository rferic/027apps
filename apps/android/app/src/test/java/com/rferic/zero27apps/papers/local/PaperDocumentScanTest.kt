package com.rferic.zero27apps.papers.local

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class PaperDocumentScanTest {
    private fun jpeg(tag: Int, size: Int = 4): ByteArray =
        byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), tag.toByte()) +
            ByteArray((size - 4).coerceAtLeast(0))

    @Test
    fun `maps one JPEG input per scanned page in order`() {
        val first = jpeg(1, 16)
        val second = jpeg(2, 32)

        val inputs = PaperDocumentScan.mapPages(listOf(first, second), remainingSlots = 3)

        assertEquals(2, inputs.size)
        assertEquals(PaperAttachmentMimes.JPEG, inputs[0].mime)
        assertEquals(PaperAttachmentMimes.JPEG, inputs[1].mime)
        assertArrayEquals(first, inputs[0].bytes)
        assertArrayEquals(second, inputs[1].bytes)
        assertNull(inputs[0].originalName)
        assertNull(inputs[1].originalName)
        assertFalse(inputs[0].qrType)
        assertFalse(inputs[1].qrType)
    }

    @Test
    fun `propagates the explicit QR type to every scanned page`() {
        val inputs = PaperDocumentScan.mapPages(
            listOf(jpeg(1), jpeg(2)),
            remainingSlots = 2,
            qrType = true,
        )
        assertTrue(inputs.all { it.qrType })
    }

    @Test
    fun `rejects an empty scanned page with the existing empty error`() {
        val failure = assertThrows(PaperAttachmentException::class.java) {
            PaperDocumentScan.mapPages(listOf(jpeg(1), ByteArray(0)), remainingSlots = 2)
        }
        assertEquals(PaperAttachmentError.EMPTY_FILE, failure.error)
    }

    @Test
    fun `rejects a scanned page over 20 MB with the existing size error`() {
        val oversized = ByteArray((PAPER_MAX_ATTACHMENT_BYTES + 1).toInt())
        val failure = assertThrows(PaperAttachmentException::class.java) {
            PaperDocumentScan.mapPages(listOf(oversized), remainingSlots = 2)
        }
        assertEquals(PaperAttachmentError.FILE_TOO_LARGE, failure.error)
    }

    @Test
    fun `rejects more scanned pages than remaining slots with the existing count error`() {
        val failure = assertThrows(PaperAttachmentException::class.java) {
            PaperDocumentScan.mapPages(
                listOf(jpeg(1), jpeg(2), jpeg(3)),
                remainingSlots = 2,
            )
        }
        assertEquals(PaperAttachmentError.TOO_MANY_ATTACHMENTS, failure.error)
    }

    @Test
    fun `a cancelled scanner result is a clean cancellation without inputs or error`() {
        val outcome = PaperDocumentScan.fromScanResult(
            resultOk = false,
            pages = listOf(jpeg(1)),
            remainingSlots = 3,
        )
        assertEquals(PaperScanOutcome.Cancelled, outcome)
    }

    @Test
    fun `an OK result with no pages is treated as cancellation`() {
        val outcome = PaperDocumentScan.fromScanResult(
            resultOk = true,
            pages = emptyList(),
            remainingSlots = 3,
        )
        assertEquals(PaperScanOutcome.Cancelled, outcome)
    }

    @Test
    fun `an OK result maps JPEG pages to attachment inputs`() {
        val page = jpeg(7, 24)
        val outcome = PaperDocumentScan.fromScanResult(
            resultOk = true,
            pages = listOf(page),
            remainingSlots = 1,
            qrType = true,
        )
        val pages = outcome as PaperScanOutcome.Pages
        assertEquals(1, pages.inputs.size)
        assertArrayEquals(page, pages.inputs.single().bytes)
        assertEquals(PaperAttachmentMimes.JPEG, pages.inputs.single().mime)
        assertTrue(pages.inputs.single().qrType)
    }

    @Test
    fun `an OK result over the available slots fails with the existing count error`() {
        val outcome = PaperDocumentScan.fromScanResult(
            resultOk = true,
            pages = listOf(jpeg(1), jpeg(2)),
            remainingSlots = 1,
        )
        assertEquals(
            PaperScanOutcome.Failed(PaperAttachmentError.TOO_MANY_ATTACHMENTS),
            outcome,
        )
    }

    @Test
    fun `scanner is attempted only with Google Play services`() {
        assertTrue(PaperDocumentScannerPolicy.shouldAttemptScan(playServicesAvailable = true))
        assertFalse(PaperDocumentScannerPolicy.shouldAttemptScan(playServicesAvailable = false))
        assertNull(
            PaperDocumentScannerPolicy.fallbackReason(
                playServicesAvailable = true,
                startIntentSucceeded = true,
                activityResolved = true,
            ),
        )
    }

    @Test
    fun `fallback reasons cover missing Play services, failed start intent and unresolved activity`() {
        assertEquals(
            PaperScannerFallbackReason.PLAY_SERVICES_UNAVAILABLE,
            PaperDocumentScannerPolicy.fallbackReason(
                playServicesAvailable = false,
                startIntentSucceeded = true,
                activityResolved = true,
            ),
        )
        assertEquals(
            PaperScannerFallbackReason.START_INTENT_FAILED,
            PaperDocumentScannerPolicy.fallbackReason(
                playServicesAvailable = true,
                startIntentSucceeded = false,
                activityResolved = true,
            ),
        )
        assertEquals(
            PaperScannerFallbackReason.ACTIVITY_UNRESOLVED,
            PaperDocumentScannerPolicy.fallbackReason(
                playServicesAvailable = true,
                startIntentSucceeded = true,
                activityResolved = false,
            ),
        )
    }
}
