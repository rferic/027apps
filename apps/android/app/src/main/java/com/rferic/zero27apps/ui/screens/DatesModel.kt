package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.DateCatalogueResponse
import com.rferic.zero27apps.data.DateCategoryDto
import com.rferic.zero27apps.data.DateCategoryViewDto
import com.rferic.zero27apps.data.DateEventDto
import com.rferic.zero27apps.data.DateGroupDto
import com.rferic.zero27apps.data.DateReminderDto
import com.rferic.zero27apps.data.DateSourceDto
import com.rferic.zero27apps.ui.i18n.Strings
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.Year
import java.time.YearMonth
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

/**
 * Pure rules of the Dates module in the app: the three time shapes and their
 * validation (the same rules as the REST API and the panel), reminder limits,
 * the JSON bodies the app sends, the month calendar projected in the event's
 * own timezone, and the small labels every screen shares. Kept free of Compose
 * so every rule is unit-tested without a device.
 */

internal const val DATES_MAX_REMINDERS = 5
internal const val DATES_TITLE_MAX = 120
internal const val DATES_NOTES_MAX = 2000
internal const val DATES_REMINDER_MIN = 1
internal const val DATES_REMINDER_MAX = 365

internal enum class DateTimeShape { ALL_DAY, TIMED, RANGE }

internal enum class DateDraftError {
    TITLE_REQUIRED,
    TITLE_TOO_LONG,
    NOTES_TOO_LONG,
    START_INVALID,
    END_INVALID,
    END_BEFORE_START,
    KIND_REQUIRES_ALL_DAY,
    REMINDER_TOO_MANY,
    REMINDER_VALUE,
    REMINDER_UNIT,
    REMINDER_DUPLICATE,
}

/** One reminder row in the editor; a blank value is skipped on save. */
internal data class DateReminderInput(
    val value: String = "",
    val unit: String = "days",
)

/** A participant selected by id or typed as a free-text name. */
internal data class DateParticipantInput(
    val userId: String? = null,
    val displayName: String = "",
)

internal data class DateEventDraft(
    val kind: String = "reminder",
    val title: String = "",
    val shape: DateTimeShape = DateTimeShape.ALL_DAY,
    val startsOn: String = "",
    val endsOn: String = "",
    val startsDate: String = "",
    val startsTime: String = "",
    val endsDate: String = "",
    val endsTime: String = "",
    val notes: String = "",
    val reminders: List<DateReminderInput> = emptyList(),
    val participants: List<DateParticipantInput> = emptyList(),
)

private val CALENDAR_DATE = Regex("^\\d{4}-\\d{2}-\\d{2}$")
private val MONTH_KEY = Regex("^\\d{4}-\\d{2}$")
private val CLOCK_TIME = Regex("^([01]\\d|2[0-3]):([0-5]\\d)$")

private fun zoneOf(tz: String): ZoneId =
    runCatching { ZoneId.of(tz) }.getOrElse { ZoneOffset.UTC }

internal fun timeShapeOf(event: DateEventDto): DateTimeShape = when {
    event.allDay -> DateTimeShape.ALL_DAY
    event.endsAt != null -> DateTimeShape.RANGE
    else -> DateTimeShape.TIMED
}

internal fun parseCalendarDate(value: String): LocalDate? {
    val text = value.trim()
    if (!CALENDAR_DATE.matches(text)) return null
    return runCatching { LocalDate.parse(text, DateTimeFormatter.ISO_LOCAL_DATE) }.getOrNull()
}

internal fun parseClockTime(value: String): LocalTime? {
    val text = value.trim()
    val match = CLOCK_TIME.matchEntire(text) ?: return null
    return runCatching { LocalTime.of(match.groupValues[1].toInt(), match.groupValues[2].toInt()) }.getOrNull()
}

/** The UTC ISO instant of a local calendar date and HH:MM in [tz], or null. */
internal fun instantFromLocal(date: String, time: String, tz: String): String? {
    val day = parseCalendarDate(date) ?: return null
    val clock = parseClockTime(time) ?: return null
    return runCatching {
        LocalDateTime.of(day, clock).atZone(zoneOf(tz)).toInstant().toString()
    }.getOrNull()
}

