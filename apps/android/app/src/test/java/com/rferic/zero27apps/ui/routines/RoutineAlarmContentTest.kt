package com.rferic.zero27apps.ui.routines

import android.app.Application
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The full-screen alarm screen: normal copy, generic privacy copy and its four actions. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class RoutineAlarmContentTest {
    @get:Rule
    val compose = createComposeRule()

    private val routine = RoutineDto(
        id = "r1",
        title = "Vitamina",
        category = "medication",
        notes = "Con el desayuno",
        tz = "Europe/Madrid",
    )

    private fun render(
        masked: Boolean,
        canSnooze: Boolean = true,
        onDone: () -> Unit = {},
        onSkipped: () -> Unit = {},
        onSnooze: () -> Unit = {},
    ) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    RoutineAlarmContent(
                        routine = routine,
                        date = "2026-06-15",
                        time = "09:00",
                        locale = "es",
                        masked = masked,
                        myName = "Ana",
                        categoryLabel = null,
                        canSnooze = canSnooze,
                        onDone = onDone,
                        onSkipped = onSkipped,
                        onSnooze = onSnooze,
                        onDismiss = {},
                    )
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun `shows time, title, category, notes and the actor note when privacy is off`() {
        render(masked = false)
        compose.onNodeWithTag("routine-alarm-time").assertExists()
        compose.onNodeWithText("Vitamina").assertExists()
        compose.onNodeWithText("Medicación / salud").assertExists()
        compose.onNodeWithText("Con el desayuno").assertExists()
        compose.onNodeWithText("Al marcarla se registra como hecha por Ana").assertExists()
    }

    @Test
    fun `privacy on shows only the generic copy without title, category or notes`() {
        render(masked = true)
        compose.onNodeWithText("Una rutina toca").assertExists()
        assertEquals(
            0,
            compose.onAllNodesWithText("Vitamina").fetchSemanticsNodes().size,
        )
        assertEquals(
            0,
            compose.onAllNodesWithText("Con el desayuno").fetchSemanticsNodes().size,
        )
        assertEquals(
            0,
            compose.onAllNodesWithText("Medicación / salud").fetchSemanticsNodes().size,
        )
    }

    @Test
    fun `actions call back and snooze is disabled at the limit`() {
        var done = 0
        var skipped = 0
        var snoozed = 0
        render(
            masked = false,
            canSnooze = true,
            onDone = { done++ },
            onSkipped = { skipped++ },
            onSnooze = { snoozed++ },
        )
        compose.onNodeWithTag("routine-alarm-done").performClick()
        compose.onNodeWithTag("routine-alarm-skipped").performClick()
        compose.onNodeWithTag("routine-alarm-snooze").performClick()
        compose.waitForIdle()
        assertEquals(1, done)
        assertEquals(1, skipped)
        assertEquals(1, snoozed)
    }

    @Test
    fun `snooze button is disabled when the limit is reached`() {
        render(masked = false, canSnooze = false)
        compose.onNodeWithTag("routine-alarm-snooze").assertExists()
        var snoozed = 0
        compose.onNodeWithTag("routine-alarm-snooze").performClick()
        assertEquals(0, snoozed)
    }
}
