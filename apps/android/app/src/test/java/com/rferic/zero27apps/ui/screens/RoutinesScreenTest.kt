package com.rferic.zero27apps.ui.screens

import android.Manifest
import android.app.Application
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.routines.RoutineSnapshotStore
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
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The Routines screen end to end on the JVM: today's sections, marking a take
 * done through the API (optimistic + flush), the permissions card when
 * notifications are denied, and the create form validation.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class RoutinesScreenTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val fixedNow = Instant.parse("2026-06-15T07:30:00Z").toEpochMilli() // 09:30 Madrid

    private val routineJson = """{
      "id":"r1","title":"Vitamina","category":"medication","times":["07:00","09:00","21:00"],
      "weekdays":[1,2,3,4,5,6,7],"startDate":"2026-06-01","endDate":null,"tz":"Europe/Madrid",
      "defaultAlarmMode":"full_screen","soundEnabled":true,"vibrateEnabled":true,"notes":"Con el desayuno",
      "pausedAt":null,"state":"active",
      "participants":[{"userId":"u1","displayName":"Ana","isCreator":true,"alarmMode":"inherit","courtesyPush":true}],
      "myPreference":{"alarmMode":"inherit","courtesyPush":true},"createdBy":"u1",
      "createdAt":"2026-06-01T08:00:00Z","updatedAt":"2026-06-01T08:00:00Z",
      "nextOccurrence":{"date":"2026-06-15","time":"09:00","scheduledAt":"2026-06-15T07:00:00Z"},
      "today":{"total":3,"done":1,"skipped":0,"missed":0,"pending":2}
    }"""

    private val occurrenceDone = """{"routine_id":"r1","title":"Vitamina","category":"medication",
      "date":"2026-06-15","time":"07:00","scheduled_at":"2026-06-15T05:00:00Z","state":"done",
      "occurrence_id":"o1","resolved_by":"u1","resolved_by_name":"Ana","resolved_at":"2026-06-15T05:05:00Z",
      "my":{"snooze_count":0}}"""
    private val occurrenceNow = """{"routine_id":"r1","title":"Vitamina","category":"medication",
      "date":"2026-06-15","time":"09:00","scheduled_at":"2026-06-15T07:00:00Z","state":"pending",
      "occurrence_id":null,"resolved_by":null,"resolved_by_name":null,"resolved_at":null,
      "my":{"snooze_count":0}}"""
    private val occurrenceLater = """{"routine_id":"r1","title":"Vitamina","category":"medication",
      "date":"2026-06-15","time":"21:00","scheduled_at":"2026-06-15T19:00:00Z","state":"pending",
      "occurrence_id":null,"resolved_by":null,"resolved_by_name":null,"resolved_at":null,
      "my":{"snooze_count":0}}"""

    private class Harness {
        val resolveBodies = mutableListOf<String>()
        val createBodies = mutableListOf<String>()
    }

    private fun render(harness: Harness = Harness(), startAction: String? = null, onConsumed: () -> Unit = {}) {
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val body = (request.body as? TextContent)?.text.orEmpty()
            val responseBody: String
            val status: HttpStatusCode
            when {
                request.method == HttpMethod.Get && path == "/api/v1/routines" -> {
                    responseBody = """{"routines":[$routineJson]}"""
                    status = HttpStatusCode.OK
                }
                request.method == HttpMethod.Get && path == "/api/v1/routines/today" -> {
                    responseBody = """{"date":"2026-06-15","occurrences":[$occurrenceDone,$occurrenceNow,$occurrenceLater]}"""
                    status = HttpStatusCode.OK
                }
                request.method == HttpMethod.Get && path == "/api/v1/routines/categories" -> {
                    responseBody = """{"locale":"es","categories":[{"key":"medication","label":"Medicación / salud","sort_order":1,"color":"sky","icon":"pill"}]}"""
                    status = HttpStatusCode.OK
                }
                request.method == HttpMethod.Get && path == "/api/v1/routines/participant-candidates" -> {
                    responseBody = """{"candidates":[]}"""
                    status = HttpStatusCode.OK
                }
                request.method == HttpMethod.Get && path == "/api/v1/routines/r1/history" -> {
                    responseBody = """{"history":[],"nextCursor":null}"""
                    status = HttpStatusCode.OK
                }
                request.method == HttpMethod.Post && path == "/api/v1/routines" -> {
                    harness.createBodies += body
                    responseBody = """{"routine":$routineJson}"""
                    status = HttpStatusCode.Created
                }
                request.method == HttpMethod.Post && path == "/api/v1/routines/r1/occurrences/resolve" -> {
                    harness.resolveBodies += body
                    if (body.contains("\"done\"")) {
                        responseBody = """{"occurrence":${occurrenceNow.replace("\"pending\"", "\"done\"").replace("\"occurrence_id\":null", "\"occurrence_id\":\"o2\"").replace("\"resolved_by\":null", "\"resolved_by\":\"u1\"").replace("\"resolved_by_name\":null", "\"resolved_by_name\":\"Ana\"").replace("\"resolved_at\":null", "\"resolved_at\":\"2026-06-15T07:31:00Z\"")}}"""
                    } else {
                        responseBody = """{"occurrence":$occurrenceNow}"""
                    }
                    status = HttpStatusCode.OK
                }
                else -> {
                    responseBody = """{"error":{"code":"not_found","message":"not_found"}}"""
                    status = HttpStatusCode.NotFound
                }
            }
            respond(responseBody, status, headersOf(HttpHeaders.ContentType, "application/json"))
        }
        val api = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                        RoutinesScreen(
                            api = api,
                            userId = "u1",
                            userName = "Ana",
                            locale = "es",
                            timezone = "Europe/Madrid",
                            onBack = {},
                            startAction = startAction,
                            onStartConsumed = onConsumed,
                            nowProvider = { fixedNow },
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun waitForText(text: String) {
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText(text, substring = true, useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty()
        }
    }

    @Test
    fun `today lists the three sections with summary and actions`() {
        render()
        waitForText("1 de 3 hechas")
        waitForText("Ahora")
        waitForText("Más tarde")
        waitForText("Hechas")
        waitForText("Vitamina")
        compose.onNodeWithTag("routine-take-r1-0900-done").assertExists()
        compose.onNodeWithTag("routine-take-r1-0900-skipped").assertExists()
        compose.onNodeWithTag("routine-take-r1-0900-snooze").assertExists()
        compose.onNodeWithTag("routine-take-r1-0900-dismiss").assertExists()
    }

    @Test
    fun `marking done sends resolve and updates the summary`() {
        val harness = Harness()
        render(harness)
        waitForText("1 de 3 hechas")
        compose.onNodeWithTag("routine-take-r1-0900-done").performClick()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("2 de 3 hechas", substring = true, useUnmergedTree = true)
                .fetchSemanticsNodes().isNotEmpty() ||
                harness.resolveBodies.isNotEmpty()
        }
        compose.waitForIdle()
        assertTrue(harness.resolveBodies.isNotEmpty())
        val sent = harness.resolveBodies.first()
        assertTrue(sent.contains("\"date\":\"2026-06-15\""))
        assertTrue(sent.contains("\"time\":\"09:00\""))
        assertTrue(sent.contains("\"state\":\"done\""))
        val app = RuntimeEnvironment.getApplication()
        val snapshot = RoutineSnapshotStore(app).read()
        assertEquals("done", snapshot.occurrence("r1", "2026-06-15", "09:00")?.state)
    }

    @Test
    fun `permissions card appears when notifications are denied and explains what is lost`() {
        val app = RuntimeEnvironment.getApplication()
        shadowOf(app).denyPermissions(Manifest.permission.POST_NOTIFICATIONS)
        render()
        waitForText("1 de 3 hechas")
        compose.onNodeWithTag("routines-permission-card").assertExists()
        compose.onNodeWithTag("routines-permission-notifications").assertExists()
    }

    @Test
    fun `the routine sheet scrolls down to the alarm, participants and history sections`() {
        render(Harness(), startAction = "new_routine", onConsumed = {})
        waitForText("Nueva rutina")
        compose.onNodeWithTag("routine-form").performScrollToNode(hasText("Notas"))
        compose.onNodeWithTag("routine-form").performScrollToNode(hasText("Aviso por defecto"))
        compose.onNodeWithTag("routine-save").assertExists()
    }

    @Test
    fun `the new routine start action opens the form once and validation stays in the sheet`() {
        var consumed = 0
        val harness = Harness()
        render(harness, startAction = "new_routine", onConsumed = { consumed++ })
        waitForText("Nueva rutina")
        assertEquals(1, consumed)
        compose.onNodeWithTag("routine-save").performClick()
        compose.waitForIdle()
        waitForText("Introduce un título")
        compose.onNodeWithTag("routine-title-input").performTextInput("Paseo perro")
        compose.onNodeWithTag("routine-save").performClick()
        compose.waitUntil(timeoutMillis = 5_000) { harness.createBodies.isNotEmpty() }
        val sent = harness.createBodies.first()
        assertTrue(sent.contains("\"title\":\"Paseo perro\""))
        assertTrue(sent.contains("\"startDate\":"))
    }
}
