package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.DateCatalogueResponse
import com.rferic.zero27apps.data.DateCatalogueSourceDto
import com.rferic.zero27apps.data.DateCategoryDto
import com.rferic.zero27apps.data.DateCategoryViewDto
import com.rferic.zero27apps.data.DateEventDto
import com.rferic.zero27apps.data.DateGroupDto
import com.rferic.zero27apps.data.DateParticipantDto
import com.rferic.zero27apps.data.DateReminderDto
import com.rferic.zero27apps.data.DateSourceDto
import com.rferic.zero27apps.ui.i18n.AppStrings
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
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
import java.time.LocalDate

/**
 * Pure rules of the Dates module in the app: the three time shapes and their
 * validation (the same rules as the API), reminder limits, the payloads the
 * app sends, calendar occupancy in the event's time zone, formatting and the
 * source-projection restrictions.
 */
class DatesModelTest {
    private val en = AppStrings.en
    private val es = AppStrings.es
    private val madrid = "Europe/Madrid"

    private fun event(
        id: String = "ev-1",
        title: String = "Dentist",
        kind: String = "reminder",
        recurrence: String = "none",
        allDay: Boolean = false,
        startsOn: String? = null,
        endsOn: String? = null,
        startsAt: String = "2026-12-25T09:00:00Z",
        endsAt: String? = null,
        tz: String = madrid,
        notes: String? = null,
        reminders: List<DateReminderDto> = emptyList(),
        participants: List<DateParticipantDto> = emptyList(),
        source: DateSourceDto? = null,
        createdBy: String? = "u-1",
        lastEditedBy: String? = null,
        lastEditedAt: String? = null,
    ) = DateEventDto(
        id = id,
        title = title,
        kind = kind,
        recurrence = recurrence,
        allDay = allDay,
        startsOn = startsOn,
        endsOn = endsOn,
        startsAt = startsAt,
        endsAt = endsAt,
        tz = tz,
        notes = notes,
        reminders = reminders,
        participants = participants,
        source = source,
        createdBy = createdBy,
        lastEditedBy = lastEditedBy,
        lastEditedAt = lastEditedAt,
    )

    @Test
    fun `the persisted fields name the three time shapes`() {
        assertEquals(DateTimeShape.ALL_DAY, timeShapeOf(event(allDay = true, startsOn = "2026-12-25", startsAt = "2026-12-25T08:00:00Z")))
        assertEquals(DateTimeShape.TIMED, timeShapeOf(event(allDay = false, startsAt = "2026-12-25T09:00:00Z")))
        assertEquals(DateTimeShape.RANGE, timeShapeOf(event(allDay = false, startsAt = "2026-12-25T09:00:00Z", endsAt = "2026-12-25T10:00:00Z")))
    }

    @Test
    fun `all-day accepts a single day or a later end date and rejects an earlier one`() {
        val valid = DateEventDraft(title = "Birthday", shape = DateTimeShape.ALL_DAY, startsOn = "2026-12-25")
        assertNull(validateDateDraft(valid, madrid, source = false))

        val range = valid.copy(endsOn = "2026-12-27")
        assertNull(validateDateDraft(range, madrid, source = false))

        val backwards = valid.copy(endsOn = "2026-12-24")
        assertEquals(DateDraftError.END_BEFORE_START, validateDateDraft(backwards, madrid, source = false))

        assertEquals(DateDraftError.START_INVALID, validateDateDraft(valid.copy(startsOn = "2026-02-31"), madrid, source = false))
        assertEquals(DateDraftError.START_INVALID, validateDateDraft(valid.copy(startsOn = ""), madrid, source = false))
        assertEquals(DateDraftError.END_INVALID, validateDateDraft(valid.copy(endsOn = "soon"), madrid, source = false))
    }

    @Test
    fun `timed requires a valid local date and time`() {
        val valid = DateEventDraft(
            title = "Call",
            shape = DateTimeShape.TIMED,
            startsDate = "2026-12-25",
            startsTime = "09:30",
            endsDate = "2026-12-26",
            endsTime = "10:00",
        )
        assertNull(validateDateDraft(valid, madrid, source = false))
        assertEquals(DateDraftError.START_INVALID, validateDateDraft(valid.copy(startsTime = "24:00"), madrid, source = false))
        assertEquals(DateDraftError.START_INVALID, validateDateDraft(valid.copy(startsDate = ""), madrid, source = false))
        // A stale end in the draft is ignored when the chosen shape has no end.
        assertNull(validateDateDraft(valid.copy(endsDate = "bogus"), madrid, source = false))
    }

