package com.rferic.zero27apps.ui.papers

import android.app.Application
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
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
@Config(qualifiers = "es-rES-w360dp-h800dp-xxhdpi", sdk = [35], application = Application::class)
class PaperAlertDaysFieldTest {
    @get:Rule
    val compose = createComposeRule()

    private var latest: List<Int> = emptyList()

    private fun render(initial: List<Int> = listOf(60, 30, 7)) {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                CompositionLocalProvider(LocalStrings provides AppStrings.es) {
                    var days by remember { mutableStateOf(initial) }
                    Column {
                        PaperAlertDaysField(
                            days = days,
                            onChange = {
                                days = it
                                latest = it
                            },
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun `presets announce their full day and selected state`() {
        render()
        compose.onNodeWithTag("paper-alert-days-preset-60")
            .assertContentDescriptionEquals("Días antes: 60")
            .assertIsSelected()
        compose.onNodeWithTag("paper-alert-days-preset-90")
            .assertContentDescriptionEquals("Días antes: 90")
        compose.onNodeWithTag("paper-alert-days-preset-90").performClick()
        compose.waitForIdle()
        assertTrue(latest.contains(90))
        compose.onNodeWithTag("paper-alert-days-preset-90").assertIsSelected()
    }

    @Test
    fun `an invalid custom day stays in the field with focus and a live error`() {
        render()
        compose.onNodeWithTag("paper-alert-days-input").performTextInput("999")
        compose.onNodeWithTag("paper-alert-days-add").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Escribe un número entero del 1 al 365.").assertExists()
        compose.onNodeWithTag("paper-alert-days-input").assertIsFocused()
        compose.onNodeWithTag("paper-alert-days-input").assertTextContains("999")
        assertEquals(emptyList<Int>(), latest)
    }

    @Test
    fun `remove buttons reach a 48dp target`() {
        render()
        val remove = compose.onNodeWithTag("paper-alert-days-remove-60").getUnclippedBoundsInRoot()
        assertTrue(
            "remove height is ${remove.bottom - remove.top}",
            (remove.bottom - remove.top).value >= 47.5f,
        )
    }
}
