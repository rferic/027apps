package com.rferic.zero27apps.ui.components

/**
 * Two initials for a person's avatar: the first letter of the first two words.
 * One word keeps a single letter; an empty name falls back to "?".
 */
fun avatarInitials(name: String): String {
    val initials = name.trim()
        .split(Regex("\\s+"))
        .filter { it.isNotBlank() }
        .take(2)
        .map { it.first().uppercaseChar() }
        .joinToString("")
    return initials.ifEmpty { "?" }
}
