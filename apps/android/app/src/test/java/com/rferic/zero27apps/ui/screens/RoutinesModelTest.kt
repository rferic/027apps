package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.RoutineCandidateDto
import com.rferic.zero27apps.data.RoutineDto
import com.rferic.zero27apps.data.RoutineOccurrenceDto
import com.rferic.zero27apps.data.RoutinePreferenceDto
import com.rferic.zero27apps.routines.RoutineTimes
import com.rferic.zero27apps.ui.i18n.AppStrings
import java.time.Instant
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Pure rules of Routines in the app: sections, 60-minute missed projection, summary, validation and payloads. */
class RoutinesModelTest {
    private val tz = "Europe/Madrid"

    private fun routine(
        id: String = "r1",
        title: String = "Vitamin",
        times: List<String> = listOf("09:00", "21:00"),
        weekdays: List<Int> = (1..7).toList(),
        startDate: String = "2026-06-01",
        endDate: String? = null,
        tz: String = "Europe/Madrid",
    ) = RoutineDto(
        id = id,
        title = title,
        category = "medication",
        times = times,
        weekdays = weekdays,
        startDate = startDate,
        endDate = endDate,
        tz = tz,
        myPreference = RoutinePreferenceDto(),
    )

    private fun occurrence(
        routineId: String = "r1",
        date: String = "2026-06-15",
        time: String = "09:00",
        state: String = "pending",
        tz: String = "Europe/Madrid",
        title: String = "Vitamin",
    ) = RoutineOccurrenceDto(
        routineId = routineId,
        title = title,
        category = "medication",
        date = date,
        time = time,
        scheduledAt = RoutineTimes.scheduledInstant(date, time, tz).toString(),
        state = state,
    )

    @Test
    fun `sections put due takes now, future later and resolved done`() {
        val early = occurrence(time = "09:00")
        val late = occurrence(time = "21:00")
        val done = occurrence(time = "07:00", state = "done")
        val now = Instant.parse("2026-06-15T07:30:00Z").toEpochMilli() // 09:30 Madrid
        assertEquals(RoutineSection.NOW, routineSection(early, now))
        assertEquals(RoutineSection.LATER, routineSection(late, now))
        assertEquals(RoutineSection.DONE, routineSection(done, now))
        assertEquals(RoutineSection.DONE, routineSection(occurrence(time = "09:00", state = "skipped"), now))
    }

    @Test
    fun `a pending take reads missed exactly at 60 minutes`() {
        val take = occurrence(time = "09:00")
        val scheduled = RoutineTimes.scheduledInstantMillis("2026-06-15", "09:00", tz)
        val before = scheduled + 59 * 60_000L
        val at = scheduled + 60 * 60_000L
        assertEquals("pending", effectiveOccurrenceState(take, before, 60))
        assertEquals("missed", effectiveOccurrenceState(take, at, 60))
        assertEquals(RoutineSection.NOW, routineSection(take, at, 60))
        assertEquals(
            "pending",
            effectiveOccurrenceState(take, scheduled + 89 * 60_000L, 90),
        )
        assertEquals("missed", effectiveOccurrenceState(take, scheduled + 90 * 60_000L, 90))
    }

    @Test
    fun `summary counts done, skipped, missed and pending and computes progress`() {
        val takes = listOf(
            occurrence(time = "07:00", state = "done"),
            occurrence(time = "09:00", state = "done"),
            occurrence(time = "11:00", state = "skipped"),
            occurrence(time = "13:00", state = "missed"),
            occurrence(time = "21:00"),
        )
        val now = Instant.parse("2026-06-15T10:00:00Z").toEpochMilli()
        val summary = routineSummary(takes, now, 60)
        assertEquals(5, summary.total)
        assertEquals(2, summary.done)
        assertEquals(1, summary.skipped)
        assertEquals(1, summary.missed)
        assertEquals(1, summary.pending)
        assertEquals(0.4f, summary.progress, 0.001f)
        assertEquals("2 de 5 hechas", routineSummaryLine(summary, AppStrings.es))
        assertEquals("2 of 5 done", routineSummaryLine(summary, AppStrings.en))
    }

