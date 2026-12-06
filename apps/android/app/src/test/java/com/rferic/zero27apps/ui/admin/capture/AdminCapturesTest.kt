package com.rferic.zero27apps.ui.admin.capture

import android.app.Application
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.rferic.zero27apps.ui.admin.AdminHomeScreen
import com.rferic.zero27apps.ui.admin.AdminScreen
import com.rferic.zero27apps.ui.admin.ApiKeysScreen
import com.rferic.zero27apps.ui.admin.BackupsScreen
import com.rferic.zero27apps.ui.admin.CategoriesScreen
import com.rferic.zero27apps.ui.admin.InstanceSettingsScreen
import com.rferic.zero27apps.ui.admin.InvitationRequestsScreen
import com.rferic.zero27apps.ui.admin.InvitationsScreen
import com.rferic.zero27apps.ui.admin.ModulesScreen
import com.rferic.zero27apps.ui.admin.PeopleScreen
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Renders every Administración screen and state to
 * `docs/mockups/sprint-21-administracion/captures/`, once in light and once in
 * dark. Robolectric drives `LaunchedEffect` and [Fixture] answers the reads, so
 * a capture is the settled screen, never the spinner.
 *
 * Opt-in: `./gradlew :app:captureAdminScreens` (the plain test task skips it).
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class AdminCapturesTest {
    @get:Rule
    val compose = createComposeRule()

    /** One client per test: the screens read on composition, so state never leaks. */
    private val api = Captures.api()

    @Before
    fun onlyOnRequest() = Captures.enabled()

    @Test
    fun blocks() {
        compose.capturePair("admin-blocks", readyText = "Accesos y categorías") {
            AdminScreen(role = "super_admin", onBack = {})
        }
    }

    @Test
    fun home() {
        compose.capturePair("admin-home", readyText = "128") {
            AdminHomeScreen(api = api, onOpenSection = {}, onBack = {})
        }
    }

    @Test
    fun people() {
        compose.capturePair("admin-people", readyText = "Lucía Ferrer") {
            PeopleScreen(api = api, callerId = "u-lucia", callerRole = "super_admin", onBack = {})
        }
    }

    @Test
    fun person() {
        compose.capturePair(
            "admin-person",
            readyText = "Lucía Ferrer",
            open = { onNodeWithText("Marta Ibáñez").performClick() },
            openReady = "OweNo",
        ) {
            PeopleScreen(api = api, callerId = "u-lucia", callerRole = "super_admin", onBack = {})
        }
    }

    @Test
    fun invitations() {
        compose.capturePair("admin-invitations", readyText = "Elena Vidal") {
            InvitationsScreen(api = api, instance = "https://027apps.casa.test", onBack = {})
        }
    }

    @Test
    fun modules() {
        compose.capturePair("admin-modules", readyText = "OweNo") {
            ModulesScreen(api = api, onBack = {})
        }
    }

    @Test
    fun moduleDetail() {
        compose.capturePair(
            "admin-module",
            readyText = "OweNo",
            open = { onNodeWithText("OweNo").performClick() },
            openReady = "Moneda",
        ) {
            ModulesScreen(api = api, onBack = {})
        }
    }

    @Test
    fun categories() {
        compose.capturePair("admin-categories", readyText = "Adultos") {
            CategoriesScreen(api = api, onBack = {})
        }
    }

    @Test
    fun categoryDetail() {
        compose.capturePair(
            "admin-category",
            readyText = "Adultos",
            open = { onNodeWithText("Adultos").performClick() },
            openReady = "Lucía Ferrer",
        ) {
            CategoriesScreen(api = api, onBack = {})
        }
    }

    @Test
    fun keys() {
        compose.capturePair("admin-keys", readyText = "Automatización de copias") {
            ApiKeysScreen(api = api, callerRole = "super_admin", onBack = {})
        }
    }

    @Test
    fun backups() {
        compose.capturePair("admin-backups", readyText = "Correcta") {
            BackupsScreen(api = api, onBack = {})
        }
    }

    @Test
    fun settings() {
        compose.capturePair("admin-settings", readyText = "Nombre, idioma y zona horaria") {
            InstanceSettingsScreen(api = api, callerRole = "super_admin", onBack = {})
        }
    }

    @Test
    fun settingsSecurity() {
        compose.capturePair(
            "admin-settings-security",
            readyText = "Nombre, idioma y zona horaria",
            open = { onNodeWithText("Seguridad").performClick() },
            openReady = "Exigir segundo factor",
        ) {
            InstanceSettingsScreen(api = api, callerRole = "super_admin", onBack = {})
        }
    }

    @Test
    fun requests() {
        compose.capturePair("admin-requests", readyText = "Marta Ibáñez") {
            InvitationRequestsScreen(api = api, onBack = {})
        }
    }
}
