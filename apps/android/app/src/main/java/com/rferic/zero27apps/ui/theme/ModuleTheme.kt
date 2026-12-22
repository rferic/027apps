package com.rferic.zero27apps.ui.theme

import androidx.compose.foundation.text.selection.LocalTextSelectionColors
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color

/**
 * A module's primary colour, named in its manifest. The names are the ones the
 * manifest schema accepts; the app owns the hex value, so a module never ships
 * arbitrary colours and dark mode stays coherent.
 */
fun moduleAccent(name: String?): Color = when (name?.lowercase()) {
    "teal" -> Color(0xFF0F766E)
    "blue" -> Color(0xFF1D4ED8)
    "indigo" -> Color(0xFF4338CA)
    "violet" -> Color(0xFF6D28D9)
    "rose" -> Color(0xFFBE123C)
    "fuchsia" -> Color(0xFFA21CAF)
    "amber" -> Color(0xFFB45309)
    "orange" -> Color(0xFFC2410C)
    "slate" -> Color(0xFF334155)
    "graphite" -> Color(0xFF334155)
    "green" -> Color(0xFF15803D)
    "cyan" -> Color(0xFF0E7490)
    else -> Color(0xFF0F7A63)
}

/** The same colour, light enough to be read on the dark background. */
fun moduleAccentSoft(name: String?): Color = when (name?.lowercase()) {
    "teal" -> Color(0xFF2DD4BF)
    "blue" -> Color(0xFF60A5FA)
    "indigo" -> Color(0xFF818CF8)
    "violet" -> Color(0xFFA78BFA)
    "rose" -> Color(0xFFFB7185)
    "fuchsia" -> Color(0xFFE879F9)
    "amber" -> Color(0xFFFBBF24)
    "orange" -> Color(0xFFFB923C)
    "slate" -> Color(0xFF94A3B8)
    "graphite" -> Color(0xFF94A3B8)
    "green" -> Color(0xFF4ADE80)
    "cyan" -> Color(0xFF22D3EE)
    else -> Color(0xFF2DD4BF)
}

/** The module's tone for the active theme: the light or dark readable variant. */
fun moduleAccentFor(colorName: String?, dark: Boolean): Color =
    if (dark) moduleAccentSoft(colorName) else moduleAccent(colorName)

/**
 * The palette and Material scheme of one module: its accent drives **both** the
 * extra roles (`accent`, links, badges) and the primary ones — filled buttons,
 * the switch — so nothing inside the module paints the app's own primary. Text
 * on the accent is white in both themes: the accent is dark enough for it and
 * the app background would not read. The success wash stays the app's, so a
 * done card keeps its green.
 */
@Composable
fun ModuleTheme(colorName: String?, content: @Composable () -> Unit) {
    val base = LocalPalette.current
    val dark = LocalIsDark.current
    val brand = moduleAccent(colorName)
    // The brand hue is too dark to read on a near-black surface, so dark mode
    // uses its light tone for text, icons, pills and badges; the filled
    // surfaces take the same tone with dark ink. Light mode keeps the brand.
    val accent = if (dark) moduleAccentSoft(colorName) else brand
    val onAccent = if (dark) Color(0xFF08090A) else Color.White
    val palette = base.copy(
        accent = accent,
        accentForeground = onAccent,
        primary = accent,
        primaryForeground = onAccent,
    )
    CompositionLocalProvider(
        LocalPalette provides palette,
        LocalTextSelectionColors provides TextSelectionColors(
            handleColor = accent,
            backgroundColor = accent.copy(alpha = 0.3f),
        ),
    ) {
        MaterialTheme(
            colorScheme = MaterialTheme.colorScheme.copy(
                primary = accent,
                onPrimary = onAccent,
                primaryContainer = brand,
                onPrimaryContainer = Color.White,
                secondary = accent,
                onSecondary = onAccent,
            ),
            content = content,
        )
    }
}
