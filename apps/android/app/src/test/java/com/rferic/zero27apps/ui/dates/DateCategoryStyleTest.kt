package com.rferic.zero27apps.ui.dates

import androidx.compose.ui.graphics.Color
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Mirrors the web style contract: the closed icon set and `--module-*` colour
 * slots cover every category, group and reserved source in the generated Dates
 * catalogue, and the light/dark tone pairs match `globals.css`.
 */
class DateCategoryStyleTest {
    private fun repoFile(vararg candidates: String): File =
        candidates.map { File(it) }.firstOrNull { it.isFile }
            ?: error("file not found from ${File(".").absolutePath}: ${candidates.toList()}")

    private fun catalogueGenerated(): String = repoFile(
        "../../../packages/dates/src/catalogue.generated.ts",
        "../../../../packages/dates/src/catalogue.generated.ts",
        "../packages/dates/src/catalogue.generated.ts",
        "packages/dates/src/catalogue.generated.ts",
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
            "fuchsia" to (Color(0xFFA21CAF) to Color(0xFFE879F9)),
        )
        for ((name, pair) in expected) {
            assertEquals("$name light", pair.first, dateCategoryTone(name, false))
            assertEquals("$name dark", pair.second, dateCategoryTone(name, true))
        }
        assertEquals("fallback light", expected.getValue("slate").first, dateCategoryTone(null, false))
        assertEquals("fallback dark", expected.getValue("slate").second, dateCategoryTone("unknown", true))
    }

    @Test
    fun `every generated category, group and source icon and colour exists on Android`() {
        val catalogue = catalogueGenerated()
        val styles = Regex("\"color\":\\s*\"([a-z]+)\",\\s*\"icon\":\\s*\"([a-z-]+)\"")
            .findAll(catalogue)
            .map { it.groupValues[1] to it.groupValues[2] }
            .toList()
        assertEquals("6 groups + 18 categories + source", 25, styles.size)
        val knownIcons = dateCategoryIconNames()
        assertTrue("registry should expose more than the 22 Dates icons", knownIcons.size >= 22)
        val globals = globalsCss()
        for ((color, icon) in styles) {
            assertTrue("unknown icon $icon", icon in knownIcons)
            assertTrue("missing --module-$color token", globals.contains("--module-$color:"))
            assertTrue("missing dates tone $color", globals.contains(".dates-tone-$color "))
        }
        for (icon in knownIcons) {
            assertEquals("app-icon-$icon", dateCategoryIcon(icon).name)
        }
        assertEquals("app-icon-folder", dateCategoryIcon("unknown", group = true).name)
        assertEquals("app-icon-tag", dateCategoryIcon("unknown").name)
    }
}
