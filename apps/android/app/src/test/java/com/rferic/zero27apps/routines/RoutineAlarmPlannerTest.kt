package com.rferic.zero27apps.routines

import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.data.RoutineOccurrenceDto
import com.rferic.zero27apps.data.RoutinePreferenceDto
import com.rferic.zero27apps.data.RoutineTodayResponseDto
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The 48-hour local queue: active routines only, future takes only, snooze override, no past burst. */
class RoutineAlarmPlannerTest {
    private fun routine(
        id: String = "r1",
        times: List<String> = listOf("09:00", "21:00"),
        weekdays: List<Int> = (1..7).toList(),
        startDate: String = "2026-01-01",
        endDate: String? = null,
        pausedAt: String? = null,
        tz: String = "Europe/Madrid",
        defaultAlarmMode: String = "full_screen",
        myMode: String = "inherit",
        sound: Boolean = true,
        vibrate: Boolean = true,
        state: String = "active",
    ) = RoutineDto(
        id = id,
        title = "Routine $id",
        category = "medication",
        times = times,
        weekdays = weekdays,
        startDate = startDate,
        endDate = endDate,
        tz = tz,
        defaultAlarmMode = defaultAlarmMode,
        soundEnabled = sound,
        vibrateEnabled = vibrate,
        pausedAt = pausedAt,
        state = state,
        myPreference = RoutinePreferenceDto(alarmMode = myMode),
    )

    private fun occurrence(
        routineId: String,
        date: String,
        time: String,
        state: String = "pending",
        snoozeCount: Int = 0,
        snoozedUntil: String? = null,
        dismissedAt: String? = null,
        tz: String = "Europe/Madrid",
    ) = RoutineOccurrenceDto(
        routineId = routineId,
        title = "Routine $routineId",
        category = "medication",
        date = date,
        time = time,
        scheduledAt = RoutineTimes.scheduledInstant(date, time, tz).toString(),
        state = state,
        my = com.rferic.zero27apps.data.RoutineMyStateDto(
            snoozeCount = snoozeCount,
            snoozedUntil = snoozedUntil,
            dismissedAt = dismissedAt,
        ),
    )

    @Test
    fun `builds a 48 hour queue sorted by trigger with only future takes`() {
        val now = Instant.parse("2026-06-15T06:00:00Z").toEpochMilli() // 08:00 Madrid
        val plan = RoutinePlanner.plan(listOf(routine()), null, now)
        // Today 09:00 (07:00Z), today 21:00 (19:00Z), tomorrow 09:00, tomorrow 21:00.
        assertEquals(4, plan.size)
        assertEquals(listOf("2026-06-15" to "09:00", "2026-06-15" to "21:00", "2026-06-16" to "09:00", "2026-06-16" to "21:00"), plan.map { it.date to it.time })
        assertTrue(plan.zipWithNext().all { (a, b) -> a.triggerAtMs <= b.triggerAtMs })
        assertTrue(plan.all { it.triggerAtMs > now && it.triggerAtMs <= now + 48 * 3_600_000L })
    }

    @Test
    fun `paused, finished, out of range and disabled routines do not alarm`() {
        val now = Instant.parse("2026-06-15T06:00:00Z").toEpochMilli()
        val routines = listOf(
            routine(id = "paused", pausedAt = "2026-06-14T10:00:00Z"),
            routine(id = "finished", endDate = "2026-06-14"),
            routine(id = "future", startDate = "2026-07-01"),
            routine(id = "none", defaultAlarmMode = "none"),
            routine(id = "mine-none", myMode = "none"),
            routine(id = "inherit-none", defaultAlarmMode = "none", myMode = "inherit"),
        )
        assertTrue(RoutinePlanner.plan(routines, null, now).isEmpty())
    }

    @Test
    fun `weekdays filter keeps only the chosen days`() {
        // 2026-06-15 is Monday; choose Wednesdays only.
        val now = Instant.parse("2026-06-15T06:00:00Z").toEpochMilli()
        val plan = RoutinePlanner.plan(listOf(routine(times = listOf("07:30"), weekdays = listOf(3))), null, now)
        assertEquals(listOf("2026-06-17"), plan.map { it.date })
    }

    @Test
    fun `resolved, dismissed and snoozed takes follow the snapshot`() {
        val now = Instant.parse("2026-06-15T06:00:00Z").toEpochMilli()
        val today = RoutineTodayResponseDto(
            date = "2026-06-15",
            occurrences = listOf(
                occurrence("r1", "2026-06-15", "09:00", state = "done"),
                occurrence("r1", "2026-06-15", "21:00", dismissedAt = "2026-06-15T06:30:00Z"),
            ),
        )
        val plan = RoutinePlanner.plan(listOf(routine()), today, now)
        assertEquals(listOf("2026-06-16" to "09:00", "2026-06-16" to "21:00"), plan.map { it.date to it.time })
    }

    @Test
    fun `a personal snooze substitutes snoozed_until for the take hour`() {
        val now = Instant.parse("2026-06-15T06:00:00Z").toEpochMilli()
        val snoozedUntil = "2026-06-15T07:10:00Z"
        val today = RoutineTodayResponseDto(
            date = "2026-06-15",
            occurrences = listOf(
                occurrence("r1", "2026-06-15", "09:00", snoozeCount = 1, snoozedUntil = snoozedUntil),
            ),
        )
        val plan = RoutinePlanner.plan(listOf(routine(times = listOf("09:00"))), today, now, snoozeMax = 3)
        assertEquals(2, plan.size)
        assertTrue(plan.first().snoozed)
        assertEquals(Instant.parse(snoozedUntil).toEpochMilli(), plan.first().triggerAtMs)
        assertEquals("09:00", plan.first().time)
        assertEquals("2026-06-16", plan[1].date)
        assertFalse(plan[1].snoozed)
    }

    @Test
    fun `boot after the phone was off never fires a burst of past takes`() {
        // 23:00 local; today's times are past except none, tomorrow 00:30 comes next.
        val now = Instant.parse("2026-06-15T21:00:00Z").toEpochMilli() // 23:00 Madrid
        val plan = RoutinePlanner.plan(listOf(routine(times = listOf("00:30", "09:00", "21:00"))), null, now)
        assertTrue(plan.none { it.date == "2026-06-15" })
        assertEquals("2026-06-16" to "00:30", plan.first().date to plan.first().time)
        assertTrue(plan.all { it.triggerAtMs > now })
    }

    @Test
    fun `DST gap take is armed at the first valid instant`() {
        val now = Instant.parse("2026-03-28T23:00:00Z").toEpochMilli()
        val plan = RoutinePlanner.plan(
            listOf(routine(times = listOf("02:30"), startDate = "2026-03-28", endDate = "2026-03-29")),
            null,
            now,
        )
        assertEquals(1, plan.size)
        assertEquals("2026-03-29", plan.single().date)
        assertEquals("02:30", plan.single().time)
        assertEquals(Instant.parse("2026-03-29T01:00:00Z").toEpochMilli(), plan.single().scheduledAtMs)
    }

    @Test
    fun `alarm carries sound and vibration of the routine`() {
        val now = Instant.parse("2026-06-15T06:00:00Z").toEpochMilli()
        val plan = RoutinePlanner.plan(
            listOf(routine(times = listOf("09:00"), sound = false, vibrate = true)),
            null,
            now,
        )
        assertFalse(plan.first().soundEnabled)
        assertTrue(plan.first().vibrateEnabled)
        assertEquals(RoutineChannels.ALARM_VIBRATE, RoutineAlarmPolicy.channelId(plan.first().soundEnabled, plan.first().vibrateEnabled))
    }
}
