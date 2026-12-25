package com.rferic.zero27apps.ui.screens

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.data.TodoGroupDto
import com.rferic.zero27apps.data.TodoTaskDetailResponse
import com.rferic.zero27apps.data.TodoTaskDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Smoke coverage for the shared bottom action dock on the screen families that
 * previously had no Compose UI tests: NotNow (Todo) and OweNo's import screen.
 * The detailed dock contract lives in BottomActionDockTest; Papers, Dates and
 * Finances already exercise the dock through their existing screen suites.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class BottomActionScreenSmokeTest {
    @get:Rule
    val compose = createComposeRule()

    private fun render(content: @androidx.compose.runtime.Composable () -> Unit) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalStrings provides AppStrings.es) { content() }
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun `todo front door puts new group and reorder in the bottom dock`() {
        var newGroup = 0
        var reorder = 0
        val group = TodoGroupDto(id = "g1", name = "Casa", memberCount = 2, pendingCount = 1, taskCount = 3, doneCount = 1)
        render {
            TodoModulePane(
                groups = listOf(group),
                myPending = 1,
                busy = false,
                ordering = false,
                onOpen = {},
                onMyTasks = {},
                onNewGroup = { newGroup++ },
                onToggleOrder = { reorder++ },
                onMoveGroup = { _, _ -> },
            )
        }
        compose.onNodeWithTag("bottom-action-dock").assertIsDisplayed()
        compose.onNodeWithText(AppStrings.es.todoNewGroup).assertIsDisplayed().performClick()
        compose.onNodeWithText(AppStrings.es.todoReorder).assertIsDisplayed().performClick()
        compose.waitForIdle()
        assertEquals(1, newGroup)
        assertEquals(1, reorder)
    }

    @Test
    fun `todo group puts new task as the dock primary`() {
        var newTask = 0
        val group = TodoGroupDto(id = "g1", name = "Casa")
        render {
            TodoGroupPane(
                group = group,
                tasks = emptyList(),
                board = null,
                showDone = false,
                keepDone = emptySet(),
                requested = emptySet(),
                loading = false,
                locale = "es",
                userId = null,
                onToggleShowDone = {},
                onNewTask = { newTask++ },
                onPower = {},
                onOpenTask = {},
                onClaim = {},
                onComplete = {},
                onReopen = {},
                onRequest = {},
                onDelete = {},
            )
        }
        compose.onNodeWithTag("bottom-action-dock").assertIsDisplayed()
        compose.onNodeWithText(AppStrings.es.todoNewTask).assertIsDisplayed().performClick()
        compose.waitForIdle()
        assertEquals(1, newTask)
    }

    @Test
    fun `todo task detail sheet shows close and take in the dock`() {
        var claimed = 0
        var dismissed = 0
        val detail = TodoTaskDetailResponse(
            task = TodoTaskDto(id = "t1", groupId = "g1", title = "Comprar pan"),
        )
        render {
            TodoTaskDetailSheet(
                detail = detail,
                userId = "u1",
                canEdit = true,
                powerEnabled = false,
                timezone = "Europe/Madrid",
                locale = "es",
                onDismiss = { dismissed++ },
                onSave = {},
                onClaim = { claimed++ },
                onRelease = {},
                onComplete = {},
                onReopen = {},
                onRequest = {},
                onDelete = {},
            )
        }
        compose.onNodeWithText(AppStrings.es.close).assertIsDisplayed()
        compose.onNodeWithText(AppStrings.es.todoTake).assertIsDisplayed().performClick()
        compose.onNodeWithText(AppStrings.es.close).performClick()
        compose.waitForIdle()
        assertEquals(1, claimed)
        assertEquals(1, dismissed)
    }

    @Test
    fun `owe import screen uses the dock for choosing and confirming the csv`() {
        val engine = MockEngine { request ->
            respond(
                content = """{"error":{"code":"not_found","message":"not_found"}}""",
                status = HttpStatusCode.NotFound,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = ApiClient("https://example.test", engine, { "token" }, { RefreshResult.Rejected })
        render {
            OweImportScreen(api = api, groupId = "g1", onClose = {})
        }
        compose.onNodeWithTag("bottom-action-dock").assertIsDisplayed()
        compose.onNodeWithText(AppStrings.es.chooseCsv).assertIsDisplayed()
    }
}
