package com.rferic.zero27apps.papers.local

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PaperMimeSnifferTest {
    @Test
    fun `accepts PDF and common raster images by content`() {
        assertEquals("application/pdf", PaperMimeSniffer.canonicalMime("%PDF-1.7\n".encodeToByteArray()))
        assertEquals(
            "image/jpeg",
            PaperMimeSniffer.canonicalMime(byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte())),
        )
        assertEquals(
            "image/png",
            PaperMimeSniffer.canonicalMime(
                byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A),
            ),
        )
        assertEquals("image/gif", PaperMimeSniffer.canonicalMime("GIF89a....".encodeToByteArray()))
        assertEquals(
            "image/webp",
            PaperMimeSniffer.canonicalMime("RIFF\u0000\u0000\u0000\u0000WEBPVP8 ".encodeToByteArray()),
        )
        assertEquals("image/bmp", PaperMimeSniffer.canonicalMime(byteArrayOf(0x42, 0x4D, 0x00)))
        assertEquals(
            "image/heic",
            PaperMimeSniffer.canonicalMime(byteArrayOf(0, 0, 0, 24) + "ftypheic".encodeToByteArray()),
        )
        assertEquals(
            "image/avif",
            PaperMimeSniffer.canonicalMime(byteArrayOf(0, 0, 0, 24) + "ftypavif".encodeToByteArray()),
        )
    }

    @Test
    fun `rejects everything else`() {
        assertNull(PaperMimeSniffer.canonicalMime(ByteArray(0)))
        assertNull(PaperMimeSniffer.canonicalMime("hello world".encodeToByteArray()))
        assertNull(PaperMimeSniffer.canonicalMime("PK\u0003\u0004zip".encodeToByteArray()))
        assertNull(PaperMimeSniffer.canonicalMime("<svg xmlns=...>".encodeToByteArray()))
        assertNull(
            PaperMimeSniffer.canonicalMime(byteArrayOf(0, 0, 0, 24) + "ftypmp42".encodeToByteArray()),
        )
    }

    @Test
    fun `mime policy allows only images and PDF and maps kind`() {
        assertTrue(PaperAttachmentMimes.isAccepted("application/pdf"))
        assertTrue(PaperAttachmentMimes.isAccepted("image/jpeg"))
        assertTrue(PaperAttachmentMimes.isAccepted("image/webp"))
        assertFalse(PaperAttachmentMimes.isAccepted("text/plain"))
        assertFalse(PaperAttachmentMimes.isAccepted("application/zip"))
        assertEquals("image/jpeg", PaperAttachmentMimes.normalize("image/jpg"))
        assertEquals("image/jpeg", PaperAttachmentMimes.normalize("IMAGE/JPG; charset=x"))
        assertNull(PaperAttachmentMimes.normalize(null))
        assertEquals(PaperAttachmentKind.FILE, PaperAttachmentMimes.kindOf("application/pdf"))
        assertEquals(PaperAttachmentKind.PHOTO, PaperAttachmentMimes.kindOf("image/png"))
    }
}

class PaperPhotoSessionTest {
    @Test
    fun `counts captured photos and discards any before saving`() {
        var sequence = 0
        val session = PaperPhotoSession(newPhotoId = { "p-${++sequence}" }, maxPhotos = 3)
        val first = session.add(byteArrayOf(1))
        val second = session.add(byteArrayOf(2))
        val third = session.add(byteArrayOf(3))
        assertEquals(3, session.count)
        assertEquals(listOf("p-1", "p-2", "p-3"), session.photos.map { it.id })

        assertTrue(session.discard(second.id))
        assertEquals(listOf(first, third), session.snapshot())
        assertEquals(2, session.count)
        assertFalse(session.discard("unknown"))

        val full = PaperPhotoSession(maxPhotos = 1, newPhotoId = { "only" })
        full.add(byteArrayOf(1))
        val error = org.junit.Assert.assertThrows(PaperAttachmentException::class.java) {
            full.add(byteArrayOf(2))
        }
        assertEquals(PaperAttachmentError.TOO_MANY_ATTACHMENTS, error.error)
        val empty = org.junit.Assert.assertThrows(PaperAttachmentException::class.java) {
            full.discard("only")
            full.add(ByteArray(0))
        }
        assertEquals(PaperAttachmentError.EMPTY_FILE, empty.error)

        full.clear()
        assertEquals(0, full.count)
        assertEquals(2, session.snapshot().size)
        session.add(byteArrayOf(4))
        assertEquals(3, session.count)
    }
}

class PaperLimitsTest {
    @Test
    fun `limits are 20 attachments and 20 MB`() {
        assertEquals(20, PAPER_MAX_ATTACHMENTS_PER_DOCUMENT)
        assertEquals(20L * 1024L * 1024L, PAPER_MAX_ATTACHMENT_BYTES)
    }

    @Test
    fun `compressor constants are 2048 px and quality 85`() {
        assertEquals(2048, PaperPhotoCompressor.MAX_DIMENSION)
        assertEquals(85, PaperPhotoCompressor.JPEG_QUALITY)
    }
}
