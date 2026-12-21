import { describe, expect, it } from "vitest";
import { EventsDomainError } from "./errors";
import {
  ALL_DAY_ANCHOR_HOUR,
  deriveAllDayAnchor,
  instantFromLocalDateTime,
  isCalendarDate,
  isIsoInstant,
  localDate,
  localDateTime,
  resolveEventTime,
  type ResolveEventTimeInput,
} from "./time";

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

describe("calendar dates and UTC instants", () => {
  it("accepts real calendar dates only", () => {
    expect(isCalendarDate("2026-04-12")).toBe(true);
    expect(isCalendarDate("2024-02-29")).toBe(true);
    expect(isCalendarDate("2026-02-29")).toBe(false);
    expect(isCalendarDate("2026-02-31")).toBe(false);
    expect(isCalendarDate("2026-13-01")).toBe(false);
    expect(isCalendarDate("2026-4-12")).toBe(false);
    expect(isCalendarDate(20260412)).toBe(false);
  });

  it("accepts canonical UTC instants only", () => {
    expect(isIsoInstant("2026-04-12T17:30:00Z")).toBe(true);
    expect(isIsoInstant("2026-04-12T17:30:00.500Z")).toBe(true);
    expect(isIsoInstant("2026-04-12T17:30:00+02:00")).toBe(false);
    expect(isIsoInstant("2026-04-12T17:30:00")).toBe(false);
    expect(isIsoInstant("2026-04-12")).toBe(false);
    expect(isIsoInstant("2026-04-12T25:00:00Z")).toBe(false);
    expect(isIsoInstant("2026-02-31T10:00:00Z")).toBe(false);
  });
});

describe("all-day anchor", () => {
  it("is 09:00 of the event timezone", () => {
    expect(ALL_DAY_ANCHOR_HOUR).toBe(9);
    // Europe/Madrid is CEST (+02:00) in April and CET (+01:00) in January.
    expect(deriveAllDayAnchor("2026-04-12", "Europe/Madrid")).toBe("2026-04-12T07:00:00.000Z");
    expect(deriveAllDayAnchor("2026-01-15", "Europe/Madrid")).toBe("2026-01-15T08:00:00.000Z");
    expect(deriveAllDayAnchor("2026-04-12", "UTC")).toBe("2026-04-12T09:00:00.000Z");
    // Half-hour offset zone: 09:00 IST is 03:30 UTC.
    expect(deriveAllDayAnchor("2026-04-12", "Asia/Kolkata")).toBe("2026-04-12T03:30:00.000Z");
  });

  it("moves the UTC anchor across DST transition days", () => {
    // EU DST starts 2026-03-29 and ends 2026-10-25.
    expect(deriveAllDayAnchor("2026-03-28", "Europe/Madrid")).toBe("2026-03-28T08:00:00.000Z");
    expect(deriveAllDayAnchor("2026-03-30", "Europe/Madrid")).toBe("2026-03-30T07:00:00.000Z");
    expect(deriveAllDayAnchor("2026-10-24", "Europe/Madrid")).toBe("2026-10-24T07:00:00.000Z");
    expect(deriveAllDayAnchor("2026-10-25", "Europe/Madrid")).toBe("2026-10-25T08:00:00.000Z");
  });

  it("rejects invalid dates and timezones", () => {
    rejected(() => deriveAllDayAnchor("2026-02-30", "Europe/Madrid"));
    rejected(() => deriveAllDayAnchor("2026-04-12", "Mars/Olympus"));
    rejected(() => deriveAllDayAnchor("2026-04-12", ""));
  });

  it("reads the local calendar date in the given timezone", () => {
    expect(localDate("2026-04-11T23:30:00Z", "UTC")).toBe("2026-04-11");
    expect(localDate("2026-04-11T23:30:00Z", "Europe/Madrid")).toBe("2026-04-12");
    expect(localDate("2026-04-12T02:00:00Z", "America/Los_Angeles")).toBe("2026-04-11");
  });

  it("reads the local wall-clock date and time of an instant in its event timezone", () => {
    expect(localDateTime("2026-04-11T23:30:00Z", "Europe/Madrid")).toEqual({
      date: "2026-04-12",
      time: "01:30",
    });
    expect(localDateTime("2026-01-15T08:05:00Z", "Europe/Madrid")).toEqual({
      date: "2026-01-15",
      time: "09:05",
    });
    expect(localDateTime("2026-04-12T09:00:00Z", "UTC")).toEqual({
      date: "2026-04-12",
      time: "09:00",
    });
  });

  it("turns a local date and time in the event timezone back into a UTC instant", () => {
    expect(instantFromLocalDateTime("2026-04-12", "01:30", "Europe/Madrid")).toBe(
      "2026-04-11T23:30:00.000Z",
    );
    expect(instantFromLocalDateTime("2026-04-12", "09:00", "Europe/Madrid")).toBe(
      "2026-04-12T07:00:00.000Z",
    );
    expect(instantFromLocalDateTime("2026-01-15", "09:05", "Europe/Madrid")).toBe(
      "2026-01-15T08:05:00.000Z",
    );
  });

  it("rejects invalid local dates, times and zones when converting", () => {
    rejected(() => instantFromLocalDateTime("2026-02-30", "09:00", "UTC"));
    rejected(() => instantFromLocalDateTime("2026-04-12", "25:00", "UTC"));
    rejected(() => instantFromLocalDateTime("2026-04-12", "9:00", "UTC"));
    rejected(() => instantFromLocalDateTime("2026-04-12", "09:60", "UTC"));
    rejected(() => instantFromLocalDateTime("2026-04-12", "09:00", "Mars/Olympus"));
    rejected(() => localDateTime("2026-04-12T09:00:00Z", "Mars/Olympus"));
  });
});

