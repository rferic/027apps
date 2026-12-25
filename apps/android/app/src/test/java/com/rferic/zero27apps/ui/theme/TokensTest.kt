package com.rferic.zero27apps.ui.theme

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Kotlin palette must mirror `apps/admin/tokens.json`; otherwise the app
 * and the panel drift. Translucent tokens are pre-blended in Kotlin, so only
 * the opaque ones are compared byte for byte.
 */
class TokensTest {
    private fun tokensFile(): File {
        val candidates = listOf(
            "../../admin/tokens.json",
            "../admin/tokens.json",
            "apps/admin/tokens.json",
        ).map { File(it) }
        return candidates.firstOrNull { it.isFile }
            ?: error("tokens.json not found from ${File(".").absolutePath}")
    }

    private fun paletteOf(name: String): Map<String, String> {
        val root = Json.parseToJsonElement(tokensFile().readText()) as JsonObject
        val palette = root[name] as JsonObject
        return palette.mapValues { (_, value) -> value.jsonPrimitive.content }
    }

    @Test
    fun `light palette matches the shared tokens`() {
        val expected = paletteOf("light")
        val actual = Tokens.light.argb()
        for ((key, hex) in expected) {
            if (!hex.startsWith("#")) continue
            assertEquals("light.$key", hexToArgb(hex), actual.getValue(key))
        }
    }

    @Test
    fun `dark palette matches the shared tokens`() {
        val expected = paletteOf("dark")
        val actual = Tokens.dark.argb()
        for ((key, hex) in expected) {
            if (!hex.startsWith("#")) continue
            assertEquals("dark.$key", hexToArgb(hex), actual.getValue(key))
        }
    }

    @Test
    fun `the tokens file is the one the panel ships`() {
        val file = tokensFile()
        assertTrue(file.readText().contains("\"identity\": \"D\""))
    }

    private fun hexToArgb(hex: String): Int =
        (0xFF000000 or hex.removePrefix("#").toLong(16)).toInt()

    private fun channelLuminance(value: Float): Double {
        val channel = value.toDouble()
        return if (channel <= 0.03928) channel / 12.92 else Math.pow((channel + 0.055) / 1.055, 2.4)
    }

    private fun luminance(color: androidx.compose.ui.graphics.Color): Double =
        0.2126 * channelLuminance(color.red) +
            0.7152 * channelLuminance(color.green) +
            0.0722 * channelLuminance(color.blue)

    private fun contrast(
        foreground: androidx.compose.ui.graphics.Color,
        background: androidx.compose.ui.graphics.Color,
    ): Double {
        val a = luminance(foreground)
        val b = luminance(background)
        return (maxOf(a, b) + 0.05) / (minOf(a, b) + 0.05)
    }

    private fun over(
        foreground: androidx.compose.ui.graphics.Color,
        background: androidx.compose.ui.graphics.Color,
        alpha: Float,
    ): androidx.compose.ui.graphics.Color = androidx.compose.ui.graphics.Color(
        red = foreground.red * alpha + background.red * (1 - alpha),
        green = foreground.green * alpha + background.green * (1 - alpha),
        blue = foreground.blue * alpha + background.blue * (1 - alpha),
    )

    @Test
    fun `the light gradient wash keeps accent and muted text at AA`() {
        val palette = Tokens.light
        val wash = over(palette.accent, palette.background, APP_GRADIENT_TOP_ALPHA)
        assertTrue(
            "accent on light wash ${contrast(palette.accent, wash)}",
            contrast(palette.accent, wash) >= 4.5,
        )
        assertTrue(
            "muted on light wash ${contrast(palette.mutedForeground, wash)}",
            contrast(palette.mutedForeground, wash) >= 4.5,
        )
        assertTrue(
            "white on accent ${contrast(palette.accentForeground, palette.accent)}",
            contrast(palette.accentForeground, palette.accent) >= 4.5,
        )
    }
}
