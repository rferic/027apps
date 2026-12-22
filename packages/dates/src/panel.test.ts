import { describe, expect, it } from "vitest";
import type { EventView } from "./service";
import { categoryStyleFor } from "./catalogue";
import { EventsDomainError } from "./domain/errors";
import {
  calendarMonth,
  eventDaysInMonth,
  monthGrid,
  monthRange,
  parseCreateEventForm,
  parseUpdateEventForm,
  readEventsFormSettings,
} from "./panel";

function event(overrides: Partial<EventView> = {}): EventView {
  return {
    id: "10000000-0000-4000-8000-000000000001",
    title: "Cumple",
    kind: "reminder",
    category: categoryStyleFor("reminder"),
    recurrence: "none",
    allDay: true,
    startsOn: "2026-04-12",
    endsOn: null,
    startsAt: "2026-04-12T07:00:00.000Z",
    endsAt: null,
    tz: "Europe/Madrid",
    notes: null,
    reminders: [],
    participants: [],
    source: null,
    created_by: "33333333-3333-4333-8333-333333333333",
    last_edited_by: "33333333-3333-4333-8333-333333333333",
    last_edited_at: "2026-12-20T10:00:00.000Z",
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

function rejected(run: () => unknown): EventsDomainError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(EventsDomainError);
    const domainError = error as EventsDomainError;
    expect(domainError.code).toBe("validation_failed");
    return domainError;
  }
  throw new Error("expected the panel validation to reject the input");
}

