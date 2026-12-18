package com.rferic.zero27apps.ui

import android.app.Application
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.rferic.zero27apps.ui.components.AppBottomBar
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The footer the shell paints for each navigation state: while a module is open
 * Módulos is the selected label, never Inicio.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "es-rES-w390dp-h844dp-xxhdpi", sdk = [35], application = Application::class)
class ModuleFooterTabTest {
    @get:Rule
    val compose = createComposeRule()

    private val strings = AppStrings.es

    private fun render(initial: ShellNavigation): MutableState<ShellNavigation> {
        val nav = mutableStateOf(initial)
        compose.setContent {
            Zero27AppsTheme(preference = ThemePreference.LIGHT) {
                AppBottomBar(
                    selected = nav.value.selectedTab,
                    homeLabel = strings.home,
                    modulesLabel = strings.modules,
                    settingsLabel = strings.settings,
                    onSelect = { index -> nav.value = nav.value.selectTab(index) },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
        compose.waitForIdle()
        return nav
    }

    private fun assertModulesSelected() {
        compose.onNodeWithText(strings.home).assertIsNotSelected()
        compose.onNodeWithText(strings.modules).assertIsSelected().assertIsDisplayed()
        compose.onNodeWithText(strings.settings).assertIsNotSelected()
    }

    @Test
    fun `restored module highlights Modules not Home`() {
        render(ShellNavigation.restore("module:finances", "finances"))

        assertModulesSelected()
    }

    @Test
    fun `opening Finanzas from Home highlights Modules`() {
        render(ShellNavigation(tab = ShellNavigation.HOME).open("finances"))

        assertModulesSelected()
    }

    @Test
    fun `opening Finanzas from the Modules list highlights Modules`() {
        render(ShellNavigation.restore("modules", null).open("finances"))

        assertModulesSelected()
    }

    @Test
    fun `a start action opening Finanzas highlights Modules`() {
        render(ShellNavigation.restore("home", null).open("finances"))

        assertModulesSelected()
    }

    @Test
    fun `tapping Modules while in a module returns to the module list`() {
        val nav = render(ShellNavigation.restore("module:finances", "finances"))

        compose.onNodeWithText(strings.modules).performClick()
        compose.waitForIdle()

        assertNull(nav.value.openModule)
        assertEquals(ShellNavigation.MODULES, nav.value.selectedTab)
        assertEquals("modules", nav.value.location)
        assertModulesSelected()
    }

    @Test
    fun `the Home tab stays selected as before`() {
        render(ShellNavigation.restore("home", null))

        compose.onNodeWithText(strings.home).assertIsSelected()
        compose.onNodeWithText(strings.modules).assertIsNotSelected()
        compose.onNodeWithText(strings.settings).assertIsNotSelected()
    }

    @Test
    fun `the Settings tab stays selected as before`() {
        render(ShellNavigation.restore("settings", null))

        compose.onNodeWithText(strings.home).assertIsNotSelected()
        compose.onNodeWithText(strings.modules).assertIsNotSelected()
        compose.onNodeWithText(strings.settings).assertIsSelected()
    }

    @Test
    fun `the Modules tab stays selected as before`() {
        render(ShellNavigation.restore("modules", null))

        assertModulesSelected()
    }
}
