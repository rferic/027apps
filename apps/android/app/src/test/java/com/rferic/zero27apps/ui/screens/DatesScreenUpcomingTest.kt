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

/**
 * The Upcoming tab requests every future event (no `days` window) and renders
 * an event more than 30 days away, such as a 5 February 2027 event seen on
 * 23 December 2026.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class DatesScreenUpcomingTest {
    @get:Rule
    val compose = createComposeRule()

    private fun render(eventsJson: String, onUpcoming: (String) -> Unit) {
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val body = when {
                request.method == HttpMethod.Get && path == "/api/v1/dates/upcoming" -> {
                    onUpcoming("$path?${request.url.encodedQuery}")
                    """{"events":$eventsJson}"""
                }
                request.method == HttpMethod.Get && path == "/api/v1/dates" -> """{"events":[]}"""
                request.method == HttpMethod.Get && path == "/api/v1/dates/categories" ->
                    """{"locale":"es","groups":[],"categories":[]}"""
                request.method == HttpMethod.Get && path == "/api/v1/dates/participant-candidates" ->
                    """{"candidates":[]}"""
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
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun `a February event 40 days ahead appears in Proximos without a days window`() {
        var upcomingRequest = ""
        render(
            """[{"id":"ev-feb","title":"Renovar seguro","kind":"reminder","recurrence":"none",
               "allDay":true,"startsOn":"2027-02-05","endsOn":null,
               "startsAt":"2027-02-05T09:00:00.000Z","endsAt":null,"tz":"Europe/Madrid",
               "reminders":[],"participants":[],"source":null}]""",
            onUpcoming = { upcomingRequest = it },
        )

        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("Renovar seguro", useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
        compose.onNodeWithText("Renovar seguro").assertExists()
        assertEquals("/api/v1/dates/upcoming?", upcomingRequest)
    }

    @Test
    fun `the empty state appears when no future events exist`() {
        render("[]", onUpcoming = {})

        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("No hay próximos eventos.", useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
        compose.onNodeWithText("No hay próximos eventos.").assertExists()
    }
}
