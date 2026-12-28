package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CompletableDeferred
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.DateEventDto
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
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.Dispatchers
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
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
class DatesGoogleScreenTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val strings = AppStrings.es

    private fun connectionJson(
        calendarId: String = "primary",
        calendarSummary: String = "Ana",
        status: String = "connected",
        lastSyncAt: String? = null,
        lastError: String? = null,
        email: String? = "ana@example.com",
    ): String {
        val emailJson = email?.let { "\"$it\"" } ?: "null"
        val summaryJson = calendarSummary.takeIf { it.isNotBlank() }?.let { "\"$it\"" } ?: "null"
        val lastSyncJson = lastSyncAt?.let { "\"$it\"" } ?: "null"
        val lastErrorJson = lastError?.let { "\"$it\"" } ?: "null"
        return """{"googleAccountEmail":$emailJson,"calendarId":"$calendarId","calendarSummary":$summaryJson,"status":"$status","lastSyncAt":$lastSyncJson,"lastError":$lastErrorJson}"""
    }

    private fun eventJson(
        configured: Boolean = true,
        connection: String? = connectionJson(),
        selected: Boolean = false,
        calendarId: String? = null,
        calendarSummary: String? = null,
        status: String = if (selected) "synced" else "not_selected",
        lastError: String? = null,
        lastSyncedAt: String? = null,
    ): String {
        val calId = calendarId?.let { "\"$it\"" } ?: "null"
        val calSummary = calendarSummary?.let { "\"$it\"" } ?: "null"
        val err = lastError?.let { "\"$it\"" } ?: "null"
        val synced = lastSyncedAt?.let { "\"$it\"" } ?: "null"
        return """{"configured":$configured,"connection":${connection ?: "null"},"sync":{"selected":$selected,"calendarId":$calId,"calendarSummary":$calSummary,"googleEventId":null,"status":"$status","lastError":$err,"lastSyncedAt":$synced}}"""
    }

    private class GoogleMock {
        val calls = CopyOnWriteArrayList<String>()
        val bodies = CopyOnWriteArrayList<String?>()
        var statusBody = """{"configured":true,"connection":null}"""
        var calendarsBody = """{"calendars":[
            {"id":"ana@example.com","summary":"Ana","primary":true,"accessRole":"owner"},
            {"id":"family-1","summary":"Familia","primary":false,"accessRole":"writer"}]}"""
        var connectBody = """{"authUrl":"https://accounts.google.com/auth?state=1","redirectUri":"https://example.test/cb"}"""
        var calendarSelectBody = """{"connection":{"googleAccountEmail":"ana@example.com","calendarId":"family-1","calendarSummary":"Familia","status":"connected","lastSyncAt":null,"lastError":null}}"""
        var syncBody = """{"result":{"status":"synced","pushed":1,"pulled":0,"deleted":0},"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"connected","lastSyncAt":"2026-12-23T10:05:00.000Z","lastError":null}}"""
        var disconnectBody = """{"disconnected":true}"""
        var eventGetBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"connected","lastSyncAt":null,"lastError":null},"sync":{"selected":false,"calendarId":null,"calendarSummary":null,"googleEventId":null,"status":"not_selected","lastError":null,"lastSyncedAt":null}}"""
        var eventPostBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"connected","lastSyncAt":null,"lastError":null},"sync":{"selected":true,"calendarId":"family-1","calendarSummary":"Familia","googleEventId":"g-1","status":"synced","lastError":null,"lastSyncedAt":"2026-12-23T10:00:00.000Z"}}"""
        var eventDeleteBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"connected","lastSyncAt":null,"lastError":null},"sync":{"selected":false,"calendarId":null,"calendarSummary":null,"googleEventId":null,"status":"not_selected","lastError":null,"lastSyncedAt":null}}"""
        var eventDetailBody: String? = null
        var postStatusBody: String? = null
        var syncGate: CompletableDeferred<Unit>? = null

        fun client(): ApiClient {
            val engine = MockEngine.create {
                // Unconfined answers on the caller's dispatcher: Robolectric
                // Compose tests then see the loaded state on the next frame
                // instead of racing a worker thread.
                dispatcher = Dispatchers.Unconfined
                addHandler { request ->
                    val path = request.url.encodedPath
                    val raw = request.body
                    val body = (raw as? TextContent)?.text
                    calls += "${request.method.value} $path"
                    bodies += body
                    if (request.method == HttpMethod.Post && path == "/api/v1/dates/google/sync") {
                        syncGate?.await()
                    }
                    val responseBody = when {
                        request.method == HttpMethod.Get && path == "/api/v1/dates/google/status" -> statusBody
                        request.method == HttpMethod.Post && path == "/api/v1/dates/google/connect" -> connectBody
                        request.method == HttpMethod.Get && path == "/api/v1/dates/google/calendars" -> calendarsBody
                        request.method == HttpMethod.Post && path == "/api/v1/dates/google/calendar" -> calendarSelectBody
                        request.method == HttpMethod.Post && path == "/api/v1/dates/google/sync" -> syncBody
                        request.method == HttpMethod.Post && path == "/api/v1/dates/google/disconnect" -> {
                            postStatusBody?.let { statusBody = it }
                            disconnectBody
                        }
                        request.method == HttpMethod.Get && path == "/api/v1/dates/ev-1" -> eventDetailBody
                            ?: """{"event":{"id":"ev-1","title":"Dentista","kind":"reminder","allDay":true,"startsOn":"2026-12-25","startsAt":"2026-12-25T08:00:00Z","tz":"Europe/Madrid","reminders":[],"participants":[]}}"""
                        request.method == HttpMethod.Get && path == "/api/v1/dates/upcoming" -> """{"events":[]}"""
                        request.method == HttpMethod.Get && path == "/api/v1/dates" -> """{"events":[]}"""
                        request.method == HttpMethod.Get && path == "/api/v1/dates/categories" -> """{"locale":"es","groups":[],"categories":[],"source":null}"""
                        request.method == HttpMethod.Get && path == "/api/v1/dates/participant-candidates" -> """{"candidates":[]}"""
                        request.method == HttpMethod.Get && path == "/api/v1/dates/ev-1/google" -> eventGetBody
                        request.method == HttpMethod.Post && path == "/api/v1/dates/ev-1/google" -> eventPostBody
                        request.method == HttpMethod.Delete && path == "/api/v1/dates/ev-1/google" -> eventDeleteBody
                        else -> """{"error":{"code":"not_found","message":"not_found"}}"""
                    }
                    respond(
                        content = responseBody,
                        status = HttpStatusCode.OK,
                        headers = headersOf(HttpHeaders.ContentType, "application/json"),
                    )
                }
            }
            return ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        }
    }

    private fun renderPane(
        content: @androidx.compose.runtime.Composable () -> Unit,
    ) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides strings) {
                        content()
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun renderSettings(
        mock: GoogleMock,
        openedUrls: MutableList<String>,
    ) {
        val api = mock.client()
        renderPane {
            DatesGoogleSettingsPane(
                api = api,
                timezone = "Europe/Madrid",
                locale = "es",
                onBack = {},
                openUrl = { url ->
                    openedUrls += url
                    true
                },
            )
        }
    }

    private fun renderEvent(
        mock: GoogleMock,
        event: DateEventDto = DateEventDto(id = "ev-1", title = "Dentista"),
        onOpenSettings: () -> Unit = {},
    ) {
        val api = mock.client()
        renderPane {
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
                DatesGoogleEventSection(
                    api = api,
                    event = event,
                    timezone = "Europe/Madrid",
                    locale = "es",
                    onOpenGoogleSettings = onOpenSettings,
                )
            }
        }
    }

    private fun awaitText(text: String, substring: Boolean = false) {
        try {
            compose.waitUntil(timeoutMillis = WAIT_TIMEOUT_MS) {
                compose.onAllNodesWithText(text, substring = substring, useUnmergedTree = true)
                    .fetchSemanticsNodes().isNotEmpty()
            }
        } catch (error: Throwable) {
            val tree = compose.onAllNodesWithText("", substring = true, useUnmergedTree = true)
                .fetchSemanticsNodes()
                .joinToString(" | ") { it.config.toString() }
            throw AssertionError("missing text [$text]; texts: $tree", error)
        }
        compose.waitForIdle()
    }

    private fun awaitTextGone(text: String) {
        compose.waitUntil(timeoutMillis = WAIT_TIMEOUT_MS) {
            compose.onAllNodesWithText(text, useUnmergedTree = true).fetchSemanticsNodes().isEmpty()
        }
        compose.waitForIdle()
    }

    private fun awaitTag(tag: String) {
        compose.waitUntil(timeoutMillis = WAIT_TIMEOUT_MS) {
            compose.onAllNodesWithTag(tag, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
        }
        compose.waitForIdle()
    }

    private fun awaitTagGone(tag: String) {
        compose.waitUntil(timeoutMillis = WAIT_TIMEOUT_MS) {
            compose.onAllNodesWithTag(tag, useUnmergedTree = true).fetchSemanticsNodes().isEmpty()
        }
        compose.waitForIdle()
    }

    /** Body of an already-completed call: assert it after the screen shows its effect. */
    private fun bodyOf(mock: GoogleMock, call: String): String {
        val index = mock.calls.indexOf(call)
        assertTrue("expected $call in ${mock.calls}", index >= 0)
        return mock.bodies[index] ?: throw AssertionError("missing body for $call")
    }

    private fun isInDock(tag: String): Boolean =
        compose.onAllNodes(
            hasTestTag(tag) and hasAnyAncestor(hasTestTag("google-settings-dock")),
            useUnmergedTree = true,
        ).fetchSemanticsNodes().isNotEmpty()

    private fun clickLastWithText(text: String) {
        val nodes = compose.onAllNodesWithText(text, useUnmergedTree = true).fetchSemanticsNodes()
        assertTrue("expected at least one node with text $text", nodes.isNotEmpty())
        compose.onAllNodesWithText(text, useUnmergedTree = true)[nodes.size - 1].performClick()
        compose.waitForIdle()
    }

    // --- Settings pane ------------------------------------------------------

    @Test
    fun `not configured shows the neutral message and no connect action`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":false,"connection":null}"""
        }
        renderSettings(mock, mutableListOf())
        awaitText(strings.datesGoogleUnavailable)
        assertTrue(compose.onAllNodesWithTag("google-settings-connect", useUnmergedTree = true).fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `not connected explains and connect posts then opens the auth url`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":null}"""
        }
        val urls = mutableListOf<String>()
        renderSettings(mock, urls)
        awaitText(strings.datesGoogleIntro)
        awaitTag("google-settings-connect")
        compose.onNodeWithTag("google-settings-connect").performClick()
        // The browser-wait card only renders once the connect response and the
        // launched auth URL are both in state.
        awaitText(strings.datesGoogleConnectBrowser)
        assertEquals("https://accounts.google.com/auth?state=1", urls.single())
        assertTrue(mock.calls.contains("POST /api/v1/dates/google/connect"))
    }

    @Test
    fun `connected shows account status calendar and last sync`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"family-1","calendarSummary":"Familia","status":"connected","lastSyncAt":"2026-12-23T10:00:00.000Z","lastError":null}}"""
        }
        renderSettings(mock, mutableListOf())
        awaitText("ana@example.com")
        awaitText(strings.datesGoogleConnected)
        awaitText("Familia")
        awaitText(strings.datesGoogleSyncNow)
        assertTrue(
            compose.onAllNodesWithText("23 dic 2026", substring = true, useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty(),
        )
    }

    @Test
    fun `connected shows last error translated`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":null,"status":"connected","lastSyncAt":null,"lastError":"sync_failed"}}"""
        }
        renderSettings(mock, mutableListOf())
        awaitText(strings.datesGoogleLastError.replace("{error}", strings.datesGoogleErrorSyncFailed))
    }

    @Test
    fun `header shows the google calendar logo`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"connected","lastSyncAt":null,"lastError":null}}"""
        }
        renderSettings(mock, mutableListOf())
        awaitText("ana@example.com")
        awaitTag("google-calendar-logo")
        compose.onNodeWithTag("google-calendar-logo", useUnmergedTree = true)
            .assertContentDescriptionEquals(strings.datesGoogleTitle)
    }

    @Test
    fun `default calendar shows the friendly summary from calendars and never raw primary`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":null,"status":"connected","lastSyncAt":null,"lastError":null}}"""
            calendarsBody = """{"calendars":[{"id":"primary","summary":"Personal","primary":true,"accessRole":"owner"}]}"""
        }
        renderSettings(mock, mutableListOf())
        awaitText("Personal")
        assertTrue(
            compose.onAllNodesWithText("primary", useUnmergedTree = true).fetchSemanticsNodes().isEmpty(),
        )
    }

    @Test
    fun `default calendar falls back to the translated primary label`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":null,"status":"connected","lastSyncAt":null,"lastError":null}}"""
            calendarsBody = """{"calendars":[]}"""
        }
        renderSettings(mock, mutableListOf())
        awaitText(strings.datesGooglePrimary)
        assertTrue(
            compose.onAllNodesWithText("primary", useUnmergedTree = true).fetchSemanticsNodes().isEmpty(),
        )
    }

    @Test
    fun `footer keeps only disconnect and sync while the calendar selector lives in content`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"connected","lastSyncAt":null,"lastError":null}}"""
        }
        renderSettings(mock, mutableListOf())
        awaitText("ana@example.com")
        awaitTag("google-settings-sync")
        assertTrue(isInDock("google-settings-sync"))
        assertTrue(isInDock("google-settings-disconnect"))
        assertTrue(!isInDock("google-settings-calendar"))
        awaitTag("google-settings-calendar")
    }

    @Test
    @Config(qualifiers = "es-rES-w360dp-h800dp-xxhdpi", sdk = [35], application = Application::class)
    fun `connected footer fits disconnect and sync on one row at 360dp`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"family-1","calendarSummary":"Familia","status":"connected","lastSyncAt":null,"lastError":null}}"""
        }
        renderSettings(mock, mutableListOf())
        awaitText("ana@example.com")
        awaitTag("google-settings-sync")
        val disconnect = compose.onNodeWithTag("google-settings-disconnect", useUnmergedTree = true)
            .getUnclippedBoundsInRoot()
        val sync = compose.onNodeWithTag("google-settings-sync", useUnmergedTree = true)
            .getUnclippedBoundsInRoot()
        assertEquals(disconnect.top.value, sync.top.value, 1.5f)
        assertTrue("sync right ${sync.right} exceeds 360dp", sync.right.value <= 360f)
        assertTrue("disconnect left ${disconnect.left} is off screen", disconnect.left.value >= 0f)
    }

    @Test
    fun `not connected screen shows the hero logo and connect action in the dock`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":null}"""
        }
        renderSettings(mock, mutableListOf())
        awaitText(strings.datesGoogleIntro)
        awaitTag("google-calendar-logo-hero")
        awaitTag("google-settings-connect")
        assertTrue(isInDock("google-settings-connect"))
    }

    @Test
    fun `syncing shows progress, disables the dock actions and clears it when done`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"connected","lastSyncAt":null,"lastError":null}}"""
        }
        val gate = CompletableDeferred<Unit>()
        mock.syncGate = gate
        renderSettings(mock, mutableListOf())
        awaitText("ana@example.com")
        compose.onNodeWithTag("google-settings-sync").performClick()
        // The busy copy renders in the sync card and on the dock button; waiting
        // for both means the busy state has reached the UI, not just that the
        // request reached the engine.
        compose.waitUntil(timeoutMillis = WAIT_TIMEOUT_MS) {
            compose.onAllNodesWithText(strings.datesGoogleSyncing, useUnmergedTree = true)
                .fetchSemanticsNodes().size >= 2
        }
        compose.waitForIdle()
        assertTrue(mock.calls.contains("POST /api/v1/dates/google/sync"))
        compose.onNodeWithTag("google-settings-sync").assertIsNotEnabled()
        compose.onNodeWithTag("google-settings-disconnect").assertIsNotEnabled()
        gate.complete(Unit)
        awaitText(strings.datesGoogleSyncDone)
        awaitTextGone(strings.datesGoogleSyncing)
        compose.onNodeWithTag("google-settings-sync").assertIsEnabled()
    }

    @Test
    fun `changing the default calendar posts the chosen calendar`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"connected","lastSyncAt":null,"lastError":null}}"""
        }
        renderSettings(mock, mutableListOf())
        awaitText("ana@example.com")
        compose.onNodeWithTag("google-settings-calendar").performClick()
        compose.waitForIdle()
        awaitTag("google-calendar-option-family-1")
        awaitText(strings.datesGoogleCalendarChangeHint)
        compose.onNodeWithTag("google-calendar-option-family-1").performClick()
        compose.waitForIdle()
        clickLastWithText(strings.datesGoogleSaveCalendar)
        // The saved banner and the updated default only render after the
        // response reached the screen state, so the recorded body is settled.
        awaitText(strings.datesGoogleCalendarSaved)
        awaitText("Familia")
        assertEquals(
            "family-1",
            Json.parseToJsonElement(bodyOf(mock, "POST /api/v1/dates/google/calendar"))
                .jsonObject["calendarId"]?.jsonPrimitive?.content,
        )
    }

    @Test
    fun `sync now posts and shows the finished outcome`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"connected","lastSyncAt":null,"lastError":null}}"""
        }
        renderSettings(mock, mutableListOf())
        awaitText("ana@example.com")
        compose.onNodeWithTag("google-settings-sync").performClick()
        awaitText(strings.datesGoogleSyncDone)
        assertTrue(mock.calls.contains("POST /api/v1/dates/google/sync"))
    }

    @Test
    fun `sync now shows busy as an error message`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"connected","lastSyncAt":null,"lastError":null}}"""
            syncBody = """{"result":{"status":"busy","pushed":0,"pulled":0,"deleted":0},"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"connected","lastSyncAt":null,"lastError":null}}"""
        }
        renderSettings(mock, mutableListOf())
        awaitText("ana@example.com")
        compose.onNodeWithTag("google-settings-sync").performClick()
        awaitText(strings.datesGoogleErrorBusy)
    }

    @Test
    fun `disconnect asks for confirmation then posts and returns to not connected`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"connected","lastSyncAt":null,"lastError":null}}"""
            postStatusBody = """{"configured":true,"connection":null}"""
        }
        renderSettings(mock, mutableListOf())
        awaitText("ana@example.com")
        compose.onNodeWithTag("google-settings-disconnect").performClick()
        compose.waitForIdle()
        awaitText(strings.datesGoogleDisconnectConfirm)
        clickLastWithText(strings.datesGoogleDisconnect)
        awaitText(strings.datesGoogleDisconnected)
        awaitTag("google-settings-connect")
        assertTrue(mock.calls.contains("POST /api/v1/dates/google/disconnect"))
    }

    @Test
    fun `needs reauth offers reconnect and hides the calendar selector`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"needs_reauth","lastSyncAt":null,"lastError":"reauth_required"}}"""
        }
        val urls = mutableListOf<String>()
        renderSettings(mock, urls)
        awaitText(strings.datesGoogleNeedsReauth)
        awaitTag("google-settings-reconnect")
        assertTrue(compose.onAllNodesWithTag("google-settings-calendar", useUnmergedTree = true).fetchSemanticsNodes().isEmpty())
        compose.onNodeWithTag("google-settings-reconnect").performClick()
        // The browser-wait card shows once the connect response and the auth
        // URL are in state.
        awaitText(strings.datesGoogleConnectBrowser)
        assertEquals(1, urls.size)
        assertTrue(mock.calls.contains("POST /api/v1/dates/google/connect"))
    }

    // --- Per-event section --------------------------------------------------

    @Test
    fun `event not configured shows the neutral message`() {
        val mock = GoogleMock().apply { eventGetBody = eventJson(configured = false, connection = null) }
        renderEvent(mock)
        awaitText(strings.datesGoogleUnavailable)
    }

    @Test
    fun `event not connected offers connecting through the settings flow`() {
        val mock = GoogleMock().apply { eventGetBody = eventJson(connection = null) }
        var opened = 0
        renderEvent(mock, onOpenSettings = { opened++ })
        awaitText(strings.datesGoogleEventIntro)
        awaitTag("google-event-connect")
        awaitTag("google-event-connect-logo")
        compose.onNodeWithTag("google-event-connect").performClick()
        compose.waitForIdle()
        assertEquals(1, opened)
    }

    @Test
    @Config(qualifiers = "es-rES-w360dp-h800dp-xxhdpi", sdk = [35], application = Application::class)
    fun `event not selected shows a compact google action with the logo at 360dp`() {
        val mock = GoogleMock()
        renderEvent(mock)
        awaitTag("google-event-sync")
        awaitTag("google-event-sync-logo")
        val bounds = compose.onNodeWithTag("google-event-sync", useUnmergedTree = true)
            .getUnclippedBoundsInRoot()
        assertTrue(
            "action height ${bounds.bottom - bounds.top} is under 44dp",
            (bounds.bottom - bounds.top).value >= 44f,
        )
        assertTrue("action right ${bounds.right} exceeds 360dp", bounds.right.value <= 360f)
        assertTrue("action left ${bounds.left} is off screen", bounds.left.value >= 0f)
        assertTrue(
            compose.onAllNodesWithText(strings.datesGoogleSyncEvent, useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty(),
        )
    }

    @Test
    fun `selected event shows the status card with logo account state and last sync`() {
        val mock = GoogleMock().apply {
            eventGetBody = eventJson(
                selected = true,
                calendarId = "family-1",
                calendarSummary = "Familia",
                lastSyncedAt = "2026-12-23T10:00:00.000Z",
            )
        }
        renderEvent(mock)
        awaitTag("google-event-logo")
        awaitText(strings.datesGoogleInCalendar)
        awaitText("Familia")
        awaitText(strings.datesGoogleAccount)
        awaitText("ana@example.com")
        awaitText(strings.datesGoogleStatus)
        awaitText(strings.datesGoogleEventSynced)
        awaitText(strings.datesGoogleLastSync)
        awaitText("23 dic 2026", substring = true)
    }

    @Test
    fun `event not selected syncs to the chosen calendar`() {
        val mock = GoogleMock()
        renderEvent(mock)
        awaitTag("google-event-sync")
        compose.onNodeWithTag("google-event-sync").performClick()
        compose.waitForIdle()
        awaitTag("google-calendar-option-family-1")
        awaitText(strings.datesGoogleCalendarChangeHint)
        compose.onNodeWithTag("google-calendar-option-family-1").performClick()
        compose.waitForIdle()
        clickLastWithText(strings.datesGoogleSyncEventSubmit)
        awaitText(strings.datesGoogleEventSynced)
        awaitText(strings.datesGoogleInCalendar)
        awaitText("Familia")
        assertEquals(
            "family-1",
            Json.parseToJsonElement(bodyOf(mock, "POST /api/v1/dates/ev-1/google"))
                .jsonObject["calendarId"]?.jsonPrimitive?.content,
        )
        awaitTag("google-event-change")
        awaitTag("google-event-stop")
    }

    @Test
    fun `selected event changes calendar and sends the new id`() {
        val mock = GoogleMock().apply {
            eventGetBody = eventJson(selected = true, calendarId = "family-1", calendarSummary = "Familia")
            eventPostBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"primary","calendarSummary":"Ana","status":"connected","lastSyncAt":null,"lastError":null},"sync":{"selected":true,"calendarId":"ana@example.com","calendarSummary":"Ana","googleEventId":"g-1","status":"synced","lastError":null,"lastSyncedAt":null}}"""
        }
        renderEvent(mock)
        awaitText(strings.datesGoogleInCalendar)
        compose.onNodeWithTag("google-event-change").performClick()
        compose.waitForIdle()
        awaitTag("google-calendar-option-ana@example.com")
        compose.onNodeWithTag("google-calendar-option-ana@example.com").performClick()
        compose.waitForIdle()
        clickLastWithText(strings.datesGoogleSaveCalendar)
        awaitText("Ana")
        assertEquals(
            "ana@example.com",
            Json.parseToJsonElement(bodyOf(mock, "POST /api/v1/dates/ev-1/google"))
                .jsonObject["calendarId"]?.jsonPrimitive?.content,
        )
    }

    @Test
    fun `imported google event selected shows in google calendar and stop syncing without change calendar`() {
        val mock = GoogleMock().apply {
            eventGetBody = eventJson(selected = true, calendarId = "family-1", calendarSummary = "Familia")
        }
        renderEvent(mock, event = DateEventDto(id = "ev-1", title = "Dentista", kind = "google"))
        awaitText(strings.datesGoogleInCalendar)
        awaitText("Familia")
        awaitTag("google-event-stop")
        assertTrue(compose.onAllNodesWithTag("google-event-change", useUnmergedTree = true).fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `selected event stops syncing after confirmation and deletes the copy`() {
        val mock = GoogleMock().apply {
            eventGetBody = eventJson(selected = true, calendarId = "family-1", calendarSummary = "Familia")
        }
        renderEvent(mock)
        awaitText(strings.datesGoogleInCalendar)
        compose.onNodeWithTag("google-event-stop").performScrollTo().performClick()
        compose.waitForIdle()
        awaitText(strings.datesGoogleStopConfirm)
        clickLastWithText(strings.datesGoogleStopSyncing)
        awaitText(strings.datesGoogleUnselected)
        awaitTag("google-event-sync")
        assertTrue(mock.calls.contains("DELETE /api/v1/dates/ev-1/google"))
    }

    @Test
    fun `pending event sync state shows the waiting hint`() {
        val pending = GoogleMock().apply {
            eventGetBody = eventJson(selected = true, calendarId = "family-1", calendarSummary = "Familia", status = "pending")
        }
        renderEvent(pending)
        awaitText(strings.datesGoogleWaitingSync)
        awaitTag("google-event-change")
        awaitTag("google-event-stop")
    }

    @Test
    fun `error event sync state shows the stored error translated`() {
        val mock = GoogleMock().apply {
            eventGetBody = eventJson(
                selected = true,
                calendarId = "family-1",
                calendarSummary = "Familia",
                status = "error",
                lastError = "sync_failed",
            )
        }
        renderEvent(mock)
        awaitText(strings.datesGoogleErrorSyncFailed)
        awaitTag("google-event-change")
        awaitTag("google-event-stop")
    }

    @Test
    fun `event needs reauth offers reconnect and still allows stopping`() {
        val mock = GoogleMock().apply {
            eventGetBody = eventJson(
                connection = connectionJson(status = "needs_reauth"),
                selected = true,
                calendarId = "family-1",
                calendarSummary = "Familia",
            )
        }
        var opened = 0
        renderEvent(mock, onOpenSettings = { opened++ })
        awaitText(strings.datesGoogleNeedsReauth)
        awaitTag("google-event-reconnect")
        awaitTag("google-event-stop")
        assertTrue(compose.onAllNodesWithTag("google-event-change", useUnmergedTree = true).fetchSemanticsNodes().isEmpty())
        compose.onNodeWithTag("google-event-reconnect").performClick()
        compose.waitForIdle()
        assertEquals(1, opened)
    }

    @Test
    fun `imported google event not selected shows the imported hint and no sync button`() {
        val mock = GoogleMock().apply {
            eventGetBody = eventJson(selected = false)
        }
        renderEvent(mock, event = DateEventDto(id = "ev-1", title = "De Google", kind = "google"))
        awaitText(strings.datesGoogleImported)
        assertTrue(compose.onAllNodesWithTag("google-event-sync", useUnmergedTree = true).fetchSemanticsNodes().isEmpty())
    }

    // --- Dates screen entry points -----------------------------------------

    @Test
    fun `dates screen opens google settings from the header and shows the event section in detail`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":null}"""
            eventGetBody = eventJson(connection = null)
        }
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
                            initialEventId = "ev-1",
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
        awaitText(strings.datesGoogleEventIntro)
        awaitTag("google-event-connect")
        assertTrue(mock.calls.contains("GET /api/v1/dates/ev-1/google"))
        // Back to the list and open settings from the header gear.
        compose.onNodeWithContentDescription(strings.back).performClick()
        compose.waitForIdle()
        compose.onNodeWithContentDescription(strings.datesGoogleTitle).performClick()
        compose.waitForIdle()
        awaitText(strings.datesGoogleIntro)
    }

    // --- Browser consent wait ----------------------------------------------

    private fun resumeFromBackground() {
        compose.activityRule.scenario.moveToState(androidx.lifecycle.Lifecycle.State.STARTED)
        compose.activityRule.scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED)
        compose.waitForIdle()
    }

    @Test
    fun `returning from the browser without completing explains it and offers cancel and retry`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":null}"""
        }
        val urls = mutableListOf<String>()
        renderSettings(mock, urls)
        awaitText(strings.datesGoogleIntro)
        compose.onNodeWithTag("google-settings-connect").performClick()
        awaitText(strings.datesGoogleConnectBrowser)
        awaitTag("google-browser-wait")
        assertEquals(1, urls.size)

        // Back from the browser while the server still has no connection.
        resumeFromBackground()
        awaitText(strings.datesGoogleConnectionNotCompleted)
        awaitTag("google-browser-retry")
        awaitTag("google-browser-cancel")

        compose.onNodeWithTag("google-browser-retry").performClick()
        awaitText(strings.datesGoogleConnectBrowser)
        assertEquals(2, urls.size)

        compose.onNodeWithTag("google-browser-cancel").performClick()
        awaitTagGone("google-browser-wait")
        assertEquals(2, mock.calls.count { it == "POST /api/v1/dates/google/connect" })
    }

    @Test
    fun `returning from a completed consent announces connected once and clears the wait`() {
        val mock = GoogleMock().apply {
            statusBody = """{"configured":true,"connection":null}"""
        }
        val urls = mutableListOf<String>()
        renderSettings(mock, urls)
        awaitText(strings.datesGoogleIntro)
        compose.onNodeWithTag("google-settings-connect").performClick()
        awaitText(strings.datesGoogleConnectBrowser)

        mock.statusBody = """{"configured":true,"connection":{"googleAccountEmail":"ana@example.com","calendarId":"family-1","calendarSummary":"Familia","status":"connected","lastSyncAt":null,"lastError":null}}"""
        resumeFromBackground()
        awaitText(strings.datesGoogleConnectedOk)
        awaitText("ana@example.com")
        awaitTagGone("google-browser-wait")
        assertEquals(
            1,
            compose.onAllNodesWithText(strings.datesGoogleConnected, useUnmergedTree = true)
                .fetchSemanticsNodes().size,
        )
    }

    private companion object {
        const val WAIT_TIMEOUT_MS = 10_000L
    }
}
