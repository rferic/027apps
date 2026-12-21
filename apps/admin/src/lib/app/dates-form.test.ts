import { describe, expect, it } from "vitest";
import type { EventView } from "@027apps/dates/service.js";
import { categoryStyleFor } from "@027apps/dates/catalogue.js";
import {
  eventDraftFromEvent,
  initialEventDraft,
  validateEventDraft,
  type EventDraft,
  type EventDraftValidationOptions,
} from "./dates-form";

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
    created_by: "o-1",
    last_edited_by: "o-1",
    last_edited_at: "2026-12-20T10:00:00.000Z",
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

function draft(overrides: Partial<EventDraft> = {}): EventDraft {
  return {
    kind: "reminder",
    title: "Cumple",
    shape: "all_day",
    startsOn: "2026-04-12",
    endsOn: "",
    startsDate: "",
    startsTime: "",
    endsDate: "",
    endsTime: "",
    notes: "",
    reminders: [{ value: "", unit: "days" }],
    participants: [],
    ...overrides,
  };
}

const OPTIONS: EventDraftValidationOptions = {
  tz: "Europe/Madrid",
  source: false,
  maxReminders: 5,
};

describe("initialEventDraft", () => {
  it("starts all-day today in the event timezone with a blank reminder row", () => {
    const draft = initialEventDraft("Europe/Madrid", {
      now: new Date("2026-12-07T23:30:00.000Z"),
      defaultReminderUnit: "hours",
    });
    expect(draft.kind).toBe("reminder");
    expect(draft.shape).toBe("all_day");
    expect(draft.startsOn).toBe("2026-12-08");
    expect(draft.reminders).toEqual([{ value: "", unit: "hours" }]);
  });
});

describe("eventDraftFromEvent", () => {
  it("maps an all-day range keeping its calendar dates", () => {
    const mapped = eventDraftFromEvent(
      event({
        title: "Family trip",
        allDay: true,
        startsOn: "2026-04-29",
        endsOn: "2026-05-02",
        reminders: [{ value: 2, unit: "days" }],
        participants: [{ id: "p1", displayName: "Luis", userId: "u-2", sortOrder: 0 }],
      }),
    );
    expect(mapped.shape).toBe("all_day");
    expect(mapped.startsOn).toBe("2026-04-29");
    expect(mapped.endsOn).toBe("2026-05-02");
    expect(mapped.reminders).toEqual([{ value: "2", unit: "days" }]);
    expect(mapped.participants).toEqual([{ userId: "u-2", displayName: "Luis" }]);
  });

  it("maps a timed event and a timed range in the event timezone", () => {
    const timed = eventDraftFromEvent(
      event({ allDay: false, startsOn: null, startsAt: "2026-04-12T07:30:00.000Z" }),
    );
    expect(timed.shape).toBe("timed");
    expect(timed.startsDate).toBe("2026-04-12");
    expect(timed.startsTime).toBe("09:30");

    const range = eventDraftFromEvent(
      event({
        allDay: false,
        startsOn: null,
        startsAt: "2026-04-12T22:00:00.000Z",
        endsAt: "2026-04-13T01:00:00.000Z",
      }),
    );
    expect(range.shape).toBe("range");
    expect(range.startsDate).toBe("2026-04-13");
    expect(range.startsTime).toBe("00:00");
    expect(range.endsDate).toBe("2026-04-13");
    expect(range.endsTime).toBe("03:00");
  });
});

