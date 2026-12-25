package com.rferic.zero27apps.ui.papers

import android.app.Application
import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.test.espresso.Espresso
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
    val compose = createAndroidComposeRule<ComponentActivity>()

    private var confirmed: String? = null
    private var dismissed = 0

    private fun render(askConfirmation: Boolean) {
        dismissed = 0
        confirmed = null
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    var open by remember { mutableStateOf(true) }
                    if (open) {
                        PaperPassphraseDialog(
                            title = if (askConfirmation) "Exportar archivos" else "Importar archivos",
                            lead = "Frase de paso",
                            confirmLabel = "Guardar",
                            askConfirmation = askConfirmation,
                            onDismiss = {
                                dismissed++
                                open = false
                            },
                            onConfirm = { confirmed = it },
                        )
                    }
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

    @Test
    fun `dialog takes focus and Back dismisses it`() {
        render(askConfirmation = false)
        compose.onNodeWithTag("paper-passphrase-input").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-passphrase-input").assertIsFocused()

        Espresso.pressBack()
        compose.waitForIdle()
        assertEquals(1, dismissed)
        assertEquals(0, compose.onAllNodesWithTag("paper-passphrase-input").fetchSemanticsNodes().size)
    }

    @Test
    fun `each field reveals and hides the passphrase with an announced label`() {
        render(askConfirmation = true)
        compose.onNodeWithTag("paper-passphrase-reveal")
            .assertContentDescriptionEquals(AppStrings.es.showPassword)
        compose.onNodeWithTag("paper-passphrase-reveal").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-passphrase-reveal")
            .assertContentDescriptionEquals(AppStrings.es.hidePassword)
        compose.onNodeWithTag("paper-passphrase-confirm-reveal").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("paper-passphrase-confirm-reveal")
            .assertContentDescriptionEquals(AppStrings.es.hidePassword)
    }
}
