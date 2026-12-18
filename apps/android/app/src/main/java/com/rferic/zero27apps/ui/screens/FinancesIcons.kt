package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.shape.RoundedCornerShape
import com.rferic.zero27apps.ui.theme.LocalIsDark

/**
 * Curated single-tone icon palette for the closed Finances catalogue (mirror
 * of packages/finances/src/icons.generated.ts). Every icon is drawn on a
 * 24x24 grid with round strokes and inherits the tint of the surrounding UI.
 * A test in packages/finances walks the catalogue and checks this map mirrors
 * every API icon key.
 */
internal object FinancesIcons {
    const val fallback: String = "shapes"

    val paths: Map<String, List<String>> = mapOf(
        "activity" to listOf("M3 12h4l2-6 4 12 2-6h6"),
        "armchair" to listOf("M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3", "M4 11a2 2 0 0 1 4 0v4h8v-4a2 2 0 0 1 4 0v7H4z", "M6 18v2M18 18v2"),
        "arrows-left-right" to listOf("M4 8h16", "M17 5l3 3-3 3", "M20 16H4", "M7 13l-3 3 3 3"),
        "baby" to listOf("M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0", "M8.3 11a0.7 0.7 0 1 0 1.4 0a0.7 0.7 0 1 0 -1.4 0", "M14.3 11a0.7 0.7 0 1 0 1.4 0a0.7 0.7 0 1 0 -1.4 0", "M9 15c1.5 1.5 4.5 1.5 6 0", "M10 4c0-1 2-2 3-1"),
        "banknote" to listOf("M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2z", "M9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0", "M6 10v4M18 10v4"),
        "bolt" to listOf("M13 2L4 14h7l-1 8 9-12h-7z"),
        "book-open" to listOf("M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1z", "M12 6v14"),
        "bowl" to listOf("M4 12h16a8 8 0 0 1-16 0z", "M8 8c0-2 1-3 1-4", "M12 8c0-2 1-3 1-4", "M16 8c0-2 1-3 1-4"),
        "briefcase" to listOf("M5 8h14a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2z", "M9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2", "M3 13h18"),
        "buildings" to listOf("M3 21h18", "M5 21V7l6-3v17", "M11 21V10h8v11", "M8 8h1M8 12h1M8 16h1M14 14h2M14 17h2"),
        "bus" to listOf("M7 3h10a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2z", "M5 11h14", "M7 17v2M17 17v2", "M7.5 14a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M14.5 14a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"),
        "car" to listOf("M4 16v-4l2-5h12l2 5v4", "M3 16h18", "M4 12h16", "M5.5 16a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M14.5 16a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"),
        "chart-line" to listOf("M4 20V4", "M4 20h16", "M7 15l4-4 3 3 5-6", "M16 8h3v3"),
        "clipboard" to listOf("M7 4h10a2 2 0 0 1 2 2v13a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-13a2 2 0 0 1 2 -2z", "M9 4V3h6v1", "M9 10h6M9 14h6"),
        "code" to listOf("M8 6l-5 6 5 6", "M16 6l5 6-5 6", "M14 4l-4 16"),
        "coffee" to listOf("M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z", "M17 9h2a2 2 0 0 1 0 4h-2", "M8 3v2M12 3v2"),
        "coins" to listOf("M4 8c0-2 3.5-3 8-3s8 1 8 3-3.5 3-8 3-8-1-8-3z", "M4 8v4c0 2 3.5 3 8 3s8-1 8-3V8", "M4 12v4c0 2 3.5 3 8 3s8-1 8-3v-4"),
        "droplet" to listOf("M12 3s6 6 6 11a6 6 0 0 1-12 0c0-5 6-11 6-11z"),
        "dumbbell" to listOf("M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12"),
        "file-check" to listOf("M6 3h8l4 4v14H6z", "M14 3v4h4", "M9 14l2 2 4-4"),
        "film" to listOf("M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2z", "M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"),
        "flame" to listOf("M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4 0-6 1-9z"),
        "fuel-pump" to listOf("M5 4h8a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-8a1 1 0 0 1 -1 -1v-14a1 1 0 0 1 1 -1z", "M7 8h4v4h-4z", "M14 9h3v8a2 2 0 0 0 2 2", "M4 20h10"),
        "graduation-cap" to listOf("M2 9l10-5 10 5-10 5z", "M6 11v5c3 2 9 2 12 0v-5", "M22 9v6"),
        "hammer" to listOf("M14 4l6 6-3 3-6-6z", "M12 8l-9 9 3 3 9-9"),
        "hand-heart" to listOf("M12 11c1.5-2.5 5-1.5 5 1 0 2.5-5 5-5 5s-5-2.5-5-5c0-2.5 3.5-3.5 5-1z", "M3 13v7l4 1h6l4-4v-2l-5 2"),
        "heart" to listOf("M12 20s-7-4.5-7-10a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 5.5-7 10-7 10z"),
        "house" to listOf("M3 11l9-7 9 7", "M5 10v10h14V10", "M10 20v-6h4v6"),
        "house-percent" to listOf("M3 11l9-7 9 7", "M5 10v10h14V10", "M8 15a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M14 13a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M9 19l6-8"),
        "jar" to listOf("M7 8h10M6 8c0 10 1 13 6 13s6-3 6-13", "M7 4h10", "M7 6h10v2H7z"),
        "key" to listOf("M4 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0", "M11 12l8-8", "M16 4l4 4", "M14 6l3 3"),
        "landmark" to listOf("M3 21h18", "M4 10h16", "M5 10l7-6 7 6", "M7 10v8", "M12 10v8", "M17 10v8"),
        "laptop" to listOf("M7 5h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6a2 2 0 0 1 2 -2z", "M3 19h18"),
        "life-buoy" to listOf("M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0", "M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0", "M5.6 5.6l3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6"),
        "medical-cross" to listOf("M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"),
        "money-bag" to listOf("M9 3h6l-1 4h-4z", "M8 7c-3 3-4 6-4 9a4 4 0 0 0 4 4h8a4 4 0 0 0 4-4c0-3-1-6-4-9z", "M12 11v6", "M10 14h4"),
        "more-horizontal" to listOf("M3.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0", "M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0", "M17.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0"),
        "palette" to listOf("M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2 0-1.5 1-2 2-2h1a4 4 0 0 0 4-4c0-5-4-10-9-10z", "M6.5 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M9 8a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M13 7.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M16 11a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"),
        "parking" to listOf("M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1 -3 3h-10a3 3 0 0 1 -3 -3v-10a3 3 0 0 1 3 -3z", "M9 17V7h4a3 3 0 0 1 0 6H9"),
        "paw" to listOf("M4 10a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M8 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M12 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M16 10a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M7 18c0-3 2-6 5-6s5 3 5 6c0 2-2 3-5 3s-5-1-5-3z"),
        "percent" to listOf("M19 5L5 19", "M4.5 7a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0", "M14.5 17a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0"),
        "piggy-bank" to listOf("M4 13a6 6 0 0 1 6-6h3a6 6 0 0 1 6 6v2a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z", "M4 13h8a2 2 0 0 1 0 4H4", "M13 7l1-3 3 2", "M8 19v2", "M16 19v2", "M12 10h4", "M15.9 11.5a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0"),
        "pill" to listOf("M10.5 20.5a5 5 0 0 1-7-7l8-8a5 5 0 0 1 7 7z", "M8.5 8.5l7 7"),
        "plane" to listOf("M22 2L9 15", "M22 2l-7 20-4-8-8-4z"),
        "plate" to listOf("M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0", "M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0"),
        "plug" to listOf("M9 3v4", "M15 3v4", "M7 7h10v4a5 5 0 0 1-10 0V7z", "M12 16v5"),
        "receipt" to listOf("M6 3h12v18l-3-2-3 2-3-2-3 2z", "M9 8h6M9 12h6"),
        "repeat" to listOf("M4 9a4 4 0 0 1 4-4h9", "M14 2l3 3-3 3", "M20 15a4 4 0 0 1-4 4H7", "M10 22l-3-3 3-3"),
        "rotate-ccw" to listOf("M3 12a9 9 0 1 0 3-7", "M3 4v5h5"),
        "route" to listOf("M4 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M16 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M8 19h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5"),
        "scale" to listOf("M12 3v18", "M8 21h8", "M5 7h14", "M5 7l-3 6h6z", "M19 7l-3 6h6z", "M4 13a3 3 0 0 0 6 0", "M14 13a3 3 0 0 0 6 0"),
        "shapes" to listOf("M4 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0", "M14 13h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1z", "M17 3l4 7h-8z"),
        "shield-check" to listOf("M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z", "M9 12l2 2 4-4"),
        "shield-house" to listOf("M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z", "M8 12l4-3 4 3", "M9.5 11.5V16h5v-4.5"),
        "shield-plus" to listOf("M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z", "M12 8v8M8 12h8"),
        "shirt" to listOf("M8 3l4 2 4-2 4 4-3 3v10H7V10L4 7z"),
        "shopping-bag" to listOf("M6 7h12l1 13H5z", "M9 7V5a3 3 0 0 1 6 0v2"),
        "shopping-cart" to listOf("M3 4h2l2.5 11h10l2-8H6", "M7.5 19a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0", "M15.5 19a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0"),
        "smartphone" to listOf("M9 2h6a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2z", "M11 18h2"),
        "sofa" to listOf("M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3", "M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2z", "M6 18v2M18 18v2"),
        "sparkles" to listOf("M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z", "M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"),
        "spray" to listOf("M9 8h4a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-4a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2z", "M10 8V5h2v3", "M15 5h3M15 8h3M18 5v3", "M10 13h2"),
        "stethoscope" to listOf("M5 3v5a4 4 0 0 0 8 0V3", "M9 12v4a4 4 0 0 0 8 0v-3", "M15 10a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"),
        "suitcase" to listOf("M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2z", "M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2", "M8 7v13M16 7v13"),
        "toolbox" to listOf("M5 8h14a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2z", "M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2", "M3 13h18", "M10 13v2h4v-2"),
        "tooth" to listOf("M6 3C4 3 3 5 3 8c0 4 2 6 2 9 0 3 1 4 2 4 2 0 2-3 2-5 0-2 1-2 3-2s3 0 3 2c0 2 0 5 2 5 1 0 2-1 2-4 0-3 2-5 2-9 0-3-1-5-3-5-2 0-3 1-5 1s-3-1-5-1z"),
        "trending-up" to listOf("M3 17l6-6 4 4 8-9", "M15 6h6v6"),
        "tv" to listOf("M5 5h14a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2z", "M8 21h8", "M10 9l4 2.5-4 2.5z"),
        "umbrella" to listOf("M12 3a9 9 0 0 1 9 9H3a9 9 0 0 1 9-9z", "M12 12v7a2 2 0 0 0 4 0"),
        "users" to listOf("M5.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0", "M14.5 9a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0", "M3 20c0-3 3-5 6-5s6 2 6 5", "M16 14c2.5.3 4.5 2 4.5 4.5"),
        "utensils" to listOf("M6 3v7a2 2 0 0 0 4 0V3", "M8 12v9", "M17 3v18", "M17 3c2 2 2 5 0 7"),
        "wallet" to listOf("M4 7a2 2 0 0 1 2-2h11v4", "M6 7h12a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2z", "M15 13h2"),
        "wifi" to listOf("M3 9a15 15 0 0 1 18 0", "M6 12.5a10 10 0 0 1 12 0", "M9 16a5 5 0 0 1 6 0", "M11 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"),
        "wrench" to listOf("M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9l-3.8 3.8z"),
    )

