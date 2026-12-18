package com.rferic.zero27apps.ui.admin

import android.app.Application
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import com.rferic.zero27apps.ui.admin.capture.Captures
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
 * Guards the frame of the Administración section. The section replaces the
 * shell while it is open, so each screen must carry [AdminFrame] itself: without
 * it the header draws under the status bar and the back/action buttons are not
 * tappable on an edge-to-edge device.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class AdminFrameInsetsTest {
    @get:Rule
    val compose = createComposeRule()

    private val api = Captures.api()

    /** The frame turns the window insets into a real offset, not a fixed padding. */
    @Test
    fun frameOffsetsItsContentByTheWindowInsets() {
        compose.setContent {
            AdminFrame(contentWindowInsets = WindowInsets(left = 0, top = 64, right = 0, bottom = 0)) {
                Text("contenido", modifier = Modifier.testTag("inner"))
            }
        }
        compose.waitForIdle()

        val top = compose.onNodeWithTag("inner", useUnmergedTree = true)
            .fetchSemanticsNode().boundsInRoot.top
        assertEquals(64f, top, 1f)
    }

    @Test
    fun blocksSitsInTheFrame() = assertSitsInFrame {
        AdminScreen(role = "super_admin", onBack = {})
    }

    @Test
    fun homeSitsInTheFrame() = assertSitsInFrame {
        AdminHomeScreen(api = api, onOpenSection = {}, onBack = {})
    }

    @Test
    fun peopleSitsInTheFrame() = assertSitsInFrame {
        PeopleScreen(api = api, callerId = null, callerRole = "super_admin", onBack = {})
    }

    @Test
    fun invitationsSitsInTheFrame() = assertSitsInFrame {
        InvitationsScreen(api = api, instance = "https://instancia.test", onBack = {})
    }

    @Test
    fun modulesSitsInTheFrame() = assertSitsInFrame {
        ModulesScreen(api = api, onBack = {})
    }

    @Test
    fun categoriesSitsInTheFrame() = assertSitsInFrame {
        CategoriesScreen(api = api, onBack = {})
    }

    @Test
    fun apiKeysSitsInTheFrame() = assertSitsInFrame {
        ApiKeysScreen(api = api, callerRole = "super_admin", onBack = {})
    }

    @Test
    fun backupsSitsInTheFrame() = assertSitsInFrame {
        BackupsScreen(api = api, onBack = {})
    }

    @Test
    fun instanceSettingsSitsInTheFrame() = assertSitsInFrame {
        InstanceSettingsScreen(api = api, callerRole = "super_admin", onBack = {})
    }

    @Test
    fun aiSitsInTheFrame() = assertSitsInFrame {
        AiAdminScreen(api = api, locale = "es", onBack = {})
    }

    @Test
    fun requestsSitsInTheFrame() = assertSitsInFrame {
        InvitationRequestsScreen(api = api, onBack = {})
    }

    /** Composes the screen as `AppRoot` does and looks for the frame's tag. */
    private fun assertSitsInFrame(screen: @Composable () -> Unit) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides AppStrings.es) { screen() }
                }
            }
        }
        compose.waitForIdle()
        compose.onNodeWithTag(AdminFrameTag).assertExists()
    }
}
