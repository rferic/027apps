package com.rferic.zero27apps.ui.papers

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
 * Papers category/group chips on Android: the same closed icon set and the
 * same `--module-*` colour slots as the panel and PWA (`category-style.tsx` and
 * `globals.css`). The label always stays readable on the app palette; the
 * icon, border and subtle wash carry the category colour, never colour alone.
 */
private const val FALLBACK_ICON = "file"
private const val FALLBACK_GROUP_ICON = "folder"
private const val FALLBACK_TONE = "slate"

private val PAPER_ICON_PATHS: Map<String, List<String>> = mapOf(
    "user" to listOf(
        "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2",
        "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
    ),
    "id-card" to listOf(
        "M3 5h18v14H3z",
        "M15 9h3",
        "M15 13h3",
        "M7 15a2 2 0 0 1 4 0",
        "M9 9a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
    ),
    "passport" to listOf(
        "M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z",
        "M12 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
        "M8 15h8",
        "M5 20h14",
    ),
    "car" to listOf(
        "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2",
        "M9 17h6",
        "M7 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
        "M17 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
    ),
    "heart-pulse" to listOf(
        "M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z",
        "M3.2 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.3",
    ),
    "syringe" to listOf(
        "m18 2 4 4",
        "m17 7 3-3",
        "M19 9 8.7 19.3a2.4 2.4 0 0 1-3.4 0l-.6-.6a2.4 2.4 0 0 1 0-3.4L15 5",
        "m9 11 4 4",
        "m5 19-3 3",
        "m14 4 6 6",
    ),
    "clipboard-check" to listOf(
        "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2",
        "M9 2h6v4H9z",
        "m9 14 2 2 4-4",
    ),
    "shield" to listOf(
        "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
        "m9 12 2 2 4-4",
    ),
    "file-badge" to listOf(
        "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
        "M14 2v6h6",
        "m9 15 2 2 4-4",
    ),
    "file-pen" to listOf(
        "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
        "M14 2v6h6",
        "m10 17 5-5 2 2-5 5h-2v-2z",
    ),
    "umbrella" to listOf(
        "M22 12a10 10 0 0 0-20 0z",
        "M12 12v7a2 2 0 0 0 4 0",
    ),
    "home" to listOf(
        "M3 10.5 12 3l9 7.5",
        "M5 9.5V21h14V9.5",
        "M9 21v-6h6v6",
    ),
    "key" to listOf(
        "M11 12a5.5 5.5 0 1 0-7.8 7.8A5.5 5.5 0 0 0 11 12z",
        "m11 12 9-9",
        "m17 6 3 3",
        "m14 9 3 3",
    ),
    "scroll" to listOf(
        "M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
        "M8 7h8",
        "M8 11h8",
        "M8 15h5",
    ),
    "zap" to listOf("M13 2 3 14h8l-1 8 10-12h-8z"),
    "plane" to listOf(
        "M22 2 11 13",
        "M22 2l-7 20-4-9-9-4z",
    ),
    "stamp" to listOf(
        "M5 22h14",
        "M19.3 13.7A2.5 2.5 0 0 0 17 13H7a3 3 0 0 0-3 3v2h16v-2a3 3 0 0 0-.7-2.3z",
        "M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-6 0c0 2 1 2 1 3.5V13",
    ),
    "stethoscope" to listOf(
        "M6 3v6a4 4 0 0 0 8 0V3",
        "M10 17v1a4 4 0 0 0 8 0v-4",
        "M20 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
    ),
    "file" to listOf(
        "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
        "M14 2v6h6",
        "M8 13h8",
        "M8 17h6",
    ),
    "folder" to listOf(
        "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    ),
)

/** Attachment-only glyphs (not part of the category catalogue icon set). */
private val PAPER_ATTACHMENT_ICON_PATHS: Map<String, List<String>> = mapOf(
    "paperclip" to listOf(
        "m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48",
    ),
    "image" to listOf(
        "M3 5h18v14H3z",
        "M8 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
        "m21 15-5-5L5 21",
    ),
    "camera" to listOf(
        "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z",
        "M12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    ),
    "trash" to listOf(
        "M3 6h18",
        "M8 6V4h8v2",
        "M19 6l-1 14H6L5 6",
        "M10 11v6",
        "M14 11v6",
    ),
    "send" to listOf(
        "m22 2-7 20-4-9-9-4Z",
        "M22 2 11 13",
    ),
    "open-file" to listOf(
        "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
        "M15 3h6v6",
        "M10 14 21 3",
    ),
    "fullscreen" to listOf(
        "M8 3H5a2 2 0 0 0-2 2v3",
        "M21 8V5a2 2 0 0 0-2-2h-3",
        "M3 16v3a2 2 0 0 0 2 2h3",
        "M16 21h3a2 2 0 0 0 2-2v-3",
    ),
    "copy" to listOf(
        "M9 9h11v11H9z",
        "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
    ),
    "link" to listOf(
        "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71",
        "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
    ),
    "wallet" to listOf(
        "M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1",
        "M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4",
    ),
)

private val paperIconCache = mutableMapOf<String, ImageVector>()

internal fun paperCategoryIconNames(): Set<String> = PAPER_ICON_PATHS.keys

internal fun paperCategoryIcon(name: String?, group: Boolean = false): ImageVector {
    val fallback = if (group) FALLBACK_GROUP_ICON else FALLBACK_ICON
    val resolved = name?.takeIf { it in PAPER_ICON_PATHS } ?: fallback
    return paperIconCache.getOrPut(resolved) {
        buildPaperGlyph("paper-$resolved", PAPER_ICON_PATHS.getValue(resolved))
    }
}

/** Glyph for attachment cards and badges ("paperclip", "image" or "file"). */
internal fun paperAttachmentIcon(name: String): ImageVector {
    val paths = PAPER_ATTACHMENT_ICON_PATHS[name] ?: PAPER_ICON_PATHS.getValue(FALLBACK_ICON)
    val resolved = if (name in PAPER_ATTACHMENT_ICON_PATHS) name else FALLBACK_ICON
    return paperIconCache.getOrPut("attachment-$resolved") {
        buildPaperGlyph("attachment-$resolved", paths)
    }
}

private fun buildPaperGlyph(name: String, paths: List<String>): ImageVector {
    val builder = ImageVector.Builder(
        name = name,
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    )
    paths.forEach { path ->
        builder.addPath(
            pathData = addPathNodes(path),
            fill = null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 1.8f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
    }
    return builder.build()
}

internal fun paperCategoryTone(color: String?, dark: Boolean): Color =
    moduleSlotTone(color?.takeIf { it.isNotBlank() } ?: FALLBACK_TONE, dark)

@Composable
internal fun PaperCategoryGlyph(
    icon: String?,
    tint: Color,
    modifier: Modifier = Modifier,
    group: Boolean = false,
) {
    Icon(
        imageVector = paperCategoryIcon(icon, group),
        contentDescription = null,
        tint = tint,
        modifier = modifier,
    )
}

@Composable
internal fun PaperCategoryChip(
    label: String,
    color: String?,
    icon: String?,
    modifier: Modifier = Modifier,
    group: Boolean = false,
) {
    val dark = LocalIsDark.current
    val palette = LocalPalette.current
    val tone = paperCategoryTone(color, dark)
    val shape = RoundedCornerShape(999.dp)
    val wash = if (group) 0.07f else 0.10f
    val border = if (group) 0.25f else 0.38f
    Row(
        modifier = modifier
            .background(tone.copy(alpha = wash), shape)
            .border(1.dp, tone.copy(alpha = border), shape)
            .padding(
                horizontal = if (group) 7.dp else 8.dp,
                vertical = if (group) 2.dp else 3.dp,
            ),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        PaperCategoryGlyph(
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