/** The local date and HH:MM of a UTC instant in [tz], or null if unreadable. */
internal fun localInstantParts(instant: String, tz: String): Pair<String, String>? = runCatching {
    val local = Instant.parse(instant).atZone(zoneOf(tz))
    val time = String.format(Locale.ROOT, "%02d:%02d", local.hour, local.minute)
    local.toLocalDate().toString() to time
}.getOrNull()

private fun localDateOf(instant: String, tz: String): String? = runCatching {
    Instant.parse(instant).atZone(zoneOf(tz)).toLocalDate().toString()
}.getOrNull()

internal fun formatCalendarDate(date: String, locale: String): String {
    val parsed = parseCalendarDate(date) ?: return date
    return runCatching {
        DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
            .withLocale(Locale.forLanguageTag(locale))
            .format(parsed)
    }.getOrDefault(date)
}

/** Full localized date (`weekday, day month year`) for agenda headings and cell announcements. */
internal fun formatCalendarDateFull(date: String, locale: String): String {
    val parsed = parseCalendarDate(date) ?: return date
    return runCatching {
        DateTimeFormatter.ofLocalizedDate(FormatStyle.FULL)
            .withLocale(Locale.forLanguageTag(locale))
            .format(parsed)
    }.getOrDefault(date)
}

/** The accessible name of a calendar day: full date plus its event count. */
internal fun dateDayDescription(date: String, eventCount: Int, locale: String, strings: Strings): String {
    val dateLabel = formatCalendarDateFull(date, locale)
    if (eventCount <= 0) return dateLabel
    val countLabel = if (eventCount == 1) {
        strings.datesDayEventOne
    } else {
        strings.datesDayEvents.replace("{count}", eventCount.toString())
    }
    return "$dateLabel, $countLabel"
}

/**
 * The day the calendar opens on when there is no explicit selection: today in
 * the current month, otherwise the first day with events, otherwise day 1.
 */
internal fun defaultMonthDay(month: String, grouped: Map<String, List<DateEventDto>>, today: String): String? {
    if (today.startsWith("$month-")) return today
    return grouped.keys.firstOrNull() ?: monthGrid(month).firstOrNull { it != null }
}

internal fun formatClockTime(instant: String, tz: String): String =
    localInstantParts(instant, tz)?.second ?: instant

/** The Material date picker works in UTC midnights; a draft date is a plain ISO day. */
internal fun calendarDateToPickerMillis(value: String): Long? =
    parseCalendarDate(value)?.atStartOfDay(ZoneOffset.UTC)?.toInstant()?.toEpochMilli()

internal fun calendarDateFromPickerMillis(millis: Long?): String =
    millis?.let { Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString() }.orEmpty()

/** Local clock text (`HH:MM`) for the time picker state, or null when unreadable. */
internal fun clockTimeText(hour: Int, minute: Int): String =
    String.format(Locale.ROOT, "%02d:%02d", hour, minute)

internal fun formatInstantLabel(instant: String, tz: String, locale: String, withTime: Boolean = true): String {
    val local = runCatching { Instant.parse(instant).atZone(zoneOf(tz)) }.getOrNull() ?: return instant
    val date = runCatching {
        DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
            .withLocale(Locale.forLanguageTag(locale))
            .format(local.toLocalDate())
    }.getOrDefault(local.toLocalDate().toString())
    if (!withTime) return date
    return "$date ${String.format(Locale.ROOT, "%02d:%02d", local.hour, local.minute)}"
}

internal fun eventTimeSummary(event: DateEventDto, locale: String, strings: Strings): String {
    if (event.allDay) {
        val start = formatCalendarDate(event.startsOn ?: event.startsAt, locale)
        val end = event.endsOn?.takeIf { it.isNotBlank() }
        return if (end != null) {
            strings.datesAllDayFromTo
                .replace("{start}", start)
                .replace("{end}", formatCalendarDate(end, locale))
        } else {
            strings.datesAllDayOn.replace("{date}", start)
        }
    }
    val start = formatInstantLabel(event.startsAt, event.tz, locale)
    val end = event.endsAt?.takeIf { it.isNotBlank() }
    return if (end != null) {
        strings.datesFromTo.replace("{start}", start).replace("{end}", formatInstantLabel(end, event.tz, locale))
    } else {
        strings.datesStartsAt.replace("{start}", start)
    }
}

