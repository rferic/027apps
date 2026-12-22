import { describe, expect, it } from "vitest";
import { EventsDomainError } from "./errors";
import {
  armReminders,
  computeRemindAt,
  validateReminderSpec,
  type EventReminderSpec,
  type EventReminderUnit,
  type ReminderRow,
} from "./reminders";
import { deriveAllDayAnchor, resolveEventTime } from "./time";

function rejected(run: () => unknown): EventsDomainError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(EventsDomainError);
    const domainError = error as EventsDomainError;
    expect(domainError.code).toBe("validation_failed");
    return domainError;
  }
  throw new Error("expected the domain to reject the input");
}

const offset = (value: number, unit: EventReminderUnit): EventReminderSpec => ({ value, unit });

describe("reminder specification validation", () => {
  it("accepts up to five unique offsets from 1 to 365", () => {
    const input: EventReminderSpec[] = [
      offset(1, "days"),
      offset(6, "hours"),
      offset(365, "days"),
      offset(1, "hours"),
      offset(90, "days"),
    ];
    expect(validateReminderSpec(input)).toEqual(input);
    // The same value in different units is a different offset.
    expect(validateReminderSpec([offset(1, "days"), offset(1, "hours")])).toHaveLength(2);
  });

  const invalidSpecs: Array<[string, unknown]> = [
    ["zero value", [offset(0, "days")]],
    ["negative value", [offset(-1, "days")]],
    ["value over 365", [offset(366, "days")]],
    ["non-integer value", [offset(1.5, "hours")]],
    ["unknown unit", [{ value: 1, unit: "minutes" }]],
    ["repeated offset", [offset(2, "days"), offset(2, "days")]],
    [
      "more offsets than the default maximum of five",
      [1, 2, 3, 4, 5, 6].map((value) => offset(value, "days")),
    ],
    ["a non-array", { value: 1, unit: "days" }],
  ];

  it.each(invalidSpecs)("rejects %s", (_label, spec) => {
    const error = rejected(() => validateReminderSpec(spec as EventReminderSpec[]));
    expect(error.details?.field).toBe("reminders");
  });

  it("honors a configured maximum between 1 and 10", () => {
    const six = [1, 2, 3, 4, 5, 6].map((value) => offset(value, "days"));
    expect(() => validateReminderSpec(six, { max: 10 })).not.toThrow();
    expect(rejected(() => validateReminderSpec(six, { max: 5 })).details?.field).toBe("reminders");
    expect(rejected(() => validateReminderSpec(six, { max: 11 })).details?.field).toBe("max");
  });
});

describe("remind_at offsets", () => {
  it("subtracts hours as exact UTC hours across a DST change", () => {
    // 2026-10-26T17:00Z is 18:00 CET in Madrid, after the fall-back change.
    expect(
      computeRemindAt({
        occurrenceAt: "2026-10-26T17:00:00Z",
        value: 48,
        unit: "hours",
        tz: "Europe/Madrid",
      }),
    ).toBe("2026-10-24T17:00:00.000Z");
    expect(
      computeRemindAt({
        occurrenceAt: "2026-10-25T09:00:00Z",
        value: 3,
        unit: "hours",
        tz: "Europe/Madrid",
      }),
    ).toBe("2026-10-25T06:00:00.000Z");
  });

  it("subtracts days as local calendar days preserving wall time across DST", () => {
    // Fall back: 18:00 CET on 26 October minus two calendar days is 18:00 CEST on 24 October.
    // That is 49 real hours, not 48.
    expect(
      computeRemindAt({
        occurrenceAt: "2026-10-26T17:00:00Z",
        value: 2,
        unit: "days",
        tz: "Europe/Madrid",
      }),
    ).toBe("2026-10-24T16:00:00.000Z");
    // Spring forward: 18:00 CEST on 30 March minus two calendar days is 18:00 CET on 28 March.
    // That is 47 real hours.
    expect(
      computeRemindAt({
        occurrenceAt: "2026-03-30T16:00:00Z",
        value: 2,
        unit: "days",
        tz: "Europe/Madrid",
      }),
    ).toBe("2026-03-28T17:00:00.000Z");
  });

  it("notifies a birthday's 1-day reminder at 09:00 local time the day before", () => {
    const anchor = deriveAllDayAnchor("2026-10-25", "Europe/Madrid");
    expect(anchor).toBe("2026-10-25T08:00:00.000Z"); // 09:00 CET
    expect(
      computeRemindAt({ occurrenceAt: anchor, value: 1, unit: "days", tz: "Europe/Madrid" }),
    ).toBe("2026-10-24T07:00:00.000Z"); // 09:00 CEST, 25 real hours earlier
  });

  it("keeps UTC arithmetic in UTC", () => {
    expect(
      computeRemindAt({ occurrenceAt: "2026-04-12T09:00:00Z", value: 2, unit: "days", tz: "UTC" }),
    ).toBe("2026-04-10T09:00:00.000Z");
  });

  it("rejects invalid offsets and instants", () => {
    rejected(() =>
      computeRemindAt({ occurrenceAt: "2026-04-12T09:00:00Z", value: 0, unit: "days", tz: "UTC" }),
    );
    rejected(() =>
      computeRemindAt({
        occurrenceAt: "2026-04-12T09:00:00Z",
        value: 1,
        unit: "minutes" as EventReminderUnit,
        tz: "UTC",
      }),
    );
    rejected(() =>
      computeRemindAt({ occurrenceAt: "not-a-date", value: 1, unit: "days", tz: "UTC" }),
    );
  });
});

