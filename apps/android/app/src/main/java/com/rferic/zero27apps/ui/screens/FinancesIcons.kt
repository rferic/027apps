package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.shape.RoundedCornerShape
import com.rferic.zero27apps.ui.icons.AppIcon
import com.rferic.zero27apps.ui.icons.AppIcons
import com.rferic.zero27apps.ui.theme.LocalIsDark

/**
 * Finances catalogue icons resolve through the shared palette
 * (`com.rferic.zero27apps.ui.icons.AppIcons`, mirrored from
 * packages/core/src/icons/registry.json). This object is a thin alias to that
 * registry so existing call sites keep a stable entry point.
 */
internal object FinancesIcons {
    const val fallback: String = AppIcons.fallback

    fun has(key: String): Boolean = AppIcons.has(key)

    fun pathFor(key: String?): String = AppIcons.pathFor(key)
}

/** One catalogue icon tinted with the active colour slot or text colour. */
@Composable
internal fun FinancesIcon(
    icon: String?,
    tint: Color,
    size: Dp = 18.dp,
    modifier: Modifier = Modifier,
) {
    AppIcon(
        name = icon,
        tint = tint,
        size = size,
        modifier = modifier,
        fallback = FinancesIcons.fallback,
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

/** Classification attributes, drawn from the shared palette instead of a local map. */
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

private fun financesAttributeIconName(kind: FinancesAttributeKind): String = when (kind) {
    FinancesAttributeKind.Category -> "shapes"
    FinancesAttributeKind.Nature -> "tag"
    FinancesAttributeKind.Recurring -> "repeat"
    FinancesAttributeKind.CostType -> "scale"
    FinancesAttributeKind.Beneficiary -> "users"
    FinancesAttributeKind.Reimbursable -> "receipt-check"
    FinancesAttributeKind.Envelope -> "envelope"
    FinancesAttributeKind.Warning -> "alert-triangle"
}

/** One attribute icon (nature, recurrence, cost, beneficiary, reimbursable, envelope). */
@Composable
internal fun FinancesAttributeIcon(
    kind: FinancesAttributeKind,
    tint: Color,
    size: Dp = 14.dp,
    modifier: Modifier = Modifier,
) {
    AppIcon(
        name = financesAttributeIconName(kind),
        tint = tint,
        size = size,
        modifier = modifier,
    )
}
