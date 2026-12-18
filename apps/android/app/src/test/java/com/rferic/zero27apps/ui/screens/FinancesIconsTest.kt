package com.rferic.zero27apps.ui.screens

import androidx.compose.ui.graphics.vector.addPathNodes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The app mirrors every catalogue icon key in the shared palette. */
class FinancesIconsTest {
    @Test
    fun `mirrors the curated catalogue icon palette`() {
        assertEquals(74, FinancesIcons.paths.size)
        for (key in listOf(
            "house", "utensils", "shopping-cart", "piggy-bank", "shield-house",
            "hand-heart", "money-bag", "book-open", "clipboard", "piggy-bank",
        )) {
            assertTrue("missing icon $key", FinancesIcons.has(key))
            assertTrue(FinancesIcons.pathsFor(key).isNotEmpty())
        }
        assertEquals(FinancesIcons.paths[FinancesIcons.fallback], FinancesIcons.pathsFor("unknown-icon"))
    }

    @Test
    fun `every mirrored SVG path parses on the shared 24px grid`() {
        for ((key, pathList) in FinancesIcons.paths) {
            assertTrue("$key has no paths", pathList.isNotEmpty())
            for (path in pathList) {
                assertTrue("$key: $path", addPathNodes(path).isNotEmpty())
            }
        }
    }

    @Test
    fun `maps all 14 colour slots to distinct light and dark colours`() {
        val slots = setOf(
            "teal", "cyan", "amber", "orange", "rose", "emerald", "violet",
            "fuchsia", "blue", "sky", "slate", "red", "indigo", "lime",
        )
        assertEquals(slots, financesSlotLightColors.keys)
        assertEquals(slots, financesSlotDarkColors.keys)
        assertEquals(slots.size, financesSlotLightColors.values.map { it.value }.toSet().size)
        assertEquals(slots.size, financesSlotDarkColors.values.map { it.value }.toSet().size)
    }
}