internal fun reminderLabel(reminder: DateReminderDto, strings: Strings): String = when (reminder.unit) {
    "hours" -> if (reminder.value == 1) {
        strings.datesOneHourBefore
    } else {
        strings.datesHoursBefore.replace("{value}", reminder.value.toString())
    }
    else -> if (reminder.value == 1) {
        strings.datesOneDayBefore
    } else {
        strings.datesDaysBefore.replace("{value}", reminder.value.toString())
    }
}

internal fun isDateAnnualKind(kind: String): Boolean =
    kind == "birthday" || kind == "anniversary"

internal fun kindLabel(kind: String, strings: Strings): String = when (kind) {
    "birthday" -> strings.datesKindBirthday
    "anniversary" -> strings.datesKindAnniversary
    "reminder" -> strings.datesKindReminder
    "source" -> strings.datesKindSource
    "google" -> strings.datesKindGoogle
    else -> kind
}

internal data class DateStyle(val color: String = "", val icon: String = "")

internal data class DateCategoryOption(
    val key: String,
    val groupKey: String,
    val label: String,
    val sortOrder: Int,
    val color: String,
    val icon: String,
)

internal data class DateGroupOption(
    val key: String,
    val label: String,
    val sortOrder: Int,
    val color: String,
    val icon: String,
)

internal data class DateSourceOption(
    val key: String = "source",
    val label: String = "Linked event",
    val color: String = "slate",
    val icon: String = "link",
)

internal data class DateCatalogueOptions(
    val groups: List<DateGroupOption> = emptyList(),
    val categories: List<DateCategoryOption> = emptyList(),
    val source: DateSourceOption = DateSourceOption(),
) {
    val loaded: Boolean get() = categories.isNotEmpty()
}

internal fun toDateCategoryOptions(categories: List<DateCategoryDto>): List<DateCategoryOption> =
    categories.map { category ->
        DateCategoryOption(
            key = category.key,
            groupKey = category.groupKey,
            label = category.label,
            sortOrder = category.sortOrder,
            color = category.color,
            icon = category.icon,
        )
    }

internal fun toDateGroupOptions(groups: List<DateGroupDto>): List<DateGroupOption> =
    groups.map { group ->
        DateGroupOption(
            key = group.key,
            label = group.label,
            sortOrder = group.sortOrder,
            color = group.color,
            icon = group.icon,
        )
    }

internal fun toDateCatalogueOptions(response: DateCatalogueResponse): DateCatalogueOptions =
    DateCatalogueOptions(
        groups = toDateGroupOptions(response.groups).sortedBy { it.sortOrder },
        categories = toDateCategoryOptions(response.categories).sortedBy { it.sortOrder },
        source = response.source?.let { DateSourceOption(it.key, it.label, it.color, it.icon) }
            ?: DateSourceOption(),
    )

/** Style from the event projection, falling back to the loaded catalogue. */
internal fun dateCategoryStyle(
    kind: String,
    projection: DateCategoryViewDto?,
    options: DateCatalogueOptions,
): DateStyle {
    if (projection != null && projection.color.isNotBlank() && projection.icon.isNotBlank()) {
        return DateStyle(projection.color, projection.icon)
    }
    if (kind == "source") return DateStyle(options.source.color, options.source.icon)
    val category = options.categories.firstOrNull { it.key == kind } ?: return DateStyle()
    return DateStyle(category.color, category.icon)
}

/** Translated label from the loaded catalogue, falling back to legacy strings. */
internal fun dateCategoryLabel(
    kind: String,
    strings: Strings,
    options: DateCatalogueOptions,
): String {
    if (kind == "source") {
        return if (options.loaded) options.source.label else strings.datesKindSource
    }
    val category = options.categories.firstOrNull { it.key == kind }
    if (category != null) return category.label
    return kindLabel(kind, strings)
}

/** Accent- and case-insensitive text used by the Dates type search. */
internal fun normalizeDateSearch(text: String): String {
    val decomposed = java.text.Normalizer.normalize(text, java.text.Normalizer.Form.NFD)
    return decomposed.replace(Regex("\\p{M}+"), "").lowercase(Locale.ROOT).trim()
}

