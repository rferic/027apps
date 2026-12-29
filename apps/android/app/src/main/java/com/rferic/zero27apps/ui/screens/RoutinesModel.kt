package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.data.RoutineOccurrenceDto
import com.rferic.zero27apps.routines.RoutineTimes
import com.rferic.zero27apps.ui.i18n.Strings
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

/**
 * Pure rules of the Routines module in the Android app: which section each
 * take belongs to (Ahora / Más tarde / Hechas), the 60-minute missed
 * projection, the summary and progress, the draft validation and API bodies
 * (the same rules as the REST schema) and the localised time/day labels. Kept
 * free of Compose and Android so every rule is unit-tested on the JVM.
 */

internal const val ROUTINE_TITLE_MAX = 120
internal const val ROUTINE_NOTES_MAX = 2000
internal const val ROUTINE_TIME_REGEX = "^([01]\\d|2[0-3]):([0-5]\\d)$"

internal enum class RoutineSection { NOW, LATER, DONE }

internal enum class RoutineDraftError {
    TITLE_REQUIRED,
    TITLE_TOO_LONG,
    TIMES_EMPTY,
    TIME_INVALID,
    TIME_DUPLICATE,
    TIMES_TOO_MANY,
    WEEKDAYS_EMPTY,
    START_INVALID,
    END_BEFORE_START,
    NOTES_TOO_LONG,
}

internal data class RoutineDraft(
    val id: String? = null,
    val title: String = "",
    val times: List<String> = listOf("09:00"),
    val weekdays: Set<Int> = (1..7).toSet(),
    val startDate: String = "",
    val endDate: String = "",
    val category: String = "medication",
    val notes: String = "",
    val defaultAlarmMode: String = "full_screen",
    val soundEnabled: Boolean = true,
    val vibrateEnabled: Boolean = true,
    val myAlarmMode: String = "inherit",
    val courtesyPush: Boolean = true,
)

internal fun routineScheduledMs(occurrence: RoutineOccurrenceDto, routine: RoutineDto? = null): Long {
    val parsed = runCatching { Instant.parse(occurrence.scheduledAt).toEpochMilli() }.getOrNull()
    if (parsed != null) return parsed
    val tz = routine?.tz ?: "UTC"
    return runCatching { RoutineTimes.scheduledInstantMillis(occurrence.date, occurrence.time, tz) }
        .getOrDefault(0L)
}

/**
 * The state shown for a take: the stored one, except a `pending` take that
 * already passed its window (scheduled_at + missed_after_minutes) reads as
 * `missed` even if the server tick has not run yet. The job remains the
 * server's truth; this only keeps the screen honest between ticks.
 */
internal fun effectiveOccurrenceState(
    occurrence: RoutineOccurrenceDto,
    nowMs: Long,
    missedAfterMinutes: Int = 60,
    routine: RoutineDto? = null,
): String {
    if (occurrence.state != "pending") return occurrence.state
    val scheduled = routineScheduledMs(occurrence, routine)
    if (scheduled > 0 && scheduled + missedAfterMinutes * 60_000L <= nowMs) return "missed"
    return "pending"
}

internal fun routineSection(
    occurrence: RoutineOccurrenceDto,
    nowMs: Long,
    missedAfterMinutes: Int = 60,
    routine: RoutineDto? = null,
): RoutineSection {
    val state = effectiveOccurrenceState(occurrence, nowMs, missedAfterMinutes, routine)
    if (state == "done" || state == "skipped") return RoutineSection.DONE
    if (state == "missed") return RoutineSection.NOW
    val scheduled = routineScheduledMs(occurrence, routine)
    return if (scheduled <= nowMs) RoutineSection.NOW else RoutineSection.LATER
}

