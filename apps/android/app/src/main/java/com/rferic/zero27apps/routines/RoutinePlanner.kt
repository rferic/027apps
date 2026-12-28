package com.rferic.zero27apps.routines

import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.data.RoutineOccurrenceDto
import com.rferic.zero27apps.data.RoutineTodayResponseDto
import java.time.Instant
import java.time.LocalDate
import kotlinx.serialization.Serializable

/** One take the device should alarm for, with its effective trigger instant. */
@Serializable
data class RoutinePlannedAlarm(
    val routineId: String,
    val title: String,
    val category: String,
    val date: String,
    val time: String,
    val scheduledAtMs: Long,
    val triggerAtMs: Long,
    val snoozed: Boolean,
    val soundEnabled: Boolean,
    val vibrateEnabled: Boolean,
    val tz: String,
)

/**
 * Builds the local alarm queue for the next [horizonHours] (48 h by spec): a
 * take only becomes an alarm when its routine is active, its effective alarm
 * mode is not `none`, and the take is still pending, not dismissed and not
 * resolved. A personal snooze substitutes `snoozed_until` for the take's hour.
 * Only future triggers are kept, so a boot after the phone was off never fires
 * a burst of past alarms.
 */
object RoutinePlanner {
    const val HORIZON_HOURS = 48

    fun currentOccurrence(
        routineId: String,
        date: String,
        time: String,
        today: RoutineTodayResponseDto?,
    ): RoutineOccurrenceDto? =
        today?.occurrences?.firstOrNull {
            it.routineId == routineId && it.date == date && it.time == time
        }

    fun plan(
        routines: List<RoutineDto>,
        today: RoutineTodayResponseDto?,
        nowMs: Long,
        snoozeMax: Int = 3,
        horizonHours: Int = HORIZON_HOURS,
    ): List<RoutinePlannedAlarm> {
        val horizonEnd = nowMs + horizonHours * 3_600_000L
        val result = mutableListOf<RoutinePlannedAlarm>()
        for (routine in routines) {
            if (routine.pausedAt != null) continue
            if (routine.state == "paused" || routine.state == "finished") continue
            val mode = RoutineAlarmPolicy.effectiveMode(routine.myPreference.alarmMode, routine.defaultAlarmMode)
            if (mode == RoutineAlarmMode.NONE) continue
            val tz = routine.tz.ifBlank { "UTC" }
            val times = RoutineTimes.sortedTimes(routine)
            if (times.isEmpty()) continue
            val startDay = RoutineTimes.localDateIn(tz, nowMs)
            val endDay = RoutineTimes.localDateIn(tz, horizonEnd)
            var day: LocalDate = startDay
            while (!day.isAfter(endDay)) {
                if (RoutineTimes.routineAppliesOn(routine, day)) {
                    val date = day.toString()
                    for (time in times) {
                        val scheduledAtMs = RoutineTimes.scheduledInstantMillis(date, time, tz)
                        val occurrence = currentOccurrence(routine.id, date, time, today)
                        if (occurrence != null) {
                            if (occurrence.state != "pending") continue
                            if (occurrence.my.dismissedAt != null) continue
                            val snoozedUntilMs = occurrence.my.snoozedUntil
                                ?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
                            if (snoozedUntilMs != null) {
                                if (snoozedUntilMs <= nowMs || snoozedUntilMs > horizonEnd) continue
                                if (occurrence.my.snoozeCount > snoozeMax) continue
                                result += alarm(routine, date, time, scheduledAtMs, snoozedUntilMs, true)
                                continue
                            }
                        }
                        if (scheduledAtMs <= nowMs || scheduledAtMs > horizonEnd) continue
                        result += alarm(routine, date, time, scheduledAtMs, scheduledAtMs, false)
                    }
                }
                day = day.plusDays(1)
            }
        }
        return result.sortedWith(
            compareBy<RoutinePlannedAlarm> { it.triggerAtMs }
                .thenBy { it.title }
                .thenBy { it.routineId }
                .thenBy { it.time },
        )
    }

    private fun alarm(
        routine: RoutineDto,
        date: String,
        time: String,
        scheduledAtMs: Long,
        triggerAtMs: Long,
        snoozed: Boolean,
    ) = RoutinePlannedAlarm(
        routineId = routine.id,
        title = routine.title,
        category = routine.category,
        date = date,
        time = time,
        scheduledAtMs = scheduledAtMs,
        triggerAtMs = triggerAtMs,
        snoozed = snoozed,
        soundEnabled = routine.soundEnabled,
        vibrateEnabled = routine.vibrateEnabled,
        tz = routine.tz,
    )
}