    @Test
    fun `a range requires an end strictly after its start`() {
        val valid = DateEventDraft(
            title = "Trip",
            shape = DateTimeShape.RANGE,
            startsDate = "2026-12-25",
            startsTime = "09:00",
            endsDate = "2026-12-25",
            endsTime = "10:00",
        )
        assertNull(validateDateDraft(valid, madrid, source = false))
        assertEquals(
            DateDraftError.END_BEFORE_START,
            validateDateDraft(valid.copy(endsTime = "09:00"), madrid, source = false),
        )
        assertEquals(
            DateDraftError.END_BEFORE_START,
            validateDateDraft(valid.copy(endsDate = "2026-12-24"), madrid, source = false),
        )
        assertEquals(
            DateDraftError.END_INVALID,
            validateDateDraft(valid.copy(endsTime = "9:00"), madrid, source = false),
        )
    }

    @Test
    fun `birthdays and anniversaries must be all-day, matching the API recurrence rule`() {
        val timed = DateEventDraft(
            title = "Birthday",
            kind = "birthday",
            shape = DateTimeShape.TIMED,
            startsDate = "2026-12-25",
            startsTime = "09:00",
        )
        assertEquals(DateDraftError.KIND_REQUIRES_ALL_DAY, validateDateDraft(timed, madrid, source = false))
        val allDay = timed.copy(shape = DateTimeShape.ALL_DAY, startsOn = "1985-04-12")
        assertNull(validateDateDraft(allDay, madrid, source = false))
    }

    @Test
    fun `title and notes follow the API length rules`() {
        val base = DateEventDraft(title = "Event", shape = DateTimeShape.ALL_DAY, startsOn = "2026-12-25")
        assertEquals(DateDraftError.TITLE_REQUIRED, validateDateDraft(base.copy(title = "   "), madrid, source = false))
        assertEquals(DateDraftError.TITLE_TOO_LONG, validateDateDraft(base.copy(title = "x".repeat(121)), madrid, source = false))
        assertEquals(DateDraftError.NOTES_TOO_LONG, validateDateDraft(base.copy(notes = "x".repeat(2001)), madrid, source = false))
    }

    @Test
    fun `reminders validate range, duplicates and the five-reminder maximum`() {
        val base = DateEventDraft(
            title = "Event",
            shape = DateTimeShape.ALL_DAY,
            startsOn = "2026-12-25",
            reminders = listOf(DateReminderInput("2", "hours")),
        )
        assertNull(validateDateDraft(base, madrid, source = false))
        assertNull(validateDateDraft(base.copy(reminders = base.reminders + DateReminderInput("", "days")), madrid, source = false))

        assertEquals(
            DateDraftError.REMINDER_DUPLICATE,
            validateDateDraft(base.copy(reminders = base.reminders + DateReminderInput("2", "hours")), madrid, source = false),
        )
        assertEquals(
            DateDraftError.REMINDER_VALUE,
            validateDateDraft(base.copy(reminders = listOf(DateReminderInput("0", "days"))), madrid, source = false),
        )
        assertEquals(
            DateDraftError.REMINDER_VALUE,
            validateDateDraft(base.copy(reminders = listOf(DateReminderInput("366", "days"))), madrid, source = false),
        )
        assertEquals(
            DateDraftError.REMINDER_VALUE,
            validateDateDraft(base.copy(reminders = listOf(DateReminderInput("two", "days"))), madrid, source = false),
        )
        assertEquals(
            DateDraftError.REMINDER_UNIT,
            validateDateDraft(base.copy(reminders = listOf(DateReminderInput("2", "weeks"))), madrid, source = false),
        )
        val six = (1..6).map { DateReminderInput("$it", "days") }
        assertEquals(
            DateDraftError.REMINDER_TOO_MANY,
            validateDateDraft(base.copy(reminders = six), madrid, source = false),
        )
    }

