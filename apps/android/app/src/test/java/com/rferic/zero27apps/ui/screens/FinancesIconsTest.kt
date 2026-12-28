package com.rferic.zero27apps.ui.screens

import androidx.compose.ui.graphics.vector.addPathNodes
import com.rferic.zero27apps.ui.icons.AppIcons
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Finances icons resolve through the shared registry (AppIcons). */
class FinancesIconsTest {
    private fun repoFile(vararg candidates: String): File =
        candidates.map { File(it) }.firstOrNull { it.isFile }
            ?: error("file not found from ${File(".").absolutePath}: ${candidates.toList()}")

    private fun registryEntries(): Map<String, String> {
        val text = repoFile(
            "../../../packages/core/src/icons/registry.json",
            "../../../../packages/core/src/icons/registry.json",
            "../packages/core/src/icons/registry.json",
            "packages/core/src/icons/registry.json",
        ).readText()
        return Regex("\"name\":\\s*\"([a-z0-9-]+)\",\\s*\"path\":\\s*\"([^\"]+)\"")
            .findAll(text)
            .associate { it.groupValues[1] to it.groupValues[2] }
    }

    @Test
    fun `aliases the shared palette and falls back to shapes`() {
        assertEquals(AppIcons.fallback, FinancesIcons.fallback)
        for (key in listOf(
            "house", "utensils", "shopping-cart", "piggy-bank", "shield-house",
            "hand-heart", "money-bag", "book-open", "clipboard", "pill", "paw",
        )) {
            assertTrue("missing icon $key", FinancesIcons.has(key))
            assertEquals(AppIcons.pathFor(key), FinancesIcons.pathFor(key))
        }
        assertEquals(AppIcons.paths[AppIcons.fallback], FinancesIcons.pathFor("unknown-icon"))
    }

    @Test
    fun `every registry path parses on the shared 24px grid`() {
        for ((key, path) in registryEntries()) {
            assertEquals(path, AppIcons.pathFor(key))
            assertTrue("$key: invalid path data", addPathNodes(path).isNotEmpty())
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
