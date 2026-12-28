package com.rferic.zero27apps.routines

import com.rferic.zero27apps.data.RoutineDto
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset

/**
 * The routine calendar math (sprint 30 spec §5.6), mirrored from the TypeScript
 * domain (`packages/routines/src/domain/scheduled-instant.ts`):
 *
 * - normal local time: its own offset;
 * - nonexistent local time (spring-forward gap): the first valid instant after
 *   the jump (the transition instant, not java.time's shifted wall clock);
 * - ambiguous local time (fall-back overlap): the first occurrence (the earlier
 *   instant, DST offset).
 *
 * The routine keeps its own timezone, so changing the phone or instance zone
 * never moves a take.
 */
object RoutineTimes {
    private const val DAY_MS = 86_400_000L

    fun zoneOf(tz: String): ZoneId =
        runCatching { ZoneId.of(tz) }.getOrElse { ZoneOffset.UTC }

    fun parseDate(value: String): LocalDate? =
        runCatching { LocalDate.parse(value.trim()) }.getOrNull()

    fun parseTime(value: String): LocalTime? {
        val text = value.trim()
        if (!Regex("^([01]\\d|2[0-3]):([0-5]\\d)$").matches(text)) return null
        return runCatching { LocalTime.of(text.substring(0, 2).toInt(), text.substring(3, 5).toInt()) }.getOrNull()
    }

    /** The UTC instant of a local `(date, HH:MM)` in the routine's timezone. */
    fun scheduledInstant(date: String, time: String, tz: String): Instant =
        Instant.ofEpochMilli(scheduledInstantMillis(date, time, tz))

    fun scheduledInstantMillis(date: String, time: String, tz: String): Long {
        val day = parseDate(date) ?: throw IllegalArgumentException("invalid date: $date")
        val clock = parseTime(time) ?: throw IllegalArgumentException("invalid time: $time")
        val zone = ZoneId.of(tz)
        val wall = LocalDateTime.of(day, clock).toInstant(ZoneOffset.UTC).toEpochMilli()
        val rules = zone.rules
        fun offsetAt(ms: Long): Long = rules.getOffset(Instant.ofEpochMilli(ms)).totalSeconds * 1000L
        fun localWall(ms: Long): Long = ms + offsetAt(ms)

        val offsetBefore = offsetAt(wall - DAY_MS)
        val offsetAfter = offsetAt(wall + DAY_MS)
        val candidateBefore = wall - offsetBefore
        val candidateAfter = wall - offsetAfter
        val validBefore = localWall(candidateBefore) == wall
        val validAfter = localWall(candidateAfter) == wall
        return when {
            validBefore && validAfter -> minOf(candidateBefore, candidateAfter)
            validBefore -> candidateBefore
            validAfter -> candidateAfter
            else -> {
                // Gap: the wall time does not exist. Find the first instant whose
                // local clock has reached or passed the requested wall time.
                var low = minOf(candidateBefore, candidateAfter)
                var high = maxOf(candidateBefore, candidateAfter)
                require(localWall(low) < wall) { "could not resolve local time $date $time in $tz" }
                while (low + 1 < high) {
                    val middle = low + (high - low) / 2
                    if (localWall(middle) >= wall) high = middle else low = middle
                }
                high
            }
        }
    }

    /** ISO-8601 weekday of a calendar date (Monday = 1 … Sunday = 7). */
    fun isoWeekday(date: LocalDate): Int = date.dayOfWeek.value

    /** Whether the routine produces takes on [date] (paused and range rules). */
    fun routineAppliesOn(routine: RoutineDto, date: LocalDate): Boolean {
        if (routine.pausedAt != null) return false
        val start = parseDate(routine.startDate) ?: return false
        if (date < start) return false
        val end = routine.endDate?.let(::parseDate)
        if (routine.endDate != null && end == null) return false
        if (end != null && date > end) return false
        return isoWeekday(date) in routine.weekdays
    }

    fun sortedTimes(routine: RoutineDto): List<String> =
        routine.times.map { it.trim() }.filter { parseTime(it) != null }.distinct().sorted()

    fun localDateIn(tz: String, nowMs: Long): LocalDate =
        Instant.ofEpochMilli(nowMs).atZone(zoneOf(tz)).toLocalDate()

    fun localTimeIn(tz: String, nowMs: Long): String {
        val local = Instant.ofEpochMilli(nowMs).atZone(zoneOf(tz))
        return String.format(java.util.Locale.ROOT, "%02d:%02d", local.hour, local.minute)
    }
}