describe("armReminders", () => {
  const tz = "Europe/Madrid";
  const occurrence = "2026-10-25T08:00:00.000Z"; // all-day 09:00 CET anchor
  const now = "2026-10-01T00:00:00.000Z";
  const baseSpec = [offset(1, "days"), offset(3, "hours")];

  function row(overrides: Partial<ReminderRow>): ReminderRow {
    return {
      id: "row",
      value: 1,
      unit: "days",
      occurrenceAt: occurrence,
      remindAt: "2026-10-24T07:00:00.000Z",
      state: "scheduled",
      ...overrides,
    };
  }

  it("schedules one row per offset from the start", () => {
    const plan = armReminders({ existing: [], spec: baseSpec, occurrenceAt: occurrence, tz, now });
    expect(plan.cancel).toEqual([]);
    expect(plan.insert).toEqual([
      { value: 1, unit: "days", occurrenceAt: occurrence, remindAt: "2026-10-24T07:00:00.000Z" },
      { value: 3, unit: "hours", occurrenceAt: occurrence, remindAt: "2026-10-25T05:00:00.000Z" },
    ]);
  });

  it("cancels old occurrence rows and re-arms the same offsets for the new occurrence", () => {
    const oldOccurrence = "2026-10-25T08:00:00.000Z";
    const newOccurrence = "2026-11-05T08:00:00.000Z"; // 09:00 CET
    const existing = [
      row({ id: "a", value: 1, unit: "days", occurrenceAt: oldOccurrence }),
      row({
        id: "b",
        value: 3,
        unit: "hours",
        occurrenceAt: oldOccurrence,
        remindAt: "2026-10-25T05:00:00.000Z",
      }),
    ];
    const plan = armReminders({ existing, spec: baseSpec, occurrenceAt: newOccurrence, tz, now });
    expect(plan.cancel).toEqual([
      { id: "a", reasonCode: "date_changed" },
      { id: "b", reasonCode: "date_changed" },
    ]);
    expect(plan.insert).toEqual([
      { value: 1, unit: "days", occurrenceAt: newOccurrence, remindAt: "2026-11-04T08:00:00.000Z" },
      { value: 3, unit: "hours", occurrenceAt: newOccurrence, remindAt: "2026-11-05T05:00:00.000Z" },
    ]);
  });

  it("cancels removed offsets as spec_changed and schedules only the new ones", () => {
    const existing = [
      row({ id: "a", value: 1, unit: "days" }),
      row({ id: "b", value: 3, unit: "hours", remindAt: "2026-10-25T05:00:00.000Z" }),
    ];
    const plan = armReminders({
      existing,
      spec: [offset(1, "days"), offset(6, "hours")],
      occurrenceAt: occurrence,
      tz,
      now,
    });
    expect(plan.cancel).toEqual([{ id: "b", reasonCode: "spec_changed" }]);
    expect(plan.insert).toEqual([
      { value: 6, unit: "hours", occurrenceAt: occurrence, remindAt: "2026-10-25T02:00:00.000Z" },
    ]);
  });

  it("drops offsets pushed into the past by a date change and cancels their old rows", () => {
    const newOccurrence = "2026-10-02T07:00:00.000Z"; // 09:00 CEST
    const lateNow = "2026-10-02T05:00:00.000Z";
    const existing = [
      row({
        id: "old-days",
        value: 1,
        unit: "days",
        occurrenceAt: occurrence,
        remindAt: "2026-10-24T07:00:00.000Z",
      }),
      row({
        id: "old-hours",
        value: 3,
        unit: "hours",
        occurrenceAt: occurrence,
        remindAt: "2026-10-25T05:00:00.000Z",
      }),
    ];
    const plan = armReminders({
      existing,
      spec: [offset(1, "days"), offset(3, "hours")],
      occurrenceAt: newOccurrence,
      tz,
      now: lateNow,
    });
    expect(plan.cancel).toEqual([
      { id: "old-days", reasonCode: "date_changed" },
      { id: "old-hours", reasonCode: "date_changed" },
    ]);
    expect(plan.insert).toEqual([]);
  });

  it("cancels a scheduled row whose remind_at is already past on re-arm", () => {
    const existing = [
      row({
        id: "past",
        value: 3,
        unit: "hours",
        occurrenceAt: occurrence,
        remindAt: "2026-10-25T05:00:00.000Z",
      }),
    ];
    const plan = armReminders({
      existing,
      spec: [offset(3, "hours")],
      occurrenceAt: occurrence,
      tz,
      now: "2026-10-25T06:00:00Z",
    });
    expect(plan.cancel).toEqual([{ id: "past", reasonCode: "date_changed" }]);
    expect(plan.insert).toEqual([]);
  });

  it("never touches sent rows and does not duplicate a live row for the same occurrence", () => {
    const existing = [
      row({
        id: "sent",
        value: 1,
        unit: "days",
        state: "sent",
        sentAt: "2026-10-24T07:00:05.000Z",
      }),
    ];
    const plan = armReminders({
      existing,
      spec: baseSpec,
      occurrenceAt: occurrence,
      tz,
      now: "2026-10-24T08:00:00Z",
    });
    expect(plan.cancel).toEqual([]);
    expect(plan.insert).toEqual([
      { value: 3, unit: "hours", occurrenceAt: occurrence, remindAt: "2026-10-25T05:00:00.000Z" },
    ]);
  });

  it("creates a new row for a new occurrence even when the old occurrence's row was sent", () => {
    const oldOccurrence = "2026-10-25T08:00:00.000Z";
    const newOccurrence = "2026-11-05T08:00:00.000Z";
    const existing = [
      row({
        id: "sent",
        value: 1,
        unit: "days",
        occurrenceAt: oldOccurrence,
        state: "sent",
        sentAt: "2026-10-24T07:00:05.000Z",
      }),
    ];
    const plan = armReminders({
      existing,
      spec: [offset(1, "days")],
      occurrenceAt: newOccurrence,
      tz,
      now,
    });
    expect(plan.cancel).toEqual([]);
    expect(plan.insert).toEqual([
      { value: 1, unit: "days", occurrenceAt: newOccurrence, remindAt: "2026-11-04T08:00:00.000Z" },
    ]);
  });

  it("leaves cancelled and skipped history alone and never re-inserts over a skipped row", () => {
    const oldOccurrence = "2026-10-25T08:00:00.000Z";
    const existing = [
      row({
        id: "cancelled",
        value: 1,
        unit: "days",
        occurrenceAt: oldOccurrence,
        state: "cancelled",
        reasonCode: "date_changed",
      }),
      row({
        id: "skipped",
        value: 3,
        unit: "hours",
        state: "skipped",
        reasonCode: "no_recipients",
        remindAt: "2026-10-25T05:00:00.000Z",
      }),
    ];
    const plan = armReminders({
      existing,
      spec: baseSpec,
      occurrenceAt: occurrence,
      tz,
      now,
    });
    expect(plan.cancel).toEqual([]);
    expect(plan.insert).toEqual([
      { value: 1, unit: "days", occurrenceAt: occurrence, remindAt: "2026-10-24T07:00:00.000Z" },
    ]);
  });

  it("plans nothing when the live rows already match the occurrence and spec", () => {
    const existing = [
      row({ id: "a", value: 1, unit: "days" }),
      row({
        id: "b",
        value: 3,
        unit: "hours",
        remindAt: "2026-10-25T05:00:00.000Z",
      }),
    ];
    const plan = armReminders({ existing, spec: baseSpec, occurrenceAt: occurrence, tz, now });
    expect(plan).toEqual({ cancel: [], insert: [] });
  });

  it("arms only from the start of a timed range and never adds an end reminder", () => {
    const time = resolveEventTime({
      tz,
      allDay: false,
      startsAt: "2026-04-12T20:00:00Z",
      endsAt: "2026-04-14T08:00:00Z",
    });
    const plan = armReminders({
      existing: [],
      spec: [offset(1, "hours")],
      occurrenceAt: time.startsAt,
      tz,
      now: "2026-04-01T00:00:00Z",
    });
    expect(plan.insert).toEqual([
      {
        value: 1,
        unit: "hours",
        occurrenceAt: "2026-04-12T20:00:00.000Z",
        remindAt: "2026-04-12T19:00:00.000Z",
      },
    ]);
    expect(plan.insert).toHaveLength(1);
    expect(plan.insert.every((inserted) => inserted.occurrenceAt === time.startsAt)).toBe(true);
  });

  it("arms an all-day range from its first day only", () => {
    const time = resolveEventTime({
      tz,
      allDay: true,
      startsOn: "2026-04-12",
      endsOn: "2026-04-15",
    });
    const plan = armReminders({
      existing: [],
      spec: [offset(1, "days")],
      occurrenceAt: time.startsAt,
      tz,
      now: "2026-04-01T00:00:00Z",
    });
    expect(plan.insert).toEqual([
      {
        value: 1,
        unit: "days",
        occurrenceAt: "2026-04-12T07:00:00.000Z",
        remindAt: "2026-04-11T07:00:00.000Z",
      },
    ]);
  });

  it("honors a configured maximum when validating the spec during re-arm", () => {
    const six = [1, 2, 3, 4, 5, 6].map((value) => offset(value, "days"));
    rejected(() =>
      armReminders({ existing: [], spec: six, occurrenceAt: occurrence, tz, now }),
    );
    expect(
      armReminders({ existing: [], spec: six, occurrenceAt: occurrence, tz, now, maxReminders: 10 })
        .insert,
    ).toHaveLength(6);
  });
});
