package com.rferic.zero27apps.ui.admin

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * One setting row: label and value on the first line, help underneath at full
 * width. The value used to share the line with a multi-line help, so a long
 * description wrapped around it and the two met (the «Solo lectura aquí» badge
 * over the CORS explanation). This guards the shared row, used by both the
 * instance settings and the module settings.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class SettingRowLayoutTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun theHelpGoesUnderTheValueEvenWhenItWraps() {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                        AdminSettingRow(
                            label = "CORS allowlist",
                            help = "Orígenes que admite el door (máximo 20, sin comodín, sin rutas).",
                            value = "Solo lectura aquí",
                            enabled = false,
                            onClick = {},
                        )
                    }
                }
            }
        }
        compose.waitForIdle()

        val help = textBounds("Orígenes que admite el door")
        val value = textBounds("Solo lectura aquí")
        assertTrue(
            "help starts at ${help.top} but the value ends at ${value.bottom}",
            help.top >= value.bottom - 1f,
        )
    }

    private fun textBounds(text: String) = compose
        .onNodeWithText(text, substring = true, useUnmergedTree = true)
        .fetchSemanticsNode().boundsInRoot
}
