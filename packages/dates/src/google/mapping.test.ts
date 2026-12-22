import { describe, expect, it } from "vitest";
import {
  addDays,
  classifyGoogleRecurrence,
  eventSyncHash,
  parseGoogleEvent,
  remindersFromGoogle,
  remindersToGoogle,
  toGoogleEventWrite,
  withinImportWindow,
} from "./mapping";
import type { SyncedEventRecord } from "./types";

const NOW = "2026-12-22T10:00:00.000Z";

function event(overrides: Partial<SyncedEventRecord> = {}): SyncedEventRecord {
  return {
    id: "evt-1",
    title: "Dinner",
    kind: "reminder",
    recurrence: "none",
    allDay: false,
    startsOn: null,
    endsOn: null,
    startsAt: "2027-01-10T18:00:00.000Z",
    endsAt: null,
    tz: "Europe/Madrid",
    notes: "Bring wine",
    reminderSpec: [],
    createdBy: "user-1",
    lastEditedAt: NOW,
    updatedAt: NOW,
    archivedAt: null,
    dismissedAt: null,
    ...overrides,
  };
}

describe("Google event mapping", () => {
  it("maps a timed Dates instant to a one-hour Google event in its timezone", () => {
    const write = toGoogleEventWrite(
      event({ reminderSpec: [{ value: 1, unit: "days" }, { value: 2, unit: "hours" }] }),
    );
    expect(write.summary).toBe("Dinner");
    expect(write.description).toBe("Bring wine");
    expect(write.start).toEqual({ dateTime: "2027-01-10T18:00:00.000Z", timeZone: "Europe/Madrid" });
    expect(write.end).toEqual({ dateTime: "2027-01-10T19:00:00.000Z", timeZone: "Europe/Madrid" });
    expect(write.reminders).toEqual({
      useDefault: false,
      overrides: [
        { method: "popup", minutes: 1440 },
        { method: "popup", minutes: 120 },
      ],
    });
    expect(write.recurrence).toEqual([]);
  });

  it("maps a timed range and omits Google-unsupported reminder offsets (> 4 weeks, max 5)", () => {
    const write = toGoogleEventWrite(
      event({
        startsAt: "2027-01-10T18:00:00.000Z",
        endsAt: "2027-01-10T20:30:00.000Z",
        reminderSpec: [
          { value: 40, unit: "days" },
          { value: 1, unit: "hours" },
          { value: 2, unit: "hours" },
          { value: 3, unit: "hours" },
          { value: 4, unit: "hours" },
          { value: 5, unit: "hours" },
        ],
      }),
    );
    expect(write.end).toEqual({ dateTime: "2027-01-10T20:30:00.000Z", timeZone: "Europe/Madrid" });
    expect(write.reminders.overrides).toEqual([
      { method: "popup", minutes: 60 },
      { method: "popup", minutes: 120 },
      { method: "popup", minutes: 180 },
      { method: "popup", minutes: 240 },
      { method: "popup", minutes: 300 },
    ]);
  });

  it("maps all-day events and inclusive ranges to Google exclusive end dates", () => {
    expect(
      toGoogleEventWrite(event({ allDay: true, startsAt: "2026-12-22T08:00:00.000Z", startsOn: "2026-12-24" })),
    ).toMatchObject({ start: { date: "2026-12-24" }, end: { date: "2026-12-25" } });
    expect(
      toGoogleEventWrite(
        event({
          allDay: true,
          startsOn: "2026-12-24",
          endsOn: "2026-12-26",
          startsAt: "2026-12-24T08:00:00.000Z",
        }),
      ),
    ).toMatchObject({ start: { date: "2026-12-24" }, end: { date: "2026-12-27" } });
  });

  it("maps yearly birthdays and anniversaries to RRULE:FREQ=YEARLY keeping the original date", () => {
    const write = toGoogleEventWrite(
      event({
        title: "Mum's birthday",
        kind: "birthday",
        recurrence: "yearly",
        allDay: true,
        startsOn: "1962-04-12",
        startsAt: "2027-04-12T07:00:00.000Z",
        notes: null,
        reminderSpec: [{ value: 1, unit: "days" }],
      }),
    );
    expect(write.start).toEqual({ date: "1962-04-12" });
    expect(write.end).toEqual({ date: "1962-04-13" });
    expect(write.recurrence).toEqual(["RRULE:FREQ=YEARLY"]);
  });

  it("parses Google all-day ranges, timed ranges and yearly all-day recurrences", () => {
    const allDay = parseGoogleEvent(
      {
        id: "g1",
        summary: "Trip",
        description: "Notes",
        start: { date: "2027-01-02" },
        end: { date: "2027-01-05" },
        reminders: { overrides: [{ method: "popup", minutes: 1440 }, { method: "popup", minutes: 120 }] },
        updated: "2026-12-22T11:00:00.000Z",
      },
      { fallbackTz: "Europe/Madrid", now: NOW },
    );
    expect(allDay).toEqual({
      ok: true,
      event: {
        title: "Trip",
        notes: "Notes",
        allDay: true,
        startsOn: "2027-01-02",
        endsOn: "2027-01-04",
        startsAt: "2027-01-02T08:00:00.000Z",
        endsAt: null,
        tz: "Europe/Madrid",
        recurrence: "none",
        reminders: [{ value: 1, unit: "days" }, { value: 2, unit: "hours" }],
      },
    });

    const singleDay = parseGoogleEvent(
      { id: "g2", summary: "One day", start: { date: "2027-01-02" }, end: { date: "2027-01-03" } },
      { fallbackTz: "UTC", now: NOW },
    );
    expect(singleDay.ok && singleDay.event.endsOn).toBeNull();

    const timed = parseGoogleEvent(
      {
        id: "g3",
        summary: "Call",
        start: { dateTime: "2027-01-02T10:00:00+01:00", timeZone: "Europe/Madrid" },
        end: { dateTime: "2027-01-02T11:30:00+01:00", timeZone: "Europe/Madrid" },
      },
      { fallbackTz: "UTC", now: NOW },
    );
    expect(timed.ok && timed.event).toMatchObject({
      allDay: false,
      startsAt: "2027-01-02T09:00:00.000Z",
      endsAt: "2027-01-02T10:30:00.000Z",
      tz: "Europe/Madrid",
      recurrence: "none",
    });

    const yearly = parseGoogleEvent(
      {
        id: "g4",
        summary: "Birthday",
        start: { date: "1990-04-12" },
        end: { date: "1990-04-13" },
        recurrence: ["RRULE:FREQ=YEARLY"],
      },
      { fallbackTz: "Europe/Madrid", now: NOW },
    );
    expect(yearly.ok && yearly.event).toMatchObject({
      allDay: true,
      startsOn: "1990-04-12",
      recurrence: "yearly",
      startsAt: "2027-04-12T07:00:00.000Z",
      endsOn: null,
    });
  });

  it("rejects unsupported recurrences, recurring exceptions and yearly timed events", () => {
    expect(classifyGoogleRecurrence(["RRULE:FREQ=WEEKLY"])).toEqual({ supported: false });
    expect(classifyGoogleRecurrence(["RRULE:FREQ=YEARLY;COUNT=3"])).toEqual({ supported: false });
    expect(classifyGoogleRecurrence(["RRULE:FREQ=YEARLY;INTERVAL=1"])).toEqual({
      supported: true,
      recurrence: "yearly",
    });
    expect(
      parseGoogleEvent(
        {
          id: "g",
          start: { date: "2027-01-02" },
          end: { date: "2027-01-03" },
          recurrence: ["RRULE:FREQ=WEEKLY"],
        },
        { fallbackTz: "UTC", now: NOW },
      ),
    ).toEqual({ ok: false, reason: "unsupported_recurrence" });
    expect(
      parseGoogleEvent({ id: "g", recurringEventId: "master", start: { date: "2027-01-02" } }, { fallbackTz: "UTC", now: NOW }),
    ).toEqual({ ok: false, reason: "unsupported_shape" });
    expect(
      parseGoogleEvent(
        {
          id: "g",
          start: { dateTime: "2027-01-02T10:00:00Z" },
          end: { dateTime: "2027-01-02T11:00:00Z" },
          recurrence: ["RRULE:FREQ=YEARLY"],
        },
        { fallbackTz: "UTC", now: NOW },
      ),
    ).toEqual({ ok: false, reason: "unsupported_shape" });
  });

  it("maps reminders both ways and skips non-representable Google minutes", () => {
    expect(
      remindersFromGoogle({
        overrides: [
          { method: "popup", minutes: 1440 },
          { method: "popup", minutes: 90 },
          { method: "email", minutes: 2880 },
          { method: "popup", minutes: 0 },
        ],
      }),
    ).toEqual([{ value: 1, unit: "days" }, { value: 2, unit: "days" }]);
    expect(remindersToGoogle([{ value: 1, unit: "days" }])).toEqual([
      { method: "popup", minutes: 1440 },
    ]);
  });

  it("bounds the import window to past 1 year and next 2 years, always accepting yearly", () => {
    const base = {
      allDay: false,
      startsOn: null,
      endsOn: null,
      startsAt: "2026-12-22T10:00:00.000Z",
      endsAt: null,
      recurrence: "none" as const,
    };
    expect(withinImportWindow(base, NOW)).toBe(true);
    expect(
      withinImportWindow({ ...base, startsAt: "2024-01-01T00:00:00.000Z", endsAt: null }, NOW),
    ).toBe(false);
    expect(
      withinImportWindow({ ...base, startsAt: "2029-06-01T00:00:00.000Z", endsAt: null }, NOW),
    ).toBe(false);
    expect(
      withinImportWindow(
        {
          ...base,
          allDay: true,
          startsAt: "1990-04-12T08:00:00.000Z",
          startsOn: "1990-04-12",
          recurrence: "yearly",
        },
        NOW,
      ),
    ).toBe(true);
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });

  it("hashes the synced fields canonically, ignoring reminder order", () => {
    const first = eventSyncHash(event({ reminderSpec: [{ value: 1, unit: "days" }, { value: 2, unit: "hours" }] }));
    const second = eventSyncHash(event({ reminderSpec: [{ value: 2, unit: "hours" }, { value: 1, unit: "days" }] }));
    const changed = eventSyncHash(event({ title: "Other", reminderSpec: [{ value: 1, unit: "days" }, { value: 2, unit: "hours" }] }));
    expect(first).toBe(second);
    expect(first).not.toBe(changed);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
  });
});