    @Test
    fun `local date and time resolve in the event timezone, across summer time`() {
        assertEquals("2026-12-25T08:00:00Z", instantFromLocal("2026-12-25", "09:00", madrid))
        assertEquals("2026-07-25T07:00:00Z", instantFromLocal("2026-07-25", "09:00", madrid))
        assertNull(instantFromLocal("2026-02-31", "09:00", madrid))
        assertNull(instantFromLocal("2026-12-25", "25:00", madrid))
        assertEquals("2026-12-25" to "09:00", localInstantParts("2026-12-25T08:00:00Z", madrid))
        assertNull(localInstantParts("not a date", madrid))
    }

    @Test
    fun `create payload uses exactly the chosen time shape and skips blank notes`() {
        val allDay = DateEventDraft(
            title = "  Birthday  ",
            kind = "birthday",
            shape = DateTimeShape.ALL_DAY,
            startsOn = "2026-12-25",
            endsOn = "2026-12-26",
            notes = "   ",
            reminders = listOf(DateReminderInput("1", "days"), DateReminderInput("", "days")),
            participants = listOf(DateParticipantInput("u-2", "Ana"), DateParticipantInput(null, "Grandma")),
        )
        val body = dateCreatePayload(allDay, madrid)
        assertEquals("Birthday", body.text("title"))
        assertEquals("birthday", body.text("kind"))
        assertEquals(true, body.bool("allDay"))
        assertEquals("2026-12-25", body.text("startsOn"))
        assertEquals("2026-12-26", body.text("endsOn"))
        assertNull(body["startsAt"])
        assertNull(body["endsAt"])
        assertNull(body["notes"])
        val reminder = body.array("reminders").single().jsonObject
        assertEquals(1, reminder.text("value")?.toInt())
        assertEquals("days", reminder.text("unit"))
        val participants = body.array("participants")
        assertEquals("u-2", participants[0].jsonObject.text("user_id"))
        assertNull(participants[0].jsonObject["display_name"])
        assertNull(participants[1].jsonObject["user_id"])
        assertEquals("Grandma", participants[1].jsonObject.text("display_name"))

        val timed = DateEventDraft(
            title = "Call",
            shape = DateTimeShape.TIMED,
            startsDate = "2026-12-25",
            startsTime = "09:30",
            startsOn = "1999-01-01",
            endsOn = "1999-01-02",
        )
        val timedBody = dateCreatePayload(timed, madrid)
        assertEquals(false, timedBody.bool("allDay"))
        assertEquals("2026-12-25T08:30:00Z", timedBody.text("startsAt"))
        assertNull(timedBody["startsOn"])
        assertNull(timedBody["endsOn"])
        assertNull(timedBody["endsAt"])

        val range = timed.copy(shape = DateTimeShape.RANGE, endsDate = "2026-12-25", endsTime = "11:00")
        val rangeBody = dateCreatePayload(range, madrid)
        assertEquals("2026-12-25T08:30:00Z", rangeBody.text("startsAt"))
        assertEquals("2026-12-25T10:00:00Z", rangeBody.text("endsAt"))
        assertNull(rangeBody["endsOn"])
    }

    @Test
    fun `an update switching shape sends explicit nulls and always sends allDay`() {
        val allDay = event(allDay = true, startsOn = "2026-12-25", startsAt = "2026-12-25T08:00:00Z")
        val draft = draftFromEvent(allDay).copy(
            shape = DateTimeShape.TIMED,
            startsDate = "2026-12-26",
            startsTime = "18:00",
            notes = "",
        )
        val body = dateUpdatePayload(draft, allDay, madrid, includeParticipants = true)
        // allDay=false must be present, or the server would keep the old all-day shape.
        assertEquals(JsonPrimitive(false), body["allDay"])
        assertEquals("2026-12-26T17:00:00Z", body.text("startsAt"))
        assertEquals(JsonNull, body["endsAt"])
        assertEquals(JsonNull, body["startsOn"])
        assertEquals(JsonNull, body["endsOn"])
        assertEquals(JsonNull, body["notes"])

        val back = dateUpdatePayload(
            draftFromEvent(
                event(
                    allDay = false,
                    startsOn = null,
                    startsAt = "2026-12-26T17:00:00Z",
                    endsAt = "2026-12-26T18:00:00Z",
                ),
            ).copy(shape = DateTimeShape.ALL_DAY, startsOn = "2026-12-27", endsOn = ""),
            event(
                allDay = false,
                startsAt = "2026-12-26T17:00:00Z",
                endsAt = "2026-12-26T18:00:00Z",
            ),
            madrid,
            includeParticipants = true,
        )
        assertEquals(JsonPrimitive(true), back["allDay"])
        assertEquals("2026-12-27", back.text("startsOn"))
        assertEquals(JsonNull, back["endsOn"])
        assertEquals(JsonNull, back["startsAt"])
        assertEquals(JsonNull, back["endsAt"])
    }

