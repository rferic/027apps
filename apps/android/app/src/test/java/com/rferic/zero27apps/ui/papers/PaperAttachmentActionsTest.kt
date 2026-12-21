package com.rferic.zero27apps.ui.papers

import android.app.Application
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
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
    fun `explicit QR type checkbox is offered and toggles`() {
        val checked = androidx.compose.runtime.mutableStateOf(false)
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
        compose.onNodeWithText("Es tipo QR").assertExists()
        compose.onNodeWithText("Es tipo QR").performClick()
        compose.waitForIdle()
        assertEquals(true, checked.value)
    }

    @Test
    fun `without a screen lock the QR type checkbox is disabled too`() {
        renderWithQr(available = false)
        compose.onNodeWithText("Es tipo QR").assertIsNotEnabled()
    }

    private fun renderWithQr(available: Boolean) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    PaperAttachmentActions(
                        attachmentsAvailable = available,
                        canAddMore = true,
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
