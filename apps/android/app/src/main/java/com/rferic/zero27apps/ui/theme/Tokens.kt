package com.rferic.zero27apps.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb

/**
 * Identity D palette, mirrored from `apps/admin/tokens.json`. This is the only
 * Kotlin file with hex values: every screen consumes [Zero27AppsTheme] colours.
 * The translucent tokens are pre-blended over the surface they sit on, because
 * the Compose colours used by the app are opaque.
 */
/**
 * Chart series colours. A chart needs a few distinguishable hues that are not
 * part of the UI palette; keeping them here is what makes [Tokens] the only
 * file with hex values, as the rule says.
 */
val ChartSeries: List<Color> = listOf(
    Color(0xFF3B82F6),
    Color(0xFF8B5CF6),
    Color(0xFFF59E0B),
    Color(0xFFEC4899),
)

data class Palette(
    val background: Color,
    val surface: Color,
    val muted: Color,
    val mutedForeground: Color,
    val foreground: Color,
    val primary: Color,
    val primaryForeground: Color,
    val accent: Color,
    val accentForeground: Color,
    val brand: Color,
    val border: Color,
    val destructive: Color,
    val destructiveForeground: Color,
    val success: Color,
    val successSubtle: Color,
    val warning: Color,
    val android: Color,
    val androidForeground: Color,
) {
    /** The same tokens as ARGB ints, for the parity test against the JSON. */
    fun argb(): Map<String, Int> = mapOf(
        "background" to background.toArgb(),
        "surface" to surface.toArgb(),
        "muted" to muted.toArgb(),
        "muted-foreground" to mutedForeground.toArgb(),
        "foreground" to foreground.toArgb(),
        "primary" to primary.toArgb(),
        "primary-foreground" to primaryForeground.toArgb(),
        "accent" to accent.toArgb(),
        "accent-foreground" to accentForeground.toArgb(),
        "brand" to brand.toArgb(),
        "border" to border.toArgb(),
        "destructive" to destructive.toArgb(),
        "destructive-foreground" to destructiveForeground.toArgb(),
        "success" to success.toArgb(),
        "success-subtle" to successSubtle.toArgb(),
        "warning" to warning.toArgb(),
        "android" to android.toArgb(),
        "android-foreground" to androidForeground.toArgb(),
    )
}

object Tokens {
    val light = Palette(
        background = Color(0xFFF6F7F8),
        surface = Color(0xFFFFFFFF),
        muted = Color(0xFFECEEF0),
        mutedForeground = Color(0xFF5B6472),
        foreground = Color(0xFF17191C),
        primary = Color(0xFF17191C),
        primaryForeground = Color(0xFFFFFFFF),
        accent = Color(0xFF09795F),
        accentForeground = Color(0xFFFFFFFF),
        brand = Color(0xFF0F9B7D),
        border = Color(0xFFE3E5E8),
        destructive = Color(0xFFBE123C),
        destructiveForeground = Color(0xFFFFFFFF),
        success = Color(0xFF15803D),
        successSubtle = Color(0xFFE4F8EC),
        warning = Color(0xFFB93815),
        android = Color(0xFF3DDC84),
        androidForeground = Color(0xFF073042),
    )

    val dark = Palette(
        background = Color(0xFF08090A),
        surface = Color(0xFF0E0F11),
        muted = Color(0xFF1A1B1E),
        mutedForeground = Color(0xFF8A8F98),
        foreground = Color(0xFFF7F8F8),
        primary = Color(0xFFF7F8F8),
        primaryForeground = Color(0xFF08090A),
        accent = Color(0xFF1CC29F),
        accentForeground = Color(0xFF05231C),
        brand = Color(0xFF1CC29F),
        border = Color(0xFF1E1F20),
        destructive = Color(0xFFFB7185),
        destructiveForeground = Color(0xFF2A0A10),
        success = Color(0xFF4ADE80),
        successSubtle = Color(0xFF102318),
        warning = Color(0xFFFF8A5C),
        android = Color(0xFF3DDC84),
        androidForeground = Color(0xFF073042),
    )
}

/**
 * Official AI provider brand art tokens, mirrored from the panel's
 * `globals.css` (`--brand-*`). Brand art never changes with the interface
 * theme, so these sit beside the palette, not inside it.
 */
object AiBrandColors {
    val claude = Color(0xFFD97757)
    val openai = Color(0xFF0B0C0D)
    val openrouter = Color(0xFF6467F2)
    val opencode = Color(0xFF131010)
    val opencodeTone = Color(0xFF5A5858)
    val opencodeFrame = Color(0xFFFFFFFF)
    val geminiBlue = Color(0xFF4285F4)
    val geminiViolet = Color(0xFF9B72CB)
    val geminiRose = Color(0xFFD96570)
    val geminiAmber = Color(0xFFF2A649)
    val markTile = Color(0xFFFFFFFF)
}