    @Test
    fun `a non-creator update omits participants so the API does not refuse it`() {
        val current = event(
            allDay = true,
            startsOn = "2026-12-25",
            startsAt = "2026-12-25T08:00:00Z",
            participants = listOf(DateParticipantDto("p1", "Ana", "u-2", 0)),
        )
        val body = dateUpdatePayload(draftFromEvent(current), current, madrid, includeParticipants = false)
        assertNull(body["participants"])
        val creatorBody = dateUpdatePayload(draftFromEvent(current), current, madrid, includeParticipants = true)
        assertEquals("u-2", creatorBody.array("participants").single().jsonObject.text("user_id"))
    }

    @Test
    fun `a source update never carries a date field and keeps title and reminders editable`() {
        val source = event(
            kind = "source",
            allDay = true,
            startsOn = "2026-12-25",
            startsAt = "2026-12-25T08:00:00Z",
            source = DateSourceDto("papers", "d-1", "expires_on"),
            reminders = listOf(DateReminderDto(1, "days")),
        )
        val draft = draftFromEvent(source).copy(
            title = "Passport renewed",
            reminders = listOf(DateReminderInput("3", "days")),
            shape = DateTimeShape.RANGE,
            startsDate = "not a date",
        )
        assertNull(validateDateDraft(draft, madrid, source = true))
        val body = dateUpdatePayload(draft, source, madrid, includeParticipants = true)
        for (field in listOf("allDay", "startsOn", "endsOn", "startsAt", "endsAt", "kind")) {
            assertFalse("source update must not send $field", body.containsKey(field))
        }
        assertEquals("Passport renewed", body.text("title"))
        assertEquals("3", body.array("reminders").single().jsonObject.text("value"))
    }

    @Test
    fun `a month grid is Monday first and events occupy every day of their range`() {
        val grid = monthGrid("2026-12")
        assertEquals(35, grid.size)
        assertNull(grid.first())
        assertEquals("2026-12-01", grid[1])
        assertEquals("2026-12-31", grid[31])

        val allDayRange = event(
            allDay = true,
            startsOn = "2026-12-30",
            endsOn = "2027-01-02",
            startsAt = "2026-12-30T08:00:00Z",
        )
        assertEquals(listOf("2026-12-30", "2026-12-31"), eventDaysInMonth(allDayRange, "2026-12"))
        assertEquals(listOf("2027-01-01", "2027-01-02"), eventDaysInMonth(allDayRange, "2027-01"))

        val single = event(allDay = true, startsOn = "2026-12-25", startsAt = "2026-12-25T08:00:00Z")
        assertEquals(listOf("2026-12-25"), eventDaysInMonth(single, "2026-12"))
        assertTrue(eventDaysInMonth(single, "2026-11").isEmpty())
    }

    @Test
    fun `a yearly event projects its month and day and clamps 29 February to the 28th`() {
        val birthday = event(
            kind = "birthday",
            recurrence = "yearly",
            allDay = true,
            startsOn = "2000-02-29",
            startsAt = "2026-02-28T08:00:00Z",
        )
        assertEquals(listOf("2027-02-28"), eventDaysInMonth(birthday, "2027-02"))
        assertEquals(listOf("2028-02-29"), eventDaysInMonth(birthday, "2028-02"))
        assertTrue(eventDaysInMonth(birthday, "2027-03").isEmpty())
    }

