package com.rferic.zero27apps.ui.admin

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.request.HttpRequestData
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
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
 * The module install sheet is a picker: it lists the packages on the server
 * with icon, description and the one action each allows, never a key field.
 * Installing offers activation; an installed package offers an update. A tap
 * is gated so a double tap never sends two mutations, and the sheet stays put
 * while a mutation is in flight so the accepted one always refreshes the list.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class ModuleInstallSheetUiTest {
    @get:Rule
    val compose = createComposeRule()

    private fun api(
        packagesBody: String,
        packagesStatus: HttpStatusCode = HttpStatusCode.OK,
        packagesNetworkError: Boolean = false,
        activateFailure: Boolean = false,
    ): Pair<ApiClient, List<HttpRequestData>> {
        val recorded = mutableListOf<HttpRequestData>()
        val engine = MockEngine.create {
            dispatcher = Dispatchers.Unconfined
            addHandler { request ->
                recorded += request
                val path = request.url.encodedPath
                if (path == "/api/v1/modules/packages" && packagesNetworkError) {
                    throw IOException("offline")
                }
                val (status, body) = when {
                    path == "/api/v1/modules" -> HttpStatusCode.OK to MODULES
                    path == "/api/v1/modules/packages" -> packagesStatus to packagesBody
                    path.endsWith("/activate") && activateFailure ->
                        HttpStatusCode.Forbidden to """{"error":{"code":"insufficient_scope","message":"No scope"}}"""
                    path.endsWith("/install") || path.endsWith("/activate") || path.endsWith("/upgrade") ->
                        HttpStatusCode.OK to MODULE_RESPONSE
                    else -> HttpStatusCode.OK to "{}"
                }
                respond(
                    content = body,
                    status = status,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
        }
        return clientFor(engine, recorded)
    }

    /** Same fixtures, but the install call suspends until [gate] completes. */
    private fun gatedApi(gate: CompletableDeferred<Unit>): Pair<ApiClient, List<HttpRequestData>> {
        val recorded = mutableListOf<HttpRequestData>()
        val engine = MockEngine.create {
            dispatcher = Dispatchers.Unconfined
            addHandler { request ->
                recorded += request
                val path = request.url.encodedPath
                val (status, body) = when {
                    path == "/api/v1/modules" -> HttpStatusCode.OK to MODULES
                    path == "/api/v1/modules/packages" -> HttpStatusCode.OK to PACKAGES
                    path.endsWith("/install") -> {
                        gate.await()
                        HttpStatusCode.OK to MODULE_RESPONSE
                    }
                    path.endsWith("/activate") || path.endsWith("/upgrade") ->
                        HttpStatusCode.OK to MODULE_RESPONSE
                    else -> HttpStatusCode.OK to "{}"
                }
                respond(
                    content = body,
                    status = status,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
        }
        return clientFor(engine, recorded)
    }

    private fun clientFor(
        engine: io.ktor.client.engine.HttpClientEngine,
        recorded: List<HttpRequestData>,
    ): Pair<ApiClient, List<HttpRequestData>> {
        val client = ApiClient(
            baseUrl = "https://027apps.casa.test",
            engine = engine,
            token = { "capture-token" },
            refresh = { RefreshResult.Rejected },
        )
        return client to recorded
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

    private fun openSheet(api: ApiClient) {
        setScreen { ModulesScreen(api = api, onBack = {}, locale = "es") }
        awaitText("Módulos")
        compose.onNodeWithText("Instalar").performClick()
        awaitText("Instalar un módulo")
    }

    @Test
    fun `the sheet lists packages and never asks for a key`() {
        val (api, _) = api(PACKAGES)
        openSheet(api)

        assertFalse(exists("Clave del módulo"))
        assertTrue(exists("Nueva"))
        assertTrue(exists("Descripción de la nueva"))
        assertTrue(exists("Viejo"))
        assertTrue(exists("Roto"))
        assertTrue(exists("La carpeta del paquete y la clave del manifiesto no coinciden."))
    }

    @Test
    fun `installing then activating hits the install and activate routes`() {
        val (api, recorded) = api(PACKAGES)
        openSheet(api)

        compose.onNodeWithTag("package-install-new").performClick()
        awaitText("El módulo está instalado. ¿Quieres activarlo ahora?")

        compose.onNodeWithTag("module-activate-confirm").performClick()
        compose.waitForIdle()

        val posts = recorded.filter { it.method == HttpMethod.Post }.map { it.url.encodedPath }
        assertTrue(posts.contains("/api/v1/modules/new/install"))
        assertTrue(posts.contains("/api/v1/modules/new/activate"))
    }

    @Test
    fun `an installed package with an update offers the upgrade route`() {
        val (api, recorded) = api(PACKAGES)
        openSheet(api)

        assertTrue(exists("Actualizar v0.2.0"))
        compose.onNodeWithTag("package-update-old").performClick()
        compose.waitForIdle()

        val posts = recorded.filter { it.method == HttpMethod.Post }.map { it.url.encodedPath }
        assertTrue(posts.contains("/api/v1/modules/old/upgrade"))
    }

    @Test
    fun `an invalid package shows its reason and a disabled install button`() {
        val (api, _) = api(PACKAGES)
        openSheet(api)

        compose.onNodeWithTag("package-disabled-bad").assertExists().assertIsNotEnabled()
    }

    @Test
    fun `an empty package list shows the empty state`() {
        val (api, _) = api("""{"packages":[]}""")
        openSheet(api)

        assertTrue(exists("No hay paquetes disponibles para instalar."))
    }

    @Test
    fun `a denied package read shows the reason and a retry`() {
        val (api, _) = api(
            """{"error":{"code":"insufficient_scope","message":"No scope"}}""",
            packagesStatus = HttpStatusCode.Forbidden,
        )
        openSheet(api)

        assertTrue(exists("No tienes acceso"))
        assertTrue(exists("Reintentar"))
    }

    @Test
    fun `a network failure shows the localized connection message and a retry`() {
        val (api, _) = api("", packagesNetworkError = true)
        openSheet(api)

        assertTrue(
            exists("No se puede conectar con la instancia. Comprueba la conexión e inténtalo de nuevo."),
        )
        assertTrue(exists("Reintentar"))
    }

    @Test
    fun `an installed inactive package offers activate`() {
        val (api, recorded) = api(PACKAGES)
        openSheet(api)

        compose.onNodeWithTag("package-activate-off").performClick()
        compose.waitForIdle()

        val posts = recorded.filter { it.method == HttpMethod.Post }.map { it.url.encodedPath }
        assertTrue(posts.contains("/api/v1/modules/off/activate"))
    }

    @Test
    fun `an active package up to date offers no action`() {
        val (api, _) = api(PACKAGES)
        openSheet(api)

        assertTrue(exists("Listo"))
        compose.onNodeWithTag("package-install-done").assertDoesNotExist()
        compose.onNodeWithTag("package-update-done").assertDoesNotExist()
        compose.onNodeWithTag("package-activate-done").assertDoesNotExist()
        compose.onNodeWithTag("package-disabled-done").assertDoesNotExist()
    }

    @Test
    fun `an activation failure stays in the offer dialog with its message`() {
        val (api, _) = api(PACKAGES, activateFailure = true)
        openSheet(api)

        compose.onNodeWithTag("package-install-new").performClick()
        awaitText("El módulo está instalado. ¿Quieres activarlo ahora?")
        compose.onNodeWithTag("module-activate-confirm").performClick()
        awaitText("No tienes acceso")

        assertTrue(exists("El módulo está instalado. ¿Quieres activarlo ahora?"))
    }

    @Test
    fun `a double tap sends one install request`() {
        val gate = CompletableDeferred<Unit>()
        val (api, recorded) = gatedApi(gate)
        openSheet(api)

        compose.onNodeWithTag("package-install-new").performTouchInput {
            click()
            click()
        }
        compose.waitForIdle()

        gate.complete(Unit)
        compose.waitForIdle()

        val installs = recorded.count {
            it.method == HttpMethod.Post && it.url.encodedPath == "/api/v1/modules/new/install"
        }
        assertEquals(1, installs)
    }

    @Test
    fun `a delayed install keeps the sheet open and refreshes the modules list`() {
        val gate = CompletableDeferred<Unit>()
        val (api, recorded) = gatedApi(gate)
        openSheet(api)

        compose.onNodeWithTag("package-install-new").performClick()
        compose.waitForIdle()

        // The sheet is still present while the mutation is in flight, even if the
        // administrator tries to swipe it away.
        compose.onNodeWithText("Instalar un módulo").performTouchInput {
            swipeDown(startY = top + 1f, endY = bottom + 1200f, durationMillis = 300)
        }
        compose.waitForIdle()
        assertTrue(exists("Instalar un módulo"))

        gate.complete(Unit)
        compose.waitForIdle()

        val modulesGets = recorded.count {
            it.method == HttpMethod.Get && it.url.encodedPath == "/api/v1/modules"
        }
        // Initial load plus the onChanged reload after the install succeeds.
        assertTrue(modulesGets >= 2)
        awaitText("El módulo está instalado. ¿Quieres activarlo ahora?")
    }

    private companion object {
        const val MODULES = """{"modules":[],"total":0,"limit":50,"offset":0}"""
        const val MODULE_RESPONSE = """{"module":{"key":"new","name":"Nueva","state":"active"}}"""
        const val PACKAGES = """
            {"packages":[
              {"key":"new","name":"Nueva","version":"0.1.0","description":"Descripción de la nueva",
               "branding":{"color":"emerald","icon":null},"valid":true,"reason":null,
               "installed":false,"state":null,"update_available":false},
              {"key":"old","name":"Viejo","version":"0.2.0","description":"",
               "branding":{"color":"graphite","icon":null},"valid":true,"reason":null,
               "installed":true,"state":"active","update_available":true},
              {"key":"off","name":"Apagado","version":"1.0.0","description":"",
               "branding":{"color":"emerald","icon":null},"valid":true,"reason":null,
               "installed":true,"state":"installed","update_available":false},
              {"key":"done","name":"Listo","version":"1.0.0","description":"",
               "branding":{"color":"emerald","icon":null},"valid":true,"reason":null,
               "installed":true,"state":"active","update_available":false},
              {"key":"bad","name":"Roto","version":"0.1.0","description":"",
               "branding":{"color":"graphite","icon":null},"valid":false,"reason":"key_mismatch",
               "installed":false,"state":null,"update_available":false}
            ]}
        """
    }
}