internal data class DateCategorySearchGroup(
    val group: DateGroupOption,
    val categories: List<DateCategoryOption>,
)

/**
 * Searchable type picker: filters categories by their own label and by their
 * group label, keeping catalogue order. A blank query lists everything.
 */
internal fun searchDateCategories(
    query: String,
    categories: List<DateCategoryOption>,
    groups: List<DateGroupOption>,
): List<DateCategorySearchGroup> {
    val needle = normalizeDateSearch(query)
    return groups.sortedBy { it.sortOrder }.mapNotNull { group ->
        val inGroup = categories
            .filter { it.groupKey == group.key }
            .sortedBy { it.sortOrder }
        if (inGroup.isEmpty()) return@mapNotNull null
        val groupMatches = needle.isEmpty() || normalizeDateSearch(group.label).contains(needle)
        val matched = if (groupMatches) {
            inGroup
        } else {
            inGroup.filter { normalizeDateSearch(it.label).contains(needle) }
        }
        if (matched.isEmpty()) null else DateCategorySearchGroup(group, matched)
    }
}

/** Categories present in the month, in catalogue order (source last). */
internal fun presentDateKinds(
    events: List<DateEventDto>,
    options: DateCatalogueOptions,
): List<String> {
    val present = events.map { it.kind }.toSet()
    val ordered = options.categories.map { it.key }.filter { it in present }.toMutableList()
    if ("source" in present) ordered += "source"
    if (ordered.isEmpty()) {
        val seen = linkedSetOf<String>()
        for (event in events) if (seen.add(event.kind)) ordered += event.kind
    }
    return ordered
}

internal fun sourceModuleLabel(moduleKey: String): String =
    moduleKey.split(Regex("[-_]"))
        .filter { it.isNotEmpty() }
        .joinToString(" ") { part -> part.replaceFirstChar { it.uppercase() } }
        .ifBlank { moduleKey }

internal fun newDateDraft(timezone: String, today: LocalDate = LocalDate.now(zoneOf(timezone))): DateEventDraft =
    DateEventDraft(
        kind = "reminder",
        shape = DateTimeShape.ALL_DAY,
        startsOn = today.toString(),
        reminders = emptyList(),
    )

internal fun draftFromEvent(event: DateEventDto): DateEventDraft {
    val shape = timeShapeOf(event)
    val start = if (!event.allDay) localInstantParts(event.startsAt, event.tz) else null
    val end = if (!event.allDay && event.endsAt != null) localInstantParts(event.endsAt, event.tz) else null
    return DateEventDraft(
        kind = event.kind,
        title = event.title,
        shape = shape,
        startsOn = event.startsOn.orEmpty(),
        endsOn = event.endsOn.orEmpty(),
        startsDate = start?.first.orEmpty(),
        startsTime = start?.second.orEmpty(),
        endsDate = end?.first.orEmpty(),
        endsTime = end?.second.orEmpty(),
        notes = event.notes.orEmpty(),
        reminders = event.reminders.map { DateReminderInput(it.value.toString(), it.unit) },
        participants = event.participants.map { DateParticipantInput(it.userId, it.displayName) },
    )
}

