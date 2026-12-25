package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertWidthIsAtLeast
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.unit.dp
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
import kotlinx.coroutines.CompletableDeferred
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * The redesigned mobile calendar: compact month cells with event dots and a
 * readable selected-day agenda below, full-date and selection semantics, 44 dp
 * targets, Today, cancellable month loads with no stale content, and month and
 * selected day kept when opening an event and coming back.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w360dp-h800dp-xxhdpi", sdk = [35], application = Application::class)
class DatesScreenCalendarTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val strings = AppStrings.es

    // A fixed day in the profile zone keeps the calendar independent of the CI clock/timezone.
    private val today = LocalDate.of(2026, 12, 25)
    private val todayKey = today.toString()
    private val todayMonth = YearMonth.from(today)

    private fun eventJson(
        id: String = "ev-1",
        title: String,
        date: String,
        startsAt: String = "${date}T09:00:00.000Z",
    ) = """{"id":"$id","title":"$title","kind":"reminder","recurrence":"none",
           "allDay":true,"startsOn":"$date","endsOn":null,
           "startsAt":"$startsAt","endsAt":null,"tz":"Europe/Madrid",
           "reminders":[],"participants":[],"source":null,"created_by":"u1"}"""

    private fun monthLabel(month: YearMonth): String =
        DateTimeFormatter.ofPattern("LLLL yyyy", Locale.forLanguageTag("es"))
            .format(month)
            .replaceFirstChar { it.uppercase() }

    private inner class RangeServer(
        val eventsFor: suspend (from: String, to: String) -> Pair<String, HttpStatusCode>,
    ) {
        var rangeRequests = 0
        var lastFrom: String? = null
        val detailEvents = mutableMapOf<String, String>()
        var patchResponse: String? = null
        var patchSideEffect: (() -> Unit)? = null
        val upcoming: () -> String = { """{"events":[]}""" }

        fun client(): ApiClient {
            val engine = MockEngine { request ->
                val path = request.url.encodedPath
                val body = when {
                    request.method == HttpMethod.Get && path == "/api/v1/dates/upcoming" ->
                        upcoming() to HttpStatusCode.OK
                    request.method == HttpMethod.Get && path == "/api/v1/dates" -> {
                        rangeRequests += 1
                        val from = request.url.parameters["from"].orEmpty()
                        val to = request.url.parameters["to"].orEmpty()
                        lastFrom = from
                        eventsFor(from, to)
                    }
                    request.method == HttpMethod.Get && path == "/api/v1/dates/categories" ->
                        """{"locale":"es","groups":[],"categories":[],"source":null}""" to HttpStatusCode.OK
                    request.method == HttpMethod.Get && path == "/api/v1/dates/participant-candidates" ->
                        """{"candidates":[]}""" to HttpStatusCode.OK
                    request.method == HttpMethod.Get && detailEvents[path.removePrefix("/api/v1/dates/")] != null ->
                        """{"event":${detailEvents[path.removePrefix("/api/v1/dates/")]}}""" to HttpStatusCode.OK
                    request.method == HttpMethod.Patch && path == "/api/v1/dates/ev-1" -> {
                        patchSideEffect?.invoke()
                        (patchResponse ?: """{"event":${eventJson(title = "Cena", date = todayKey)}}""") to
                            HttpStatusCode.OK
                    }
                    else -> """{"error":{"code":"not_found","message":"not_found"}}""" to HttpStatusCode.NotFound
                }
                val (responseBody, status) = body
                respond(
                    content = responseBody,
                    status = status,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
            return ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        }
    }

    private fun render(api: ApiClient) {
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
                            today = today,
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun awaitText(text: String) {
        compose.waitUntil(timeoutMillis = 15_000) {
            compose.onAllNodesWithText(text, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
    }

    private fun awaitNoText(text: String) {
        compose.waitUntil(timeoutMillis = 15_000) {
            compose.onAllNodesWithText(text, useUnmergedTree = true).fetchSemanticsNodes().isEmpty()
        }
        compose.waitForIdle()
    }

    private fun awaitTag(tag: String) {
        compose.waitUntil(timeoutMillis = 15_000) {
            compose.onAllNodesWithTag(tag).fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
    }

    private fun openCalendar() {
        compose.onNodeWithText(strings.datesCalendar).performClick()
        awaitTag("dates-month-grid-compact")
    }

    @Test
    fun `compact month shows the selected day agenda and announces date, count and selection`() {
        val otherDay = if (today.dayOfMonth == 1) today.withDayOfMonth(2) else today.withDayOfMonth(1)
        val otherKey = otherDay.toString()
        val server = RangeServer { from, _ ->
            if (from.take(7) == todayMonth.toString()) {
                val events = listOf(
                    eventJson(id = "ev-1", title = "Cena de hoy", date = todayKey),
                    eventJson(id = "ev-2", title = "Reunión", date = otherKey),
                )
                """{"events":[${events.joinToString(",")}]}""" to HttpStatusCode.OK
            } else {
                """{"events":[]}""" to HttpStatusCode.OK
            }
        }
        render(server.client())

        openCalendar()
        awaitText("Cena de hoy")

        // The compact cell carries dots only, so the event title lives in the agenda card once.
        assertEquals(
            1,
            compose.onAllNodesWithText("Cena de hoy", useUnmergedTree = true).fetchSemanticsNodes().size,
        )
        assertEquals(
            0,
            compose.onAllNodesWithText("Reunión", useUnmergedTree = true).fetchSemanticsNodes().size,
        )
        compose.onNodeWithTag("dates-month-grid-compact").assertExists()
        assertEquals(0, compose.onAllNodesWithTag("dates-month-grid-wide").fetchSemanticsNodes().size)

        val todayCell = compose.onNodeWithTag("dates-day-$todayKey")
        todayCell.assertIsSelected()
        todayCell.assertWidthIsAtLeast(44.dp)
        todayCell.assertHeightIsAtLeast(44.dp)
        compose
            .onNodeWithContentDescription(dateDayDescription(todayKey, 1, "es", strings))
            .assertExists()
        compose.onNodeWithText(monthLabel(todayMonth)).assertExists()
        compose.onNodeWithText(
            formatCalendarDateFull(todayKey, "es").replaceFirstChar { it.uppercase() },
        ).assertExists()

        compose.onNodeWithTag("dates-day-$otherKey").performClick()
        awaitText("Reunión")
        awaitNoText("Cena de hoy")
        compose.onNodeWithTag("dates-day-$otherKey").assertIsSelected()
        compose.onNodeWithTag("dates-day-$todayKey").assertIsNotSelected()
        compose
            .onNodeWithContentDescription(dateDayDescription(otherKey, 1, "es", strings))
            .assertExists()

        // Opening the event and coming back keeps the month and selected day.
        compose.onNodeWithText("Reunión").performClick()
        awaitText(strings.edit)
        Espresso.pressBack()
        awaitTag("dates-month-grid-compact")
        awaitText("Reunión")
        compose.onNodeWithTag("dates-day-$otherKey").assertIsSelected()
        compose.onNodeWithText(monthLabel(todayMonth)).assertExists()
    }

    @Test
    fun `today returns to the current month and selects today without reloading it`() {
        val server = RangeServer { from, _ ->
            if (from.take(7) == todayMonth.toString()) {
                """{"events":[${eventJson(title = "Cena", date = todayKey)}]}""" to HttpStatusCode.OK
            } else {
                """{"events":[]}""" to HttpStatusCode.OK
            }
        }
        render(server.client())

        openCalendar()
        awaitText("Cena")
        val initialRequests = server.rangeRequests

        compose.onNodeWithContentDescription(strings.datesNextMonth).performClick()
        awaitText(monthLabel(todayMonth.plusMonths(1)))
        awaitText(strings.datesNoMonthEvents)

        compose.onNodeWithTag("dates-month-today").performClick()
        awaitText(monthLabel(todayMonth))
        awaitText("Cena")
        compose.onNodeWithTag("dates-day-$todayKey").assertIsSelected()
        compose.waitUntil(timeoutMillis = 15_000) { server.rangeRequests > initialRequests }

        val requestsAfterToday = server.rangeRequests
        compose.onNodeWithTag("dates-month-today").performClick()
        compose.waitForIdle()
        assertEquals(requestsAfterToday, server.rangeRequests)
        compose.onNodeWithTag("dates-day-$todayKey").assertIsSelected()
    }

    @Test
    fun `changing month updates the label at once and a stale response never overwrites it`() {
        val next = todayMonth.plusMonths(1)
        val nextNext = todayMonth.plusMonths(2)
        val staleGate = CompletableDeferred<Pair<String, HttpStatusCode>>()
        val server = RangeServer { from, _ ->
            when {
                from.take(7) == todayMonth.toString() ->
                    """{"events":[${eventJson(title = "Cena", date = todayKey)}]}""" to HttpStatusCode.OK
                from.take(7) == next.toString() -> staleGate.await()
                from.take(7) == nextNext.toString() ->
                    """{"events":[${eventJson(title = "Mes siguiente", date = nextNext.atDay(10).toString())}]}""" to
                        HttpStatusCode.OK
                else -> """{"events":[]}""" to HttpStatusCode.OK
            }
        }
        render(server.client())

        openCalendar()
        awaitText("Cena")

        compose.onNodeWithContentDescription(strings.datesNextMonth).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(monthLabel(next)).assertIsDisplayed()
        compose.onNodeWithTag("dates-month-loading").assertExists()
        assertEquals(0, compose.onAllNodesWithText("Cena", useUnmergedTree = true).fetchSemanticsNodes().size)

        compose.onNodeWithContentDescription(strings.datesNextMonth).performClick()
        awaitText("Mes siguiente")

        staleGate.complete("""{"events":[${eventJson(title = "Mes obsoleto", date = next.atDay(5).toString())}]}""" to HttpStatusCode.OK)
        compose.waitForIdle()
        awaitText("Mes siguiente")
        assertEquals(
            0,
            compose.onAllNodesWithText("Mes obsoleto", useUnmergedTree = true).fetchSemanticsNodes().size,
        )
        compose.onNodeWithText(monthLabel(nextNext)).assertExists()
    }

    @Test
    fun `selected day with no events says so and the month keeps the empty state`() {
        val otherDay = if (today.dayOfMonth == 1) today.withDayOfMonth(2) else today.withDayOfMonth(1)
        val server = RangeServer { from, _ ->
            if (from.take(7) == todayMonth.toString()) {
                """{"events":[${eventJson(id = "ev-2", title = "Reunión", date = otherDay.toString())}]}""" to
                    HttpStatusCode.OK
            } else {
                """{"events":[]}""" to HttpStatusCode.OK
            }
        }
        render(server.client())

        openCalendar()
        awaitText(strings.datesNoDayEvents)
        compose.onNodeWithTag("dates-day-$todayKey").assertIsSelected()

        compose.onNodeWithTag("dates-day-${otherDay}").performClick()
        awaitText("Reunión")
        awaitNoText(strings.datesNoDayEvents)

        compose.onNodeWithContentDescription(strings.datesNextMonth).performClick()
        awaitText(strings.datesNoMonthEvents)
        assertEquals(0, compose.onAllNodesWithTag("dates-day-empty").fetchSemanticsNodes().size)
    }

    @Test
    fun `saving an edit from the calendar refreshes the month and keeps the selected day on return`() {
        var rangeTitle = "Cena"
        val server = RangeServer { from, _ ->
            if (from.take(7) == todayMonth.toString()) {
                """{"events":[${eventJson(title = rangeTitle, date = todayKey)}]}""" to HttpStatusCode.OK
            } else {
                """{"events":[]}""" to HttpStatusCode.OK
            }
        }
        server.detailEvents["ev-1"] = eventJson(title = "Cena", date = todayKey)
        server.patchResponse =
            """{"event":${eventJson(title = "Cena editada", date = todayKey)}}"""
        server.patchSideEffect = { rangeTitle = "Cena editada" }
        render(server.client())

        openCalendar()
        awaitText("Cena")
        compose.onNodeWithText("Cena").performClick()
        awaitText(strings.edit)
        compose.onNodeWithText(strings.edit).performClick()
        awaitText(strings.datesEditEvent)
        compose.onNodeWithTag("dates-title").performTextReplacement("Cena editada")
        val requestsBeforeSave = server.rangeRequests
        compose.onNodeWithText(strings.datesSaveEvent).performClick()
        awaitText("Cena editada")
        awaitText(strings.edit)
        compose.waitUntil(timeoutMillis = 15_000) { server.rangeRequests > requestsBeforeSave }

        Espresso.pressBack()
        awaitTag("dates-month-grid-compact")
        compose.waitUntil(timeoutMillis = 15_000) {
            compose.onAllNodesWithText("Cena editada", useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
        compose.onNodeWithTag("dates-day-$todayKey").assertIsSelected()
        compose.onNodeWithText(monthLabel(todayMonth)).assertExists()
    }
}

/**
 * Wide screens keep the month grid with event titles and the selected-day
 * agenda below, while still announcing each day accessibly.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w900dp-h1200dp-xxhdpi", sdk = [35], application = Application::class)
class DatesScreenCalendarWideTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val strings = AppStrings.es
    private val today = LocalDate.of(2026, 12, 25)
    private val todayKey = today.toString()

    private fun eventJson(title: String, date: String) =
        """{"id":"ev-1","title":"$title","kind":"reminder","recurrence":"none",
           "allDay":true,"startsOn":"$date","endsOn":null,
           "startsAt":"${date}T09:00:00.000Z","endsAt":null,"tz":"Europe/Madrid",
           "reminders":[],"participants":[],"source":null,"created_by":"u1"}"""

    @Test
    fun `wide layout keeps the titled month grid above the day agenda`() {
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val body = when {
                request.method == HttpMethod.Get && path == "/api/v1/dates/upcoming" -> """{"events":[]}"""
                request.method == HttpMethod.Get && path == "/api/v1/dates" ->
                    """{"events":[${eventJson("Cena", todayKey)}]}"""
                request.method == HttpMethod.Get && path == "/api/v1/dates/categories" ->
                    """{"locale":"es","groups":[],"categories":[],"source":null}"""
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
                    CompositionLocalProvider(LocalStrings provides strings) {
                        DatesScreen(
                            api = api,
                            userId = "u1",
                            timezone = "Europe/Madrid",
                            locale = "es",
                            onBack = {},
                            today = today,
                        )
                    }
                }
            }
        }
        compose.waitForIdle()

        compose.onNodeWithText(strings.datesCalendar).performClick()
        compose.waitUntil(timeoutMillis = 15_000) {
            compose.onAllNodesWithTag("dates-month-grid-wide").fetchSemanticsNodes().isNotEmpty() &&
                compose.onAllNodesWithText("Cena", useUnmergedTree = true).fetchSemanticsNodes().size == 2
        }
        compose.waitForIdle()
        assertEquals(0, compose.onAllNodesWithTag("dates-month-grid-compact").fetchSemanticsNodes().size)
        // The title is painted inside the wide day cell and again in the selected-day agenda.
        assertEquals(
            2,
            compose.onAllNodesWithText("Cena", useUnmergedTree = true).fetchSemanticsNodes().size,
        )
        compose.onNodeWithTag("dates-day-$todayKey").assertIsSelected()
        compose.onNodeWithTag("dates-day-$todayKey").assertHeightIsAtLeast(64.dp)
        compose
            .onNodeWithContentDescription(dateDayDescription(todayKey, 1, "es", strings))
            .assertExists()
        compose.onNodeWithTag("dates-agenda-day").assertExists()
    }
}
