package com.rferic.zero27apps.ui.admin

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The People detail only offers account lifecycle actions to a super_admin:
 * deactivate, reactivate and purge all require `users:deactivate`, which the
 * server grants to super_admin only. A plain admin sees the sensitive zone with
 * the locked explanation and no tappable action; nobody gets actions on their
 * own account.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class AdminPeoplePermissionsUiTest {
    @get:Rule
    val compose = createComposeRule()

    /** Built once: a new client each recomposition would restart the list load. */
    private val api: ApiClient = api()

    private fun api(): ApiClient {
        val engine = MockEngine.create {
            dispatcher = kotlinx.coroutines.Dispatchers.Unconfined
            addHandler { request ->
            val path = request.url.encodedPath
            val state = request.url.parameters["state"] ?: "active"
            val body = when {
                path == "/api/v1/users" && state == "deactivated" -> """
                    {"users":[{"id":"u-luis","display_name":"Luis Demo","email":"luis@ejemplo.es","role":"user",
                      "deactivated_at":"2026-12-01T10:00:00Z"}],"total":1,"active_total":1,"limit":20,"offset":0}
                """.trimIndent()
                path == "/api/v1/users" -> """
                    {"users":[{"id":"u-ana","display_name":"Ana Demo","email":"ana@ejemplo.es","role":"user",
                      "deactivated_at":null}],"total":1,"active_total":1,"limit":20,"offset":0}
                """.trimIndent()
                path.endsWith("/modules") -> """{"modules":[]}"""
                else -> "{}"
            }
            respond(
                content = body,
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
            }
        }
        return ApiClient(
            baseUrl = "https://027apps.casa.test",
            engine = engine,
            token = { "test-token" },
            refresh = { RefreshResult.Rejected },
        )
    }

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

    private fun hasClickable(text: String): Boolean =
        compose.onAllNodes(hasText(text, substring = false) and hasClickAction()).fetchSemanticsNodes().isNotEmpty()

    @Test
    fun `an admin sees the locked note and no deactivate button`() {
        setScreen {
            PeopleScreen(api = api, callerId = "u-admin", callerRole = "admin", onBack = {})
        }
        awaitText("Ana Demo")
        compose.onNodeWithText("Ana Demo").performClick()
        awaitText("Zona de peligro")

        assertTrue(exists("Solo un superadmin puede desactivar, reactivar o eliminar cuentas."))
        assertTrue(exists("Desactivar cuenta"))
        assertFalse(hasClickable("Desactivar cuenta"))
        assertFalse(exists("Reactivar"))
        assertFalse(exists("Eliminar definitivamente"))
    }

    @Test
    fun `an admin cannot reactivate or purge a deactivated account either`() {
        setScreen {
            PeopleScreen(api = api, callerId = "u-admin", callerRole = "admin", onBack = {})
        }
        awaitText("Ana Demo")
        compose.onNodeWithText("Desactivada").performClick()
        awaitText("Luis Demo")
        compose.onNodeWithText("Luis Demo").performClick()
        awaitText("Zona de peligro")

        assertTrue(exists("Solo un superadmin puede desactivar, reactivar o eliminar cuentas."))
        assertTrue(exists("Reactivar"))
        assertTrue(exists("Eliminar definitivamente"))
        assertFalse(hasClickable("Reactivar"))
        assertFalse(hasClickable("Eliminar definitivamente"))
    }

    @Test
    fun `a super admin keeps the deactivate action and the typed confirmation`() {
        setScreen {
            PeopleScreen(api = api, callerId = "u-super", callerRole = "super_admin", onBack = {})
        }
        awaitText("Ana Demo")
        compose.onNodeWithText("Ana Demo").performClick()
        awaitText("Zona de peligro")

        assertTrue(hasClickable("Desactivar cuenta"))
        assertFalse(exists("Solo un superadmin puede desactivar, reactivar o eliminar cuentas."))
    }

    @Test
    fun `nobody gets account actions on their own profile`() {
        setScreen {
            PeopleScreen(api = api, callerId = "u-ana", callerRole = "super_admin", onBack = {})
        }
        awaitText("Ana Demo")
        compose.onNodeWithText("Ana Demo").performClick()
        awaitText("Módulos con acceso")

        assertEquals(false, exists("Zona de peligro"))
        assertEquals(false, exists("Desactivar cuenta"))
    }
}