/** The API's temporal and editorial rules, checked before the request leaves. */
internal fun validateDateDraft(
    draft: DateEventDraft,
    timezone: String,
    source: Boolean,
    maxReminders: Int = DATES_MAX_REMINDERS,
): DateDraftError? {
    val title = draft.title.trim()
    if (title.isEmpty()) return DateDraftError.TITLE_REQUIRED
    if (title.length > DATES_TITLE_MAX) return DateDraftError.TITLE_TOO_LONG
    if (draft.notes.trim().length > DATES_NOTES_MAX) return DateDraftError.NOTES_TOO_LONG

    if (!source) {
        val annual = isDateAnnualKind(draft.kind)
        if (annual && draft.shape != DateTimeShape.ALL_DAY) return DateDraftError.KIND_REQUIRES_ALL_DAY
        when (draft.shape) {
            DateTimeShape.ALL_DAY -> {
                val startsOn = parseCalendarDate(draft.startsOn) ?: return DateDraftError.START_INVALID
                val endsText = draft.endsOn.trim()
                if (endsText.isNotEmpty()) {
                    val endsOn = parseCalendarDate(endsText) ?: return DateDraftError.END_INVALID
                    if (endsOn < startsOn) return DateDraftError.END_BEFORE_START
                }
            }
            DateTimeShape.TIMED -> {
                instantFromLocal(draft.startsDate, draft.startsTime, timezone)
                    ?: return DateDraftError.START_INVALID
            }
            DateTimeShape.RANGE -> {
                val start = instantFromLocal(draft.startsDate, draft.startsTime, timezone)
                    ?: return DateDraftError.START_INVALID
                val end = instantFromLocal(draft.endsDate, draft.endsTime, timezone)
                    ?: return DateDraftError.END_INVALID
                if (!Instant.parse(end).isAfter(Instant.parse(start))) return DateDraftError.END_BEFORE_START
            }
        }
    }

    val seen = mutableSetOf<String>()
    var count = 0
    for (row in draft.reminders) {
        val raw = row.value.trim()
        if (raw.isEmpty()) continue
        if (row.unit != "hours" && row.unit != "days") return DateDraftError.REMINDER_UNIT
        val value = raw.toIntOrNull() ?: return DateDraftError.REMINDER_VALUE
        if (value < DATES_REMINDER_MIN || value > DATES_REMINDER_MAX) return DateDraftError.REMINDER_VALUE
        val key = "${row.unit}:$value"
        if (!seen.add(key)) return DateDraftError.REMINDER_DUPLICATE
        count += 1
    }
    if (count > maxReminders) return DateDraftError.REMINDER_TOO_MANY
    return null
}

private fun remindersJson(rows: List<DateReminderInput>): JsonArray = buildJsonArray {
    for (row in rows) {
        val raw = row.value.trim()
        if (raw.isEmpty()) continue
        val value = raw.toIntOrNull() ?: continue
        if (row.unit != "hours" && row.unit != "days") continue
        add(
            buildJsonObject {
                put("value", value)
                put("unit", row.unit)
            },
        )
    }
}

private fun participantsJson(participants: List<DateParticipantInput>): JsonArray = buildJsonArray {
    for (participant in participants) {
        val userId = participant.userId?.takeIf { it.isNotBlank() }
        val name = participant.displayName.trim()
        if (userId != null) {
            add(buildJsonObject { put("user_id", userId) })
        } else if (name.isNotEmpty()) {
            add(buildJsonObject { put("display_name", name) })
        }
    }
}

private fun kotlinx.serialization.json.JsonObjectBuilder.putNotes(notes: String) {
    val text = notes.trim()
    if (text.isEmpty()) put("notes", JsonNull) else put("notes", text)
}

/** `POST /api/v1/dates`: the chosen shape only, coherent with the API's checks. */
internal fun dateCreatePayload(draft: DateEventDraft, timezone: String): JsonObject = buildJsonObject {
    put("title", draft.title.trim())
    put("kind", draft.kind)
    when (draft.shape) {
        DateTimeShape.ALL_DAY -> {
            put("allDay", true)
            put("startsOn", draft.startsOn.trim())
            val ends = draft.endsOn.trim()
            if (ends.isNotEmpty()) put("endsOn", ends)
        }
        DateTimeShape.TIMED -> {
            put("allDay", false)
            put("startsAt", instantFromLocal(draft.startsDate, draft.startsTime, timezone).orEmpty())
        }
        DateTimeShape.RANGE -> {
            put("allDay", false)
            put("startsAt", instantFromLocal(draft.startsDate, draft.startsTime, timezone).orEmpty())
            put("endsAt", instantFromLocal(draft.endsDate, draft.endsTime, timezone).orEmpty())
        }
    }
    val notes = draft.notes.trim()
    if (notes.isNotEmpty()) put("notes", notes)
    put("reminders", remindersJson(draft.reminders))
    put("participants", participantsJson(draft.participants))
}

/**
 * `PATCH /api/v1/dates/{id}`: replaces the complete time shape (explicit nulls
 * for the fields of the other shapes, and `allDay` always present so switching
 * to a timed shape never keeps the old all-day value). A `source` event never
 * carries a date field: its date belongs to the origin module.
 */