    @Test
    fun `a timed range occupies each local day it crosses in its own timezone`() {
        // 22:30 to 01:30 in Madrid (UTC+1 in December): 21:30Z to 00:30Z.
        val night = event(
            allDay = false,
            startsAt = "2026-12-24T21:30:00Z",
            endsAt = "2026-12-25T00:30:00Z",
            tz = madrid,
        )
        assertEquals(listOf("2026-12-24", "2026-12-25"), eventDaysInMonth(night, "2026-12"))
        val single = event(allDay = false, startsAt = "2026-12-24T21:30:00Z", endsAt = null, tz = madrid)
        assertEquals(listOf("2026-12-24"), eventDaysInMonth(single, "2026-12"))
    }

    @Test
    fun `events are grouped by day for the month view`() {
        val a = event(id = "a", allDay = true, startsOn = "2026-12-25", startsAt = "2026-12-25T08:00:00Z")
        val b = event(id = "b", allDay = false, startsAt = "2026-12-25T09:00:00Z")
        val grouped = eventsByDay(listOf(a, b), "2026-12")
        assertEquals(listOf("a", "b"), grouped["2026-12-25"]?.map { it.id })
        assertNull(grouped["2026-12-26"])
    }

    @Test
    fun `time summaries and reminder labels follow the event timezone and language`() {
        val singleDay = event(allDay = true, startsOn = "2026-12-25", startsAt = "2026-12-25T08:00:00Z")
        val enSummary = eventTimeSummary(singleDay, "en", en)
        assertTrue(enSummary.contains("25"))
        assertTrue(enSummary.contains("Dec"))
        assertTrue(enSummary.contains("2026"))
        assertTrue(enSummary.startsWith(en.datesAllDayOn.substringBefore("{date}").trim()))

        val multiDay = singleDay.copy(endsOn = "2026-12-27")
        assertTrue(eventTimeSummary(multiDay, "en", en).startsWith("All day from"))

        val timed = event(allDay = false, startsAt = "2026-12-25T08:00:00Z", tz = madrid)
        assertTrue(eventTimeSummary(timed, "en", en).contains("09:00"))

        val range = timed.copy(endsAt = "2026-12-25T10:00:00Z")
        assertTrue(eventTimeSummary(range, "en", en).startsWith("From"))

        assertEquals("1 day before", reminderLabel(DateReminderDto(1, "days"), en))
        assertEquals("2 days before", reminderLabel(DateReminderDto(2, "days"), en))
        assertEquals("1 hour before", reminderLabel(DateReminderDto(1, "hours"), en))
        assertEquals("3 hours before", reminderLabel(DateReminderDto(3, "hours"), en))
        assertEquals("2 días antes", reminderLabel(DateReminderDto(2, "days"), es))
    }

    @Test
    fun `last edited resolves the editor name from you, participants or the people list`() {
        val edited = event(
            lastEditedBy = "u-2",
            lastEditedAt = "2026-12-20T10:00:00Z",
            participants = listOf(DateParticipantDto("p1", "Ana", "u-2", 0)),
        )
        val text = lastEditedText(edited, userId = "u-1", people = emptyMap(), locale = "en", strings = en)
        assertNotNull(text)
        assertTrue(text!!.contains("Ana"))
        assertEquals(
            "You",
            editorName(edited.copy(lastEditedBy = "u-1"), "u-1", emptyMap(), en),
        )
        assertEquals(
            "Bea",
            editorName(edited.copy(lastEditedBy = "u-3"), "u-1", mapOf("u-3" to "Bea"), en),
        )
        assertNull(lastEditedText(edited.copy(lastEditedAt = null), "u-1", emptyMap(), "en", en))
    }

    @Test
    fun `a new draft starts all-day today and editing reads the event local values back`() {
        val fresh = newDateDraft(madrid, LocalDate.of(2026, 12, 21))
        assertEquals("2026-12-21", fresh.startsOn)
        assertEquals(DateTimeShape.ALL_DAY, fresh.shape)
        assertEquals("reminder", fresh.kind)

        val timed = event(
            allDay = false,
            startsAt = "2026-12-25T08:00:00Z",
            endsAt = "2026-12-25T10:00:00Z",
            tz = madrid,
            notes = "Bring card",
            reminders = listOf(DateReminderDto(2, "hours")),
        )
        val draft = draftFromEvent(timed)
        assertEquals(DateTimeShape.RANGE, draft.shape)
        assertEquals("2026-12-25", draft.startsDate)
        assertEquals("09:00", draft.startsTime)
        assertEquals("2026-12-25", draft.endsDate)
        assertEquals("11:00", draft.endsTime)
        assertEquals("Bring card", draft.notes)
        assertEquals("2", draft.reminders.single().value)
        assertEquals("hours", draft.reminders.single().unit)
    }

