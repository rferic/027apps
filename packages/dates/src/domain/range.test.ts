import { describe, expect, it } from "vitest";
import { overlapsRange, type RangeEventShape } from "./range";

const allDay = (overrides: Partial<RangeEventShape> = {}): RangeEventShape => ({
  allDay: true,
  startsOn: "2026-04-12",
  endsOn: null,
  startsAt: "2026-04-12T07:00:00.000Z",
  endsAt: null,
  tz: "Europe/Madrid",
  recurrence: "none",
  ...overrides,
});

const timed = (overrides: Partial<RangeEventShape> = {}): RangeEventShape => ({
  allDay: false,
  startsOn: null,
  endsOn: null,
  startsAt: "2026-04-12T09:00:00.000Z",
  endsAt: null,
  tz: "Europe/Madrid",
  recurrence: "none",
  ...overrides,
});

describe("events range membership", () => {
  it("includes an all-day event on its day and excludes it outside", () => {
    expect(overlapsRange(allDay(), "2026-04-12", "2026-04-12")).toBe(true);
    expect(overlapsRange(allDay(), "2026-04-01", "2026-04-30")).toBe(true);
    expect(overlapsRange(allDay(), "2026-04-13", "2026-04-30")).toBe(false);
    expect(overlapsRange(allDay(), "2026-03-01", "2026-04-11")).toBe(false);
  });

  it("occupies every day of an all-day range, including the end day", () => {
    const range = allDay({ startsOn: "2026-04-10", endsOn: "2026-04-15" });
    expect(overlapsRange(range, "2026-04-15", "2026-04-20")).toBe(true);
    expect(overlapsRange(range, "2026-04-08", "2026-04-10")).toBe(true);
    expect(overlapsRange(range, "2026-04-12", "2026-04-12")).toBe(true);
    expect(overlapsRange(range, "2026-04-16", "2026-04-20")).toBe(false);
  });

  it("projects a yearly event by month and day into the requested year", () => {
    const birthday = allDay({
      startsOn: "1985-04-12",
      startsAt: "2026-04-12T07:00:00.000Z",
      recurrence: "yearly",
    });
    expect(overlapsRange(birthday, "2031-04-01", "2031-04-30")).toBe(true);
    expect(overlapsRange(birthday, "2031-04-13", "2031-04-30")).toBe(false);
    // 29 February is celebrated on 28 February in a non-leap year.
    const leap = allDay({ startsOn: "2000-02-29", recurrence: "yearly" });
    expect(overlapsRange(leap, "2027-02-28", "2027-02-28")).toBe(true);
    expect(overlapsRange(leap, "2028-02-29", "2028-02-29")).toBe(true);
    expect(overlapsRange(leap, "2027-03-01", "2027-03-31")).toBe(false);
  });

  it("places a timed instant on its local day in the event timezone", () => {
    // 23:30 UTC on 11 April is 01:30 on 12 April in Madrid.
    const instant = timed({ startsAt: "2026-04-11T23:30:00.000Z", tz: "Europe/Madrid" });
    expect(overlapsRange(instant, "2026-04-12", "2026-04-12")).toBe(true);
    expect(overlapsRange(instant, "2026-04-11", "2026-04-11")).toBe(false);
  });

  it("includes every day a timed range crosses, midnight included", () => {
    const range = timed({
      startsAt: "2026-04-12T22:00:00.000Z",
      endsAt: "2026-04-14T08:00:00.000Z",
      tz: "UTC",
    });
    expect(overlapsRange(range, "2026-04-12", "2026-04-12")).toBe(true);
    expect(overlapsRange(range, "2026-04-13", "2026-04-13")).toBe(true);
    expect(overlapsRange(range, "2026-04-14", "2026-04-14")).toBe(true);
    expect(overlapsRange(range, "2026-04-15", "2026-04-20")).toBe(false);
  });

  it("refuses an inverted or malformed range", () => {
    expect(overlapsRange(allDay(), "2026-04-30", "2026-04-01")).toBe(false);
    expect(overlapsRange(allDay(), "2026-04-12", "not-a-date")).toBe(false);
  });
});