internal fun dateUpdatePayload(
    draft: DateEventDraft,
    existing: DateEventDto,
    timezone: String,
    includeParticipants: Boolean = true,
): JsonObject = buildJsonObject {
    put("title", draft.title.trim())
    if (existing.kind != "source") put("kind", draft.kind)
    putNotes(draft.notes)
    put("reminders", remindersJson(draft.reminders))
    if (includeParticipants) put("participants", participantsJson(draft.participants))
    if (existing.kind != "source") {
        when (draft.shape) {
            DateTimeShape.ALL_DAY -> {
                put("allDay", true)
                put("startsOn", draft.startsOn.trim())
                val ends = draft.endsOn.trim()
                if (ends.isNotEmpty()) put("endsOn", ends) else put("endsOn", JsonNull)
                put("startsAt", JsonNull)
                put("endsAt", JsonNull)
            }
            DateTimeShape.TIMED -> {
                put("allDay", false)
                put("startsOn", JsonNull)
                put("endsOn", JsonNull)
                put("startsAt", instantFromLocal(draft.startsDate, draft.startsTime, timezone).orEmpty())
                put("endsAt", JsonNull)
            }
            DateTimeShape.RANGE -> {
                put("allDay", false)
                put("startsOn", JsonNull)
                put("endsOn", JsonNull)
                put("startsAt", instantFromLocal(draft.startsDate, draft.startsTime, timezone).orEmpty())
                put("endsAt", instantFromLocal(draft.endsDate, draft.endsTime, timezone).orEmpty())
            }
        }
    }
}

internal fun dateDraftErrorText(error: DateDraftError, strings: Strings): String = when (error) {
    DateDraftError.TITLE_REQUIRED -> strings.datesErrorTitle
    DateDraftError.TITLE_TOO_LONG -> strings.datesErrorTitleLong
    DateDraftError.NOTES_TOO_LONG -> strings.datesErrorNotesLong
    DateDraftError.START_INVALID -> strings.datesErrorStart
    DateDraftError.END_INVALID -> strings.datesErrorEnd
    DateDraftError.END_BEFORE_START -> strings.datesErrorEndBeforeStart
    DateDraftError.KIND_REQUIRES_ALL_DAY -> strings.datesErrorKindAllDay
    DateDraftError.REMINDER_TOO_MANY -> strings.datesErrorReminderMax.replace("{max}", DATES_MAX_REMINDERS.toString())
    DateDraftError.REMINDER_VALUE -> strings.datesErrorReminderValue
    DateDraftError.REMINDER_UNIT -> strings.datesErrorReminderValue
    DateDraftError.REMINDER_DUPLICATE -> strings.datesErrorReminderDuplicate
}

internal fun dateApiErrorText(code: String?, strings: Strings): String = when (code) {
    "owner_cannot_leave" -> strings.datesOwnerCannotLeave
    "source_managed" -> strings.datesSourceManaged
    "validation_failed" -> strings.datesValidationFailed
    "insufficient_scope" -> strings.datesForbidden
    "not_found" -> strings.datesNotFound
    else -> strings.datesErrorGeneric
}

/** The inclusive first and last calendar days of a `YYYY-MM` month. */
internal fun monthRange(month: String): Pair<String, String>? {
    if (!MONTH_KEY.matches(month)) return null
    val year = month.substring(0, 4).toIntOrNull() ?: return null
    val monthNumber = month.substring(5, 7).toIntOrNull() ?: return null
    if (year < 1 || monthNumber !in 1..12) return null
    return runCatching {
        val last = YearMonth.of(year, monthNumber).lengthOfMonth()
        "%04d-%02d-01".format(Locale.ROOT, year, monthNumber) to
            "%04d-%02d-%02d".format(Locale.ROOT, year, monthNumber, last)
    }.getOrNull()
}

internal fun monthKeyOf(date: LocalDate): String =
    "%04d-%02d".format(Locale.ROOT, date.year, date.monthValue)

