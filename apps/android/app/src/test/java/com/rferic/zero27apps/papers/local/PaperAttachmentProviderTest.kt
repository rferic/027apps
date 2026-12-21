package com.rferic.zero27apps.papers.local

import android.app.Application
import android.content.Context
import android.net.Uri
import android.os.ParcelFileDescriptor
import java.io.File
import java.io.FileNotFoundException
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
        val downloaded = ParcelFileDescriptor.AutoCloseInputStream(descriptor).use { it.readBytes() }
        assertArrayEquals(pdf, downloaded)
        assertEquals(0, PaperPdfSessions.activeCount())
        assertNull(provider.getType(uri))
        assertThrows(FileNotFoundException::class.java) { provider.openFile(uri, "r") }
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
        ParcelFileDescriptor.AutoCloseInputStream(descriptor).use { it.readBytes() }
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
}
