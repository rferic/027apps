package com.rferic.zero27apps

import java.io.File
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The landing's "Open the app" link is `zero27apps://open`. Android matches a
 * custom scheme through a host declared in an intent-filter, so a manifest
 * without `open` leaves an installed user on a dead link. Release and debug use
 * different schemes (the debug one carries the `-dev` suffix), and each build
 * must declare its own.
 */
class DeepLinkManifestTest {
    private fun manifest(variant: String): String {
        val candidates = listOf(
            "src/$variant/AndroidManifest.xml",
            "app/src/$variant/AndroidManifest.xml",
            "apps/android/app/src/$variant/AndroidManifest.xml",
        ).map { File(it) }
        val file = candidates.firstOrNull { it.isFile }
            ?: error("$variant AndroidManifest.xml not found from ${File(".").absolutePath}")
        return file.readText()
    }

    private fun declaresOpenHost(xml: String, scheme: String): Boolean {
        val expectedScheme = Regex(
            "android:scheme=\"${Regex.escape(scheme)}\"",
        )
        val openHost = Regex("android:host=\"open\"")
        return Regex("<data\\b[^>]*/>").findAll(xml).any { element ->
            expectedScheme.containsMatchIn(element.value) && openHost.containsMatchIn(element.value)
        }
    }

    @Test
    fun `release declares the open host on the production scheme`() {
        assertTrue(
            "release must declare zero27apps://open",
            declaresOpenHost(manifest("release"), "zero27apps"),
        )
    }

    @Test
    fun `debug declares the open host on the debug scheme`() {
        assertTrue(
            "debug must declare zero27apps-dev://open",
            declaresOpenHost(manifest("debug"), "zero27apps-dev"),
        )
    }
}
