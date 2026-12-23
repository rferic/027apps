package com.rferic.zero27apps.papers.local

import android.app.Application
import android.content.Context
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File
import java.io.FileNotFoundException
import java.util.concurrent.TimeUnit
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class PaperAttachmentProviderTest {
    private lateinit var context: Context
    private lateinit var provider: PaperAttachmentProvider

    @Before
    fun setUp() {
        PaperPdfSessions.clear()
        context = org.robolectric.RuntimeEnvironment.getApplication()
        provider = Robolectric.setupContentProvider(
            PaperAttachmentProvider::class.java,
            PaperAttachmentOpener.authority(context),
        )
    }

    @After
    fun tearDown() {
        PaperPdfSessions.clear()
    }

    @Test
    fun `serves a PDF once and wipes the in-memory session when the client finishes`() {
        val pdf = "%PDF-1.7\nsecret-bytes".encodeToByteArray()
        val token = PaperPdfSessions.register("att-1", pdf)
        val uri = PaperAttachmentOpener.pdfUri(context, token)
        assertEquals("application/pdf", provider.getType(uri))

        val descriptor = provider.openFile(uri, "r")
        val downloaded = readComplete(descriptor, pdf.size)
        assertArrayEquals(pdf, downloaded)
        assertEquals(0, PaperPdfSessions.activeCount())
        assertNull(provider.getType(uri))
        assertThrows(FileNotFoundException::class.java) { provider.openFile(uri, "r") }
    }

    @Test
    fun `small PDFs are fully readable as soon as the provider returns the descriptor`() {
        val pdf = "%PDF-1.7\nsecret-bytes".encodeToByteArray()
        repeat(50) { index ->
            val token = PaperPdfSessions.register("att-$index", pdf)
            val uri = PaperAttachmentOpener.pdfUri(context, token)
            val descriptor = provider.openFile(uri, "r")
            val downloaded = ParcelFileDescriptor.AutoCloseInputStream(descriptor).use { it.readBytes() }
            assertArrayEquals("iteration $index", pdf, downloaded)
            assertEquals(0, PaperPdfSessions.activeCount())
        }
    }

    @Test
    fun `large PDFs are streamed completely without truncation`() {
        val pdf = "%PDF-1.7\n".encodeToByteArray() +
            ByteArray(200_000) { index -> (index % 251).toByte() }
        val token = PaperPdfSessions.register("att-large", pdf)
        val uri = PaperAttachmentOpener.pdfUri(context, token)

        val descriptor = provider.openFile(uri, "r")
        val downloaded = readComplete(descriptor, pdf.size)

        assertArrayEquals(pdf, downloaded)
        assertEquals(0, PaperPdfSessions.activeCount())
        assertNull(provider.getType(uri))
    }

    @Test
    fun `serves an image share session with mime, display name and size and wipes it once read`() {
        val image = ByteArray(12_000) { index -> (index % 211).toByte() }
        val token = PaperPdfSessions.registerAttachment(
            attachmentId = "att-image",
            bytes = image,
            mime = "image/jpeg",
            displayName = "Coche de Ana-1.jpg",
        )
        val uri = PaperAttachmentOpener.shareUri(context, token)
        assertEquals("image/jpeg", provider.getType(uri))

        val cursor = provider.query(uri, null, null, null, null)!!
        assertTrue(cursor.moveToFirst())
        assertEquals(
            "Coche de Ana-1.jpg",
            cursor.getString(cursor.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME)),
        )
        assertEquals(
            image.size.toLong(),
            cursor.getLong(cursor.getColumnIndexOrThrow(OpenableColumns.SIZE)),
        )
        cursor.close()

        val descriptor = provider.openFile(uri, "r")
        val downloaded = readComplete(descriptor, image.size)
        assertArrayEquals(image, downloaded)
        assertEquals(0, PaperPdfSessions.activeCount())
        assertNull(provider.getType(uri))
        assertNull(provider.query(uri, null, null, null, null))
        assertThrows(FileNotFoundException::class.java) { provider.openFile(uri, "r") }
    }

    @Test
    fun `serves a view path image session once with its mime and wipes it`() {
        val image = ByteArray(64) { index -> (index % 251).toByte() }
        val token = PaperPdfSessions.registerAttachment(
            attachmentId = "att-view",
            bytes = image,
            mime = "image/jpeg",
            displayName = "entrada.jpg",
        )
        val uri = PaperAttachmentOpener.viewUri(context, token)
        assertEquals("image/jpeg", provider.getType(uri))

        val descriptor = provider.openFile(uri, "r")
        val downloaded = readComplete(descriptor, image.size)
        assertArrayEquals(image, downloaded)
        assertEquals(0, PaperPdfSessions.activeCount())
        assertNull(provider.getType(uri))
    }

    @Test
    fun `query exposes the requested columns for PDF and share paths`() {
        val pdf = "%PDF-1.7\npdf-name".encodeToByteArray()
        val pdfToken = PaperPdfSessions.registerAttachment(
            attachmentId = "att-pdf",
            bytes = pdf,
            mime = PaperAttachmentMimes.PDF,
            displayName = "Pasaporte.pdf",
        )
        val pdfUri = PaperAttachmentOpener.pdfUri(context, pdfToken)
        val pdfCursor = provider.query(
            pdfUri,
            arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
            null,
            null,
            null,
        )!!
        assertTrue(pdfCursor.moveToFirst())
        assertEquals(
            "Pasaporte.pdf",
            pdfCursor.getString(pdfCursor.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME)),
        )
        assertEquals(
            pdf.size.toLong(),
            pdfCursor.getLong(pdfCursor.getColumnIndexOrThrow(OpenableColumns.SIZE)),
        )
        pdfCursor.close()

        val imageToken = PaperPdfSessions.registerAttachment(
            attachmentId = "att-png",
            bytes = byteArrayOf(1, 2, 3),
            mime = "image/png",
            displayName = null,
        )
        val imageUri = PaperAttachmentOpener.shareUri(context, imageToken)
        val nameOnly = provider.query(
            imageUri,
            arrayOf(OpenableColumns.DISPLAY_NAME),
            null,
            null,
            null,
        )!!
        assertTrue(nameOnly.moveToFirst())
        assertEquals(1, nameOnly.columnCount)
        assertEquals(
            "document.png",
            nameOnly.getString(nameOnly.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME)),
        )
        nameOnly.close()
        assertEquals("image/png", provider.getType(imageUri))
    }

    @Test
    fun `file backed image view sessions serve a seekable descriptor with known length and allow repeat opens`() {
        val image = byteArrayOf(
            0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte(),
        ) + ByteArray(10_000) { index -> (index % 200).toByte() }
        val file = PaperAttachmentViewCache.write(context, "image/jpeg", image)!!
        assertTrue(file.canonicalPath.startsWith(context.cacheDir.canonicalPath))
        assertFalse(file.canonicalPath.startsWith(context.filesDir.canonicalPath))
        val token = PaperPdfSessions.registerFileAttachment(
            attachmentId = "att-file-view",
            file = file,
            mime = "image/jpeg",
            displayName = "entrada.jpg",
            size = image.size.toLong(),
        )
        val uri = PaperAttachmentOpener.viewUri(context, token)
        assertEquals("image/jpeg", provider.getType(uri))
        val cursor = provider.query(uri, null, null, null, null)!!
        assertTrue(cursor.moveToFirst())
        assertEquals(
            "entrada.jpg",
            cursor.getString(cursor.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME)),
        )
        assertEquals(
            image.size.toLong(),
            cursor.getLong(cursor.getColumnIndexOrThrow(OpenableColumns.SIZE)),
        )
        cursor.close()

        // First open: seekable descriptor with a known length, like a gallery app reads.
        val first = provider.openFile(uri, "r")
        assertEquals(image.size.toLong(), first.statSize)
        val firstBytes = ParcelFileDescriptor.AutoCloseInputStream(first).use { it.readBytes() }
        assertArrayEquals(image, firstBytes)
        assertEquals(1, PaperPdfSessions.activeCount())

        // Second open while the session lives still works and returns the same bytes.
        val second = provider.openFile(uri, "r")
        val secondBytes = ParcelFileDescriptor.AutoCloseInputStream(second).use { it.readBytes() }
        assertArrayEquals(image, secondBytes)

        // Gallery apps using openAssetFileDescriptor also see the exact length.
        val asset = provider.openAssetFile(uri, "r")
        assertTrue(asset != null)
        assertEquals(image.size.toLong(), asset!!.length)
        val assetBytes = asset.createInputStream().use { it.readBytes() }
        assertArrayEquals(image, assetBytes)
        asset.close()

        assertTrue(file.exists())
        PaperPdfSessions.clear()
        assertFalse("cache copy must be deleted when the session is cleared", file.exists())
        assertNull(provider.getType(uri))
        assertThrows(FileNotFoundException::class.java) { provider.openFile(uri, "r") }
    }

    @Test
    fun `expired file backed view sessions delete their cache copy`() {
        val image = byteArrayOf(
            0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
        )
        val file = PaperAttachmentViewCache.write(context, "image/png", image)!!
        val token = PaperPdfSessions.registerFileAttachment(
            attachmentId = "att-expiring",
            file = file,
            mime = "image/png",
            displayName = "foto.png",
            size = image.size.toLong(),
            now = 1_000,
            ttlMs = 50,
        )
        assertTrue(PaperPdfSessions.fileSessionFile(token, now = 1_020) === file)
        assertNull(PaperPdfSessions.fileSessionFile(token, now = 1_050))
        assertFalse(file.exists())
        assertEquals(0, PaperPdfSessions.activeCount(now = 1_050))
    }

    @Test
    fun `rejects write mode, unknown tokens and wrong authorities`() {
        val token = PaperPdfSessions.register("att-1", "%PDF-1.7".encodeToByteArray())
        val uri = PaperAttachmentOpener.pdfUri(context, token)
        assertThrows(FileNotFoundException::class.java) { provider.openFile(uri, "w") }
        assertEquals(1, PaperPdfSessions.activeCount())

        PaperPdfSessions.discard(token)
        assertThrows(FileNotFoundException::class.java) { provider.openFile(uri, "r") }
        assertThrows(FileNotFoundException::class.java) {
            provider.openFile(Uri.parse("content://other.authority/pdf/$token"), "r")
        }
        assertThrows(UnsupportedOperationException::class.java) {
            provider.delete(uri, null, null)
        }
    }

    @Test
    fun `expired sessions are purged without serving bytes`() {
        val token = PaperPdfSessions.register(
            attachmentId = "att-1",
            bytes = "bytes".encodeToByteArray(),
            now = 1_000,
            ttlMs = 50,
        )
        assertNull(PaperPdfSessions.peek(token, now = 1_051))
        assertNull(PaperPdfSessions.take(token, now = 1_051))
        assertEquals(0, PaperPdfSessions.activeCount(now = 1_051))
    }

    @Test
    fun `provider creates no clear temp file anywhere in files or cache`() {
        val pdf = "%PDF-1.7\nsecret-bytes".encodeToByteArray()
        val token = PaperPdfSessions.register("att-1", pdf)
        val uri = PaperAttachmentOpener.pdfUri(context, token)
        val descriptor = provider.openFile(uri, "r")
        readComplete(descriptor, pdf.size)
        val roots = listOf(context.filesDir, context.cacheDir, context.noBackupFilesDir)
        for (root in roots) {
            if (!root.exists()) continue
            root.walkTopDown().filter { it.isFile }.forEach { file ->
                assertFalse(
                    "${file.path} contains plaintext PDF",
                    file.readBytes().toString(Charsets.ISO_8859_1).contains("secret-bytes"),
                )
            }
        }
    }

    /**
     * Reads until [expectedSize] bytes are consumed. In Robolectric
     * `ParcelFileDescriptor.createPipe()` is backed by a regular file rather
     * than a real pipe, so the read side can hit a transient EOF while the
     * background writer is still appending. A real Android pipe blocks instead.
     */
    private fun readComplete(descriptor: ParcelFileDescriptor, expectedSize: Int): ByteArray {
        ParcelFileDescriptor.AutoCloseInputStream(descriptor).use { input ->
            val buffer = ByteArray(expectedSize)
            var offset = 0
            val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
            while (offset < expectedSize) {
                val read = input.read(buffer, offset, expectedSize - offset)
                if (read > 0) {
                    offset += read
                } else {
                    if (System.nanoTime() >= deadline) {
                        throw AssertionError(
                            "PDF stream delivered $offset of $expectedSize bytes",
                        )
                    }
                    Thread.sleep(2)
                }
            }
            assertEquals(expectedSize, offset)
            return buffer
        }
    }
}