    fun pathsFor(key: String?): List<String> =
        paths[key] ?: paths[fallback] ?: emptyList()

    fun has(key: String): Boolean = paths.containsKey(key)
}

private fun financesIconVector(key: String?): ImageVector {
    val builder = ImageVector.Builder(
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    )
    for (path in FinancesIcons.pathsFor(key)) {
        builder.addPath(
            pathData = addPathNodes(path),
            fill = null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 1.75f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
    }
    return builder.build()
}

/** One catalogue icon tinted with the active colour slot or text colour. */
@Composable
internal fun FinancesIcon(
    icon: String?,
    tint: Color,
    size: Dp = 18.dp,
    modifier: Modifier = Modifier,
) {
    val vector = remember(icon) { financesIconVector(icon) }
    Icon(
        imageVector = vector,
        contentDescription = null,
        tint = tint,
        modifier = modifier.size(size),
    )
}

/**
 * Colour tokens for the 14 catalogue colour slots, light/dark aware. Mirrors
 * apps/admin/src/app/globals.css (--module-* and .fin-slot-*): one distinct
 * value per slot in each theme, readable on the app's surfaces.
 */
internal val financesSlotLightColors: Map<String, Color> = mapOf(
    "teal" to Color(0xFF09795F),
    "cyan" to Color(0xFF0E7490),
    "amber" to Color(0xFFB45309),
    "orange" to Color(0xFFC2410C),
    "rose" to Color(0xFFBE123C),
    "emerald" to Color(0xFF047857),
    "violet" to Color(0xFF7624F4),
    "fuchsia" to Color(0xFFA21CAF),
    "blue" to Color(0xFF1D4ED8),
    "sky" to Color(0xFF035ADE),
    "slate" to Color(0xFF5B6472),
    "red" to Color(0xFFB91C1C),
    "indigo" to Color(0xFF4F46E5),
    "lime" to Color(0xFF4D7C0F),
)

internal val financesSlotDarkColors: Map<String, Color> = mapOf(
    "teal" to Color(0xFF1CC29F),
    "cyan" to Color(0xFF22D3EE),
    "amber" to Color(0xFFFBBF24),
    "orange" to Color(0xFFFB923C),
    "rose" to Color(0xFFFB7185),
    "emerald" to Color(0xFF34D399),
    "violet" to Color(0xFF9D6CFF),
    "fuchsia" to Color(0xFFE879F9),
    "blue" to Color(0xFF60A5FA),
    "sky" to Color(0xFF5B9BFF),
    "slate" to Color(0xFF8A8F98),
    "red" to Color(0xFFF87171),
    "indigo" to Color(0xFF818CF8),
    "lime" to Color(0xFFA3E635),
)

/** Colour token for a catalogue colour slot, light/dark aware. */
@Composable
internal fun financesSlotColor(slot: String?): Color {
    val dark = LocalIsDark.current
    val palette = if (dark) financesSlotDarkColors else financesSlotLightColors
    return palette[slot] ?: palette.getValue("slate")
}

/** A rounded colour tile with the catalogue icon, shared across screens. */
@Composable
internal fun FinancesCategoryIcon(
    icon: String?,
    slot: String?,
    size: Dp = 28.dp,
    iconSize: Dp = 16.dp,
    modifier: Modifier = Modifier,
) {
    val color = financesSlotColor(slot)
    Box(
        modifier = modifier
            .size(size)
            .background(color.copy(alpha = 0.14f), RoundedCornerShape(8.dp))
            .border(1.dp, color.copy(alpha = 0.38f), RoundedCornerShape(8.dp)),
        contentAlignment = androidx.compose.ui.Alignment.Center,
    ) {
        FinancesIcon(icon = icon, tint = color, size = iconSize)
    }
}

/** Small own vectors for classification attributes (not part of the closed icon catalogue). */
internal enum class FinancesAttributeKind {
    Category,
    Nature,
    Recurring,
    CostType,
    Beneficiary,
    Reimbursable,
    Envelope,
    Warning,
}

internal val financesAttributePaths: Map<FinancesAttributeKind, List<String>> = mapOf(
    FinancesAttributeKind.Category to listOf(
        "M4 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
        "M14 13h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1z",
        "M17 3l4 7h-8z",
    ),
    FinancesAttributeKind.Nature to listOf(
        "M4 5v6l9 9 8-8-9-9H5a1 1 0 0 0 -1 1z",
        "M8.5 9.5a1 1 0 1 0 0-2a1 1 0 0 0 0 2z",
    ),
    FinancesAttributeKind.Recurring to listOf(
        "M4 9a4 4 0 0 1 4-4h9",
        "M14 2l3 3-3 3",
        "M20 15a4 4 0 0 1 -4 4H7",
        "M10 22l-3-3 3-3",
    ),
    FinancesAttributeKind.CostType to listOf(
        "M12 3v18",
        "M8 21h8",
        "M5 7h14",
        "M5 7l-3 6h6z",
        "M19 7l-3 6h6z",
    ),
    FinancesAttributeKind.Beneficiary to listOf(
        "M5.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0",
        "M14.5 9a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0",
        "M3 20c0-3 3-5 6-5s6 2 6 5",
        "M16 14c2.5.3 4.5 2 4.5 4.5",
    ),
    FinancesAttributeKind.Reimbursable to listOf(
        "M6 3h12v18l-3-2-3 2-3-2-3 2z",
        "M9 10l2 2 4-4",
    ),
    FinancesAttributeKind.Envelope to listOf("M3 6h18v12H3z", "M3 7l9 6 9-6"),
    FinancesAttributeKind.Warning to listOf("M12 3l9 17H3z", "M12 10v4", "M12 17.2h0.01"),
)

private fun financesVectorFromPaths(paths: List<String>): ImageVector {
    val builder = ImageVector.Builder(
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    )
    for (path in paths) {
        builder.addPath(
            pathData = addPathNodes(path),
            fill = null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 1.75f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
    }
    return builder.build()
}

/** One attribute icon (nature, recurrence, cost, beneficiary, reimbursable, envelope). */
@Composable
internal fun FinancesAttributeIcon(
    kind: FinancesAttributeKind,
    tint: Color,
    size: Dp = 14.dp,
    modifier: Modifier = Modifier,
) {
    val vector = remember(kind) {
        financesVectorFromPaths(financesAttributePaths[kind] ?: FinancesAttributePaths_EMPTY)
    }
    Icon(
        imageVector = vector,
        contentDescription = null,
        tint = tint,
        modifier = modifier.size(size),
    )
}

private val FinancesAttributePaths_EMPTY: List<String> = emptyList()
