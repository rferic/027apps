package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.TodoTaskDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId
import java.util.Locale

/**
 * Planning and due dates in the app (spec 2026-11-29 §6): the instant a pair
 * names in the group's zone (the colour of a card), the label a card shows and
 * the shape of a time. Pure, so no Compose and no device.
 */
class TodoPlanningTest {
    private val madrid = ZoneId.of("Europe/Madrid")

    private fun instant(text: String) = Instant.parse(text)

    @Test
    fun `a deadline without a time ends when its day ends`() {
        // Madrid is UTC+1 in December: the 4th starts at 23:00Z on the 3rd.
        assertFalse(isTodoOverdue("2026-12-03", null, madrid, instant("2026-12-03T22:59:00Z")))
        assertTrue(isTodoOverdue("2026-12-03", null, madrid, instant("2026-12-03T23:00:00Z")))
    }

    @Test
    fun `a deadline with a time turns red at that instant, not at midnight`() {
        // 18:00 in Madrid is 17:00Z.
        assertFalse(isTodoOverdue("2026-12-03", "18:00", madrid, instant("2026-12-03T16:59:00Z")))
        assertTrue(isTodoOverdue("2026-12-03", "18:00", madrid, instant("2026-12-03T17:00:00Z")))
    }

    @Test
    fun `a day that is not a day is never overdue`() {
        assertFalse(isTodoOverdue(null, null, madrid))
        assertFalse(isTodoOverdue("", "18:00", madrid))
        assertFalse(isTodoOverdue("2026-02-31", "18:00", madrid))
        assertNull(todoInstant("2026-02-31", null, madrid, endOfDay = true))
    }

    @Test
    fun `the offset is the one of that day, across the spring change`() {
        // Madrid moves to summer time on 2026-03-29: 08:00 is 07:00Z then 06:00Z.
        val saturday = todoInstant("2026-03-28", "08:00", madrid, endOfDay = false)
        val sunday = todoInstant("2026-03-29", "08:00", madrid, endOfDay = false)
        assertEquals(instant("2026-03-28T07:00:00Z"), saturday)
        assertEquals(instant("2026-03-29T06:00:00Z"), sunday)
    }

    @Test
    fun `a plan counts from the first minute of its day`() {
        val start = todoInstant("2026-12-03", null, madrid, endOfDay = false)
        assertEquals(instant("2026-12-02T23:00:00Z"), start)
    }

    @Test
    fun `only a real clock time is a time`() {
        assertEquals(LocalTime.of(18, 0), todoTime("18:00"))
        assertEquals(LocalTime.of(0, 5), todoTime("00:05"))
        assertNull(todoTime("24:00"))
        assertNull(todoTime("18:60"))
        assertNull(todoTime("8:00"))
        assertNull(todoTime(""))
        assertNull(todoTime(null))
    }

    @Test
    fun `a card shows the day, and the time when it has one`() {
        assertEquals("3 Dec", todoDateLabel("2026-12-03", null, Locale.ENGLISH))
        assertEquals("3 Dec, 18:00", todoDateLabel("2026-12-03", "18:00", Locale.ENGLISH))
        // The profile's language names the month, as the rest of the app does.
        assertTrue(todoDateLabel("2026-12-03", null, Locale.forLanguageTag("es")).startsWith("3 dic"))
        // An unparseable day is shown as it came, never dropped.
        assertEquals("sin fecha", todoDateLabel("sin fecha", null, Locale.ENGLISH))
    }

    @Test
    fun `an end date is shown in the profile's language, and only when it has one`() {
        assertEquals("31 Dec", todoRepeatUntilLabel("2026-12-31", Locale.ENGLISH))
        assertTrue(todoRepeatUntilLabel("2026-12-31", Locale.forLanguageTag("es"))!!.startsWith("31 dic"))
        assertNull(todoRepeatUntilLabel(null, Locale.ENGLISH))
        assertNull(todoRepeatUntilLabel("   ", Locale.ENGLISH))
        // An unparseable day is shown as it came, never dropped.
        assertEquals("sin fecha", todoRepeatUntilLabel("sin fecha", Locale.ENGLISH))
    }

    @Test
    fun `the dto knows a task is planned and the date fields survive decoding`() {
        val task = TodoTaskDto(
            id = "t1",
            groupId = "g1",
            title = "Llamar al seguro",
            plannedOn = "2026-12-03",
            plannedTime = "18:00",
            dueOn = "2026-12-05",
            dueTime = "09:30",
            recurrence = "daily",
            repeatUntil = "2027-01-31",
        )
        assertTrue(task.planned)
        assertTrue(task.periodic)
        assertEquals("18:00", task.plannedTime)
        assertEquals("2027-01-31", task.repeatUntil)
        assertFalse(TodoTaskDto(id = "t2", groupId = "g1", title = "Sin nada").planned)
    }
}
