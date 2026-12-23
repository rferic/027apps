package com.rferic.zero27apps.papers.local

import android.app.Activity
import android.app.Application
import android.content.ActivityNotFoundException
import android.content.Intent
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** Captures the viewer Intent instead of handing it to the system. */
class CapturingViewerActivity : Activity() {
    var started: Intent? = null

    override fun startActivity(intent: Intent) {
        started = intent
    }
}

/** Simulates a phone with no app that can view the attachment. */
class NoViewerActivity : Activity() {
    override fun startActivity(intent: Intent) {
        throw ActivityNotFoundException("no viewer")
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class PaperAttachmentOpenerTest {
    @get:Rule
    val temp = TemporaryFolder()

    @Before
    fun setUp() {
        paperTestsUseSunJce()
        PaperPdfSessions.clear()
    }

    @After
    fun tearDown() {
        PaperPdfSessions.clear()
    }

    @Test
    fun `pdf viewer intent opens the content URI with temporary read permission only`() {
        val context = RuntimeEnvironment.getApplication()
        val uri = PaperAttachmentOpener.pdfUri(context, "token-1")
        assertEquals("content", uri.scheme)
        assertEquals("${context.packageName}.papers.attachments", uri.authority)
        assertEquals(listOf("pdf", "token-1"), uri.pathSegments)

        val intent = PaperAttachmentOpener.viewPdfIntent(uri)
        assertEquals(Intent.ACTION_VIEW, intent.action)
        assertEquals("application/pdf", intent.type)
        assertEquals(uri, intent.data)
        assertTrue(intent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        assertFalse(intent.flags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION != 0)
        assertFalse(intent.action == Intent.ACTION_SEND)
    }

    @Test
    fun `view intent for any accepted file uses its mime and read-only grant`() {
        val context = RuntimeEnvironment.getApplication()
        val uri = PaperAttachmentOpener.viewUri(context, "token-2")
        assertEquals("content", uri.scheme)
        assertEquals("${context.packageName}.papers.attachments", uri.authority)
        assertEquals(listOf("view", "token-2"), uri.pathSegments)

        val intent = PaperAttachmentOpener.viewIntent(uri, "image/jpeg")
        assertEquals(Intent.ACTION_VIEW, intent.action)
        assertEquals("image/jpeg", intent.type)
        assertEquals(uri, intent.data)
        assertTrue(intent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        assertFalse(intent.flags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION != 0)
        assertFalse(intent.action == Intent.ACTION_SEND)
    }

    @Test
    fun `provider authority uses the running application id`() {
        val context = RuntimeEnvironment.getApplication()
        assertEquals("${context.packageName}.papers.attachments", PaperAttachmentOpener.authority(context))
    }

    @Test
    fun `opens a saved PDF through the private provider handoff after unlock`() = runBlocking {
        val activity = Robolectric.buildActivity(CapturingViewerActivity::class.java).setup().get()
        val crypto = FakeUnlockableCrypto()
        val filesDir: File = temp.newFolder("files")
        val store = PaperAttachmentStore(
            filesDir = filesDir,
            crypto = crypto,
            authenticator = FakeAuthenticator(),
            newAttachmentId = { "att-pdf" },
        )
        val pdf = "%PDF-1.7\nlocal pdf".encodeToByteArray()
        val attachment = store.add("doc-1", PaperAttachmentInput("application/pdf", pdf))
        assertEquals(1, crypto.prompts)

        PaperAttachmentOpener.openPdf(activity, store, attachment.attachmentId)

        assertEquals(2, crypto.prompts)
        val intent = activity.started
        assertTrue(intent != null)
        assertEquals(Intent.ACTION_VIEW, intent!!.action)
        assertEquals("application/pdf", intent.type)
        assertTrue(intent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        assertFalse(intent.flags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION != 0)
        val data = intent.data!!
        assertEquals("${activity.packageName}.papers.attachments", data.authority)
        val token = data.lastPathSegment!!
        assertEquals(attachment.attachmentId, PaperPdfSessions.peek(token))
        assertEquals(1, PaperPdfSessions.activeCount())
    }

    @Test
    fun `opens a saved photo through the private provider handoff after unlock`() = runBlocking {
        val activity = Robolectric.buildActivity(CapturingViewerActivity::class.java).setup().get()
        val crypto = FakeUnlockableCrypto()
        val store = PaperAttachmentStore(
            filesDir = temp.newFolder("files-photo"),
            crypto = crypto,
            authenticator = FakeAuthenticator(),
            newAttachmentId = { "att-photo" },
        )
        val jpeg = ByteArray(128) { index -> (index % 251).toByte() }
        val attachment = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.JPEG, jpeg, "entrada.jpg"),
        )
        assertEquals(1, crypto.prompts)

        PaperAttachmentOpener.openAttachment(activity, store, attachment.attachmentId)

        assertEquals(2, crypto.prompts)
        val intent = activity.started
        assertTrue(intent != null)
        assertEquals(Intent.ACTION_VIEW, intent!!.action)
        assertEquals("image/jpeg", intent.type)
        assertTrue(intent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        assertFalse(intent.flags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION != 0)
        val data = intent.data!!
        assertEquals("${activity.packageName}.papers.attachments", data.authority)
        assertEquals(listOf("view", data.lastPathSegment!!), data.pathSegments)
        val token = data.lastPathSegment!!
        assertEquals(attachment.attachmentId, PaperPdfSessions.peek(token))
        assertEquals("image/jpeg", PaperPdfSessions.metadata(token)?.mime)
        assertEquals("entrada.jpg", PaperPdfSessions.metadata(token)?.displayName)
        assertEquals(1, PaperPdfSessions.activeCount())
    }

    @Test
    fun `reports no viewer and discards the session when no app can open the file`() = runBlocking {
        val activity = Robolectric.buildActivity(NoViewerActivity::class.java).setup().get()
        val store = PaperAttachmentStore(
            filesDir = temp.newFolder("files-no-viewer"),
            crypto = FakeUnlockableCrypto(),
            authenticator = FakeAuthenticator(),
            newAttachmentId = { "att-pdf" },
        )
        val attachment = store.add(
            "doc-1",
            PaperAttachmentInput(PaperAttachmentMimes.PDF, "%PDF-1.7".encodeToByteArray(), "reserva.pdf"),
        )

        val failure = runCatching {
            PaperAttachmentOpener.openAttachment(activity, store, attachment.attachmentId)
        }.exceptionOrNull()

        assertTrue(failure is PaperAttachmentException)
        assertEquals(PaperAttachmentError.NO_VIEWER, (failure as PaperAttachmentException).error)
        assertEquals(0, PaperPdfSessions.activeCount())
    }
}
