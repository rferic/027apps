package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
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
import io.ktor.http.headersOf
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * UX batch 1 behavior on Android: system back from a module root returns to
 * Modules, list load failures show an error with Retry instead of the empty
 * copy, calendar arrows expose names and the selected day stays announced, and
 * a dirty form asks before discarding the draft.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class UxBatchAndroidTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val strings = AppStrings.es

    private fun eventJson(title: String, date: String) =
        """{"id":"ev-1","title":"$title","kind":"reminder","recurrence":"none",
           "allDay":true,"startsOn":"$date","endsOn":null,
           "startsAt":"${date}T09:00:00.000Z","endsAt":null,"tz":"Europe/Madrid",
           "reminders":[],"participants":[],"source":null,"created_by":"u1"}"""

    private fun client(
        upcoming: () -> Pair<String, HttpStatusCode>,
        range: () -> Pair<String, HttpStatusCode> = { """{"events":[]}""" to HttpStatusCode.OK },
    ): ApiClient {
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val (body, status) = when {
                request.method == HttpMethod.Get && path == "/api/v1/dates/upcoming" -> upcoming()
                request.method == HttpMethod.Get && path == "/api/v1/dates" -> range()
                request.method == HttpMethod.Get && path == "/api/v1/dates/categories" ->
                    """{"locale":"es","groups":[],"categories":[],"source":null}""" to HttpStatusCode.OK
                request.method == HttpMethod.Get && path == "/api/v1/dates/participant-candidates" ->
                    """{"candidates":[]}""" to HttpStatusCode.OK
                else -> """{"error":{"code":"not_found","message":"not_found"}}""" to HttpStatusCode.NotFound
            }
            respond(
                content = body,
                status = status,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        return ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
    }

    private fun renderDates(
        api: ApiClient,
        onBack: () -> Unit = {},
        today: LocalDate? = null,
    ) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        DatesScreen(
                            api = api,
                            userId = "u1",
                            timezone = "Europe/Madrid",
                            locale = "es",
                            onBack = onBack,
                            today = today,
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun awaitText(text: String) {
        compose.waitUntil(timeoutMillis = 10_000) {
            compose.onAllNodesWithText(text, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
    }

    private fun awaitNoTag(tag: String) {
        compose.waitUntil(timeoutMillis = 10_000) {
            compose.onAllNodesWithTag(tag).fetchSemanticsNodes().isEmpty()
        }
        compose.waitForIdle()
    }

    @Test
    fun `back at the Dates root returns to Modules while detail back stays inside`() {
        var backs = 0
        val api = client({ """{"events":[${eventJson("Cena", "2027-02-05")}]}""" to HttpStatusCode.OK })
        renderDates(api, onBack = { backs++ })
        awaitText("Cena")

        Espresso.pressBack()
        compose.waitForIdle()
        assertEquals(1, backs)

        compose.onNodeWithText("Cena").performClick()
        awaitText(strings.edit)
        Espresso.pressBack()
        compose.waitForIdle()
        assertEquals(1, backs)
        compose.onNodeWithText(strings.datesUpcoming).assertIsDisplayed()
    }

    @Test
    fun `upcoming load failure shows the error with retry and retrying loads the list`() {
        var fail = true
        val api = client({
            if (fail) {
                fail = false
                """{"error":{"code":"failed","message":"failed"}}""" to HttpStatusCode.InternalServerError
            } else {
                """{"events":[${eventJson("Cena", "2027-02-05")}]}""" to HttpStatusCode.OK
            }
        })
        renderDates(api)

        awaitText(strings.datesErrorGeneric)
        compose.onNodeWithTag("dates-upcoming-retry").assertExists()
        assertEquals(
            0,
            compose.onAllNodesWithText(strings.datesNoUpcoming, useUnmergedTree = true)
                .fetchSemanticsNodes().size,
        )

        compose.onNodeWithTag("dates-upcoming-retry").performClick()
        awaitText("Cena")
        compose.onNodeWithTag("dates-upcoming-error").assertDoesNotExist()
    }

    @Test
    fun `calendar arrows are named and the selected day is announced`() {
        val fixedToday = LocalDate.of(2026, 12, 25)
        val today = fixedToday.toString()
        val api = client(
            upcoming = { """{"events":[${eventJson("Cena", today)}]}""" to HttpStatusCode.OK },
            range = { """{"events":[${eventJson("Cena", today)}]}""" to HttpStatusCode.OK },
        )
        renderDates(api, today = fixedToday)
        awaitText("Cena")

        compose.onNodeWithText(strings.datesCalendar).performClick()
        compose.waitUntil(timeoutMillis = 10_000) {
            compose.onAllNodesWithTag("dates-day-$today").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithContentDescription(strings.datesPreviousMonth).assertExists()
        compose.onNodeWithContentDescription(strings.datesNextMonth).assertExists()
        compose.onNodeWithTag("dates-day-$today").assertIsSelected()
    }

    @Test
    fun `month load failure shows the error and retry instead of the empty month`() {
        var fail = true
        val api = client(
            upcoming = { """{"events":[]}""" to HttpStatusCode.OK },
            range = {
                if (fail) {
                    fail = false
                    """{"error":{"code":"failed","message":"failed"}}""" to HttpStatusCode.InternalServerError
                } else {
                    """{"events":[]}""" to HttpStatusCode.OK
                }
            },
        )
        renderDates(api)

        compose.onNodeWithText(strings.datesCalendar).performClick()
        awaitText(strings.datesErrorGeneric)
        compose.onNodeWithTag("dates-month-retry").assertExists()
        assertEquals(
            0,
            compose.onAllNodesWithText(strings.datesNoMonthEvents, useUnmergedTree = true)
                .fetchSemanticsNodes().size,
        )

        compose.onNodeWithTag("dates-month-retry").performClick()
        compose.waitUntil(timeoutMillis = 10_000) {
            compose.onAllNodesWithText(strings.datesNoMonthEvents, useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty()
        }
    }

    @Test
    fun `dirty Dates form asks before discarding on back and cancel`() {
        val api = client({ """{"events":[]}""" to HttpStatusCode.OK })
        renderDates(api)
        awaitText(strings.datesNoUpcoming)

        compose.onNodeWithContentDescription(strings.datesNewEvent).performClick()
        awaitText(strings.datesCreateEvent)
        compose.onNodeWithTag("dates-title").performTextInput("Borrador")
        compose.onNodeWithText("Borrador").assertExists()

        compose.onNodeWithTag("sheet-cancel").performClick()
        awaitText(strings.discardChangesTitle)
        compose.onNodeWithTag("sheet-discard-keep").performClick()
        compose.onNodeWithTag("dates-form").assertExists()

        Espresso.pressBack()
        awaitText(strings.discardChangesTitle)
        compose.onNodeWithTag("sheet-discard-confirm").performClick()
        awaitNoTag("dates-form")
    }

    @Test
    fun `settings role label translates every role and never shows the raw id`() {
        assertEquals(strings.inviteMember, settingsRoleLabel("user", strings))
        assertEquals(strings.inviteAdmin, settingsRoleLabel("admin", strings))
        assertEquals(strings.roleSuperAdmin, settingsRoleLabel("super_admin", strings))
        assertEquals(strings.inviteMember, settingsRoleLabel("unknown", strings))
        assertEquals("Superadministrador", AppStrings.es.roleSuperAdmin)
        assertEquals("Super administrator", AppStrings.en.roleSuperAdmin)
    }
}
