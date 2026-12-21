package com.rferic.zero27apps.ui.theme

import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Test

/** The dates module's fuchsia branding is painted with the panel's two tones. */
class ModuleThemeTest {
    @Test
    fun `fuchsia uses the shared light and dark tones`() {
        assertEquals(Color(0xFFA21CAF), moduleAccent("fuchsia"))
        assertEquals(Color(0xFFE879F9), moduleAccentSoft("fuchsia"))
    }
}