/** Monday-first month grid: 7 columns per week, `null` in the padding cells. */
internal fun monthGrid(month: String): List<String?> {
    val (from, to) = monthRange(month) ?: return emptyList()
    val year = month.substring(0, 4).toInt()
    val monthNumber = month.substring(5, 7).toInt()
    val first = LocalDate.of(year, monthNumber, 1)
    val last = LocalDate.of(year, monthNumber, to.substring(8, 10).toInt())
    val cells = mutableListOf<String?>()
    repeat(first.dayOfWeek.value - 1) { cells += null }
    var day = first
    while (!day.isAfter(last)) {
        cells += day.toString()
        day = day.plusDays(1)
    }
    while (cells.size % 7 != 0) cells += null
    return cells
}

private fun annualOccurrenceDate(startsOn: String, year: Int): String? {
    val start = parseCalendarDate(startsOn) ?: return null
    var month = start.monthValue
    var day = start.dayOfMonth
    if (month == 2 && day == 29 && !Year.isLeap(year.toLong())) day = 28
    return runCatching { LocalDate.of(year, month, day).toString() }.getOrNull()
}

private fun intersection(from: String, to: String, boundsFrom: String, boundsTo: String): List<String> {
    val start = if (from > boundsFrom) from else boundsFrom
    val end = if (to < boundsTo) to else boundsTo
    if (start > end) return emptyList()
    val startDate = parseCalendarDate(start) ?: return emptyList()
    val endDate = parseCalendarDate(end) ?: return emptyList()
    val days = mutableListOf<String>()
    var day = startDate
    while (!day.isAfter(endDate)) {
        days += day.toString()
        day = day.plusDays(1)
    }
    return days
}

/** Every calendar day of [month] the event occupies, in order (same rules as the panel). */
internal fun eventDaysInMonth(event: DateEventDto, month: String): List<String> {
    val bounds = monthRange(month) ?: return emptyList()
    if (event.allDay) {
        val startsOn = event.startsOn?.takeIf { it.isNotBlank() } ?: return emptyList()
        if (event.recurrence == "yearly") {
            val year = month.substring(0, 4).toIntOrNull() ?: return emptyList()
            val projected = annualOccurrenceDate(startsOn, year) ?: return emptyList()
            return if (projected in bounds.first..bounds.second) listOf(projected) else emptyList()
        }
        val lastDay = event.endsOn?.takeIf { it.isNotBlank() } ?: startsOn
        return intersection(startsOn, lastDay, bounds.first, bounds.second)
    }
    val startDay = localDateOf(event.startsAt, event.tz) ?: return emptyList()
    val endDay = event.endsAt?.takeIf { it.isNotBlank() }?.let { localDateOf(it, event.tz) } ?: startDay
    return intersection(startDay, endDay, bounds.first, bounds.second)
}

internal fun eventsByDay(events: List<DateEventDto>, month: String): Map<String, List<DateEventDto>> {
    val result = linkedMapOf<String, MutableList<DateEventDto>>()
    for (event in events) {
        for (day in eventDaysInMonth(event, month)) {
            result.getOrPut(day) { mutableListOf() }.add(event)
        }
    }
    return result.mapValues { (_, list) -> list.toList() }
}

internal fun editorName(
    event: DateEventDto,
    userId: String?,
    people: Map<String, String>,
    strings: Strings,
): String? {
    val editor = event.lastEditedBy?.takeIf { it.isNotBlank() } ?: return null
    if (userId != null && editor == userId) return strings.datesYou
    return people[editor]
        ?: event.participants.firstOrNull { it.userId == editor }?.displayName?.takeIf { it.isNotBlank() }
}

internal fun lastEditedText(
    event: DateEventDto,
    userId: String?,
    people: Map<String, String>,
    locale: String,
    strings: Strings,
): String? {
    val editedAt = event.lastEditedAt?.takeIf { it.isNotBlank() } ?: return null
    val date = formatInstantLabel(editedAt, event.tz, locale)
    val name = editorName(event, userId, people, strings)
    return if (name != null) {
        strings.datesLastEditedBy.replace("{name}", name).replace("{date}", date)
    } else {
        strings.datesLastEditedOn.replace("{date}", date)
    }
}

/** The label for the origin module of a `source` event: its readable name. */
internal fun sourceReference(source: DateSourceDto): String =
    "${source.moduleKey} / ${source.recordId} / ${source.field}"
