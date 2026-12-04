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
    "amber" -> Color(0xFFB45309)
    "orange" -> Color(0xFFC2410C)
    "slate" -> Color(0xFF334155)
    "green" -> Color(0xFF15803D)
    else -> Color(0xFF0F7A63)
}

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
    val accent = moduleAccent(colorName)
    val palette = base.copy(
        accent = accent,
        accentForeground = Color.White,
        primary = accent,
        primaryForeground = Color.White,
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
                onPrimary = Color.White,
                primaryContainer = accent,
                onPrimaryContainer = Color.White,
                secondary = accent,
                onSecondary = Color.White,
            ),
            content = content,
        )
    }
}
