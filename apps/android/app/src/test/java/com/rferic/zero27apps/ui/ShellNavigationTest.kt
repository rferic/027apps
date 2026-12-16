package com.rferic.zero27apps.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The footer marks Módulos whenever a module is on screen, whether it was
 * opened from Home, from the module list, by a start action, or restored after
 * the app was closed and reopened.
 */
class ShellNavigationTest {
    @Test
    fun `restoring a module highlights Modules instead of Home`() {
        val nav = ShellNavigation.restore("module:finances", "finances")

        assertEquals("finances", nav.openModule)
        assertEquals(ShellNavigation.MODULES, nav.selectedTab)
        assertEquals(ShellNavigation.MODULES, nav.tab)
        assertEquals("module:finances", nav.location)
    }

    @Test
    fun `opening a module from Home highlights Modules`() {
        val nav = ShellNavigation(tab = ShellNavigation.HOME).open("finances")

        assertEquals("finances", nav.openModule)
        assertEquals(ShellNavigation.MODULES, nav.selectedTab)
        assertEquals("module:finances", nav.location)
    }

    @Test
    fun `opening Finanzas from the Modules list highlights Modules`() {
        val nav = ShellNavigation.restore("modules", null).open("finances")

        assertEquals("finances", nav.openModule)
        assertEquals(ShellNavigation.MODULES, nav.selectedTab)
        assertEquals("module:finances", nav.location)
    }

    @Test
    fun `a start action opening a module highlights Modules`() {
        for (key in listOf("owe-no", "todo", "finances")) {
            val nav = ShellNavigation.restore("home", null).open(key)

            assertEquals(key, nav.openModule)
            assertEquals(ShellNavigation.MODULES, nav.selectedTab)
            assertEquals("module:$key", nav.location)
        }
    }

    @Test
    fun `tapping Modules inside a module returns to the module list`() {
        val nav = ShellNavigation.restore("module:finances", "finances").selectTab(ShellNavigation.MODULES)

        assertNull(nav.openModule)
        assertEquals(ShellNavigation.MODULES, nav.selectedTab)
        assertEquals("modules", nav.location)
    }

    @Test
    fun `closing a module leaves the shell on Modules`() {
        val nav = ShellNavigation.restore("module:finances", "finances").closeModule()

        assertNull(nav.openModule)
        assertEquals(ShellNavigation.MODULES, nav.selectedTab)
        assertEquals("modules", nav.location)
    }

    @Test
    fun `tapping Home or Settings exits the module as before`() {
        val opened = ShellNavigation.restore("module:finances", "finances")

        val home = opened.selectTab(ShellNavigation.HOME)
        assertNull(home.openModule)
        assertEquals(ShellNavigation.HOME, home.selectedTab)
        assertEquals("home", home.location)

        val settings = opened.selectTab(ShellNavigation.SETTINGS)
        assertNull(settings.openModule)
        assertEquals(ShellNavigation.SETTINGS, settings.selectedTab)
        assertEquals("settings", settings.location)
    }

    @Test
    fun `normal tabs restore and save unchanged`() {
        val home = ShellNavigation.restore("home", null)
        assertEquals(ShellNavigation.HOME, home.selectedTab)
        assertEquals("home", home.location)

        val modules = ShellNavigation.restore("modules", null)
        assertEquals(ShellNavigation.MODULES, modules.selectedTab)
        assertEquals("modules", modules.location)

        val settings = ShellNavigation.restore("settings", null)
        assertEquals(ShellNavigation.SETTINGS, settings.selectedTab)
        assertEquals("settings", settings.location)

        val fresh = ShellNavigation.restore(null, null)
        assertEquals(ShellNavigation.HOME, fresh.selectedTab)
        assertEquals("home", fresh.location)
    }
}
