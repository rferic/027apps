package com.rferic.zero27apps.routines

import com.rferic.zero27apps.data.RoutineDto
import java.io.File
import java.time.Instant
import java.time.LocalDate
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * `scheduledInstant` in Kotlin must resolve the exact same shared DST case
 * table as the TypeScript domain (`packages/routines/src/domain/dst-cases.json`):
 * normal times, spring-forward gap (first valid instant after the jump),
 * fall-back overlap (first occurrence only) and zone changes.
 */
class RoutineAlarmMathTest {
    @Serializable
    private data class DstCase(
        val name: String,
        val kind: String = "",
        val date: String,
        val time: String,
        val tz: String,
        val expected: String,
    )

    private fun casesFile(): File {
        val candidates = listOf(
            "../../../packages/routines/src/domain/dst-cases.json",
            "../../../../packages/routines/src/domain/dst-cases.json",
            "../packages/routines/src/domain/dst-cases.json",
            "packages/routines/src/domain/dst-cases.json",
        ).map { File(it) }
        return candidates.firstOrNull { it.isFile }
            ?: error("dst-cases.json not found from ${File(".").absolutePath}")
    }

    @Test
    fun `every shared DST case resolves to the expected UTC instant`() {
        val json = Json { ignoreUnknownKeys = true }
        val cases = json.decodeFromString<List<DstCase>>(casesFile().readText())
        assertTrue("the shared table must not be empty", cases.size >= 20)
        for (case in cases) {
            val actual = RoutineTimes.scheduledInstant(case.date, case.time, case.tz)
            assertEquals(case.name, Instant.parse(case.expected), actual)
        }
    }

    @Test
    fun `gap lands on the first valid instant, not java time's shifted wall clock`() {
        // Madrid 2026-03-29 02:30 does not exist: 03:00 local (01:00Z).
        val gap = RoutineTimes.scheduledInstant("2026-03-29", "02:30", "Europe/Madrid")
        assertEquals(Instant.parse("2026-03-29T01:00:00Z"), gap)
    }

    @Test
    fun `overlap fires once at the first occurrence`() {
        val overlap = RoutineTimes.scheduledInstant("2026-10-25", "02:30", "Europe/Madrid")
        assertEquals(Instant.parse("2026-10-25T00:30:00Z"), overlap)
        assertTrue(overlap < RoutineTimes.scheduledInstant("2026-10-25", "03:00", "Europe/Madrid"))
    }

    @Test
    fun `routine applies on respects pause, range inclusive and ISO weekdays`() {
        val routine = RoutineDto(
            id = "r1",
            title = "Dose",
            startDate = "2026-12-28",
            endDate = "2026-12-30",
            weekdays = listOf(1, 3, 5),
            tz = "Europe/Madrid",
        )
        // 2026-12-28 is a Monday, 29 Tuesday, 30 Wednesday.
        assertTrue(RoutineTimes.routineAppliesOn(routine, LocalDate.parse("2026-12-28")))
        assertFalse(RoutineTimes.routineAppliesOn(routine, LocalDate.parse("2026-12-29")))
        assertTrue(RoutineTimes.routineAppliesOn(routine, LocalDate.parse("2026-12-30")))
        assertFalse(RoutineTimes.routineAppliesOn(routine, LocalDate.parse("2026-12-31")))
        assertFalse(RoutineTimes.routineAppliesOn(routine.copy(pausedAt = "2026-12-28T08:00:00Z"), LocalDate.parse("2026-12-28")))
        assertFalse(RoutineTimes.routineAppliesOn(routine.copy(startDate = "2026-12-29"), LocalDate.parse("2026-12-28")))
        // Sunday is 7 in ISO-8601.
        assertEquals(7, RoutineTimes.isoWeekday(LocalDate.parse("2026-12-27")))
    }

    @Test
    fun `local date and time follow the routine timezone, not the device`() {
        val instant = Instant.parse("2026-06-15T23:30:00Z").toEpochMilli()
        assertEquals("2026-06-16", RoutineTimes.localDateIn("Europe/Madrid", instant).toString())
        assertEquals("01:30", RoutineTimes.localTimeIn("Europe/Madrid", instant))
        assertEquals("2026-06-15", RoutineTimes.localDateIn("America/New_York", instant).toString())
    }
}
