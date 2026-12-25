package com.rferic.zero27apps.papers.local

import android.app.Activity
import android.app.Application
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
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

class CapturingShareActivity : Activity() {
    var started: Intent? = null

    override fun startActivity(intent: Intent) {
        started = intent
    }
}

class ExplodingShareActivity : Activity() {
    override fun startActivity(intent: Intent) {
        throw ActivityNotFoundException("No share target")
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class PaperAttachmentShareTest {
    @get:Rule
    val temp = TemporaryFolder()

    private lateinit var crypto: FakeUnlockableCrypto
    private var idSequence = 0

    @Before
    fun setUp() {
        paperTestsUseSunJce()
        PaperPdfSessions.clear()
        crypto = FakeUnlockableCrypto()
    }

    @After
    fun tearDown() {
        PaperPdfSessions.clear()
    }

    private fun newStore(): PaperAttachmentStore = PaperAttachmentStore(
        filesDir = temp.newFolder("files-${System.nanoTime()}"),
        crypto = crypto,
        authenticator = FakeAuthenticator(),
        newAttachmentId = { "att-${++idSequence}" },
    )

    private fun assertShareError(
        expected: PaperAttachmentError,
        block: suspend () -> Unit,
    ) {
        val error = assertThrows(PaperAttachmentException::class.java) {
            runBlocking { block() }
        }
        assertEquals(expected, error.error)
    }

    private fun innerIntent(chooser: Intent): Intent {
        val inner = chooser.extras?.get(Intent.EXTRA_INTENT) as? Intent
        assertNotNull("chooser must carry EXTRA_INTENT", inner)
        return inner!!
    }

    private fun assertReadOnlyGrant(intent: Intent) {
        assertTrue(intent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        assertFalse(intent.flags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION != 0)
    }

    @Test
    fun `single attachment share intent uses ACTION_SEND with stream clip data, subject and read grant`() {
        val uri = Uri.parse("content://com.example.papers.attachments/share/token-1")
        val intent = PaperAttachmentSharer.shareIntent(
            listOf(PaperSharedFile(uri, PaperAttachmentMimes.PDF)),
            subject = "Coche de Ana",
        )

        assertEquals(Intent.ACTION_SEND, intent.action)
        assertEquals(PaperAttachmentMimes.PDF, intent.type)
        assertEquals(uri, intent.extras?.get(Intent.EXTRA_STREAM))
        assertEquals("Coche de Ana", intent.getStringExtra(Intent.EXTRA_SUBJECT))
        assertEquals(1, intent.clipData?.itemCount)
        assertEquals(uri, intent.clipData?.getItemAt(0)?.uri)
        assertReadOnlyGrant(intent)
    }

    @Test
    fun `multiple mixed attachments use ACTION_SEND_MULTIPLE with every uri in stream and clip data`() {
        val first = Uri.parse("content://com.example.papers.attachments/share/token-1")
        val second = Uri.parse("content://com.example.papers.attachments/share/token-2")
        val third = Uri.parse("content://com.example.papers.attachments/share/token-3")
        val intent = PaperAttachmentSharer.shareIntent(
            listOf(
                PaperSharedFile(first, PaperAttachmentMimes.PDF),
                PaperSharedFile(second, PaperAttachmentMimes.JPEG),
                PaperSharedFile(third, "image/png"),
            ),
            subject = null,
        )

        assertEquals(Intent.ACTION_SEND_MULTIPLE, intent.action)
        assertEquals("*/*", intent.type)
        @Suppress("UNCHECKED_CAST")
        val streams = intent.extras?.get(Intent.EXTRA_STREAM) as? ArrayList<Uri>
        assertEquals(listOf(first, second, third), streams)
        val clip = intent.clipData
        assertNotNull(clip)
        assertEquals(3, clip!!.itemCount)
        assertEquals(listOf(first, second, third), (0 until clip.itemCount).map { clip.getItemAt(it).uri })
        assertNull(intent.getStringExtra(Intent.EXTRA_SUBJECT))
        assertReadOnlyGrant(intent)
    }

    @Test
    fun `multiple attachments with the same mime keep that common type and chooser keeps the grant`() {
        val first = Uri.parse("content://com.example.papers.attachments/share/token-1")
        val second = Uri.parse("content://com.example.papers.attachments/share/token-2")
        val send = PaperAttachmentSharer.shareIntent(
            listOf(
                PaperSharedFile(first, PaperAttachmentMimes.JPEG),
                PaperSharedFile(second, PaperAttachmentMimes.JPEG),
            ),
        )
        assertEquals(Intent.ACTION_SEND_MULTIPLE, send.action)
        assertEquals(PaperAttachmentMimes.JPEG, send.type)

        val chooser = PaperAttachmentSharer.chooserIntent(send, "Enviar documento")
        assertEquals(Intent.ACTION_CHOOSER, chooser.action)
        assertEquals("Enviar documento", chooser.getStringExtra(Intent.EXTRA_TITLE))
        assertEquals(send, chooser.extras?.get(Intent.EXTRA_INTENT))
        assertReadOnlyGrant(chooser)
    }

    @Test
    fun `display names derive from subject or category, get the right extension and are sanitized`() {
        assertEquals(
            "Coche de Ana.pdf",
            PaperAttachmentShareNames.displayName("Coche de Ana", "Seguro", PaperAttachmentMimes.PDF),
        )
        assertEquals(
            "Seguro de vehículo.jpg",
            PaperAttachmentShareNames.displayName("   ", "Seguro de vehículo", PaperAttachmentMimes.JPEG),
        )
        assertEquals(
            "document.png",
            PaperAttachmentShareNames.displayName(null, null, "image/png"),
        )
        assertEquals(
            "Coche.pdf",
            PaperAttachmentShareNames.displayName("Coche.pdf", null, PaperAttachmentMimes.PDF),
        )
        assertEquals(
            "Coche-2.jpg",
            PaperAttachmentShareNames.displayName(
                subject = "Coche",
                categoryLabel = null,
                mime = PaperAttachmentMimes.JPEG,
                position = 2,
                total = 2,
            ),
        )
        assertEquals(
            "etc passwd bad name.pdf",
            PaperAttachmentShareNames.displayName(
                "../etc/passwd\n:bad*name?",
                null,
                PaperAttachmentMimes.PDF,
            ),
        )
        val longName = PaperAttachmentShareNames.displayName("a".repeat(300), null, PaperAttachmentMimes.PDF)
        assertTrue(longName.length <= 84)
        assertTrue(longName.endsWith(".pdf"))
        assertEquals(
            "Pasaporte.pdf",
            PaperAttachmentShareNames.fromOriginalName("Pasaporte.pdf", PaperAttachmentMimes.PDF),
        )
        assertEquals(
            "document.pdf",
            PaperAttachmentShareNames.fromOriginalName(null, PaperAttachmentMimes.PDF),
        )
        assertEquals(
            "scan.png",
            PaperAttachmentShareNames.fromOriginalName("scan.jpg", "image/png"),
        )
        assertEquals(
            "foto.png",
            PaperAttachmentShareNames.fromOriginalName("foto.JPG", "image/png"),
        )
        assertEquals(
            "pasaporte.pdf",
            PaperAttachmentShareNames.fromOriginalName("pasaporte.pdf", PaperAttachmentMimes.PDF),
        )
    }

    @Test
    fun `sharing one attachment prompts once, opens the chooser and registers a named session`() = runBlocking {
        val activity = Robolectric.buildActivity(CapturingShareActivity::class.java).setup().get()
        val store = newStore()
        val pdf = "%PDF-1.7\nlocal pdf".encodeToByteArray()
        val attachment = store.add("doc-1", PaperAttachmentInput("application/pdf", pdf))
        assertEquals(1, crypto.prompts)

        PaperAttachmentSharer.share(
            context = activity,
            store = store,
            attachments = listOf(attachment),
            subject = "Coche de Ana",
            categoryLabel = "Seguro de vehículo",
            chooserTitle = "Enviar documento",
        )

        assertEquals(2, crypto.prompts)
        val chooser = activity.started
        assertNotNull(chooser)
        assertEquals(Intent.ACTION_CHOOSER, chooser!!.action)
        assertEquals("Enviar documento", chooser.getStringExtra(Intent.EXTRA_TITLE))
        assertReadOnlyGrant(chooser)
        val send = innerIntent(chooser)
        assertEquals(Intent.ACTION_SEND, send.action)
        assertEquals("application/pdf", send.type)
        assertEquals("Coche de Ana", send.getStringExtra(Intent.EXTRA_SUBJECT))
        val stream = send.extras?.get(Intent.EXTRA_STREAM) as? Uri
        assertNotNull(stream)
        assertEquals(listOf("share"), stream!!.pathSegments.dropLast(1))
        assertEquals(
            "${activity.packageName}.papers.attachments",
            stream.authority,
        )
        val token = stream.lastPathSegment!!
        val meta = PaperPdfSessions.metadata(token)
        assertNotNull(meta)
        assertEquals(attachment.attachmentId, meta!!.attachmentId)
        assertEquals("application/pdf", meta.mime)
        assertEquals("Coche de Ana.pdf", meta.displayName)
        assertEquals(pdf.size.toLong(), meta.size)
        assertEquals(1, PaperPdfSessions.activeCount())
        assertEquals(1, crypto.armed)
    }

    @Test
    fun `sharing several attachments makes one unlock and one session per file`() = runBlocking {
        val activity = Robolectric.buildActivity(CapturingShareActivity::class.java).setup().get()
        val store = newStore()
        val pdf = "%PDF-1.7\nlocal pdf".encodeToByteArray()
        val png = ByteArray(5000) { index -> (index % 251).toByte() }
        val added = store.addAll(
            "doc-1",
            listOf(
                PaperAttachmentInput("application/pdf", pdf),
                PaperAttachmentInput("image/png", png),
            ),
        )
        assertEquals(1, crypto.prompts)

        PaperAttachmentSharer.share(
            context = activity,
            store = store,
            attachments = added,
            subject = null,
            categoryLabel = "Seguro de vehículo",
            chooserTitle = "Enviar documento",
        )

        assertEquals(2, crypto.prompts)
        val chooser = activity.started!!
        val send = innerIntent(chooser)
        assertEquals(Intent.ACTION_SEND_MULTIPLE, send.action)
        assertEquals("*/*", send.type)
        @Suppress("UNCHECKED_CAST")
        val streams = send.extras?.get(Intent.EXTRA_STREAM) as? ArrayList<Uri>
        assertEquals(2, streams?.size)
        assertEquals(2, send.clipData?.itemCount)
        val metas = streams!!.map { uri ->
            assertEquals("share", uri.pathSegments.first())
            PaperPdfSessions.metadata(uri.lastPathSegment!!)!!
        }
        assertEquals(
            listOf("Seguro de vehículo-1.pdf", "Seguro de vehículo-2.png"),
            metas.map { it.displayName },
        )
        assertEquals(listOf("application/pdf", "image/png"), metas.map { it.mime })
        assertEquals(2, PaperPdfSessions.activeCount())
    }

    @Test
    fun `sharing without attachments or with failing unlock maps to existing errors without sessions`() = runBlocking {
        val activity = Robolectric.buildActivity(CapturingShareActivity::class.java).setup().get()
        val store = newStore()
        assertShareError(PaperAttachmentError.NO_ATTACHMENTS) {
            PaperAttachmentSharer.share(activity, store, emptyList(), null, null, "Enviar")
        }
        assertEquals(0, crypto.prompts)
        assertNull(activity.started)

        val attachment = store.add("doc-1", PaperAttachmentInput("application/pdf", "pdf".encodeToByteArray()))
        crypto.failure = PaperAttachmentError.AUTH_CANCELLED
        assertShareError(PaperAttachmentError.AUTH_CANCELLED) {
            PaperAttachmentSharer.share(activity, store, listOf(attachment), null, null, "Enviar")
        }
        assertEquals(2, crypto.prompts)
        assertEquals(0, PaperPdfSessions.activeCount())
        assertNull(activity.started)
    }

    @Test
    fun `a failing share target discards sessions and maps to no share target`() = runBlocking {
        val activity = Robolectric.buildActivity(ExplodingShareActivity::class.java).setup().get()
        val store = newStore()
        val attachment = store.add(
            "doc-1",
            PaperAttachmentInput("image/jpeg", "jpeg-bytes".encodeToByteArray()),
        )

        assertShareError(PaperAttachmentError.NO_SHARE_TARGET) {
            PaperAttachmentSharer.share(activity, store, listOf(attachment), "Coche", null, "Enviar")
        }
        assertEquals(0, PaperPdfSessions.activeCount())
        assertEquals(0, crypto.armed)
    }

    @Test
    fun `a corrupted attachment aborts the share with read failed and no session`() = runBlocking {
        val activity = Robolectric.buildActivity(CapturingShareActivity::class.java).setup().get()
        val store = newStore()
        val attachment = store.add("doc-1", PaperAttachmentInput("application/pdf", "pdf".encodeToByteArray()))
        val file = File(File(store.rootDir, "doc-1"), "${attachment.attachmentId}.bin")
        file.writeBytes(file.readBytes().also { it[it.lastIndex] = (it.last() + 1).toByte() })

        assertShareError(PaperAttachmentError.READ_FAILED) {
            PaperAttachmentSharer.share(activity, store, listOf(attachment), "Coche", null, "Enviar")
        }
        assertEquals(0, PaperPdfSessions.activeCount())
        assertNull(activity.started)
    }

    @Test
    fun `share URI uses the private provider authority and share path`() {
        val context = RuntimeEnvironment.getApplication()
        val uri = PaperAttachmentOpener.shareUri(context, "token-9")
        assertEquals("content", uri.scheme)
        assertEquals("${context.packageName}.papers.attachments", uri.authority)
        assertEquals(listOf("share", "token-9"), uri.pathSegments)
    }
}