internal fun sortRoutineOccurrences(
    occurrences: List<RoutineOccurrenceDto>,
    routines: List<RoutineDto> = emptyList(),
): List<RoutineOccurrenceDto> = occurrences.sortedWith(
    compareBy<RoutineOccurrenceDto> { routineScheduledMs(it, routines.firstOrNull { r -> r.id == it.routineId }) }
        .thenBy { it.title }
        .thenBy { it.routineId },
)

internal data class RoutineSummary(
    val total: Int,
    val done: Int,
    val skipped: Int,
    val missed: Int,
    val pending: Int,
) {
    val progress: Float get() = if (total <= 0) 0f else done.toFloat() / total.toFloat()
}

internal fun routineSummary(
    occurrences: List<RoutineOccurrenceDto>,
    nowMs: Long,
    missedAfterMinutes: Int = 60,
    routines: List<RoutineDto> = emptyList(),
): RoutineSummary {
    var done = 0
    var skipped = 0
    var missed = 0
    var pending = 0
    for (occurrence in occurrences) {
        val routine = routines.firstOrNull { it.id == occurrence.routineId }
        when (effectiveOccurrenceState(occurrence, nowMs, missedAfterMinutes, routine)) {
            "done" -> done += 1
            "skipped" -> skipped += 1
            "missed" -> missed += 1
            else -> pending += 1
        }
    }
    return RoutineSummary(occurrences.size, done, skipped, missed, pending)
}

internal fun routineSummaryLine(summary: RoutineSummary, strings: Strings): String =
    strings.routinesSummary.replace("{done}", summary.done.toString()).replace("{total}", summary.total.toString())

// --- Formatting -----------------------------------------------------------

internal fun formatRoutineTime(time: String, locale: String): String {
    val parsed = RoutineTimes.parseTime(time) ?: return time
    return runCatching {
        DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)
            .withLocale(Locale.forLanguageTag(locale))
            .format(parsed)
    }.getOrDefault(time)
}

internal fun formatRoutineInstant(iso: String?, tz: String, locale: String): String? {
    val instant = iso?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: return null
    return runCatching {
        val local = instant.atZone(RoutineTimes.zoneOf(tz))
        DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)
            .withLocale(Locale.forLanguageTag(locale))
            .format(local.toLocalTime())
    }.getOrNull()
}

internal fun formatRoutineDate(date: String, locale: String): String {
    val parsed = RoutineTimes.parseDate(date) ?: return date
    return runCatching {
        DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
            .withLocale(Locale.forLanguageTag(locale))
            .format(parsed)
    }.getOrDefault(date)
}

internal fun routineWeekdayLabel(day: Int, strings: Strings): String = when (day) {
    1 -> strings.routinesWeekdayMon
    2 -> strings.routinesWeekdayTue
    3 -> strings.routinesWeekdayWed
    4 -> strings.routinesWeekdayThu
    5 -> strings.routinesWeekdayFri
    6 -> strings.routinesWeekdaySat
    else -> strings.routinesWeekdaySun
}

internal fun routineWeekdaysSummary(weekdays: List<Int>, strings: Strings): String {
    val days = weekdays.filter { it in 1..7 }.distinct().sorted()
    if (days.size == 7) return strings.routinesDaysEvery
    return days.joinToString(" · ") { routineWeekdayLabel(it, strings) }
}

internal fun routineTimesSummary(times: List<String>, locale: String): String =
    times.map { formatRoutineTime(it, locale) }.joinToString(" · ")

internal fun routineStateLabel(state: String, strings: Strings): String = when (state) {
    "paused" -> strings.routinesPaused
    "finished" -> strings.routinesFinished
    "active" -> strings.routinesActive
    else -> state
}

internal fun occurrenceStateLabel(state: String, strings: Strings): String = when (state) {
    "done" -> strings.routinesStateDone
    "skipped" -> strings.routinesStateSkipped
    "missed" -> strings.routinesStateMissed
    else -> strings.routinesStatePending
}