describe("validateEventDraft", () => {
  it("accepts the three valid time shapes", () => {
    expect(validateEventDraft(draft(), OPTIONS)).toBeNull();
    expect(
      validateEventDraft(
        draft({ startsOn: "2026-04-29", endsOn: "2026-05-02" }),
        OPTIONS,
      ),
    ).toBeNull();
    expect(
      validateEventDraft(
        draft({ shape: "timed", startsDate: "2026-04-12", startsTime: "09:30" }),
        OPTIONS,
      ),
    ).toBeNull();
    expect(
      validateEventDraft(
        draft({
          shape: "range",
          startsDate: "2026-04-12",
          startsTime: "09:30",
          endsDate: "2026-04-12",
          endsTime: "11:00",
        }),
        OPTIONS,
      ),
    ).toBeNull();
  });

  it("rejects the cross-field violations the API rejects", () => {
    expect(validateEventDraft(draft({ title: "  " }), OPTIONS)).toBe("title_required");
    expect(validateEventDraft(draft({ title: "x".repeat(121) }), OPTIONS)).toBe("title_too_long");
    expect(validateEventDraft(draft({ notes: "x".repeat(2001) }), OPTIONS)).toBe("notes_too_long");
    expect(validateEventDraft(draft({ startsOn: "2026-02-30" }), OPTIONS)).toBe("start_invalid");
    expect(validateEventDraft(draft({ endsOn: "2026-02-30" }), OPTIONS)).toBe("end_invalid");
    expect(validateEventDraft(draft({ endsOn: "2026-04-11" }), OPTIONS)).toBe("end_before_start");
    expect(
      validateEventDraft(
        draft({ shape: "timed", startsDate: "2026-04-12", startsTime: "25:00" }),
        OPTIONS,
      ),
    ).toBe("start_invalid");
    expect(
      validateEventDraft(
        draft({
          shape: "range",
          startsDate: "2026-04-12",
          startsTime: "09:30",
          endsDate: "2026-04-12",
          endsTime: "09:30",
        }),
        OPTIONS,
      ),
    ).toBe("end_before_start");
    expect(
      validateEventDraft(
        draft({
          shape: "range",
          startsDate: "2026-04-12",
          startsTime: "09:30",
          endsDate: "2026-04-11",
          endsTime: "10:00",
        }),
        OPTIONS,
      ),
    ).toBe("end_before_start");
  });

  it("requires annual kinds to be all-day", () => {
    expect(
      validateEventDraft(
        draft({ kind: "birthday", shape: "timed", startsDate: "2026-04-12", startsTime: "09:00" }),
        OPTIONS,
      ),
    ).toBe("kind_requires_all_day");
    expect(
      validateEventDraft(
        draft({ kind: "anniversary", shape: "range", startsDate: "2026-04-12", startsTime: "09:00" }),
        OPTIONS,
      ),
    ).toBe("kind_requires_all_day");
  });

  it("validates reminders, skipping blank rows", () => {
    expect(
      validateEventDraft(
        draft({
          reminders: [
            { value: "", unit: "days" },
            { value: "2", unit: "days" },
            { value: "3", unit: "hours" },
          ],
        }),
        OPTIONS,
      ),
    ).toBeNull();
    expect(
      validateEventDraft(draft({ reminders: [{ value: "0", unit: "days" }] }), OPTIONS),
    ).toBe("reminder_value");
    expect(
      validateEventDraft(draft({ reminders: [{ value: "366", unit: "days" }] }), OPTIONS),
    ).toBe("reminder_value");
    expect(
      validateEventDraft(draft({ reminders: [{ value: "1.5", unit: "days" }] }), OPTIONS),
    ).toBe("reminder_value");
    expect(
      validateEventDraft(
        draft({
          reminders: [
            { value: "2", unit: "days" },
            { value: "2", unit: "days" },
          ],
        }),
        OPTIONS,
      ),
    ).toBe("reminder_duplicate");
    expect(
      validateEventDraft(
        draft({
          reminders: [
            { value: "1", unit: "days" },
            { value: "2", unit: "days" },
            { value: "3", unit: "days" },
          ],
        }),
        { ...OPTIONS, maxReminders: 2 },
      ),
    ).toBe("reminder_too_many");
  });

  it("does not validate the date of a source projection", () => {
    expect(
      validateEventDraft(
        draft({ kind: "source", title: "Passport", startsOn: "not-a-date" }),
        { ...OPTIONS, source: true, kind: "source" },
      ),
    ).toBeNull();
    expect(
      validateEventDraft(
        draft({ kind: "source", title: "" }),
        { ...OPTIONS, source: true, kind: "source" },
      ),
    ).toBe("title_required");
  });
});
