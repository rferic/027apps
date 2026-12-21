import { describe, expect, it } from "vitest";
import { EventsDomainError } from "./errors";
import type { EventReminderSpec, ReminderRow } from "./reminders";
import { retimeEvent } from "./retime";

const spec: EventReminderSpec[] = [
  { value: 1, unit: "days" },
  { value: 6, unit: "hours" },
];

function row(overrides: Partial<ReminderRow>): ReminderRow {
  return {
    id: "row",
    value: 1,
    unit: "days",
    occurrenceAt: "2026-04-12T07:00:00.000Z",
    remindAt: "2026-04-11T07:00:00.000Z",
    state: "scheduled",
    ...overrides,
  };
}

describe("retimeEvent", () => {
  it("recalculates the 09:00 anchor when startsOn changes and keeps the reminder spec", () => {
    const event = {
      tz: "Europe/Madrid",
      kind: "birthday" as const,
      recurrence: "yearly" as const,
      reminderSpec: spec,
    };
    const oldOccurrence = "2026-03-28T08:00:00.000Z"; // 09:00 CET
    const existing = [
      row({
        id: "a",
        value: 1,
        unit: "days",
        occurrenceAt: oldOccurrence,
        remindAt: "2026-03-27T08:00:00.000Z",
      }),
      row({
        id: "b",
        value: 6,
        unit: "hours",
        occurrenceAt: oldOccurrence,
        remindAt: "2026-03-28T02:00:00.000Z",
      }),
    ];
    const result = retimeEvent({
      event,
      next: { allDay: true, startsOn: "2026-03-30" },
      existing,
      now: "2026-03-01T00:00:00.000Z",
    });
    expect(result.time).toEqual({
      allDay: true,
      startsOn: "2026-03-30",
      endsOn: null,
      startsAt: "2026-03-30T07:00:00.000Z",
      endsAt: null,
    });
    expect(result.reminderSpec).toEqual(spec);
    expect(result.plan.cancel).toEqual([
      { id: "a", reasonCode: "date_changed" },
      { id: "b", reasonCode: "date_changed" },
    ]);
    expect(result.plan.insert).toEqual([
      {
        value: 1,
        unit: "days",
        occurrenceAt: "2026-03-30T07:00:00.000Z",
        remindAt: "2026-03-29T07:00:00.000Z",
      },
      {
        value: 6,
        unit: "hours",
        occurrenceAt: "2026-03-30T07:00:00.000Z",
        remindAt: "2026-03-30T01:00:00.000Z",
      },
    ]);
  });

  it("re-arms the same offsets when an all-day event becomes a timed range", () => {
    const event = {
      tz: "Europe/Madrid",
      kind: "reminder" as const,
      recurrence: "none" as const,
      reminderSpec: spec,
    };
    const oldOccurrence = "2026-04-12T07:00:00.000Z";
    const existing = [
      row({
        id: "a",
        value: 1,
        unit: "days",
        occurrenceAt: oldOccurrence,
        remindAt: "2026-04-11T07:00:00.000Z",
      }),
      row({
        id: "b",
        value: 6,
        unit: "hours",
        occurrenceAt: oldOccurrence,
        remindAt: "2026-04-12T01:00:00.000Z",
      }),
    ];
    const result = retimeEvent({
      event,
      next: {
        allDay: false,
        startsAt: "2026-04-12T14:00:00Z",
        endsAt: "2026-04-13T10:00:00Z",
      },
      existing,
      now: "2026-04-01T00:00:00.000Z",
    });
    expect(result.time).toEqual({
      allDay: false,
      startsOn: null,
      endsOn: null,
      startsAt: "2026-04-12T14:00:00.000Z",
      endsAt: "2026-04-13T10:00:00.000Z",
    });
    expect(result.reminderSpec).toEqual(spec);
    expect(result.plan.cancel).toEqual([
      { id: "a", reasonCode: "date_changed" },
      { id: "b", reasonCode: "date_changed" },
    ]);
    expect(result.plan.insert).toEqual([
      {
        value: 1,
        unit: "days",
        occurrenceAt: "2026-04-12T14:00:00.000Z",
        remindAt: "2026-04-11T14:00:00.000Z",
      },
      {
        value: 6,
        unit: "hours",
        occurrenceAt: "2026-04-12T14:00:00.000Z",
        remindAt: "2026-04-12T08:00:00.000Z",
      },
    ]);
    expect(result.plan.insert).toHaveLength(spec.length);
  });

  it("moves from all-day to a timed instant and recalculates reminders from the chosen start", () => {
    const event = {
      tz: "Europe/Madrid",
      kind: "reminder" as const,
      recurrence: "none" as const,
      reminderSpec: [spec[0]!],
    };
    const existing = [row({ id: "a", occurrenceAt: "2026-04-12T07:00:00.000Z" })];
    const result = retimeEvent({
      event,
      next: { allDay: false, startsAt: "2026-04-12T18:30:00Z" },
      existing,
      now: "2026-04-01T00:00:00.000Z",
    });
    expect(result.time).toEqual({
      allDay: false,
      startsOn: null,
      endsOn: null,
      startsAt: "2026-04-12T18:30:00.000Z",
      endsAt: null,
    });
    expect(result.reminderSpec).toEqual([spec[0]]);
    expect(result.plan.cancel).toEqual([{ id: "a", reasonCode: "date_changed" }]);
    expect(result.plan.insert).toEqual([
      {
        value: 1,
        unit: "days",
        occurrenceAt: "2026-04-12T18:30:00.000Z",
        remindAt: "2026-04-11T18:30:00.000Z",
      },
    ]);
  });

  it("moves from a timed instant to all-day with the derived 09:00 anchor", () => {
    const event = {
      tz: "America/New_York",
      kind: "reminder" as const,
      recurrence: "none" as const,
      reminderSpec: [{ value: 2, unit: "days" as const }],
    };
    const existing = [
      row({
        id: "old",
        value: 2,
        unit: "days",
        occurrenceAt: "2026-04-08T15:00:00.000Z",
        remindAt: "2026-04-06T15:00:00.000Z",
      }),
    ];
    const result = retimeEvent({
      event,
      next: { allDay: true, startsOn: "2026-04-12" },
      existing,
      now: "2026-04-01T00:00:00.000Z",
    });
    // 09:00 EDT is 13:00Z; two local days earlier 09:00 EDT is 13:00Z on 10 April.
    expect(result.time.startsAt).toBe("2026-04-12T13:00:00.000Z");
    expect(result.time.allDay).toBe(true);
    expect(result.reminderSpec).toEqual([{ value: 2, unit: "days" }]);
    expect(result.plan.cancel).toEqual([{ id: "old", reasonCode: "date_changed" }]);
    expect(result.plan.insert).toEqual([
      {
        value: 2,
        unit: "days",
        occurrenceAt: "2026-04-12T13:00:00.000Z",
        remindAt: "2026-04-10T13:00:00.000Z",
      },
    ]);
  });

  it("clears endsAt when a timed range becomes a timed instant without re-arming", () => {
    const event = {
      tz: "Europe/Madrid",
      kind: "reminder" as const,
      recurrence: "none" as const,
      reminderSpec: [spec[0]!],
    };
    const occurrence = "2026-04-12T14:00:00.000Z";
    const existing = [
      row({
        id: "a",
        value: 1,
        unit: "days",
        occurrenceAt: occurrence,
        remindAt: "2026-04-11T14:00:00.000Z",
      }),
    ];
    const result = retimeEvent({
      event,
      next: { allDay: false, startsAt: occurrence },
      existing,
      now: "2026-04-01T00:00:00.000Z",
    });
    expect(result.time).toEqual({
      allDay: false,
      startsOn: null,
      endsOn: null,
      startsAt: occurrence,
      endsAt: null,
    });
    expect(result.reminderSpec).toEqual([spec[0]]);
    expect(result.plan).toEqual({ cancel: [], insert: [] });
  });

  it("extends an all-day event into a range of days without moving its anchor or re-arming", () => {
    const event = {
      tz: "Europe/Madrid",
      kind: "reminder" as const,
      recurrence: "none" as const,
      reminderSpec: [spec[0]!],
    };
    const occurrence = "2026-04-12T07:00:00.000Z";
    const existing = [
      row({
        id: "a",
        value: 1,
        unit: "days",
        occurrenceAt: occurrence,
        remindAt: "2026-04-11T07:00:00.000Z",
      }),
    ];
    const result = retimeEvent({
      event,
      next: { allDay: true, startsOn: "2026-04-12", endsOn: "2026-04-15" },
      existing,
      now: "2026-04-01T00:00:00.000Z",
    });
    expect(result.time).toEqual({
      allDay: true,
      startsOn: "2026-04-12",
      endsOn: "2026-04-15",
      startsAt: occurrence,
      endsAt: null,
    });
    expect(result.plan).toEqual({ cancel: [], insert: [] });
  });

  it("rejects an incoherent shape change", () => {
    const event = {
      tz: "UTC",
      kind: "reminder" as const,
      recurrence: "none" as const,
      reminderSpec: [],
    };
    expect(() =>
      retimeEvent({
        event,
        next: { allDay: true, startsOn: "2026-04-12", startsAt: "2026-04-12T09:00:00Z" },
        existing: [],
        now: "2026-04-01T00:00:00Z",
      }),
    ).toThrow(EventsDomainError);
    expect(() =>
      retimeEvent({
        event,
        next: { allDay: false, startsAt: "2026-04-12T09:00:00Z", endsOn: "2026-04-12" },
        existing: [],
        now: "2026-04-01T00:00:00Z",
      }),
    ).toThrow(EventsDomainError);
  });

  it("rejects turning a yearly event into a timed one", () => {
    const event = {
      tz: "UTC",
      kind: "birthday" as const,
      recurrence: "yearly" as const,
      reminderSpec: [],
    };
    expect(() =>
      retimeEvent({
        event,
        next: { allDay: false, startsAt: "2026-04-12T09:00:00Z" },
        existing: [],
        now: "2026-04-01T00:00:00Z",
      }),
    ).toThrow(EventsDomainError);
  });
});