internal fun routineAlarmModeLabel(mode: String, strings: Strings): String = when (mode) {
    "full_screen" -> strings.routinesAlarmFullScreen
    "notification" -> strings.routinesAlarmNotification
    "none" -> strings.routinesAlarmNone
    else -> strings.routinesAlarmInherit
}

internal fun routineDraftErrorText(error: RoutineDraftError, strings: Strings, maxTimes: Int = 12): String =
    when (error) {
        RoutineDraftError.TITLE_REQUIRED -> strings.routinesErrorTitle
        RoutineDraftError.TITLE_TOO_LONG -> strings.routinesErrorTitleLong
        RoutineDraftError.TIMES_EMPTY -> strings.routinesErrorTimesEmpty
        RoutineDraftError.TIME_INVALID -> strings.routinesErrorTimeInvalid
        RoutineDraftError.TIME_DUPLICATE -> strings.routinesErrorTimeDuplicate
        RoutineDraftError.TIMES_TOO_MANY -> strings.routinesErrorTimesTooMany.replace("{max}", maxTimes.toString())
        RoutineDraftError.WEEKDAYS_EMPTY -> strings.routinesErrorWeekdaysEmpty
        RoutineDraftError.START_INVALID -> strings.routinesErrorDates
        RoutineDraftError.END_BEFORE_START -> strings.routinesErrorEndBeforeStart
        RoutineDraftError.NOTES_TOO_LONG -> strings.routinesErrorNotesLong
    }

// --- Draft, validation and bodies ----------------------------------------

internal fun routineTodayIn(tz: String): String =
    LocalDate.now(RoutineTimes.zoneOf(tz)).toString()

internal fun routineDraftFrom(routine: RoutineDto): RoutineDraft = RoutineDraft(
    id = routine.id,
    title = routine.title,
    times = routine.times.ifEmpty { listOf("09:00") },
    weekdays = routine.weekdays.toSet().ifEmpty { (1..7).toSet() },
    startDate = routine.startDate,
    endDate = routine.endDate.orEmpty(),
    category = routine.category,
    notes = routine.notes.orEmpty(),
    defaultAlarmMode = routine.defaultAlarmMode,
    soundEnabled = routine.soundEnabled,
    vibrateEnabled = routine.vibrateEnabled,
    myAlarmMode = routine.myPreference.alarmMode,
    courtesyPush = routine.myPreference.courtesyPush,
)

internal fun validateRoutineDraft(draft: RoutineDraft, maxTimes: Int = 12): RoutineDraftError? {
    val title = draft.title.trim()
    if (title.isEmpty()) return RoutineDraftError.TITLE_REQUIRED
    if (title.length > ROUTINE_TITLE_MAX) return RoutineDraftError.TITLE_TOO_LONG
    if (draft.times.isEmpty()) return RoutineDraftError.TIMES_EMPTY
    val times = draft.times.map { it.trim() }
    if (times.any { !Regex(ROUTINE_TIME_REGEX).matches(it) }) return RoutineDraftError.TIME_INVALID
    if (times.toSet().size != times.size) return RoutineDraftError.TIME_DUPLICATE
    if (times.size > maxTimes) return RoutineDraftError.TIMES_TOO_MANY
    if (draft.weekdays.isEmpty() || draft.weekdays.any { it !in 1..7 }) return RoutineDraftError.WEEKDAYS_EMPTY
    val start = RoutineTimes.parseDate(draft.startDate) ?: return RoutineDraftError.START_INVALID
    if (draft.endDate.isNotBlank()) {
        val end = RoutineTimes.parseDate(draft.endDate) ?: return RoutineDraftError.START_INVALID
        if (end < start) return RoutineDraftError.END_BEFORE_START
    }
    if (draft.notes.length > ROUTINE_NOTES_MAX) return RoutineDraftError.NOTES_TOO_LONG
    return null
}

