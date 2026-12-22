package com.rferic.zero27apps.ui.theme

import androidx.compose.ui.graphics.Color

/**
 * Module branding slots, mirrored from the `--module-*` tokens in
 * `apps/admin/src/app/globals.css`. A module manifest names one of these
 * colours; the app owns the light and dark hex values so a package never ships
 * arbitrary colours. Dates and Papers categories use the same slots for their chips.
 */
fun moduleSlotTone(name: String?, dark: Boolean): Color {
    val (light, darkTone) = when (name?.lowercase()) {
        "teal" -> 0xFF09795F to 0xFF1CC29F
        "emerald" -> 0xFF047857 to 0xFF34D399
        "indigo" -> 0xFF4F46E5 to 0xFF818CF8
        "violet" -> 0xFF7624F4 to 0xFF9D6CFF
        "amber" -> 0xFFB45309 to 0xFFFBBF24
        "rose" -> 0xFFBE123C to 0xFFFB7185
        "sky" -> 0xFF035ADE to 0xFF5B9BFF
        "slate" -> 0xFF5B6472 to 0xFF8A8F98
        "graphite" -> 0xFF334155 to 0xFF94A3B8
        "fuchsia" -> 0xFFA21CAF to 0xFFE879F9
        "cyan" -> 0xFF0E7490 to 0xFF22D3EE
        else -> 0xFF5B6472 to 0xFF8A8F98
    }
    return Color(if (dark) darkTone else light)
}
