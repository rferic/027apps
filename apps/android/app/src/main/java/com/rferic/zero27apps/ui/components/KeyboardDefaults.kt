package com.rferic.zero27apps.ui.components

import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardCapitalization

/**
 * Shared keyboard options for free-text fields so every screen starts a
 * sentence or a name with a capital letter. Emails, passwords, codes, search,
 * URLs and numeric/date fields keep their own options and never use these.
 */
internal val SentencesKeyboardOptions =
    KeyboardOptions(capitalization = KeyboardCapitalization.Sentences)

internal val WordsKeyboardOptions =
    KeyboardOptions(capitalization = KeyboardCapitalization.Words)
