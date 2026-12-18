package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesResetAccountResponse
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.OutgoingContent
import io.ktor.http.headersOf
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class FinancesResetTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es
    private val account = "11111111-1111-4111-8111-111111111111"

    private fun client(engine: MockEngine) = ApiClient(
        "https://example.test",
        engine,
        { "token" },
        { RefreshResult.Rejected },
    )

    @Test
    fun resetSheetRequiresTheExactGroupNameAndReportsCounts() {
        var resetResult: FinancesResetAccountResponse? = null
        val bodies = mutableListOf<String>()
        val engine = MockEngine { request ->
            val body = Json.parseToJsonElement(
                (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
            ).jsonObject
            bodies += body["confirm_name"]?.jsonPrimitive?.content.orEmpty()
            assertTrue(request.headers["Idempotency-Key"]?.isNotBlank() == true)
            respond(
                content = """{"account_id":"$account","deleted":{"movements":2,"imports":1}}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = client(engine)
        val dto = FinancesAccountDto(id = account, name = "Familia", role = "owner")

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        FinancesResetAccountSheet(
                            api = api,
                            account = dto,
                            strings = strings,
                            onReset = { resetResult = it },
                            onDismiss = {},
                        )
                    }
                }
            }
        }
        compose.waitForIdle()

        compose.onNodeWithText("Escribe Familia para confirmar").assertExists()
        compose.onNodeWithText(
            "Esto elimina de forma permanente todos los movimientos y el historial de importaciones de Familia, incluidos los movimientos ligados a reglas y sus decisiones de auditoría. Se conservan el grupo, los miembros, las cuentas bancarias, los sobres, las reglas y la configuración.",
        ).assertExists()

        val primary = hasText("Limpiar datos importados") and hasClickAction()
        compose.onNode(primary).assertIsNotEnabled()

        compose.onAllNodes(hasSetTextAction())[0].performTextReplacement("fam")
        compose.waitForIdle()
        compose.onNode(primary).assertIsNotEnabled()
        compose.onNode(primary).performClick()
        compose.waitForIdle()
        assertTrue("mismatched name must not call the API", bodies.isEmpty())

        compose.onAllNodes(hasSetTextAction())[0].performTextReplacement("Familia")
        compose.waitForIdle()
        compose.onNode(primary).assertIsEnabled()
        compose.onNode(primary).performClick()
        compose.waitUntil(timeoutMillis = 5_000) { resetResult != null }
        assertEquals(listOf("Familia"), bodies)
        assertEquals(2, resetResult?.deleted?.movements)
        assertEquals(1, resetResult?.deleted?.imports)
    }

    @Test
    fun resetSheetShowsTheServerConfirmationMismatchError() {
        val engine = MockEngine {
            respond(
                content = """{"error":{"code":"validation_failed","message":"Validation failed","request_id":"req",
                  "details":{"reason":"confirmation_mismatch"}}}""",
                status = HttpStatusCode.BadRequest,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = client(engine)
        val dto = FinancesAccountDto(id = account, name = "Familia", role = "owner")

        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        FinancesResetAccountSheet(
                            api = api,
                            account = dto,
                            strings = strings,
                            onReset = {},
                            onDismiss = {},
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
        compose.onAllNodes(hasSetTextAction())[0].performTextReplacement("Familia")
        compose.waitForIdle()
        compose.onNode(hasText("Limpiar datos importados") and hasClickAction()).performClick()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("El nombre del grupo no coincide.").fetchSemanticsNodes().isNotEmpty()
        }
    }

    @Test
    fun onlyAnOwnerSeesTheClearImportedDataActionOnTheMembersTab() {
        fun openMembers(role: String) {
            val engine = MockEngine { request ->
                val path = request.url.encodedPath
                val body = when {
                    request.method == HttpMethod.Get && path == "/api/v1/finances/accounts" ->
                        """{"accounts":[{"id":"$account","name":"Familia","base_currency":"EUR","role":"$role","bank_accounts":[]}]}"""
                    path == "/api/v1/finances/envelopes" -> """{"envelopes":[]}"""
                    path == "/api/v1/finances/categories" -> "{}"
                    path == "/api/v1/finances/imports" -> """{"imports":[]}"""
                    path == "/api/v1/finances/accounts/$account/members" ->
                        """{"members":[{"id":"m1","account_id":"$account","user_id":"u1","role":"$role","state":"active","display_name":"Ana","email":"ana@example.test","created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-01T10:00:00Z"}]}"""
                    path == "/api/v1/currencies" ->
                        """{"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true}]}"""
                    else -> "{}"
                }
                respond(content = body, status = HttpStatusCode.OK, headers = headersOf(HttpHeaders.ContentType, "application/json"))
            }
            val api = client(engine)
            compose.setContent {
                Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                    Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                        CompositionLocalProvider(LocalStrings provides strings) {
                            FinancesScreen(api = api, userId = "u1", locale = "es", onBack = {})
                        }
                    }
                }
            }
            compose.waitForIdle()
            compose.waitUntil(timeoutMillis = 5_000) {
                compose.onAllNodesWithText("Entrar al grupo").fetchSemanticsNodes().isNotEmpty()
            }
            compose.onNodeWithTag("finances-group-$account").performClick()
            compose.waitForIdle()
            compose.onNodeWithTag("finances-tab-members").performScrollTo().performClick()
            compose.waitForIdle()
        }

        openMembers("owner")
        assertTrue(
            compose.onAllNodesWithText(strings.financesClearImportedData).fetchSemanticsNodes().isNotEmpty(),
        )
        compose.onNodeWithText(strings.financesClearImportedData).performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Escribe Familia para confirmar").assertExists()
    }

    @Test
    fun nonOwnerMembersDoNotSeeTheClearImportedDataAction() {
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val body = when {
                request.method == HttpMethod.Get && path == "/api/v1/finances/accounts" ->
                    """{"accounts":[{"id":"$account","name":"Familia","base_currency":"EUR","role":"viewer","bank_accounts":[]}]}"""
                path == "/api/v1/finances/envelopes" -> """{"envelopes":[]}"""
                path == "/api/v1/finances/categories" -> "{}"
                path == "/api/v1/finances/imports" -> """{"imports":[]}"""
                path == "/api/v1/finances/accounts/$account/members" ->
                    """{"members":[{"id":"m1","account_id":"$account","user_id":"u1","role":"viewer","state":"active","display_name":"Ana","email":"ana@example.test","created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-01T10:00:00Z"}]}"""
                path == "/api/v1/currencies" ->
                    """{"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true}]}"""
                else -> "{}"
            }
            respond(content = body, status = HttpStatusCode.OK, headers = headersOf(HttpHeaders.ContentType, "application/json"))
        }
        val api = client(engine)
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        FinancesScreen(api = api, userId = "u1", locale = "es", onBack = {})
                    }
                }
            }
        }
        compose.waitForIdle()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("Entrar al grupo").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag("finances-group-$account").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("finances-tab-members").performScrollTo().performClick()
        compose.waitForIdle()
        assertFalse(
            compose.onAllNodesWithText(strings.financesClearImportedData).fetchSemanticsNodes().isNotEmpty(),
        )
    }
}