describe("time shapes", () => {
  it("resolves a single all-day event and derives its anchor", () => {
    const time = resolveEventTime({ tz: "Europe/Madrid", allDay: true, startsOn: "2026-04-12" });
    expect(time).toEqual({
      allDay: true,
      startsOn: "2026-04-12",
      endsOn: null,
      startsAt: "2026-04-12T07:00:00.000Z",
      endsAt: null,
    });
  });

  it("resolves an all-day range of days", () => {
    const time = resolveEventTime({
      tz: "Europe/Madrid",
      allDay: true,
      startsOn: "2026-04-12",
      endsOn: "2026-04-15",
    });
    expect(time).toEqual({
      allDay: true,
      startsOn: "2026-04-12",
      endsOn: "2026-04-15",
      startsAt: "2026-04-12T07:00:00.000Z",
      endsAt: null,
    });
    // `ends_on >= starts_on` also accepts a one-day range.
    expect(
      resolveEventTime({ tz: "UTC", allDay: true, startsOn: "2026-04-12", endsOn: "2026-04-12" }).endsOn,
    ).toBe("2026-04-12");
  });

  it("resolves a timed instant and normalizes its UTC instant", () => {
    const time = resolveEventTime({
      tz: "Europe/Madrid",
      allDay: false,
      startsAt: "2026-04-12T17:30:00Z",
    });
    expect(time).toEqual({
      allDay: false,
      startsOn: null,
      endsOn: null,
      startsAt: "2026-04-12T17:30:00.000Z",
      endsAt: null,
    });
    // allDay defaults to false.
    expect(resolveEventTime({ tz: "Europe/Madrid", startsAt: "2026-04-12T17:30:00Z" }).allDay).toBe(
      false,
    );
  });

  it("resolves a timed range on the same day and across days", () => {
    const sameDay = resolveEventTime({
      allDay: false,
      startsAt: "2026-04-12T09:00:00Z",
      endsAt: "2026-04-12T11:00:00Z",
      tz: "UTC",
    });
    expect(sameDay).toEqual({
      allDay: false,
      startsOn: null,
      endsOn: null,
      startsAt: "2026-04-12T09:00:00.000Z",
      endsAt: "2026-04-12T11:00:00.000Z",
    });
    const acrossDays = resolveEventTime({
      allDay: false,
      startsAt: "2026-04-12T22:00:00Z",
      endsAt: "2026-04-14T08:00:00Z",
      tz: "Europe/Madrid",
    });
    expect(acrossDays.endsAt).toBe("2026-04-14T08:00:00.000Z");
  });

  const invalidCases: Array<[string, Partial<ResolveEventTimeInput>, string]> = [
    ["all-day without startsOn", { allDay: true }, "startsOn"],
    [
      "all-day with startsAt",
      { allDay: true, startsOn: "2026-04-12", startsAt: "2026-04-12T09:00:00Z" },
      "startsAt",
    ],
    [
      "all-day with endsAt",
      { allDay: true, startsOn: "2026-04-12", endsAt: "2026-04-12T10:00:00Z" },
      "endsAt",
    ],
    [
      "all-day range ending before it starts",
      { allDay: true, startsOn: "2026-04-12", endsOn: "2026-04-11" },
      "endsOn",
    ],
    ["all-day with an impossible date", { allDay: true, startsOn: "2026-02-30" }, "startsOn"],
    ["timed without startsAt", { allDay: false }, "startsAt"],
    [
      "timed with startsOn",
      { allDay: false, startsAt: "2026-04-12T09:00:00Z", startsOn: "2026-04-12" },
      "startsOn",
    ],
    [
      "timed with endsOn",
      { allDay: false, startsAt: "2026-04-12T09:00:00Z", endsOn: "2026-04-12" },
      "endsOn",
    ],
    ["timed with a date-only startsAt", { allDay: false, startsAt: "2026-04-12" }, "startsAt"],
    ["timed with an invalid time", { allDay: false, startsAt: "2026-04-12T25:00:00Z" }, "startsAt"],
    [
      "timed with an offset instead of Z",
      { allDay: false, startsAt: "2026-04-12T09:00:00+02:00" },
      "startsAt",
    ],
    [
      "timed range ending at its start",
      { allDay: false, startsAt: "2026-04-12T09:00:00Z", endsAt: "2026-04-12T09:00:00Z" },
      "endsAt",
    ],
    [
      "timed range ending before its start",
      { allDay: false, startsAt: "2026-04-12T09:00:00Z", endsAt: "2026-04-12T08:00:00Z" },
      "endsAt",
    ],
  ];

  it.each(invalidCases)("rejects %s", (_label, input, field) => {
    const error = rejected(() => resolveEventTime({ tz: "Europe/Madrid", ...input }));
    expect(error.details?.field).toBe(field);
  });

  it("rejects an invalid timezone", () => {
    rejected(() =>
      resolveEventTime({ allDay: false, startsAt: "2026-04-12T09:00:00Z", tz: "Not/AZone" }),
    );
  });

  it("requires yearly recurrence to be all-day", () => {
    const yearly = resolveEventTime({
      tz: "UTC",
      kind: "birthday",
      recurrence: "yearly",
      allDay: true,
      startsOn: "1985-04-12",
    });
    expect(yearly.startsOn).toBe("1985-04-12");
    const error = rejected(() =>
      resolveEventTime({
        tz: "UTC",
        kind: "birthday",
        recurrence: "yearly",
        allDay: false,
        startsAt: "2026-04-12T09:00:00Z",
      }),
    );
    expect(error.details?.field).toBe("recurrence");
  });

  it("ties only birthdays and anniversaries to yearly recurrence", () => {
    rejected(() =>
      resolveEventTime({
        tz: "UTC",
        kind: "birthday",
        recurrence: "none",
        allDay: true,
        startsOn: "1985-04-12",
      }),
    );
    rejected(() =>
      resolveEventTime({ tz: "UTC", kind: "anniversary", allDay: true, startsOn: "2015-04-12" }),
    );
    rejected(() =>
      resolveEventTime({
        tz: "UTC",
        kind: "reminder",
        recurrence: "yearly",
        allDay: true,
        startsOn: "2026-04-12",
      }),
    );
    expect(
      resolveEventTime({
        tz: "UTC",
        kind: "anniversary",
        recurrence: "yearly",
        allDay: true,
        startsOn: "2015-04-12",
      }).startsOn,
    ).toBe("2015-04-12");
    expect(
      resolveEventTime({
        tz: "UTC",
        kind: "reminder",
        recurrence: "none",
        allDay: false,
        startsAt: "2026-04-12T09:00:00Z",
      }).allDay,
    ).toBe(false);
  });
});
