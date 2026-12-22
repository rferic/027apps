package com.rferic.zero27apps.ui.papers

import android.app.Application
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class PaperPassphraseDialogTest {
    @get:Rule
    val compose = createComposeRule()

    private var confirmed: String? = null

    private fun render(askConfirmation: Boolean) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperPassphraseDialog(
                        title = if (askConfirmation) "Exportar archivos" else "Importar archivos",
                        lead = "Frase de paso",
                        confirmLabel = "Guardar",
                        askConfirmation = askConfirmation,
                        onDismiss = {},
                        onConfirm = { confirmed = it },
                    )
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun `export dialog requires twelve characters and matching confirmation`() {
        render(askConfirmation = true)
        assertEquals(2, compose.onAllNodes(hasSetTextAction()).fetchSemanticsNodes().size)

        compose.onNodeWithText("Guardar").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Usa al menos 12 caracteres").assertExists()
        assertNull(confirmed)

        compose.onAllNodes(hasSetTextAction()).onFirst().performTextInput("short-pass")
        compose.onAllNodes(hasSetTextAction()).onLast().performTextInput("short-pass")
        compose.onNodeWithText("Guardar").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Usa al menos 12 caracteres").assertExists()
        assertNull(confirmed)

        compose.onAllNodes(hasSetTextAction()).onFirst().performTextReplacement("correct horse battery")
        compose.onAllNodes(hasSetTextAction()).onLast().performTextReplacement("different horse battery")
        compose.onNodeWithText("Guardar").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Las frases de paso no coinciden").assertExists()
        assertNull(confirmed)

        compose.onAllNodes(hasSetTextAction()).onLast().performTextReplacement("correct horse battery")
        compose.onNodeWithText("Guardar").performClick()
        compose.waitForIdle()
        assertEquals("correct horse battery", confirmed)
    }

    @Test
    fun `import dialog asks for one passphrase without confirmation`() {
        render(askConfirmation = false)
        assertEquals(1, compose.onAllNodes(hasSetTextAction()).fetchSemanticsNodes().size)
        compose.onNodeWithText("Guardar").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Usa al menos 12 caracteres").assertExists()
        compose.onAllNodes(hasSetTextAction()).onFirst().performTextInput("correct horse battery")
        compose.onNodeWithText("Guardar").performClick()
        compose.waitForIdle()
        assertEquals("correct horse battery", confirmed)
    }
}
