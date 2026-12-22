package com.rferic.zero27apps.papers.local

import android.app.Activity
import android.app.Application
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
}