    @Test
    fun `occurrences sort by instant and title`() {
        val rows = listOf(occurrence(time = "21:00"), occurrence(time = "09:00"), occurrence(time = "09:00", title = "A", routineId = "r2"))
        val sorted = sortRoutineOccurrences(rows)
        assertEquals(listOf("09:00", "09:00", "21:00"), sorted.map { it.time })
    }

    @Test
    fun `weekday labels and summaries translate to the locale`() {
        val es = AppStrings.es
        assertEquals(es.routinesDaysEvery, routineWeekdaysSummary((1..7).toList(), es))
        val subset = routineWeekdaysSummary(listOf(1, 3), es)
        assertEquals("${es.routinesWeekdayMon} · ${es.routinesWeekdayWed}", subset)
        assertEquals("Lun · Mié", subset)
        assertTrue(routineTimesSummary(listOf("09:00", "21:00"), "es").contains("·"))
    }

    @Test
    fun `valid draft passes and every invalid case returns its error`() {
        val valid = RoutineDraft(
            title = "Vitamin",
            times = listOf("09:00", "21:00"),
            weekdays = setOf(1, 3, 5),
            startDate = "2026-06-15",
            endDate = "2026-06-30",
            category = "medication",
            notes = "with food",
        )
        assertNull(validateRoutineDraft(valid))
        assertEquals(RoutineDraftError.TITLE_REQUIRED, validateRoutineDraft(valid.copy(title = "  ")))
        assertEquals(RoutineDraftError.TITLE_TOO_LONG, validateRoutineDraft(valid.copy(title = "x".repeat(121))))
        assertEquals(RoutineDraftError.TIMES_EMPTY, validateRoutineDraft(valid.copy(times = emptyList())))
        assertEquals(RoutineDraftError.TIME_INVALID, validateRoutineDraft(valid.copy(times = listOf("24:00"))))
        assertEquals(RoutineDraftError.TIME_INVALID, validateRoutineDraft(valid.copy(times = listOf("9:00"))))
        assertEquals(RoutineDraftError.TIME_DUPLICATE, validateRoutineDraft(valid.copy(times = listOf("09:00", "09:00"))))
        assertEquals(RoutineDraftError.TIMES_TOO_MANY, validateRoutineDraft(valid.copy(times = (0..12).map { "%02d:00".format(it) }), maxTimes = 12))
        assertEquals(RoutineDraftError.WEEKDAYS_EMPTY, validateRoutineDraft(valid.copy(weekdays = emptySet())))
        assertEquals(RoutineDraftError.START_INVALID, validateRoutineDraft(valid.copy(startDate = "2026-02-31")))
        assertEquals(RoutineDraftError.END_BEFORE_START, validateRoutineDraft(valid.copy(endDate = "2026-06-14")))
        assertEquals(RoutineDraftError.NOTES_TOO_LONG, validateRoutineDraft(valid.copy(notes = "n".repeat(2001))))
        // An empty end date means forever; an empty note is valid.
        assertNull(validateRoutineDraft(valid.copy(endDate = "", notes = "")))
    }

