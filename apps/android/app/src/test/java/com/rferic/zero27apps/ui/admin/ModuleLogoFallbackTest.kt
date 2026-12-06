package com.rferic.zero27apps.ui.admin

import android.app.Application
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
import com.rferic.zero27apps.ui.components.ModuleLogo
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The module logo without a URL: the branding declared no icon (or the module
 * has none), so the tile paints the module's initial. An empty square would
 * read as a broken image.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class ModuleLogoFallbackTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun aModuleWithoutAnIconPaintsItsInitial() {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                ModuleLogo(url = null, headers = emptyMap(), size = 40.dp, fallback = "OweNo")
            }
        }
        compose.waitForIdle()

        compose.onNodeWithText("O").assertExists()
    }
}
