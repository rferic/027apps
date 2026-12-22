package com.rferic.zero27apps.ui.dates

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.theme.LocalIsDark
import com.rferic.zero27apps.ui.theme.LocalPalette
import com.rferic.zero27apps.ui.theme.moduleSlotTone

/**
 * Dates category/group chips on Android: the same closed icon set and the
 * same `--module-*` colour slots as the panel and PWA (`category-style.tsx`
 * and `globals.css`). The label always stays readable on the app palette; the
 * icon, border and subtle wash carry the category colour, never colour alone.
 */
private const val FALLBACK_ICON = "tag"
private const val FALLBACK_GROUP_ICON = "folder"
private const val FALLBACK_TONE = "slate"

private val DATE_ICON_PATHS: Map<String, List<String>> = mapOf(
    "cake" to listOf(
        "M4 21h16",
        "M5 21v-8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8",
        "M4 16c1.3 0 1.3 1 2.5 1S8 16 9.3 16s1.3 1 2.7 1 1.3-1 2.7-1 1.3 1 2.7 1 1.3-1 2.6-1",
        "M8 11V8",
        "M12 11V8",
        "M16 11V8",
    ),
    "heart" to listOf(
        "M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z",
    ),
    "smile" to listOf(
        "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z",
        "M8 14s1.5 2 4 2 4-2 4-2",
        "M9 9h.01",
        "M15 9h.01",
    ),
    "gem" to listOf(
        "M6 3h12l4 6-10 12L2 9z",
        "M2 9h20",
        "M10 3 8 9l4 12 4-12-2-6",
    ),
    "graduation-cap" to listOf(
        "M22 10 12 5 2 10l10 5 10-5z",
        "M22 10v6",
        "M6 12v5c3 3 9 3 12 0v-5",
    ),
    "palette" to listOf(
        "M12 22a10 10 0 1 1 10-10c0 3-2 4-4 4h-2a2 2 0 0 0-2 2c0 1 .5 1.5 .5 2.5S13 22 12 22z",
        "M7.5 10.5h.01",
        "M12 7.5h.01",
        "M16.5 10.5h.01",
    ),
    "stethoscope" to listOf(
        "M6 3v6a4 4 0 0 0 8 0V3",
        "M10 17v1a4 4 0 0 0 8 0v-4",
        "M20 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
    ),
    "syringe" to listOf(
        "m18 2 4 4",
        "m17 7 3-3",
        "M19 9 8.7 19.3a2.4 2.4 0 0 1-3.4 0l-.6-.6a2.4 2.4 0 0 1 0-3.4L15 5",
        "m9 11 4 4",
        "m5 19-3 3",
        "m14 4 6 6",
    ),
    "sparkles" to listOf(
        "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z",
        "M19 3v4",
        "M17 5h4",
        "M5 19l2-2",
    ),
    "plane" to listOf(
        "M22 2 11 13",
        "M22 2l-7 20-4-9-9-4z",
    ),
    "dumbbell" to listOf(
        "M6.5 6.5l11 11",
        "M21 21l-1-1",
        "M3 3l1 1",
        "M18 22l4-4",
        "M2 6l4-4",
        "M3 10l7-7",
        "M14 21l7-7",
    ),
    "file-text" to listOf(
        "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
        "M14 2v6h6",
        "M8 13h8",
        "M8 17h8",
        "M8 9h2",
    ),
    "receipt" to listOf(
        "M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z",
        "M8 7h8",
        "M8 11h8",
        "M8 15h5",
    ),
    "car" to listOf(
        "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2",
        "M9 17h6",
        "M7 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
        "M17 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
    ),
    "home" to listOf(
        "M3 10.5 12 3l9 7.5",
        "M5 9.5V21h14V9.5",
        "M9 21v-6h6v6",
    ),
    "bell" to listOf(
        "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9",
        "M10.3 21a1.94 1.94 0 0 0 3.4 0",
    ),
    "briefcase" to listOf(
        "M3 7h18v13H3z",
        "M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
        "M3 12h18",
    ),
    "tag" to listOf(
        "M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z",
        "M7.5 7.5h.01",
    ),
    "users" to listOf(
        "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
        "M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
        "M22 21v-2a4 4 0 0 0-3-3.87",
        "M16 3.13a4 4 0 0 1 0 7.75",
    ),
    "heart-pulse" to listOf(
        "M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z",
        "M3.2 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.3",
    ),
    "folder" to listOf(
        "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    ),
    "link" to listOf(
        "M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1",
        "M14 11a5 5 0 0 0-7.1 0l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1",
    ),
)

private val dateIconCache = mutableMapOf<String, ImageVector>()

internal fun dateCategoryIconNames(): Set<String> = DATE_ICON_PATHS.keys

internal fun dateCategoryIcon(name: String?, group: Boolean = false): ImageVector {
    val fallback = if (group) FALLBACK_GROUP_ICON else FALLBACK_ICON
    val resolved = name?.takeIf { it in DATE_ICON_PATHS } ?: fallback
    return dateIconCache.getOrPut(resolved) {
        val builder = ImageVector.Builder(
            name = "date-$resolved",
            defaultWidth = 24.dp,
            defaultHeight = 24.dp,
            viewportWidth = 24f,
            viewportHeight = 24f,
        )
        DATE_ICON_PATHS.getValue(resolved).forEach { path ->
            builder.addPath(
                pathData = addPathNodes(path),
                fill = null,
                stroke = SolidColor(Color.Black),
                strokeLineWidth = 1.8f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            )
        }
        builder.build()
    }
}

internal fun dateCategoryTone(color: String?, dark: Boolean): Color =
    moduleSlotTone(color?.takeIf { it.isNotBlank() } ?: FALLBACK_TONE, dark)

@Composable
internal fun DateCategoryGlyph(
    icon: String?,
    tint: Color,
    modifier: Modifier = Modifier,
    group: Boolean = false,
) {
    Icon(
        imageVector = dateCategoryIcon(icon, group),
        contentDescription = null,
        tint = tint,
        modifier = modifier,
    )
}

@Composable
internal fun DateCategoryChip(
    label: String,
    color: String?,
    icon: String?,
    modifier: Modifier = Modifier,
    group: Boolean = false,
    selected: Boolean = false,
    onClick: (() -> Unit)? = null,
) {
    val dark = LocalIsDark.current
    val palette = LocalPalette.current
    val tone = dateCategoryTone(color, dark)
    val shape = RoundedCornerShape(999.dp)
    val wash = if (selected) 0.18f else if (group) 0.07f else 0.10f
    val border = if (selected) 1f else if (group) 0.25f else 0.38f
    val borderWidth = if (selected) 2.dp else 1.dp
    Row(
        modifier = modifier
            .background(tone.copy(alpha = wash), shape)
            .border(borderWidth, tone.copy(alpha = border), shape)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(
                horizontal = if (group) 7.dp else 8.dp,
                vertical = if (group) 2.dp else 3.dp,
            ),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        DateCategoryGlyph(
            icon = icon,
            tint = tone,
            group = group,
            modifier = Modifier.size(if (group) 12.dp else 14.dp),
        )
        Text(
            text = label,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            fontSize = if (group) 10.5.sp else 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (group) palette.mutedForeground else palette.foreground,
        )
    }
}
