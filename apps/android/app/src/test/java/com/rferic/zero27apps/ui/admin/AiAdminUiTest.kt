package com.rferic.zero27apps.ui.admin

import android.app.Application
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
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
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Renders the AI administration block and the Finanzas AI editor on the JVM:
 * the masked key is the only key on screen, the no-connectors hint guides to
 * Administración → IA, and `finances.ai` is no longer a read-only row.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class AiAdminUiTest {
    @get:Rule
    val compose = createComposeRule()

    private val connectorId = "11111111-1111-4111-8111-111111111111"

    private fun api(connectors: String, withConnector: Boolean = true): ApiClient {
        val engine = MockEngine.create {
            dispatcher = kotlinx.coroutines.Dispatchers.Unconfined
            addHandler { request ->
            val path = request.url.encodedPath
            val body = when {
                path == "/api/v1/settings/ai/connectors" -> connectors
                path == "/api/v1/settings/ai/usage" -> USAGE
                path == "/api/v1/modules" -> MODULES
                path == "/api/v1/modules/finances" -> MODULE_DETAIL
                path == "/api/v1/modules/finances/settings" -> MODULE_SETTINGS
                path == "/api/v1/modules/finances/jobs" -> """{"runs":[]}"""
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
            token = { "capture-token" },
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
    fun `connectors show masked keys, in-use badge and the usage tab`() {
        setScreen {
            AiAdminScreen(api = api("""{"connectors":[$CONNECTOR]}"""), locale = "es", onBack = {})
        }
        awaitText("Casa")
        assertEquals(true, exists("····wxyz"))
        assertEquals(true, exists("En uso"))
        assertEquals(true, exists("Clave OK"))
        assertEquals(true, exists("Nuevo conector"))
        // The plaintext key is never part of the screen (the server never sends it).
        assertEquals(false, exists("sk-live"))

        compose.onNodeWithText("Uso").performClick()
        awaitText("Este mes por conector")
        assertEquals(true, exists("Llamadas"))
        assertEquals(true, exists("gpt-5-nano"))
        assertEquals(true, exists("Cargar más"))
    }

    @Test
    fun `provider logos compose for every known provider and the neutral fallback`() {
        setScreen {
            Column {
                for (provider in AiProviders.all()) {
                    AiProviderLogo(provider = provider.id)
                }
                AiProviderLogo(provider = "mystery")
            }
        }
        compose.waitForIdle()
        for (provider in AiProviders.all()) {
            compose.onNodeWithTag("ai-provider-logo-${provider.id}", useUnmergedTree = true).assertExists()
        }
        compose.onNodeWithTag("ai-provider-logo-unknown", useUnmergedTree = true).assertExists()
    }

    @Test
    fun `finances ai is editable and hints where to create connectors`() {
        setScreen {
            ModulesScreen(api = api("""{"connectors":[]}"""), onBack = {}, locale = "es", onOpenAiAdmin = {})
        }
        awaitText("Finanzas")
        compose.onNodeWithText("Finanzas").performClick()
        awaitText("gpt-5-nano")
        assertEquals(false, exists("Solo lectura aquí"))

        compose.onNodeWithText("Conector y modelo de IA").performClick()
        awaitText("Aún no hay conectores. Crea uno en Administración → IA.")
        assertEquals(true, exists("Conector y modelo de IA"))
        assertEquals(true, exists("Crear o gestionar conectores en Administración → IA"))
    }

    private companion object {
        const val CONNECTOR = """
            {"id":"11111111-1111-4111-8111-111111111111","name":"Casa","provider":"openai",
             "apiKeyLast4":"wxyz","keyStatus":"ok","status":"active","statusChangedAt":null,
             "lastTestAt":null,"lastTestOk":null,"lastTestError":null,"monthlyCapMicros":5000000,
             "billingCurrency":"EUR","zeroRetentionConfirmedAt":"2026-12-01T10:00:00Z",
             "zeroRetentionConfirmedBy":"u1","sortOrder":0,"archivedAt":null,"createdBy":"u1",
             "createdAt":"2026-12-01T10:00:00Z","updatedAt":"2026-12-14T10:00:00Z",
             "monthlySpentMicros":1250000,"referenced":true,"referencedAsPrimary":false}
        """

        const val USAGE = """
            {"rows":[{"id":"u1","connectorId":"11111111-1111-4111-8111-111111111111",
              "model":"gpt-5-nano","connectorName":"Casa","connectorProvider":"openai",
              "billingCurrency":"EUR","moduleKey":"finances","operation":"extract_statement",
              "inputTokens":1200,"outputTokens":300,"estimatedMicros":216000,"costMicros":180000,
              "outcome":"ok","createdAt":"2026-12-14T10:00:00Z"}],
             "total":51,"modules":["finances"],
             "connectors":[{"id":"11111111-1111-4111-8111-111111111111","name":"Casa","provider":"openai"}],
             "monthly":{"since":"2026-12-01T00:00:00Z","byConnector":[
               {"connectorId":"11111111-1111-4111-8111-111111111111","connectorName":"Casa",
                "connectorProvider":"openai","billingCurrency":"EUR","calls":3,"inputTokens":3600,
                "outputTokens":900,"estimatedMicros":648000,"costMicros":540000}],
              "byModule":[{"moduleKey":"finances","calls":3,"inputTokens":3600,"outputTokens":900,
                "estimatedMicros":648000,"costMicros":540000}]},
             "limit":50,"offset":0}
        """

        const val MODULES = """
            {"modules":[{"key":"finances","name":"Finanzas","default_name":"Finanzas","version":"1.8.0",
              "state":"active","delegable":true,"is_public":false,"mcp_exposed":"read",
              "installed_at":"2026-12-15T10:00:00Z","branding":{"color":"graphite","icon":"assets/icon.svg"},
              "admin_screens":[]}],"total":1,"limit":50,"offset":0}
        """

        const val MODULE_DETAIL = """
            {"module":{"key":"finances","name":"Finanzas","default_name":"Finanzas","version":"1.8.0",
              "state":"active","delegable":true,"is_public":false,"mcp_exposed":"read",
              "installed_at":"2026-12-15T10:00:00Z","branding":{"color":"graphite","icon":"assets/icon.svg"},
              "admin_screens":[]}}
        """

        const val MODULE_SETTINGS = """
            {"settings":[{"key":"finances.ai","label":"Conector y modelo de IA",
              "help":"Conector y modelo para extractos escaneados, con respaldos ordenados.",
              "category_key":"ai","configured":true,"is_secret":false,"is_public":false,
              "mcp_access":"none","sort_order":70,
              "value":{"primary":{"connector_id":"11111111-1111-4111-8111-111111111111",
                "model":"gpt-5-nano","input_price_micros_per_mtok":50000,
                "output_price_micros_per_mtok":400000,"max_input_tokens":32000,
                "max_output_tokens":8000},"fallbacks":[]}}]}
        """
    }
}
