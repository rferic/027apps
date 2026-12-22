package com.rferic.zero27apps.ui.theme

import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

/** Graphite is the ninth module colour slot (Finances), with the DS hex pair. */
class ModuleThemeTest {
    @Test
    fun `graphite uses the design system light and dark tones`() {
        assertEquals(moduleAccent("slate"), moduleAccent("graphite"))
        assertEquals(moduleAccentSoft("slate"), moduleAccentSoft("graphite"))
    }

    @Test
    fun `graphite is distinct from the fallback accent`() {
        assertNotEquals(moduleAccent(null), moduleAccent("graphite"))
        assertNotEquals(moduleAccentSoft(null), moduleAccentSoft("graphite"))
    }

    @Test
    fun `a module accent picks the readable tone for each theme`() {
        assertEquals(moduleAccent("indigo"), moduleAccentFor("indigo", dark = false))
        assertEquals(moduleAccentSoft("indigo"), moduleAccentFor("indigo", dark = true))
        assertEquals(moduleAccent("graphite"), moduleAccentFor("graphite", dark = false))
        assertEquals(moduleAccentSoft("graphite"), moduleAccentFor("graphite", dark = true))
    }

    @Test
    fun `fuchsia uses the shared light and dark tones`() {
        assertEquals(Color(0xFFA21CAF), moduleAccent("fuchsia"))
        assertEquals(Color(0xFFE879F9), moduleAccentSoft("fuchsia"))
    }
}
