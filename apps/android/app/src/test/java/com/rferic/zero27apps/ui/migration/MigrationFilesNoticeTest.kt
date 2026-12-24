package com.rferic.zero27apps.ui.migration

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import com.rferic.zero27apps.papers.local.FakeAuthenticator
import com.rferic.zero27apps.papers.local.FakeUnlockableCrypto
import com.rferic.zero27apps.papers.local.PaperAttachmentInput
import com.rferic.zero27apps.papers.local.PaperAttachmentMimes
import com.rferic.zero27apps.papers.local.PaperAttachmentStore
import com.rferic.zero27apps.papers.local.PaperExportImport
import com.rferic.zero27apps.papers.local.PaperImportSummary
import com.rferic.zero27apps.papers.local.paperTestsUseSunJce
import com.rferic.zero27apps.ui.MigrationState
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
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
class MigrationFilesNoticeTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @get:Rule
    val temp = TemporaryFolder()

    private var started = 0

    @Before
    fun setUp() {
        paperTestsUseSunJce()
    }

    private fun storeWithFiles(withFiles: Boolean): PaperAttachmentStore {
        val store = PaperAttachmentStore(
            filesDir = temp.newFolder(),
            crypto = FakeUnlockableCrypto(),
            authenticator = FakeAuthenticator(),
        )
        if (withFiles) {
            runBlocking {
                store.add(
                    "11111111-1111-4111-8111-111111111111",
                    PaperAttachmentInput(PaperAttachmentMimes.JPEG, "photo-SECRET".encodeToByteArray()),
                )
            }
        }
        return store
    }

    private fun render(store: PaperAttachmentStore) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    MigrationQrScreen(
                        instance = "https://familia.example.com",
                        email = "ana@example.com",
                        userId = "user-1",
                        state = MigrationState(),
                        onStart = { started++ },
                        onStop = {},
                        onClose = {},
                        attachmentStore = store,
                    )
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun `warning comes before the QR when local files exist and continue starts the code`() {
        render(storeWithFiles(withFiles = true))
        compose.onNodeWithText(
            "Los archivos locales no se migran al teléfono nuevo. Expórtalos ahora e impórtalos allí.",
        ).assertExists()
        compose.onNodeWithText("Exportar copia cifrada").assertExists()
        assertEquals(0, started)

        compose.onNodeWithText("Continuar al código").performClick()
        compose.waitForIdle()
        assertEquals(1, started)
        assertEquals(
            0,
            compose.onAllNodes(
                androidx.compose.ui.test.hasText("Los archivos locales no se migran al teléfono nuevo. Expórtalos ahora e impórtalos allí."),
            ).fetchSemanticsNodes().size,
        )
    }

    @Test
    fun `without local files the existing QR flow starts at once`() {
        render(storeWithFiles(withFiles = false))
        assertEquals(1, started)
        assertEquals(
            0,
            compose.onAllNodes(
                androidx.compose.ui.test.hasText("Exportar copia cifrada"),
            ).fetchSemanticsNodes().size,
        )
    }

    @Test
    fun `export files opens the passphrase dialog with confirmation`() {
        render(storeWithFiles(withFiles = true))
        compose.onNodeWithText("Exportar copia cifrada").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Frase de paso de la copia").assertExists()
        assertEquals(2, compose.onAllNodes(hasSetTextAction()).fetchSemanticsNodes().size)
        assertEquals(0, started)
    }

    @Test
    fun `export saves an encrypted container through the system picker without starting the QR`() {
        val docId = "11111111-1111-4111-8111-111111111111"
        val store = storeWithFiles(withFiles = true)
        render(store)
        compose.onNodeWithText("Exportar copia cifrada").performClick()
        compose.waitForIdle()

        compose.onAllNodes(hasSetTextAction()).onFirst().performTextInput("correct horse battery")
        compose.onAllNodes(hasSetTextAction()).onLast().performTextInput("correct horse battery")
        compose.onNodeWithText("Exportar").performClick()
        compose.waitForIdle()

        val launcher = shadowOf(compose.activity).nextStartedActivityForResult
        assertNotNull(launcher)
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, launcher.intent.action)
        assertEquals("application/octet-stream", launcher.intent.type)
        val title = launcher.intent.getStringExtra(Intent.EXTRA_TITLE).orEmpty()
        assertTrue(title.startsWith("papers-export-") && title.endsWith(".papersx"))
        val container = temp.newFile("ui-export.papersx")
        compose.activity.activityResultRegistry.dispatchResult(
            launcher.requestCode,
            Activity.RESULT_OK,
            Intent().setData(Uri.fromFile(container)),
        )

        compose.waitUntil(15_000) {
            compose.onAllNodesWithText("Archivos exportados: 1", useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
        assertEquals(0, started)
        assertTrue(container.isFile && container.length() > 0)
        assertFalse(container.readBytes().toString(Charsets.ISO_8859_1).contains("SECRET"))

        val targetStore = PaperAttachmentStore(
            filesDir = temp.newFolder(),
            crypto = FakeUnlockableCrypto(),
            authenticator = FakeAuthenticator(),
        )
        val summary = runBlocking {
            PaperExportImport(targetStore).import(
                passphrase = "correct horse battery",
                openInput = { container.inputStream() },
                visibleDocumentIds = setOf(docId),
            )
        }
        assertEquals(PaperImportSummary(restored = 1, unmatched = 0, skipped = 0), summary)
        val restored = runBlocking { targetStore.listAttachments(docId) }.single()
        val bytes = runBlocking { targetStore.readAttachment(restored.attachmentId) }.bytes
        assertTrue(bytes.contentEquals("photo-SECRET".encodeToByteArray()))
    }
}
