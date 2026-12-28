package com.rferic.zero27apps.ui.icons

import androidx.compose.ui.graphics.vector.addPathNodes
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The generated Android map is a mirror of the shared registry
 * (packages/core/src/icons/registry.json): the panel, the PWA and Android must
 * draw the exact same path for the same name.
 */
class AppIconsTest {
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
    fun `mirrors every registry entry with the same path`() {
        val registry = registryEntries()
        assertTrue("registry should not be empty", registry.isNotEmpty())
        assertEquals(registry.size, AppIcons.paths.size)
        for ((name, path) in registry) {
            assertEquals("path for $name", path, AppIcons.paths[name])
            assertEquals(AppIcons.paths[name], AppIcons.pathFor(name))
            assertEquals("app-icon-$name", appIconVector(name).name)
        }
        assertEquals(AppIcons.paths[AppIcons.fallback], AppIcons.pathFor("unknown-icon"))
        assertEquals("app-icon-${AppIcons.fallback}", appIconVector("unknown-icon").name)
    }

    @Test
    fun `includes the Routines brand and category icons`() {
        for (name in listOf(
            "routines-cycle", "pill", "baby", "droplet", "home",
            "utensils", "dumbbell", "paw", "tag",
        )) {
            assertTrue("missing registry icon $name", AppIcons.has(name))
            assertTrue(AppIcons.pathFor(name).isNotEmpty())
        }
    }

    @Test
    fun `every registry path parses on the shared 24px grid`() {
        for ((name, path) in AppIcons.paths) {
            assertTrue("$name has no path", path.isNotEmpty())
            assertTrue("$name: invalid path data", addPathNodes(path).isNotEmpty())
        }
    }
}
