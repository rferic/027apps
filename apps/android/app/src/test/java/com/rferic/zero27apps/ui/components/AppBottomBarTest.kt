package com.rferic.zero27apps.ui.components

import android.app.Application
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The bottom bar's contract: the selected pill contains the label too, and the
 * accessibility semantics still say which tab is selected. The label node
 * carrying `isSelected` is the proof that the pill wraps both — it is the same
 * node the background is painted on.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class AppBottomBarTest {
    @get:Rule
    val compose = createComposeRule()

    private val labels = listOf(
        AppStrings.es.home,
        AppStrings.es.modules,
        AppStrings.es.settings,
    )

    private var selected by mutableIntStateOf(0)
    private val opened = mutableListOf<Int>()

    private fun render() {
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                AppBottomBar(
                    selected = selected,
                    homeLabel = AppStrings.es.home,
                    modulesLabel = AppStrings.es.modules,
                    settingsLabel = AppStrings.es.settings,
                    onSelect = { opened.add(it) },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun theSelectedLabelIsSelectedInEveryTab() {
        render()

        for (index in labels.indices) {
            compose.runOnIdle { selected = index }
            compose.waitForIdle()

            compose.onNodeWithText(labels[index]).assertIsSelected()
            compose.onNodeWithText(labels[index]).assertIsDisplayed()
        }
    }

    @Test
    fun onlyTheSelectedTabIsMarkedSelected() {
        compose.runOnIdle { selected = 1 }
        render()

        compose.onNodeWithText(AppStrings.es.home).assertIsNotSelected()
        compose.onNodeWithText(AppStrings.es.modules).assertIsSelected()
        compose.onNodeWithText(AppStrings.es.settings).assertIsNotSelected()
    }

    @Test
    fun tappingALabelOpensThatTab() {
        render()

        compose.onNodeWithText(AppStrings.es.settings).performClick()

        assertEquals(listOf(2), opened)
    }
}
