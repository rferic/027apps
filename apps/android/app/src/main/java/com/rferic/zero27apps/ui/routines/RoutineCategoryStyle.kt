package com.rferic.zero27apps.ui.routines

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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.RoutineCategoryDto
import com.rferic.zero27apps.ui.i18n.routineStrings
import com.rferic.zero27apps.ui.icons.appIconVector
import com.rferic.zero27apps.ui.theme.LocalIsDark
import com.rferic.zero27apps.ui.theme.LocalPalette
import com.rferic.zero27apps.ui.theme.moduleSlotTone

/**
 * Routines category presentation: the same eight closed categories, colour
 * slots and shared-palette icons as `packages/routines/src/catalogue.ts`. The
 * label comes from the server catalogue when it has been synced and falls back
 * to the app strings, so it reads the same offline.
 */
val ROUTINE_CATEGORY_KEYS: List<String> = listOf(
    "medication", "baby", "hygiene", "home", "food", "exercise", "pets", "other",
)

fun routineCategoryColor(key: String): String = when (key) {
    "medication" -> "sky"
    "baby" -> "rose"
    "hygiene" -> "cyan"
    "home" -> "indigo"
    "food" -> "emerald"
    "exercise" -> "amber"
    "pets" -> "teal"
    else -> "slate"
}

fun routineCategoryIcon(key: String): String = when (key) {
    "medication" -> "pill"
    "baby" -> "baby"
    "hygiene" -> "droplet"
    "home" -> "home"
    "food" -> "utensils"
    "exercise" -> "dumbbell"
    "pets" -> "paw"
    else -> "tag"
}

fun routineCategoryLabel(
    key: String,
    locale: String,
    catalogue: List<RoutineCategoryDto> = emptyList(),
): String {
    val fromServer = catalogue.firstOrNull { it.key == key }?.label
    if (!fromServer.isNullOrBlank()) return fromServer
    val strings = routineStrings(locale)
    val suffix = when (key) {
        "medication" -> "Medication"
        "baby" -> "Baby"
        "hygiene" -> "Hygiene"
        "home" -> "Home"
        "food" -> "Food"
        "exercise" -> "Exercise"
        "pets" -> "Pets"
        else -> "Other"
    }
    return strings["routinesCategory$suffix"] ?: key
}

fun routineCategoryTone(key: String, dark: Boolean): Color =
    moduleSlotTone(routineCategoryColor(key), dark)

@Composable
fun RoutineCategoryGlyph(
    category: String,
    tint: Color,
    modifier: Modifier = Modifier,
) {
    Icon(
        imageVector = appIconVector(routineCategoryIcon(category), "tag"),
        contentDescription = null,
        tint = tint,
        modifier = modifier,
    )
}

@Composable
fun RoutineCategoryChip(
    category: String,
    label: String,
    modifier: Modifier = Modifier,
    selected: Boolean = false,
    onClick: (() -> Unit)? = null,
) {
    val dark = LocalIsDark.current
    val palette = LocalPalette.current
    val tone = routineCategoryTone(category, dark)
    val shape = RoundedCornerShape(999.dp)
    Row(
        modifier = modifier
            .background(tone.copy(alpha = if (selected) 0.18f else 0.10f), shape)
            .border(if (selected) 2.dp else 1.dp, tone.copy(alpha = if (selected) 1f else 0.38f), shape)
            .then(
                if (onClick != null) {
                    Modifier
                        .clickable(role = Role.Button, onClick = onClick)
                        .testTag("routine-category-$category")
                } else {
                    Modifier
                },
            )
            .padding(horizontal = 8.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        RoutineCategoryGlyph(category = category, tint = tone, modifier = Modifier.size(14.dp))
        Text(
            text = label,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (selected) palette.foreground else palette.mutedForeground,
        )
    }
}
