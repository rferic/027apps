package com.rferic.zero27apps.ui.papers

import androidx.compose.ui.graphics.Color
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Mirrors the web style contract: the closed icon set and `--module-*` colour
 * slots must cover every category and group in the generated Papers catalogue,
 * and the light/dark tone pairs match `apps/admin/src/app/globals.css`.
 */
class PaperCategoryStyleTest {
    private fun repoFile(vararg candidates: String): File =
        candidates.map { File(it) }.firstOrNull { it.isFile }
            ?: error("file not found from ${File(".").absolutePath}: ${candidates.toList()}")

    private fun catalogueGenerated(): String = repoFile(
        "../../../packages/papers/src/catalogue.generated.ts",
        "../../../../packages/papers/src/catalogue.generated.ts",
        "../packages/papers/src/catalogue.generated.ts",
        "packages/papers/src/catalogue.generated.ts",
    ).readText()

    private fun globalsCss(): String = repoFile(
        "../../../apps/admin/src/app/globals.css",
        "../../../../apps/admin/src/app/globals.css",
        "../admin/src/app/globals.css",
        "apps/admin/src/app/globals.css",
    ).readText()

    @Test
    fun `tones mirror the existing module brand slots in both themes`() {
        val expected = mapOf(
            "teal" to (Color(0xFF09795F) to Color(0xFF1CC29F)),
            "emerald" to (Color(0xFF047857) to Color(0xFF34D399)),
            "indigo" to (Color(0xFF4F46E5) to Color(0xFF818CF8)),
            "violet" to (Color(0xFF7624F4) to Color(0xFF9D6CFF)),
            "amber" to (Color(0xFFB45309) to Color(0xFFFBBF24)),
            "rose" to (Color(0xFFBE123C) to Color(0xFFFB7185)),
            "sky" to (Color(0xFF035ADE) to Color(0xFF5B9BFF)),
            "slate" to (Color(0xFF5B6472) to Color(0xFF8A8F98)),
            "graphite" to (Color(0xFF334155) to Color(0xFF94A3B8)),
            "cyan" to (Color(0xFF0E7490) to Color(0xFF22D3EE)),
        )
        for ((name, pair) in expected) {
            assertEquals("$name light", pair.first, paperCategoryTone(name, false))
            assertEquals("$name dark", pair.second, paperCategoryTone(name, true))
        }
        assertEquals("fallback light", expected.getValue("slate").first, paperCategoryTone(null, false))
        assertEquals("fallback dark", expected.getValue("slate").second, paperCategoryTone("unknown", true))
    }

    @Test
    fun `every generated category and group icon and colour exists on Android`() {
        val catalogue = catalogueGenerated()
        val styles = Regex("\"color\":\\s*\"([a-z]+)\",\\s*\"icon\":\\s*\"([a-z-]+)\"")
            .findAll(catalogue)
            .map { it.groupValues[1] to it.groupValues[2] }
            .toList()
        assertEquals("10 groups + 39 categories", 49, styles.size)
        val knownIcons = paperCategoryIconNames()
        assertTrue("registry should expose more than the 20 Papers icons", knownIcons.size >= 20)
        val globals = globalsCss()
        for ((color, icon) in styles) {
            assertTrue("unknown icon $icon", icon in knownIcons)
            assertTrue("missing --module-$color token", globals.contains("--module-$color:"))
        }
        for (icon in knownIcons) {
            assertEquals("app-icon-$icon", paperCategoryIcon(icon).name)
        }
        assertEquals("app-icon-folder", paperCategoryIcon("unknown", group = true).name)
        assertEquals("app-icon-file", paperCategoryIcon("unknown").name)
    }
}
