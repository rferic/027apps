package com.rferic.zero27apps.ui.papers

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

/** Localized, readable date for a Papers ISO `YYYY-MM-DD` value; invalid text stays as is. */
internal fun paperDateFormat(iso: String, locale: String): String {
    val value = iso.trim()
    if (value.isEmpty()) return ""
    val day = runCatching { LocalDate.parse(value) }.getOrNull() ?: return iso
    return runCatching {
        DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
            .withLocale(Locale.forLanguageTag(locale))
            .format(day)
    }.getOrDefault(iso)
}

/** The Material date picker works in UTC midnights; Papers stores a plain ISO day. */
internal fun paperDateToPickerMillis(iso: String): Long? =
    runCatching {
        LocalDate.parse(iso.trim())
            .atStartOfDay(ZoneOffset.UTC)
            .toInstant()
            .toEpochMilli()
    }.getOrNull()

internal fun paperDateFromPickerMillis(millis: Long?): String =
    millis?.let { Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString() }.orEmpty()

/** Localized date for an attachment creation timestamp; empty when unreadable. */
internal fun paperAttachmentDate(createdAt: Long, locale: String): String =
    runCatching {
        val day = Instant.ofEpochMilli(createdAt).atZone(ZoneId.systemDefault()).toLocalDate()
        DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
            .withLocale(Locale.forLanguageTag(locale))
            .format(day)
    }.getOrDefault("")
