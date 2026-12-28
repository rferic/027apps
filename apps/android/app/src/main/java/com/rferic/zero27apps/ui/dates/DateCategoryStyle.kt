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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.icons.AppIcons
import com.rferic.zero27apps.ui.icons.appIconVector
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

internal fun dateCategoryIconNames(): Set<String> = AppIcons.names

internal fun dateCategoryIcon(name: String?, group: Boolean = false): ImageVector =
    appIconVector(name, if (group) FALLBACK_GROUP_ICON else FALLBACK_ICON)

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