    @Test
    fun `bodies follow the API contract including explicit nulls`() {
        val draft = RoutineDraft(
            id = "r1",
            title = "  Vitamin  ",
            times = listOf("21:00", "09:00"),
            weekdays = setOf(5, 1, 3),
            startDate = "2026-06-15",
            endDate = "",
            category = "medication",
            notes = "  ",
            defaultAlarmMode = "notification",
            soundEnabled = false,
            vibrateEnabled = true,
            myAlarmMode = "none",
            courtesyPush = false,
        )
        val create = routineCreateBody(draft)
        assertEquals("Vitamin", create["title"]?.jsonPrimitive?.content)
        assertEquals(listOf("09:00", "21:00"), create["times"]?.jsonArray?.map { it.jsonPrimitive.content })
        assertEquals(listOf(1, 3, 5), create["weekdays"]?.jsonArray?.map { it.jsonPrimitive.content.toInt() })
        assertEquals("2026-06-15", create["startDate"]?.jsonPrimitive?.content)
        assertEquals(JsonNull, create["endDate"])
        assertEquals(JsonNull, create["notes"])
        assertEquals("notification", create["defaultAlarmMode"]?.jsonPrimitive?.content)
        assertEquals("false", create["soundEnabled"]?.jsonPrimitive?.content)
        assertEquals("true", create["vibrateEnabled"]?.jsonPrimitive?.content)
        assertTrue(create.containsKey("endDate"))
        val update = routineUpdateBody(draft.copy(endDate = "2026-12-31", notes = "night"))
        assertEquals("2026-12-31", update["endDate"]?.jsonPrimitive?.content)
        assertEquals("night", update["notes"]?.jsonPrimitive?.content)
        val prefs = routinePreferencesBody("none", false)
        assertEquals("none", prefs["alarm_mode"]?.jsonPrimitive?.content)
        assertEquals("false", prefs["courtesy_push"]?.jsonPrimitive?.content)
        val resolve = routineResolveBody("2026-06-15", "09:00", "done", "2026-06-15T06:00:00Z")
        assertEquals("2026-06-15T06:00:00Z", resolve["marked_at"]?.jsonPrimitive?.content)
        val correct = routineCorrectBody("2026-06-15", "09:00", "skipped", "mistake")
        assertEquals("mistake", correct["note"]?.jsonPrimitive?.content)
        assertFalse(routineCorrectBody("2026-06-15", "09:00", "done", "  ").containsKey("note"))
    }

    @Test
    fun `draft from routine mirrors every field and defaults`() {
        val source = routine(id = "r9", title = "Story", times = listOf("08:15"), weekdays = listOf(2, 4), startDate = "2026-06-10", endDate = "2026-07-01")
            .copy(notes = "read", defaultAlarmMode = "notification", soundEnabled = false, vibrateEnabled = false,
                myPreference = RoutinePreferenceDto(alarmMode = "none", courtesyPush = false))
        val draft = routineDraftFrom(source)
        assertEquals("r9", draft.id)
        assertEquals("read", draft.notes)
        assertEquals("2026-07-01", draft.endDate)
        assertEquals(setOf(2, 4), draft.weekdays)
        assertEquals("none", draft.myAlarmMode)
        assertFalse(draft.courtesyPush)
        assertFalse(draft.soundEnabled)
        assertFalse(draft.vibrateEnabled)
    }

    @Test
    fun `participants search ignores accents and already selected people`() {
        val candidates = listOf(
            RoutineCandidateDto("u2", "Marta Pérez"),
            RoutineCandidateDto("u3", "Luis"),
        )
        assertEquals(listOf("u2"), filterRoutineCandidates(candidates, "perez", setOf("u3")).map { it.id })
        assertEquals(listOf("u3"), filterRoutineCandidates(candidates, "LUI", setOf("u2")).map { it.id })
        assertTrue(filterRoutineCandidates(candidates, "", setOf("u2", "u3")).isEmpty())
    }

    @Test
    fun `creator detection and alarm labels`() {
        val r = routine().copy(
            participants = listOf(
                com.rferic.zero27apps.data.RoutineParticipantDto(userId = "u1", displayName = "Ana", isCreator = true),
                com.rferic.zero27apps.data.RoutineParticipantDto(userId = "u2", displayName = "Luis"),
            ),
        )
        assertTrue(routineIsCreator(r, "u1"))
        assertFalse(routineIsCreator(r, "u2"))
        assertTrue(routineCanManageParticipants(r, "u1"))
        assertFalse(routineCanManageParticipants(r, "u2"))
        assertEquals(AppStrings.en.routinesAlarmInherit, routineAlarmModeLabel("inherit", AppStrings.en))
        assertEquals(AppStrings.es.routinesAlarmFullScreen, routineAlarmModeLabel("full_screen", AppStrings.es))
        assertNotNull(AppStrings.es.routinesLeaveDone)
        assertTrue(JsonPrimitive("x").content.isNotEmpty())
    }
}
