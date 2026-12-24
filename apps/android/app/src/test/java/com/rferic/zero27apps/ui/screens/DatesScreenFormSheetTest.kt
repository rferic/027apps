package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.espresso.Espresso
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
import io.ktor.http.content.TextContent
import io.ktor.http.headersOf
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Create/edit is a bottom sheet over the Dates list or detail: opening it keeps
 * the screen underneath, cancel/back closes without sending anything, local
 * validation errors stay in the sheet, and saving from the sheet lands on the
 * saved event detail and refreshes the lists.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class DatesScreenFormSheetTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val strings = AppStrings.es

    private class DatesMock {
        val posts = mutableListOf<String?>()
        val patches = mutableListOf<String?>()
        private val eventJson =
            """{"id":"ev-1","title":"Cena","kind":"reminder","recurrence":"none",
               "allDay":true,"startsOn":"2027-02-05","endsOn":null,
               "startsAt":"2027-02-05T09:00:00.000Z","endsAt":null,"tz":"Europe/Madrid",
               "reminders":[],"participants":[],"source":null,"created_by":"u1"}"""
        private val savedJson =
            """{"id":"ev-new","title":"Cena nueva","kind":"reminder","recurrence":"none",
               "allDay":true,"startsOn":"2027-02-05","endsOn":null,
               "startsAt":"2027-02-05T09:00:00.000Z","endsAt":null,"tz":"Europe/Madrid",
               "reminders":[],"participants":[],"source":null,"created_by":"u1"}"""

        fun client(): ApiClient {
            val engine = MockEngine { request ->
                val path = request.url.encodedPath
                val body = (request.body as? TextContent)?.text
                if (request.method == HttpMethod.Post && path == "/api/v1/dates") posts += body
                if (request.method == HttpMethod.Patch && path == "/api/v1/dates/ev-1") patches += body
                val responseBody = when {
                    request.method == HttpMethod.Get && path == "/api/v1/dates/upcoming" ->
                        """{"events":[$eventJson]}"""
                    request.method == HttpMethod.Get && path == "/api/v1/dates" ->
                        """{"events":[$eventJson]}"""
                    request.method == HttpMethod.Get && path == "/api/v1/dates/categories" ->
                        """{"locale":"es","groups":[],"categories":[],"source":null}"""
                    request.method == HttpMethod.Get && path == "/api/v1/dates/participant-candidates" ->
                        """{"candidates":[]}"""
                    request.method == HttpMethod.Get && path == "/api/v1/dates/ev-1" ->
                        """{"event":$eventJson}"""
                    request.method == HttpMethod.Post && path == "/api/v1/dates" ->
                        """{"event":$savedJson}"""
                    else -> """{"error":{"code":"not_found","message":"not_found"}}"""
                }
                val status = if (responseBody.startsWith("{\"error\"")) HttpStatusCode.NotFound else HttpStatusCode.OK
                respond(
                    content = responseBody,
                    status = status,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
            return ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        }
    }

    private fun render(mock: DatesMock) {
        val api = mock.client()
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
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

    private fun awaitText(text: String) {
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText(text, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
    }

    private fun awaitNoTag(tag: String) {
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag(tag).fetchSemanticsNodes().isEmpty()
        }
        compose.waitForIdle()
    }

    @Test
    fun `create opens as a sheet over the upcoming list and cancel closes without saving`() {
        val mock = DatesMock()
        render(mock)
        awaitText("Cena")

        compose.onNodeWithContentDescription(strings.datesNewEvent).performClick()
        awaitText(strings.datesNewEvent)

        compose.onNodeWithTag("dates-form").assertIsDisplayed()
        // The list stays composed underneath the sheet instead of being replaced.
        assertTrue(compose.onAllNodesWithText(strings.datesUpcoming).fetchSemanticsNodes().isNotEmpty())

        compose.onNodeWithText(strings.cancel).performClick()
        awaitNoTag("dates-form")
        assertTrue(compose.onAllNodesWithText(strings.datesUpcoming).fetchSemanticsNodes().isNotEmpty())
        assertTrue(mock.posts.isEmpty())
    }

    @Test
    fun `back closes the create sheet without saving and keeps the list`() {
        val mock = DatesMock()
        render(mock)
        awaitText("Cena")

        compose.onNodeWithContentDescription(strings.datesNewEvent).performClick()
        awaitText(strings.datesNewEvent)
        compose.onNodeWithTag("dates-form").assertExists()

        Espresso.pressBack()
        awaitNoTag("dates-form")
        assertTrue(compose.onAllNodesWithText(strings.datesUpcoming).fetchSemanticsNodes().isNotEmpty())
        assertTrue(mock.posts.isEmpty())
    }

    @Test
    fun `edit opens as a sheet over the detail and cancel keeps the detail without saving`() {
        val mock = DatesMock()
        render(mock)
        awaitText("Cena")
        compose.onNodeWithText("Cena").performClick()
        awaitText(strings.edit)

        compose.onNodeWithText(strings.edit).performClick()
        awaitText(strings.datesEditEvent)
        compose.onNodeWithTag("dates-form").assertExists()
        // The detail remains underneath: its dock still holds the Editar action.
        assertTrue(compose.onAllNodesWithText(strings.edit).fetchSemanticsNodes().isNotEmpty())

        compose.onNodeWithText(strings.cancel).performClick()
        awaitNoTag("dates-form")
        assertTrue(compose.onAllNodesWithText(strings.edit).fetchSemanticsNodes().isNotEmpty())
        assertTrue(mock.patches.isEmpty())
    }

    @Test
    fun `validation error stays in the sheet and a valid save lands on the event detail`() {
        val mock = DatesMock()
        render(mock)
        awaitText("Cena")

        compose.onNodeWithContentDescription(strings.datesNewEvent).performClick()
        awaitText(strings.datesCreateEvent)
        compose.onNodeWithText(strings.datesCreateEvent).performClick()
        awaitText(strings.datesErrorTitle)
        compose.onNodeWithTag("dates-form").assertExists()
        assertTrue(mock.posts.isEmpty())

        compose.onNodeWithTag("dates-title").performTextInput("Cena nueva")
        compose.onNodeWithText(strings.datesCreateEvent).performClick()

        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag("dates-form").fetchSemanticsNodes().isEmpty() &&
                compose.onAllNodesWithText("Cena nueva", useUnmergedTree = true)
                    .fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
        assertEquals(1, mock.posts.size)
        assertTrue(mock.posts.single().orEmpty().contains("\"title\":\"Cena nueva\""))
        compose.onNodeWithText("Cena nueva").assertExists()
    }
}
