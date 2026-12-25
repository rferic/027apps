package com.rferic.zero27apps.ui.admin

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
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
 * The Administración Centro de mando renders the status hero, the actionable
 * alerts and the three groups from the canonical fixture, and the bottom bar
 * still belongs to the shell while the section is open.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class AdminScreenUiTest {
    @get:Rule
    val compose = createComposeRule()

    /** Built once: a new client each recomposition would restart the hero load. */
    private val api = Captures.api()

    private fun setScreen(content: @androidx.compose.runtime.Composable () -> Unit) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides AppStrings.es) { content() }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun awaitText(text: String) {
        compose.waitUntil(timeoutMillis = 30_000) {
            compose.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
    }

    private fun exists(text: String): Boolean =
        compose.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty()

    @Test
    fun `super admin sees hero, alerts, grouped rows and keeps the bottom bar`() {
        var opened: AdminSection? = null
        var tab: Int? = null
        setScreen {
            CompositionLocalProvider(LocalAdminTabSelect provides { tab = it }) {
                AdminScreen(
                    role = "super_admin",
                    api = api,
                    onBack = {},
                    onOpenSection = { opened = it },
                )
            }
        }
        awaitText("128 personas")

        // Hero and alerts computed from the fixture answers
        assertEquals(true, exists("2 cosas requieren tu atención"))
        assertEquals(true, exists("v0.21.0"))
        assertEquals(true, exists("3 peticiones de invitación"))
        assertEquals(true, exists("Marta Ibáñez, Diego Salazar, Nerea Cortés"))
        assertEquals(true, exists("Copia de seguridad caducada"))
        assertEquals(true, exists("Requiere tu atención"))

        // Three groups with real counts
        assertEquals(true, exists("Personas y acceso"))
        assertEquals(true, exists("Plataforma"))
        assertEquals(true, exists("128 personas · 7 desactivadas"))
        assertEquals(true, exists("2 activos · 3 instalados"))
        assertEquals(true, exists("2 activas · 1 de servicio"))
        assertEquals(true, exists("6 secciones"))
        assertEquals(true, exists("Ajustes de la instancia"))

        // The old flat overview is gone
        assertEquals(false, exists("Nueva invitación"))
        assertEquals(false, exists("Peticiones pendientes"))

        // Alert card navigates to its section
        compose.onNodeWithText("Copia de seguridad caducada").performClick()
        compose.waitForIdle()
        assertEquals(AdminSection.BACKUPS, opened)

        // Row navigates to its section
        compose.onAllNodesWithText("Peticiones").onFirst().performClick()
        compose.waitForIdle()
        assertEquals(AdminSection.REQUESTS, opened)

        // Bottom bar stays visible and reports the selected shell tab
        compose.onNodeWithText("Inicio").performClick()
        compose.waitForIdle()
        assertEquals(0, tab)
    }

    @Test
    fun `admin sees the role limit on instance settings`() {
        setScreen {
            AdminScreen(role = "admin", api = api, onBack = {})
        }
        awaitText("128 personas")
        assertEquals(true, exists("5 de 6 secciones · Seguridad solo superadmin"))
        assertEquals(true, exists("2 cosas requieren tu atención"))
    }

    @Test
    fun `a plain user still gets the honest denial and no admin rows`() {
        setScreen {
            AdminScreen(role = "user", api = api, onBack = {})
        }
        awaitText("No tienes acceso")
        assertEquals(true, exists("Esta sección es solo para administradores de la instancia"))
        assertEquals(false, exists("Personas y acceso"))
        assertEquals(false, exists("Accesos y categorías"))
    }
}
