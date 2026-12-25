package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import com.rferic.zero27apps.data.ApiClient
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
import io.ktor.http.headersOf
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The FAB's new-event action opens the create form as soon as Dates mounts. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class DatesScreenStartTest {
    @get:Rule
    val compose = createComposeRule()

    private fun render(startAction: String?, onStartConsumed: () -> Unit) {
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val body = when {
                request.method == HttpMethod.Get && path == "/api/v1/dates/upcoming" ->
                    """{"events":[]}"""
                request.method == HttpMethod.Get && path == "/api/v1/dates" ->
                    """{"events":[]}"""
                request.method == HttpMethod.Get && path == "/api/v1/dates/categories" ->
                    """{"locale":"es","groups":[],"categories":[]}"""
                request.method == HttpMethod.Get &&
                    path == "/api/v1/dates/participant-candidates" -> """{"candidates":[]}"""
                else -> """{"error":{"code":"not_found","message":"not_found"}}"""
            }
            val status = if (body.startsWith("{\"error\"")) HttpStatusCode.NotFound else HttpStatusCode.OK
            respond(
                content = body,
                status = status,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                        DatesScreen(
                            api = api,
                            userId = "u1",
                            timezone = "Europe/Madrid",
                            locale = "es",
                            onBack = {},
                            startAction = startAction,
                            onStartConsumed = onStartConsumed,
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun `new event start action opens the create form once`() {
        var consumed = 0
        render(startAction = "new_event", onStartConsumed = { consumed++ })

        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("Nuevo evento", useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
        compose.onNodeWithText("Nuevo evento").assertExists()
        assertEquals(1, consumed)
    }

    @Test
    fun `without a start action the list stays open`() {
        var consumed = 0
        render(startAction = null, onStartConsumed = { consumed++ })

        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("Próximos", useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
        assertEquals(0, consumed)
    }
}
