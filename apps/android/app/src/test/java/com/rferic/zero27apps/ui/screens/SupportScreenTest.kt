package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.assertIsDisplayed
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Soporte: the two public pages a member can open, both on the instance the app
 * already talks to, and no revoke entry until the grants backend exists.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class SupportScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private val instance = "https://familia.example.com"

    private fun render() {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                        SupportScreen(instance = instance, onBack = {})
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun listsTheAiIntegrationPageAndTheQuestions() {
        render()

        compose.onNodeWithText("Integrar con IA").assertIsDisplayed()
        compose.onNodeWithText("Preguntas frecuentes").assertIsDisplayed()
    }

    @Test
    fun keepsTheConnectionsEntryOutUntilTheGrantsBackendExists() {
        render()

        compose.onNodeWithText("Conexiones").assertDoesNotExist()
    }

    @Test
    fun buildsTheLinksOnThisInstance() {
        assertEquals("https://familia.example.com" + SupportLinks.AI_INTEGRATION_PATH, SupportLinks.aiIntegration(instance))
        assertEquals("https://familia.example.com/integrations/ai#faq", SupportLinks.faq(instance))
        // A trailing slash in the stored instance never doubles the path.
        assertEquals("https://familia.example.com/integrations/ai", SupportLinks.aiIntegration("$instance/"))
    }

    @Test
    fun onlyOffersConnectionsWhenItCanRevoke() {
        assertEquals(listOf("ai", "faq"), SupportLinks.entries(connectionsReady = false))
        assertTrue("connections" in SupportLinks.entries(connectionsReady = true))
    }
}
