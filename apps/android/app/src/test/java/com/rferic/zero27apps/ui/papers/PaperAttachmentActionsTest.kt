package com.rferic.zero27apps.ui.papers

import android.app.Application
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class PaperAttachmentActionsTest {
    @get:Rule
    val compose = createComposeRule()

    private var taken = 0
    private var chosen = 0

    private fun render(available: Boolean, canAddMore: Boolean = true) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperAttachmentActions(
                        attachmentsAvailable = available,
                        canAddMore = canAddMore,
                        onTakePhoto = { taken++ },
                        onChooseFile = { chosen++ },
                    )
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun `without a screen lock the warning is shown and both actions are disabled`() {
        render(available = false)
        compose.onNodeWithText("Configura un bloqueo de pantalla para guardar archivos").assertExists()
        compose.onNodeWithText("Hacer foto").assertIsNotEnabled()
        compose.onNodeWithText("Elegir archivo").assertIsNotEnabled()
        assertEquals(0, taken)
        assertEquals(0, chosen)
    }

    @Test
    fun `at the attachment limit the warning is shown and both actions are disabled`() {
        render(available = true, canAddMore = false)
        compose.onNodeWithText("Un documento admite como máximo 20 archivos").assertExists()
        compose.onNodeWithText("Hacer foto").assertIsNotEnabled()
        compose.onNodeWithText("Elegir archivo").assertIsNotEnabled()
    }

    @Test
    fun `QR type is a switch pill that toggles on and off`() {
        val checked = mutableStateOf(false)
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperAttachmentActions(
                        attachmentsAvailable = true,
                        canAddMore = true,
                        onTakePhoto = {},
                        onChooseFile = {},
                        qrType = checked.value,
                        onQrTypeChange = { checked.value = it },
                    )
                }
            }
        }
        compose.waitForIdle()
        val toggle = compose.onNodeWithText("Es tipo QR")
        toggle.assertExists()
        toggle.assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Switch))
        toggle.assertIsOff()
        toggle.assertHeightIsAtLeast(44.dp)

        toggle.performClick()
        compose.waitForIdle()
        assertEquals(true, checked.value)
        toggle.assertIsOn()

        toggle.performClick()
        compose.waitForIdle()
        assertEquals(false, checked.value)
        toggle.assertIsOff()
    }

    @Test
    fun `without a screen lock the QR type toggle is disabled too`() {
        renderWithQr(available = false)
        val toggle = compose.onNodeWithText("Es tipo QR")
        toggle.assertIsNotEnabled()
        toggle.assertIsOff()
        toggle.performClick()
        compose.waitForIdle()
        toggle.assertIsOff()
    }

    @Test
    fun `at the attachment limit the QR type toggle is disabled too`() {
        renderWithQr(available = true, canAddMore = false)
        compose.onNodeWithText("Es tipo QR").assertIsNotEnabled()
    }

    private fun renderWithQr(available: Boolean, canAddMore: Boolean = true) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperAttachmentActions(
                        attachmentsAvailable = available,
                        canAddMore = canAddMore,
                        onTakePhoto = {},
                        onChooseFile = {},
                        qrType = false,
                        onQrTypeChange = {},
                    )
                }
            }
        }
        compose.waitForIdle()
    }
}
