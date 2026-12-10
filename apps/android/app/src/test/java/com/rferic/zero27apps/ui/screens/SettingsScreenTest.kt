package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.rferic.zero27apps.data.UserDto
import com.rferic.zero27apps.ui.UpdateState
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

/**
 * Ajustes → Conexiones opens the app's own screen. It used to launch a browser
 * Intent to the PWA page, which the proxy redirects to the APK download page,
 * so the callback is the whole point: no Intent, no browser.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class SettingsScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private var openedConnections = 0

    private fun render() {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                        SettingsScreen(
                            instance = "https://familia.example.com",
                            knownInstances = emptyList(),
                            user = UserDto(
                                id = "u1",
                                displayName = "Ana",
                                locale = "es",
                                role = "user",
                            ),
                            onRememberInstance = { null },
                            onChangeInstance = { true },
                            onForgetInstance = {},
                            update = UpdateState.None,
                            onOpenConnections = { openedConnections += 1 },
                            onCheckUpdates = {},
                            onInstallUpdate = {},
                            onTheme = {},
                            onLocale = {},
                            onMigrate = {},
                            onSignOut = {},
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun theConnectionsRowOpensTheScreenInTheApp() {
        render()
        assertEquals(0, openedConnections)

        compose.onNodeWithText("Conexiones").performClick()

        assertEquals(1, openedConnections)
    }
}
