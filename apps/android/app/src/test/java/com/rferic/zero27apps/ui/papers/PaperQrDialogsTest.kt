package com.rferic.zero27apps.ui.papers

import android.app.Application
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.aztec.AztecWriter
import com.rferic.zero27apps.data.DocumentDto
import com.rferic.zero27apps.papers.local.FakeAuthenticator
import com.rferic.zero27apps.papers.local.FakeUnlockableCrypto
import com.rferic.zero27apps.papers.local.PaperAttachmentInput
import com.rferic.zero27apps.papers.local.PaperAttachmentMimes
import com.rferic.zero27apps.papers.local.PaperAttachmentStore
import com.rferic.zero27apps.papers.local.PaperPdfSessions
import com.rferic.zero27apps.papers.local.PaperQrCrop
import com.rferic.zero27apps.papers.local.PaperQrDetection
import com.rferic.zero27apps.papers.local.PaperQrGenerator
import com.rferic.zero27apps.papers.local.PaperUnlockSession
import com.rferic.zero27apps.papers.local.SessionFakeUnlockableCrypto
import com.rferic.zero27apps.papers.local.paperTestsUseSunJce
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import java.io.ByteArrayOutputStream
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class PaperQrDialogsTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @get:Rule
    val temp = TemporaryFolder()

    @Before
    fun setUp() {
        paperTestsUseSunJce()
        PaperPdfSessions.clear()
    }

    private fun render(
        content: String,
        onOpenFile: (() -> Unit)? = null,
        theme: ThemePreference = ThemePreference.LIGHT,
        openFileEnabled: Boolean = true,
        originalBitmap: Bitmap? = null,
        originalCrop: PaperQrCrop? = null,
    ) {
        compose.setContent {
            Zero27AppsTheme(preference = theme) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperQrActionsContent(
                        content = content,
                        originalBitmap = originalBitmap,
                        originalCrop = originalCrop,
                        onOpenFile = onOpenFile,
                        openFileEnabled = openFileEnabled,
                    )
                }
            }
        }
        compose.waitForIdle()
    }

    private fun assertHasIcon(tag: String) {
        compose.onNodeWithTag("$tag-icon", useUnmergedTree = true).assertExists()
    }

    private fun awaitText(text: String) {
        compose.waitUntil(10_000) {
            compose.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty()
        }
    }

    /** Image handoffs write the cache copy on an IO thread, so wait for the launch. */
    private fun awaitStartedActivity(): Intent {
        var started: Intent? = null
        compose.waitUntil(10_000) {
            started = shadowOf(compose.activity).nextStartedActivity
            started != null
        }
        return started!!
    }

    @Test
    fun `web link confirms the domain before opening and never auto-opens`() {
        render("https://example.com/path?q=1")
        compose.onNodeWithText("Enlace web").assertExists()
        compose.onNodeWithText("Abrir enlace").assertExists()
        compose.onNodeWithText("Añadir a Google Wallet").assertDoesNotExist()
        compose.onNodeWithText("no se puede añadir a Wallet", substring = true).assertExists()
        compose.onNodeWithText("Copiar contenido").assertExists()
        compose.onNodeWithText("Ver QR ampliado").assertExists()
        assertNull(shadowOf(compose.activity).nextStartedActivity)

        compose.onNodeWithText("Abrir enlace").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("¿Abrir enlace?").assertExists()
        compose.onNodeWithText("Vas a abrir example.com. ¿Continuar?").assertExists()
        assertNull(shadowOf(compose.activity).nextStartedActivity)

        compose.onNodeWithText("Cancelar").performClick()
        compose.waitForIdle()
        assertNull(shadowOf(compose.activity).nextStartedActivity)

        compose.onNodeWithText("Abrir enlace").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Abrir").performClick()
        compose.waitForIdle()
        val started = shadowOf(compose.activity).nextStartedActivity
        assertNotNull(started)
        assertEquals(Intent.ACTION_VIEW, started.action)
        assertEquals("https://example.com/path?q=1", started.data.toString())
    }

    @Test
    fun `QR actions show icons and open the current file`() {
        var opened = 0
        render("https://example.com/ticket", onOpenFile = { opened++ })
        compose.onNodeWithText("Abrir enlace").assertExists()
        compose.onNodeWithText("Abrir archivo").assertExists()
        compose.onNodeWithText("Ver QR ampliado").assertExists()
        compose.onNodeWithText("Copiar contenido").assertExists()
        assertHasIcon("paper-qr-open-link")
        assertHasIcon("paper-qr-open-file")
        assertHasIcon("paper-qr-view-full")
        assertHasIcon("paper-qr-copy")

        compose.onNodeWithText("Abrir archivo").performClick()
        compose.waitForIdle()
        assertEquals(1, opened)
    }

    @Test
    fun `plain text QR actions keep icons and 44dp targets`() {
        render("M1ANA/DEMO E1MADBCNMAD1234567890")
        compose.onNodeWithText("Ver QR ampliado").assertIsEnabled().assertHeightIsAtLeast(44.dp)
        compose.onNodeWithText("Copiar contenido").assertIsEnabled().assertHeightIsAtLeast(44.dp)
        assertHasIcon("paper-qr-view-full")
        assertHasIcon("paper-qr-copy")
        compose.onNodeWithText("Abrir archivo").assertDoesNotExist()
    }

    @Test
    fun `QR actions stay readable and enabled in dark theme`() {
        render("https://example.com/ticket", onOpenFile = {}, theme = ThemePreference.DARK)
        compose.onNodeWithText("Abrir enlace").assertIsEnabled().assertHeightIsAtLeast(44.dp)
        compose.onNodeWithText("Abrir archivo").assertIsEnabled().assertHeightIsAtLeast(44.dp)
        compose.onNodeWithText("Ver QR ampliado").assertIsEnabled().assertHeightIsAtLeast(44.dp)
        compose.onNodeWithText("Copiar contenido").assertIsEnabled().assertHeightIsAtLeast(44.dp)
        assertHasIcon("paper-qr-open-link")
        assertHasIcon("paper-qr-open-file")
        assertHasIcon("paper-qr-view-full")
        assertHasIcon("paper-qr-copy")
    }

    @Test
    fun `open file is disabled while an open request is running`() {
        var opened = 0
        render("https://example.com/ticket", onOpenFile = { opened++ }, openFileEnabled = false)
        compose.onNodeWithText("Abrir archivo").assertIsNotEnabled()
        compose.onNodeWithText("Abrir archivo").performClick()
        compose.waitForIdle()
        assertEquals(0, opened)
    }

    @Test
    @Config(qualifiers = "es-rES-w360dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
    fun `QR actions wrap inside 360dp and stay compact and aligned`() {
        render("https://pay.google.com/gp/v/save/token123", onOpenFile = {})
        val root = compose.onRoot().getUnclippedBoundsInRoot()
        val tags = listOf(
            "paper-qr-add-wallet",
            "paper-qr-open-file",
            "paper-qr-view-full",
            "paper-qr-copy",
        )
        for (tag in tags) {
            val node = compose.onNodeWithTag(tag)
            node.assertExists()
            node.assertHeightIsAtLeast(44.dp)
            val bounds = node.getUnclippedBoundsInRoot()
            assertTrue("$tag left ${bounds.left} outside ${root.left}", bounds.left >= root.left)
            assertTrue("$tag right ${bounds.right} outside ${root.right}", bounds.right <= root.right)
            assertTrue(
                "$tag should stay compact, not full width",
                (bounds.right - bounds.left) < (root.right - root.left),
            )
        }
        assertHasIcon("paper-qr-add-wallet")
        assertHasIcon("paper-qr-open-file")
        assertHasIcon("paper-qr-view-full")
        assertHasIcon("paper-qr-copy")
    }

    @Test
    fun `google wallet save link offers add to wallet with confirmation`() {
        render("https://pay.google.com/gp/v/save/token123")
        compose.onNodeWithText("Enlace de guardado de Google Wallet").assertExists()
        compose.onNodeWithText("Añadir a Google Wallet").assertExists()
        compose.onNodeWithText("Abrir enlace").assertDoesNotExist()
        compose.onNodeWithText("Este enlace se puede añadir a Google Wallet.").assertExists()

        compose.onNodeWithText("Añadir a Google Wallet").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("¿Añadir a Google Wallet?").assertExists()
        compose.onNodeWithText(
            "Se abrirá el enlace de guardado de Google Wallet en pay.google.com para añadir el pase. ¿Continuar?",
        ).assertExists()
        assertNull(shadowOf(compose.activity).nextStartedActivity)

        compose.onNodeWithText("Añadir").performClick()
        compose.waitForIdle()
        val started = shadowOf(compose.activity).nextStartedActivity
        assertNotNull(started)
        assertEquals(Intent.ACTION_VIEW, started.action)
        assertEquals("https://pay.google.com/gp/v/save/token123", started.data.toString())
    }

    @Test
    fun `plain text shows type and content and copies to the clipboard on demand`() {
        val content = "M1ANA/DEMO E1MADBCNMAD1234567890"
        render(content)
        compose.onNodeWithText("Tarjeta de embarque (BCBP)").assertExists()
        compose.onNodeWithText(content).assertExists()
        compose.onNodeWithText("Copiar contenido").assertExists()
        compose.onNodeWithText("Ver QR ampliado").assertExists()
        compose.onNodeWithText("Abrir enlace").assertDoesNotExist()
        compose.onNodeWithText("Añadir a Google Wallet").assertDoesNotExist()

        compose.onNodeWithText("Copiar contenido").performClick()
        compose.waitForIdle()
        val clipboard = compose.activity.getSystemService(ClipboardManager::class.java)
        assertEquals(content, clipboard.primaryClip?.getItemAt(0)?.text.toString())
    }

    @Test
    fun `long sensitive content is truncated in the dialog but copied whole`() {
        val content = "SECRET-" + "A".repeat(120) + "-END"
        render(content)
        compose.onNodeWithText("Texto").assertExists()
        assertTrue(
            compose.onAllNodesWithText(content).fetchSemanticsNodes().isEmpty(),
        )
        compose.onNodeWithText("SECRET-", substring = true).assertExists()
        compose.onNodeWithText("Copiar contenido").performClick()
        compose.waitForIdle()
        val clipboard = compose.activity.getSystemService(ClipboardManager::class.java)
        assertEquals(content, clipboard.primaryClip?.getItemAt(0)?.text.toString())
    }

    @Test
    fun `dangerous scheme is rejected and only copy and enlarge remain`() {
        render("javascript:alert(1)")
        compose.onNodeWithText("Enlace no admitido").assertExists()
        compose.onNodeWithText("Por seguridad", substring = true).assertExists()
        compose.onNodeWithText("Abrir enlace").assertDoesNotExist()
        compose.onNodeWithText("Añadir a Google Wallet").assertDoesNotExist()
        compose.onNodeWithText("Copiar contenido").assertExists()
        compose.onNodeWithText("Ver QR ampliado").assertExists()
    }

    @Test
    fun `full screen QR uses a white background and shows the brightness hint`() {
        render("https://example.com/ticket")
        compose.onNodeWithText("Ver QR ampliado").performClick()
        compose.waitForIdle()
        awaitText("Sube el brillo y acerca la pantalla al lector.")
        compose.onNodeWithText("Sube el brillo y acerca la pantalla al lector.").assertIsDisplayed()
        compose.onNodeWithTag("paper-qr-fullscreen-regenerated").assertExists()
        compose.onNodeWithTag("paper-qr-fullscreen-original").assertDoesNotExist()
        compose.onNodeWithText("Cerrar").performClick()
        compose.waitForIdle()
        assertTrue(
            compose.onAllNodesWithText("Sube el brillo y acerca la pantalla al lector.")
                .fetchSemanticsNodes().isEmpty(),
        )
    }

    @Test
    fun `enlarged QR falls back to a regenerated code without a crop`() {
        val original = Bitmap.createBitmap(300, 300, Bitmap.Config.ARGB_8888)
        original.eraseColor(Color.rgb(20, 40, 120))
        render("https://example.com/ticket", originalBitmap = original, originalCrop = null)
        compose.onNodeWithText("Ver QR ampliado").performClick()
        compose.waitForIdle()
        awaitText("Sube el brillo y acerca la pantalla al lector.")
        compose.onNodeWithTag("paper-qr-fullscreen-regenerated").assertExists()
        compose.onNodeWithTag("paper-qr-fullscreen-original").assertDoesNotExist()
        compose.onNodeWithText("Cerrar").performClick()
        compose.waitForIdle()
        original.recycle()
    }

    @Test
    fun `enlarged QR uses the original crop persisted for the attachment`() {
        val content = "https://example.com/ticket/custom"
        val raw = PaperQrGenerator.render(content, 512) ?: error("QR generation failed")
        val navy = Color.rgb(20, 40, 120)
        val yellow = Color.rgb(255, 220, 80)
        val colored = raw.copy(Bitmap.Config.ARGB_8888, true)
        for (y in 0 until raw.height) {
            for (x in 0 until raw.width) {
                colored.setPixel(x, y, if (raw.getPixel(x, y) == Color.BLACK) navy else yellow)
            }
        }
        raw.recycle()
        val jpeg = ByteArrayOutputStream().also {
            assertTrue(colored.compress(Bitmap.CompressFormat.JPEG, 95, it))
        }.toByteArray()
        colored.recycle()
        val store = PaperAttachmentStore(
            filesDir = temp.newFolder("files-crop-${System.nanoTime()}"),
            crypto = FakeUnlockableCrypto(),
            authenticator = FakeAuthenticator(),
        )
        val attachment = runBlocking {
            store.add(
                "doc-1",
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, jpeg, "custom-qr.jpg"),
            )
        }
        assertTrue(attachment.qr)
        assertNotNull("adding the image should persist its crop rect", attachment.qrCrop)

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperQrViewerDialog(
                        document = viewerDoc(),
                        store = store,
                        attachments = listOf(attachment),
                        onDismiss = {},
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("Ver QR ampliado")
        compose.onNodeWithText("Ver QR ampliado").performClick()
        compose.waitForIdle()
        awaitText("Sube el brillo y acerca la pantalla al lector.")
        compose.onNodeWithTag("paper-qr-fullscreen-original").assertExists()
        compose.onNodeWithTag("paper-qr-fullscreen-regenerated").assertDoesNotExist()
        compose.onNodeWithText("Cerrar").performClick()
        compose.waitForIdle()
    }

    @Test
    fun `QR viewer refreshes a missing crop rect lazily on open`() {
        val content = "https://example.com/ticket/lazy"
        val raw = PaperQrGenerator.render(content, 420) ?: error("QR generation failed")
        val jpeg = ByteArrayOutputStream().also {
            assertTrue(raw.compress(Bitmap.CompressFormat.JPEG, 95, it))
        }.toByteArray()
        raw.recycle()
        val store = PaperAttachmentStore(
            filesDir = temp.newFolder("files-lazy-${System.nanoTime()}"),
            crypto = FakeUnlockableCrypto(),
            authenticator = FakeAuthenticator(),
            qrProbe = { PaperQrDetection(content) },
        )
        val attachment = runBlocking {
            store.add(
                "doc-1",
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, jpeg, "legacy.jpg"),
            )
        }
        assertTrue(attachment.qr)
        assertNull(attachment.qrCrop)

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperQrViewerDialog(
                        document = viewerDoc(),
                        store = store,
                        attachments = listOf(attachment),
                        onDismiss = {},
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("Ver QR ampliado")
        compose.onNodeWithText("Ver QR ampliado").performClick()
        compose.waitForIdle()
        awaitText("Sube el brillo y acerca la pantalla al lector.")
        compose.onNodeWithTag("paper-qr-fullscreen-original").assertExists()
        val refreshed = runBlocking { store.listAttachments("doc-1").single() }
        assertNotNull("opening the QR should persist the detected crop", refreshed.qrCrop)
    }

    private fun qrStoreAndAttachment(content: String): Pair<PaperAttachmentStore, com.rferic.zero27apps.papers.local.PaperAttachment> {
        val store = PaperAttachmentStore(
            filesDir = temp.newFolder("files-${System.nanoTime()}"),
            crypto = FakeUnlockableCrypto(),
            authenticator = FakeAuthenticator(),
        )
        val qr = PaperQrGenerator.render(content, 512)!!
        val jpeg = ByteArrayOutputStream().also {
            assertTrue(qr.compress(android.graphics.Bitmap.CompressFormat.JPEG, 95, it))
        }.toByteArray()
        qr.recycle()
        val attachment = runBlocking {
            store.add(
                "doc-1",
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, jpeg, "ticket.jpg"),
            )
        }
        assertTrue(attachment.qr)
        return store to attachment
    }

    private fun viewerDoc(
        title: String = "Tarjeta de embarque",
        subject: String? = "Vuelo MAD a LIS",
    ) = DocumentDto(
        id = "doc-1",
        categoryKey = "personal.card",
        categoryLabel = "Tarjeta",
        categoryColor = "cyan",
        categoryIcon = "id-card",
        groupKey = "personal",
        groupLabel = "Personal",
        groupColor = "sky",
        groupIcon = "user",
        title = title,
        subject = subject,
        numberLast4 = "678Z",
        expiresOn = "2027-01-15",
        state = "pending",
        daysLeft = 100,
        expiryStatus = "ok",
    )

    @Test
    fun `QR viewer reads the encrypted image and shows the document header and actions`() {
        val (store, attachment) = qrStoreAndAttachment("https://example.com/ticket/42")
        var edited = 0

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperQrViewerDialog(
                        document = viewerDoc(),
                        store = store,
                        attachments = listOf(attachment),
                        onDismiss = {},
                        onEdit = { edited++ },
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("Abrir enlace")
        compose.onNodeWithText("Tarjeta de embarque").assertExists()
        compose.onNodeWithText("Tarjeta").assertExists()
        compose.onNodeWithText("Enlace web").assertExists()
        compose.onNodeWithText("QR detectado").assertExists()
        compose.onNodeWithText("Abrir enlace").assertExists()
        compose.onNodeWithText("Abrir archivo").assertExists()
        compose.onNodeWithText("Copiar contenido").assertExists()
        compose.onNodeWithText("Ver QR ampliado").assertExists()
        assertHasIcon("paper-qr-open-file")
        assertHasIcon("paper-qr-view-full")
        assertHasIcon("paper-qr-copy")
        compose.onNodeWithText("Editar").performClick()
        compose.waitForIdle()
        assertEquals(1, edited)
    }

    @Test
    fun `QR viewer opens the selected attachment in the external viewer`() {
        val (store, attachment) = qrStoreAndAttachment("https://example.com/ticket/42")

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperQrViewerDialog(
                        document = viewerDoc(),
                        store = store,
                        attachments = listOf(attachment),
                        onDismiss = {},
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("Abrir archivo")
        compose.onNodeWithText("Abrir archivo").performClick()

        val started = awaitStartedActivity()
        assertEquals(Intent.ACTION_VIEW, started.action)
        assertEquals("image/jpeg", started.type)
        val data = started.data!!
        assertEquals("${compose.activity.packageName}.papers.attachments", data.authority)
        assertEquals("view", data.pathSegments[0])
        assertEquals(attachment.attachmentId, PaperPdfSessions.peek(data.lastPathSegment!!))
    }

    @Test
    fun `QR viewer opening a file reuses the unlock from decoding the QR`() {
        val session = PaperUnlockSession(clock = { 1_700_000_000_000L })
        val crypto = SessionFakeUnlockableCrypto(session)
        val store = PaperAttachmentStore(
            filesDir = temp.newFolder("files-session-${System.nanoTime()}"),
            crypto = crypto,
            authenticator = FakeAuthenticator(),
        )
        val qr = PaperQrGenerator.render("https://example.com/ticket/42", 512)!!
        val jpeg = ByteArrayOutputStream().also {
            assertTrue(qr.compress(android.graphics.Bitmap.CompressFormat.JPEG, 95, it))
        }.toByteArray()
        qr.recycle()
        val attachment = runBlocking {
            store.add(
                "doc-1",
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, jpeg, "ticket.jpg"),
            )
        }
        assertTrue(attachment.qr)
        assertEquals(1, crypto.unlocks)
        // Start with no unlocked session: decoding the QR is the first prompt.
        store.clearUnlockSession()

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperQrViewerDialog(
                        document = viewerDoc(),
                        store = store,
                        attachments = listOf(attachment),
                        onDismiss = {},
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("Abrir enlace")
        assertEquals(2, crypto.unlocks)

        compose.onNodeWithText("Abrir archivo").performClick()

        val started = awaitStartedActivity()
        assertEquals(Intent.ACTION_VIEW, started.action)
        assertEquals("image/jpeg", started.type)
        assertEquals(attachment.attachmentId, PaperPdfSessions.peek(started.data!!.lastPathSegment!!))
        // Opening the file reused the unlock from the QR decode: no second prompt.
        assertEquals(2, crypto.unlocks)
    }

    @Test
    fun `QR viewer selects between several files and explains a file without QR`() {
        val (store, qrAttachment) = qrStoreAndAttachment("https://example.com/ticket/42")
        val pdf = runBlocking {
            store.add(
                "doc-1",
                PaperAttachmentInput(PaperAttachmentMimes.PDF, "%PDF-1.7".encodeToByteArray(), "reserva.pdf"),
            )
        }
        assertTrue(!pdf.qr)
        val attachments = runBlocking { store.listAttachments("doc-1") }
        assertEquals(2, attachments.size)
        assertEquals(
            setOf(qrAttachment.attachmentId, pdf.attachmentId),
            attachments.map { it.attachmentId }.toSet(),
        )
        val qrIndex = attachments.indexOfFirst { it.attachmentId == qrAttachment.attachmentId } + 1
        var opened = 0

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperQrViewerDialog(
                        document = viewerDoc(),
                        store = store,
                        attachments = attachments,
                        initialAttachmentId = qrAttachment.attachmentId,
                        onDismiss = {},
                        onOpenDocument = { opened++ },
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("Abrir enlace")
        compose.onNodeWithText("Archivo $qrIndex de 2").assertExists()
        compose.onNodeWithText("reserva.pdf").assertExists()
        compose.onNodeWithTag("paper-qr-file-${qrAttachment.attachmentId}").assertExists()
        compose.onNodeWithTag("paper-qr-file-${pdf.attachmentId}").performScrollTo().performClick()
        compose.waitForIdle()
        awaitText("Este archivo no tiene QR")
        assertTrue(
            compose.onAllNodesWithText("Abrir enlace").fetchSemanticsNodes().isEmpty(),
        )
        compose.onNodeWithText("Abrir archivo").assertExists()
        compose.onNodeWithText("Ir a la ficha").assertExists()
        compose.onNodeWithTag("paper-qr-no-qr-open-file-icon", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("paper-qr-no-qr-document-icon", useUnmergedTree = true).assertExists()
        compose.onNodeWithText("Abrir archivo").performClick()
        val started = awaitStartedActivity()
        assertEquals(Intent.ACTION_VIEW, started.action)
        assertEquals("application/pdf", started.type)
        val data = started.data!!
        assertEquals("${compose.activity.packageName}.papers.attachments", data.authority)
        assertEquals("view", data.pathSegments[0])
        assertEquals(pdf.attachmentId, PaperPdfSessions.peek(data.lastPathSegment!!))
        compose.onNodeWithText("Ir a la ficha").performClick()
        compose.waitForIdle()
        assertEquals(1, opened)
    }

    @Test
    fun `QR viewer explains a document without files and can open it`() {
        val store = PaperAttachmentStore(
            filesDir = temp.newFolder("viewer-empty-${System.nanoTime()}"),
            crypto = FakeUnlockableCrypto(),
            authenticator = FakeAuthenticator(),
        )
        var opened = 0
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperQrViewerDialog(
                        document = viewerDoc(),
                        store = store,
                        attachments = emptyList(),
                        onDismiss = {},
                        onOpenDocument = { opened++ },
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("Este documento no tiene archivos")
        compose.onNodeWithText("Abrir archivo").assertDoesNotExist()
        compose.onNodeWithTag("paper-qr-no-files-document-icon", useUnmergedTree = true).assertExists()
        compose.onNodeWithText("Ir a la ficha").performClick()
        compose.waitForIdle()
        assertEquals(1, opened)
    }

    @Test
    fun `QR viewer decodes an Aztec boarding pass screenshot as copyable text`() {
        val content = "M1TEST/PASSENGER E1BCN0137MAD1000"
        val matrix = AztecWriter().encode(
            content,
            BarcodeFormat.AZTEC,
            220,
            220,
            mapOf(
                EncodeHintType.CHARACTER_SET to "UTF-8",
                EncodeHintType.MARGIN to 2,
            ),
        )
        val pixels = IntArray(matrix.width * matrix.height)
        for (y in 0 until matrix.height) {
            for (x in 0 until matrix.width) {
                pixels[y * matrix.width + x] = if (matrix[x, y]) Color.BLACK else Color.WHITE
            }
        }
        val aztec = Bitmap.createBitmap(pixels, matrix.width, matrix.height, Bitmap.Config.ARGB_8888)
        val jpeg = ByteArrayOutputStream().also {
            assertTrue(aztec.compress(Bitmap.CompressFormat.JPEG, 95, it))
        }.toByteArray()
        aztec.recycle()
        val store = PaperAttachmentStore(
            filesDir = temp.newFolder("files-${System.nanoTime()}"),
            crypto = FakeUnlockableCrypto(),
            authenticator = FakeAuthenticator(),
        )
        val attachment = runBlocking {
            store.add(
                "doc-1",
                PaperAttachmentInput(PaperAttachmentMimes.JPEG, jpeg, "boarding-pass.jpg"),
            )
        }
        assertTrue(attachment.qr)

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperQrViewerDialog(
                        document = viewerDoc(),
                        store = store,
                        attachments = listOf(attachment),
                        onDismiss = {},
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("Copiar contenido")
        compose.onNodeWithText("QR detectado").assertExists()
        compose.onNodeWithText("Tarjeta de embarque (BCBP)").assertExists()
        compose.onNodeWithText(content).assertExists()
        compose.onNodeWithText("Abrir enlace").assertDoesNotExist()
        compose.onNodeWithText("Añadir a Google Wallet").assertDoesNotExist()
    }

    @Test
    fun `attachment viewer shows the improved QR actions and opens the file`() {
        val (store, attachment) = qrStoreAndAttachment("https://example.com/ticket/42")
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperAttachmentViewerDialog(
                        store = store,
                        attachment = attachment,
                        onDismiss = {},
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("Abrir enlace")
        compose.onNodeWithText("Abrir archivo").assertExists()
        assertHasIcon("paper-qr-open-file")
        assertHasIcon("paper-qr-view-full")
        assertHasIcon("paper-qr-copy")
        compose.onNodeWithText("Abrir archivo").performClick()
        val started = awaitStartedActivity()
        assertEquals(Intent.ACTION_VIEW, started.action)
        assertEquals("image/jpeg", started.type)
    }

    @Test
    fun `attachment section shows the QR chip and opens the shared viewer`() {
        val (store, _) = qrStoreAndAttachment("https://example.com/ticket/42")

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperAttachmentSection(
                        documentId = "doc-1",
                        store = store,
                        document = viewerDoc(),
                        onTakePhoto = {},
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("ticket.jpg")
        compose.onNodeWithText("ticket.jpg").assertExists()
        compose.onNodeWithText("QR detectado", substring = true).assertExists()
        compose.waitUntil(10_000) {
            compose.onAllNodesWithContentDescription("Acciones QR").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onAllNodesWithContentDescription("Acciones QR")[0].performClick()
        compose.waitForIdle()
        awaitText("Abrir enlace")
        compose.onNodeWithText("Tarjeta de embarque").assertExists()
        compose.onNodeWithText("Abrir archivo").assertExists()
        compose.onNodeWithText("Copiar contenido").assertExists()
        compose.onNodeWithText("Ver QR ampliado").assertExists()
        assertHasIcon("paper-qr-open-file")
        assertHasIcon("paper-qr-view-full")
        assertHasIcon("paper-qr-copy")
    }

    @Test
    fun `attachment section has no manual QR type switch`() {
        val store = PaperAttachmentStore(
            filesDir = temp.newFolder("qr-toggle-${System.nanoTime()}"),
            crypto = FakeUnlockableCrypto(),
            authenticator = FakeAuthenticator(),
        )
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperAttachmentSection(
                        documentId = "doc-1",
                        store = store,
                        document = viewerDoc(),
                        onTakePhoto = {},
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("Hacer foto")
        assertTrue(compose.onAllNodesWithText("Es tipo QR").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `attachment section deletes a file only after confirming in the sheet`() {
        val store = PaperAttachmentStore(
            filesDir = temp.newFolder("delete-sheet-${System.nanoTime()}"),
            crypto = FakeUnlockableCrypto(),
            authenticator = FakeAuthenticator(),
        )
        val attachment = runBlocking {
            store.add(
                "doc-1",
                PaperAttachmentInput(PaperAttachmentMimes.PDF, "%PDF-1.7".encodeToByteArray(), "reserva.pdf"),
            )
        }
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperAttachmentSection(
                        documentId = "doc-1",
                        store = store,
                        document = viewerDoc(),
                        onTakePhoto = {},
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("reserva.pdf")
        compose.onNodeWithTag("paper-attachment-delete-${attachment.attachmentId}").performClick()
        compose.waitForIdle()
        awaitText("¿Quitar este archivo?")
        compose.onNodeWithText("Cancelar").performClick()
        compose.waitForIdle()
        awaitText("reserva.pdf")
        assertEquals(1, runBlocking { store.listAttachments("doc-1") }.size)

        compose.onNodeWithTag("paper-attachment-delete-${attachment.attachmentId}").performClick()
        compose.waitForIdle()
        awaitText("¿Quitar este archivo?")
        compose.onNodeWithText("Quitar").performClick()
        compose.waitForIdle()
        awaitText("No hay archivos en este teléfono.")
        assertTrue(runBlocking { store.listAttachments("doc-1") }.isEmpty())
    }
}