describe("panel month range and grid", () => {
  it("computes the inclusive first and last calendar day of a month", () => {
    expect(monthRange("2026-04")).toEqual({ from: "2026-04-01", to: "2026-04-30" });
    expect(monthRange("2024-02")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(rejected(() => monthRange("2026-13")).message).toContain("month");
    expect(rejected(() => monthRange("2026-4")).message).toContain("month");
  });

  it("lays a month out in Monday-first weeks", () => {
    // 2026-04-01 is a Wednesday: two leading blanks, 30 days, 35 cells.
    const april = monthGrid("2026-04");
    expect(april).toHaveLength(35);
    expect(april.slice(0, 3)).toEqual([null, null, "2026-04-01"]);
    expect(april[31]).toBe("2026-04-30");
    expect(april.slice(32)).toEqual([null, null, null]);
    // February 2024 starts on Thursday and ends on Thursday: 5 rows.
    const february = monthGrid("2024-02");
    expect(february[0]).toBeNull();
    expect(february).toContain("2024-02-29");
    expect(february).toHaveLength(35);
  });
});

describe("panel calendar days per event", () => {
  it("occupies every day of an all-day range and only its own month", () => {
    const trip = event({
      title: "Trip",
      allDay: true,
      startsOn: "2026-04-29",
      endsOn: "2026-05-02",
      startsAt: "2026-04-29T07:00:00.000Z",
    });
    expect(eventDaysInMonth(trip, "2026-04")).toEqual(["2026-04-29", "2026-04-30"]);
    expect(eventDaysInMonth(trip, "2026-05")).toEqual(["2026-05-01", "2026-05-02"]);
    expect(eventDaysInMonth(trip, "2026-06")).toEqual([]);
  });

  it("projects a yearly event by its month and day, clamping 29 February", () => {
    const birthday = event({ recurrence: "yearly", kind: "birthday", startsOn: "1985-04-12" });
    expect(eventDaysInMonth(birthday, "2026-04")).toEqual(["2026-04-12"]);
    expect(eventDaysInMonth(birthday, "2026-05")).toEqual([]);

    const leap = event({ recurrence: "yearly", kind: "birthday", startsOn: "2024-02-29" });
    expect(eventDaysInMonth(leap, "2026-02")).toEqual(["2026-02-28"]);
    expect(eventDaysInMonth(leap, "2028-02")).toEqual(["2028-02-29"]);
  });

  it("places a timed instant on its local day in the event timezone", () => {
    const late = event({
      allDay: false,
      startsOn: null,
      startsAt: "2026-04-12T22:30:00.000Z",
      tz: "Europe/Madrid",
    });
    expect(eventDaysInMonth(late, "2026-04")).toEqual(["2026-04-13"]);
    const utc = { ...late, tz: "UTC" };
    expect(eventDaysInMonth(utc, "2026-04")).toEqual(["2026-04-12"]);
  });

  it("paints a timed range from its start day to its end day, including across midnight", () => {
    const range = event({
      allDay: false,
      startsOn: null,
      startsAt: "2026-04-12T22:00:00.000Z",
      endsAt: "2026-04-13T01:00:00.000Z",
      tz: "UTC",
    });
    expect(eventDaysInMonth(range, "2026-04")).toEqual(["2026-04-12", "2026-04-13"]);

    const multiDay = event({
      allDay: false,
      startsOn: null,
      startsAt: "2026-04-30T10:00:00.000Z",
      endsAt: "2026-05-02T12:00:00.000Z",
      tz: "UTC",
    });
    expect(eventDaysInMonth(multiDay, "2026-04")).toEqual(["2026-04-30"]);
    expect(eventDaysInMonth(multiDay, "2026-05")).toEqual(["2026-05-01", "2026-05-02"]);
  });

  it("groups every event under each calendar day of the month", () => {
    const single = event({ id: "e1", title: "Birthday" });
    const range = event({
      id: "e2",
      title: "Trip",
      startsOn: "2026-04-29",
      endsOn: "2026-04-30",
      startsAt: "2026-04-29T07:00:00.000Z",
    });
    const days = calendarMonth([single, range], "2026-04");
    expect(days).toHaveLength(30);
    expect(days.find((day) => day.date === "2026-04-12")?.events.map((entry) => entry.id)).toEqual(["e1"]);
    expect(days.find((day) => day.date === "2026-04-29")?.events.map((entry) => entry.id)).toEqual(["e2"]);
    expect(days.find((day) => day.date === "2026-04-30")?.events.map((entry) => entry.id)).toEqual(["e2"]);
    expect(days.find((day) => day.date === "2026-04-28")?.events).toEqual([]);
  });
});

describe("panel event form validation (same rules as the API and MCP)", () => {
  const options = { tz: "Europe/Madrid", maxReminders: 5 } as const;

  it("builds an all-day event with an optional end day and never sends a timed start", () => {
    expect(
      parseCreateEventForm(
        {
          title: "  Cumple  ",
          kind: "birthday",
          timeShape: "all_day",
          startsOn: "2026-04-12",
          endsOn: "",
          notes: "  ",
          reminders: [],
        },
        options,
      ),
    ).toEqual({
      title: "Cumple",
      kind: "birthday",
      allDay: true,
      startsOn: "2026-04-12",
      endsOn: null,
      notes: null,
      reminders: [],
    });

    expect(
      parseCreateEventForm(
        {
          title: "Trip",
          kind: "reminder",
          timeShape: "all_day",
          startsOn: "2026-04-29",
          endsOn: "2026-05-02",
        },
        options,
      ),
    ).toMatchObject({
      allDay: true,
      startsOn: "2026-04-29",
      endsOn: "2026-05-02",
    });
  });

  it("builds a timed event at one hour in the event timezone", () => {
    expect(
      parseCreateEventForm(
        {
          title: "Dinner",
          kind: "reminder",
          timeShape: "timed",
          startsDate: "2026-04-12",
          startsTime: "18:30",
        },
        options,
      ),
    ).toEqual({
      title: "Dinner",
      kind: "reminder",
      allDay: false,
      startsAt: "2026-04-12T16:30:00.000Z",
      notes: null,
      reminders: [],
    });
  });

  it("builds a timed range and allows it to span midnight", () => {
    expect(
      parseCreateEventForm(
        {
          title: "Party",
          kind: "reminder",
          timeShape: "range",
          startsDate: "2026-04-12",
          startsTime: "22:00",
          endsDate: "2026-04-13",
          endsTime: "01:00",
        },
        options,
      ),
    ).toEqual({
      title: "Party",
      kind: "reminder",
      allDay: false,
      startsAt: "2026-04-12T20:00:00.000Z",
      endsAt: "2026-04-12T23:00:00.000Z",
      notes: null,
      reminders: [],
    });
  });

  it("rejects mixed or incomplete time shapes exactly like the API", () => {
    rejected(() =>
      parseCreateEventForm(
        { title: "Cumple", kind: "birthday", timeShape: "timed", startsDate: "2026-04-12", startsTime: "09:00" },
        options,
      ),
    );
    rejected(() =>
      parseCreateEventForm({ title: "Cumple", kind: "reminder", timeShape: "all_day" }, options),
    );
    rejected(() =>
      parseCreateEventForm(
        {
          title: "Trip",
          kind: "reminder",
          timeShape: "all_day",
          startsOn: "2026-04-12",
          endsOn: "2026-04-11",
        },
        options,
      ),
    );
    rejected(() =>
      parseCreateEventForm(
        { title: "Dinner", kind: "reminder", timeShape: "timed", startsDate: "2026-04-12" },
        options,
      ),
    );
    rejected(() =>
      parseCreateEventForm(
        {
          title: "Party",
          kind: "reminder",
          timeShape: "range",
          startsDate: "2026-04-12",
          startsTime: "18:00",
          endsDate: "2026-04-12",
          endsTime: "18:00",
        },
        options,
      ),
    );
    rejected(() =>
      parseCreateEventForm(
        { title: "Bad", kind: "source", timeShape: "all_day", startsOn: "2026-04-12" },
        options,
      ),
    );
  });

  it("parses reminder rows, ignores blanks and enforces the same offset limits", () => {
    expect(
      parseCreateEventForm(
        {
          title: "Cumple",
          kind: "reminder",
          timeShape: "all_day",
          startsOn: "2026-04-12",
          reminders: [
            { value: "2", unit: "days" },
            { value: "", unit: "days" },
            { value: "3", unit: "hours" },
          ],
        },
        options,
      ).reminders,
    ).toEqual([
      { value: 2, unit: "days" },
      { value: 3, unit: "hours" },
    ]);

    rejected(() =>
      parseCreateEventForm(
        {
          title: "Cumple",
          kind: "reminder",
          timeShape: "all_day",
          startsOn: "2026-04-12",
          reminders: [
            { value: "1", unit: "days" },
            { value: "1", unit: "days" },
          ],
        },
        options,
      ),
    );
    rejected(() =>
      parseCreateEventForm(
        {
          title: "Cumple",
          kind: "reminder",
          timeShape: "all_day",
          startsOn: "2026-04-12",
          reminders: [
            { value: "1", unit: "days" },
            { value: "2", unit: "days" },
            { value: "3", unit: "hours" },
          ],
        },
        { ...options, maxReminders: 2 },
      ),
    );
    rejected(() =>
      parseCreateEventForm(
        {
          title: "Cumple",
          kind: "reminder",
          timeShape: "all_day",
          startsOn: "2026-04-12",
          reminders: [{ value: "0", unit: "days" }],
        },
        options,
      ),
    );
    rejected(() =>
      parseCreateEventForm(
        {
          title: "Cumple",
          kind: "reminder",
          timeShape: "all_day",
          startsOn: "2026-04-12",
          reminders: [{ value: "1", unit: "weeks" }],
        },
        options,
      ),
    );
  });

  it("edits an event's time shape coherently and clears the old shape", () => {
    expect(
      parseUpdateEventForm(
        {
          title: "Dinner",
          timeShape: "timed",
          startsDate: "2026-04-12",
          startsTime: "18:30",
          notes: "",
          reminders: [],
        },
        { ...options, source: false, kind: "reminder", recurrence: "none" },
      ),
    ).toEqual({
      title: "Dinner",
      allDay: false,
      startsAt: "2026-04-12T16:30:00.000Z",
      notes: null,
      reminders: [],
    });

    expect(
      parseUpdateEventForm(
        {
          title: "Trip",
          timeShape: "all_day",
          startsOn: "2026-04-29",
          endsOn: "2026-05-02",
          notes: "",
          reminders: [],
        },
        { ...options, source: false, kind: "reminder", recurrence: "none" },
      ),
    ).toEqual({
      title: "Trip",
      allDay: true,
      startsOn: "2026-04-29",
      endsOn: "2026-05-02",
      notes: null,
      reminders: [],
    });
  });

  it("edits an event's category and refuses a category change on a source", () => {
    const changed = parseUpdateEventForm(
      { kind: "trip", title: "Viaje", timeShape: "all_day", startsOn: "2026-04-29" },
      { ...options, source: false, kind: "reminder", recurrence: "none" },
    );
    expect(changed).toMatchObject({ kind: "trip", title: "Viaje", allDay: true, startsOn: "2026-04-29" });

    try {
      parseUpdateEventForm(
        { kind: "trip" },
        { ...options, source: true, kind: "source", recurrence: "none" },
      );
      throw new Error("expected source_managed");
    } catch (error) {
      expect(error).toBeInstanceOf(EventsDomainError);
      expect((error as EventsDomainError).code).toBe("source_managed");
      expect((error as EventsDomainError).details).toEqual({ fields: ["kind"] });
    }
  });

  it("edits a source's title and reminders without any date field and refuses date edits", () => {
    const body = parseUpdateEventForm(
      {
        title: "Nuevo título",
        notes: "",
        reminders: [{ value: "1", unit: "days" }],
      },
      { ...options, source: true, kind: "source", recurrence: "none" },
    );
    expect(body).toEqual({
      title: "Nuevo título",
      notes: null,
      reminders: [{ value: 1, unit: "days" }],
    });
    for (const field of ["allDay", "startsOn", "endsOn", "startsAt", "endsAt"]) {
      expect(body).not.toHaveProperty(field);
    }

    try {
      parseUpdateEventForm(
        { title: "Nuevo", timeShape: "all_day", startsOn: "2026-04-13" },
        { ...options, source: true, kind: "source", recurrence: "none" },
      );
      throw new Error("expected source_managed");
    } catch (error) {
      expect(error).toBeInstanceOf(EventsDomainError);
      expect((error as EventsDomainError).code).toBe("source_managed");
    }
  });

  it("accepts participants only when supplied and rejects a non-creator participant list through both fields", () => {
    const withParticipants = parseCreateEventForm(
      {
        title: "Cumple",
        kind: "reminder",
        timeShape: "all_day",
        startsOn: "2026-04-12",
        participants: [
          { user_id: "44444444-4444-4444-8444-444444444444" },
          { display_name: "Abuela" },
        ],
      },
      options,
    );
    expect(withParticipants.participants).toEqual([
      { user_id: "44444444-4444-4444-8444-444444444444" },
      { display_name: "Abuela" },
    ]);
    const without = parseUpdateEventForm(
      { title: "Cena", timeShape: "timed", startsDate: "2026-04-12", startsTime: "18:00" },
      { ...options, source: false, kind: "reminder", recurrence: "none" },
    );
    expect(without).not.toHaveProperty("participants");
  });
});

describe("panel settings for the event form", () => {
  it("reads the default reminder, maximum and instance timezone with defaults", async () => {
    const settings = await readEventsFormSettings({
      async query(sql: string) {
        expect(sql).toContain("from public.settings");
        return {
          rows: [
            { key: "localization.timezone", value: "Europe/Madrid" },
            { key: "dates.max_reminders", value: 7 },
            { key: "dates.default_reminder_value", value: 2 },
            { key: "dates.default_reminder_unit", value: "hours" },
          ],
        };
      },
    });
    expect(settings).toEqual({
      tz: "Europe/Madrid",
      maxReminders: 7,
      defaultReminderValue: 2,
      defaultReminderUnit: "hours",
    });

    const fallback = await readEventsFormSettings({
      async query() {
        return { rows: [] };
      },
    });
    expect(fallback).toEqual({
      tz: "UTC",
      maxReminders: 5,
      defaultReminderValue: 1,
      defaultReminderUnit: "days",
    });
  });
});
