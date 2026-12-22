package com.rferic.zero27apps.ui.papers

import android.app.Application
import android.content.ClipboardManager
import android.content.Intent
import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.rferic.zero27apps.papers.local.FakeAuthenticator
import com.rferic.zero27apps.papers.local.FakeUnlockableCrypto
import com.rferic.zero27apps.papers.local.PaperAttachmentInput
import com.rferic.zero27apps.papers.local.PaperAttachmentMimes
import com.rferic.zero27apps.papers.local.PaperAttachmentStore
import com.rferic.zero27apps.papers.local.PaperQrGenerator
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
    }

    private fun render(content: String) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperQrActionsContent(content = content, originalBitmap = null)
                }
            }
        }
        compose.waitForIdle()
    }

    private fun awaitText(text: String) {
        compose.waitUntil(10_000) {
            compose.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty()
        }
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
        compose.onNodeWithText("Cerrar").performClick()
        compose.waitForIdle()
        assertTrue(
            compose.onAllNodesWithText("Sube el brillo y acerca la pantalla al lector.")
                .fetchSemanticsNodes().isEmpty(),
        )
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

    @Test
    fun `attachment dialog reads the encrypted image and shows QR actions`() {
        val (store, attachment) = qrStoreAndAttachment("https://example.com/ticket/42")

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperQrAttachmentDialog(
                        store = store,
                        attachment = attachment,
                        onDismiss = {},
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("Abrir enlace")
        compose.onNodeWithText("QR detectado").assertExists()
        compose.onNodeWithText("Abrir enlace").assertExists()
        compose.onNodeWithText("Copiar contenido").assertExists()
        compose.onNodeWithText("Ver QR ampliado").assertExists()
    }

    @Test
    fun `attachment section shows the QR badge and opens the QR actions`() {
        val (store, _) = qrStoreAndAttachment("https://example.com/ticket/42")

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperAttachmentSection(
                        documentId = "doc-1",
                        store = store,
                        onTakePhoto = { _, _ -> },
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("Acciones QR")
        compose.onNodeWithText("ticket.jpg").assertExists()
        compose.onNodeWithText("QR").assertExists()
        compose.onNodeWithText("Acciones QR").performClick()
        compose.waitForIdle()
        awaitText("Abrir enlace")
        compose.onNodeWithText("Copiar contenido").assertExists()
        compose.onNodeWithText("Ver QR ampliado").assertExists()
    }

    @Test
    fun `attachment section offers the QR type pill switch`() {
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
                        onTakePhoto = { _, _ -> },
                    )
                }
            }
        }
        compose.waitForIdle()
        awaitText("Es tipo QR")
        val toggle = compose.onNodeWithText("Es tipo QR")
        toggle.assertIsOff()
        toggle.performClick()
        compose.waitForIdle()
        toggle.assertIsOn()
    }
}