    @Test
    fun `kind labels and source module names are localised`() {
        assertEquals("Birthday", kindLabel("birthday", en))
        assertEquals("Cumpleaños", kindLabel("birthday", es))
        assertEquals("Linked event", kindLabel("source", en))
        assertEquals("Owe No", sourceModuleLabel("owe-no"))
        assertEquals("Papers", sourceModuleLabel("papers"))
    }

    @Test
    fun `catalogue options carry grouped labels, colours and icons with source apart`() {
        val options = toDateCatalogueOptions(
            DateCatalogueResponse(
                locale = "es",
                groups = listOf(
                    DateGroupDto("family", "Familia", 1, "rose", "users"),
                    DateGroupDto("home_life", "Casa y vida", 5, "amber", "home"),
                ),
                categories = listOf(
                    DateCategoryDto("bill", "home_life", "Recibo/Pago", 13, "amber", "receipt"),
                    DateCategoryDto("birthday", "family", "Cumpleaños", 1, "rose", "cake"),
                ),
                source = DateCatalogueSourceDto("source", "Evento enlazado", "slate", "link"),
            ),
        )
        assertTrue(options.loaded)
        assertEquals(listOf("family", "home_life"), options.groups.map { it.key })
        assertEquals(listOf("birthday", "bill"), options.categories.map { it.key })
        assertEquals("Recibo/Pago", dateCategoryLabel("bill", es, options))
        assertEquals("Evento enlazado", dateCategoryLabel("source", es, options))
        assertEquals("Familia", options.groups.first().label)
    }

    @Test
    fun `category style prefers the API projection and falls back to the catalogue`() {
        val options = toDateCatalogueOptions(
            DateCatalogueResponse(
                categories = listOf(
                    DateCategoryDto("trip", "leisure_travel", "Viaje", 10, "sky", "plane"),
                ),
                source = DateCatalogueSourceDto("source", "Linked event", "slate", "link"),
            ),
        )
        assertEquals(
            DateStyle("amber", "receipt"),
            dateCategoryStyle(
                "trip",
                DateCategoryViewDto("trip", "leisure_travel", "amber", "receipt", "amber", "home"),
                options,
            ),
        )
        assertEquals(
            DateStyle("sky", "plane"),
            dateCategoryStyle("trip", null, options),
        )
        assertEquals(DateStyle("slate", "link"), dateCategoryStyle("source", null, options))
        assertEquals(DateStyle("", ""), dateCategoryStyle("unknown", null, options))

        val timed = DateEventDraft(
            title = "Viaje",
            kind = "trip",
            shape = DateTimeShape.TIMED,
            startsDate = "2026-12-25",
            startsTime = "09:00",
        )
        assertNull(validateDateDraft(timed, madrid, source = false))
        assertEquals(
            DateDraftError.KIND_REQUIRES_ALL_DAY,
            validateDateDraft(timed.copy(kind = "birthday"), madrid, source = false),
        )
    }

    @Test
    fun `present kinds follow the catalogue order with source last`() {
        val options = toDateCatalogueOptions(
            DateCatalogueResponse(
                categories = listOf(
                    DateCategoryDto("birthday", "family", "Birthday", 1, "rose", "cake"),
                    DateCategoryDto("trip", "leisure_travel", "Trip", 10, "sky", "plane"),
                ),
            ),
        )
        val events = listOf(
            event(id = "a", kind = "source"),
            event(id = "b", kind = "trip"),
            event(id = "c", kind = "birthday"),
        )
        assertEquals(listOf("birthday", "trip", "source"), presentDateKinds(events, options))
    }