internal fun routineCreateBody(draft: RoutineDraft): JsonObject = buildJsonObject {
    put("title", draft.title.trim())
    putJsonArray("times") { draft.times.map { it.trim() }.distinct().sorted().forEach { add(JsonPrimitive(it)) } }
    putJsonArray("weekdays") { draft.weekdays.filter { it in 1..7 }.distinct().sorted().forEach { add(JsonPrimitive(it)) } }
    put("startDate", draft.startDate.trim())
    put("endDate", if (draft.endDate.isBlank()) JsonNull else JsonPrimitive(draft.endDate.trim()))
    put("category", draft.category)
    put("notes", if (draft.notes.isBlank()) JsonNull else JsonPrimitive(draft.notes.trim()))
    put("defaultAlarmMode", draft.defaultAlarmMode)
    put("soundEnabled", draft.soundEnabled)
    put("vibrateEnabled", draft.vibrateEnabled)
}

internal fun routineUpdateBody(draft: RoutineDraft): JsonObject = buildJsonObject {
    put("title", draft.title.trim())
    putJsonArray("times") { draft.times.map { it.trim() }.distinct().sorted().forEach { add(JsonPrimitive(it)) } }
    putJsonArray("weekdays") { draft.weekdays.filter { it in 1..7 }.distinct().sorted().forEach { add(JsonPrimitive(it)) } }
    put("startDate", draft.startDate.trim())
    put("endDate", if (draft.endDate.isBlank()) JsonNull else JsonPrimitive(draft.endDate.trim()))
    put("category", draft.category)
    put("notes", if (draft.notes.isBlank()) JsonNull else JsonPrimitive(draft.notes.trim()))
    put("defaultAlarmMode", draft.defaultAlarmMode)
    put("soundEnabled", draft.soundEnabled)
    put("vibrateEnabled", draft.vibrateEnabled)
}

internal fun routinePreferencesBody(alarmMode: String, courtesyPush: Boolean): JsonObject = buildJsonObject {
    put("alarm_mode", alarmMode)
    put("courtesy_push", courtesyPush)
}

internal fun routineCorrectBody(date: String, time: String, state: String, note: String? = null): JsonObject =
    buildJsonObject {
        put("date", date)
        put("time", time)
        put("state", state)
        if (!note.isNullOrBlank()) put("note", note.trim())
    }

internal fun routineActionBody(date: String, time: String): JsonObject = buildJsonObject {
    put("date", date)
    put("time", time)
}

internal fun routineResolveBody(date: String, time: String, state: String, markedAt: String? = null): JsonObject =
    buildJsonObject {
        put("date", date)
        put("time", time)
        put("state", state)
        if (markedAt != null) put("marked_at", markedAt)
    }

internal fun routineIsCreator(routine: RoutineDto, userId: String?): Boolean {
    if (userId == null) return false
    return routine.participants.any { it.userId == userId && it.isCreator }
}

internal fun routineCanManageParticipants(routine: RoutineDto, userId: String?): Boolean =
    routineIsCreator(routine, userId)

internal fun routineRemoveCandidateIds(routine: RoutineDto): Set<String> =
    routine.participants.mapNotNull { it.userId }.toSet()

/** Accent-insensitive search over participant candidates not already in the routine. */
internal fun filterRoutineCandidates(
    candidates: List<com.rferic.zero27apps.data.RoutineCandidateDto>,
    query: String,
    excluded: Set<String>,
): List<com.rferic.zero27apps.data.RoutineCandidateDto> {
    val needle = normalizeParticipantSearch(query)
    return candidates.filter { candidate ->
        if (candidate.id in excluded) return@filter false
        if (needle.isEmpty()) return@filter true
        normalizeParticipantSearch(candidate.displayName).contains(needle)
    }
}

/** Sorts a draft's times the way the list shows them. */
internal fun normalizedTimes(times: List<String>): List<String> =
    times.map { it.trim() }.filter { it.isNotEmpty() }.distinct().sortedBy { time ->
        runCatching { LocalTime.parse(time) }.getOrDefault(LocalTime.MIDNIGHT)
    }