    @Test
    fun `an update carries the category for local events and never for a source`() {
        val local = event(allDay = true, startsOn = "2026-12-25", startsAt = "2026-12-25T08:00:00Z")
        val localDraft = draftFromEvent(local).copy(kind = "home")
        val localBody = dateUpdatePayload(localDraft, local, madrid)
        assertEquals("home", localBody.text("kind"))

        val source = event(kind = "source", allDay = true, startsOn = "2026-12-25", startsAt = "2026-12-25T08:00:00Z")
        val sourceBody = dateUpdatePayload(draftFromEvent(source), source, madrid)
        assertNull(sourceBody["kind"])
    }

    @Test
    fun `type search filters categories by label and group ignoring accents and case`() {
        val groups = listOf(
            DateGroupOption("family", "Familia", 1, "rose", "heart"),
            DateGroupOption("travel", "Ocio y viajes", 2, "sky", "plane"),
        )
        val categories = listOf(
            DateCategoryOption("birthday", "family", "Cumpleaños", 1, "rose", "cake"),
            DateCategoryOption("anniversary", "family", "Aniversario", 2, "rose", "heart"),
            DateCategoryOption("trip", "travel", "Viaje", 3, "sky", "plane"),
        )

        assertEquals(
            listOf("birthday", "anniversary", "trip"),
            searchDateCategories("", categories, groups).flatMap { it.categories }.map { it.key },
        )
        assertEquals(
            listOf("birthday"),
            searchDateCategories("CUMpleanos", categories, groups).single().categories.map { it.key },
        )
        // A matching group label lists every category in that group.
        val byGroup = searchDateCategories("ocio", categories, groups).single()
        assertEquals("travel", byGroup.group.key)
        assertEquals(listOf("trip"), byGroup.categories.map { it.key })
        val family = searchDateCategories("familia", categories, groups).single()
        assertEquals(listOf("birthday", "anniversary"), family.categories.map { it.key })
        assertTrue(searchDateCategories("zzz", categories, groups).isEmpty())
    }

    @Test
    fun `date draft values round trip through the picker millis in UTC`() {
        assertEquals("2026-12-13", calendarDateFromPickerMillis(calendarDateToPickerMillis("2026-12-13")))
        assertNull(calendarDateToPickerMillis(""))
        assertNull(calendarDateToPickerMillis("2026-02-31"))
        assertEquals("", calendarDateFromPickerMillis(null))
        assertEquals("09:05", clockTimeText(9, 5))
        assertEquals("00:00", clockTimeText(0, 0))
        assertEquals("23:59", clockTimeText(23, 59))
    }

    @Test
    fun `calendar day announcements name the full date and event count`() {
        val full = formatCalendarDateFull("2026-12-24", "es")
        assertTrue(full.contains("2026"))
        assertTrue(full.contains("24"))
        assertEquals(full, dateDayDescription("2026-12-24", 0, "es", es))
        assertEquals("$full, 1 evento", dateDayDescription("2026-12-24", 1, "es", es))
        assertEquals("$full, 3 eventos", dateDayDescription("2026-12-24", 3, "es", es))
        assertTrue(dateDayDescription("2026-12-24", 1, "en", en).endsWith(", 1 event"))
        assertTrue(dateDayDescription("2026-12-24", 2, "en", en).endsWith(", 2 events"))
    }

    @Test
    fun `the calendar opens on today in the current month or the first event day`() {
        val events = listOf(
            event(id = "a", allDay = true, startsOn = "2026-04-12", startsAt = "2026-04-12T08:00:00Z"),
            event(id = "b", allDay = true, startsOn = "2026-04-20", startsAt = "2026-04-20T08:00:00Z"),
        )
        val grouped = eventsByDay(events, "2026-04")
        assertEquals("2026-04-15", defaultMonthDay("2026-04", grouped, "2026-04-15"))
        assertEquals("2026-04-12", defaultMonthDay("2026-04", grouped, "2026-05-02"))
        assertEquals("2026-05-01", defaultMonthDay("2026-05", emptyMap(), "2026-04-15"))
    }

    private fun JsonObject.text(key: String): String? =
        (this[key] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.content

    private fun JsonObject.bool(key: String): Boolean? =
        (this[key] as? JsonPrimitive)?.content?.toBooleanStrictOrNull()

    private fun JsonObject.array(key: String): JsonArray = this[key]?.jsonArray ?: JsonArray(emptyList())
}
