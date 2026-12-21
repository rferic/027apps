import { describe, expect, it } from "vitest";
import { EventsDomainError } from "./errors";
import {
  annualOccurrenceDate,
  nextAnnualOccurrence,
  nextAnnualOccurrenceAfter,
} from "./occurrence";

describe("annual occurrence date", () => {
  it("keeps month and day and clamps 29 February to 28 in non-leap years", () => {
    expect(annualOccurrenceDate("1985-04-12", 2026)).toBe("2026-04-12");
    expect(annualOccurrenceDate("2024-02-29", 2024)).toBe("2024-02-29");
    expect(annualOccurrenceDate("2024-02-29", 2025)).toBe("2025-02-28");
    expect(annualOccurrenceDate("2024-02-29", 2028)).toBe("2028-02-29");
    // 2100 is not a leap year; 2000 is.
    expect(annualOccurrenceDate("2024-02-29", 2100)).toBe("2100-02-28");
    expect(annualOccurrenceDate("2024-02-29", 2000)).toBe("2000-02-29");
  });

  it("rejects an invalid startsOn", () => {
    expect(() => annualOccurrenceDate("2026-02-31", 2026)).toThrow(EventsDomainError);
  });
});

describe("next annual occurrence", () => {
  const cases: Array<{
    name: string;
    startsOn: string;
    tz: string;
    now: string;
    date: string;
    startsAt: string;
  }> = [
    {
      name: "before the date in the current year",
      startsOn: "1985-04-12",
      tz: "Europe/Madrid",
      now: "2026-04-12T06:59:59Z", // 08:59:59 CEST, one second before the 09:00 anchor
      date: "2026-04-12",
      startsAt: "2026-04-12T07:00:00.000Z",
    },
    {
      name: "exactly at the 09:00 anchor is not passed yet",
      startsOn: "1985-04-12",
      tz: "Europe/Madrid",
      now: "2026-04-12T07:00:00Z",
      date: "2026-04-12",
      startsAt: "2026-04-12T07:00:00.000Z",
    },
    {
      name: "a second after the 09:00 anchor rolls to next year",
      startsOn: "1985-04-12",
      tz: "Europe/Madrid",
      now: "2026-04-12T07:00:01Z",
      date: "2027-04-12",
      startsAt: "2027-04-12T07:00:00.000Z",
    },
    {
      name: "after the date later in the year rolls to next year",
      startsOn: "1985-04-12",
      tz: "Europe/Madrid",
      now: "2026-04-13T08:00:00Z",
      date: "2027-04-12",
      startsAt: "2027-04-12T07:00:00.000Z",
    },
    {
      name: "in January points to April of the same year",
      startsOn: "1985-04-12",
      tz: "Europe/Madrid",
      now: "2026-01-01T00:00:00Z",
      date: "2026-04-12",
      startsAt: "2026-04-12T07:00:00.000Z",
    },
    {
      name: "29 February in a non-leap year is celebrated on 28 February",
      startsOn: "2024-02-29",
      tz: "Europe/Madrid",
      now: "2025-02-01T00:00:00Z",
      date: "2025-02-28",
      startsAt: "2025-02-28T08:00:00.000Z",
    },
    {
      name: "29 February after the 28th anchor rolls to the next non-leap year",
      startsOn: "2024-02-29",
      tz: "Europe/Madrid",
      now: "2025-02-28T08:00:01Z",
      date: "2026-02-28",
      startsAt: "2026-02-28T08:00:00.000Z",
    },
    {
      name: "29 February finds the real leap day again in 2028",
      startsOn: "2024-02-29",
      tz: "Europe/Madrid",
      now: "2027-06-01T00:00:00Z",
      date: "2028-02-29",
      startsAt: "2028-02-29T08:00:00.000Z",
    },
    {
      name: "29 February on the leap day itself before 09:00 stays current",
      startsOn: "2024-02-29",
      tz: "Europe/Madrid",
      now: "2028-02-29T07:30:00Z", // 08:30 CET
      date: "2028-02-29",
      startsAt: "2028-02-29T08:00:00.000Z",
    },
    {
      name: "an anchor on the spring-forward day uses the new offset",
      startsOn: "2000-03-29",
      tz: "Europe/Madrid",
      now: "2026-03-01T00:00:00Z",
      date: "2026-03-29",
      startsAt: "2026-03-29T07:00:00.000Z",
    },
    {
      name: "an anchor on the fall-back day uses the new offset",
      startsOn: "2000-10-25",
      tz: "Europe/Madrid",
      now: "2026-10-01T00:00:00Z",
      date: "2026-10-25",
      startsAt: "2026-10-25T08:00:00.000Z",
    },
  ];

  it.each(cases)("$name", ({ startsOn, tz, now, date, startsAt }) => {
    expect(nextAnnualOccurrence({ startsOn, tz, now })).toEqual({ date, startsAt });
  });

  it("decides the passed anchor in the event timezone, not in UTC", () => {
    const now = "2026-04-12T08:00:00Z";
    // 20:00 NZST on 12 April: the 09:00 anchor has passed, so it rolls to 2027.
    const auckland = nextAnnualOccurrence({ startsOn: "1985-04-12", tz: "Pacific/Auckland", now });
    expect(auckland.date).toBe("2027-04-12");
    // 01:00 PDT on 12 April: the 09:00 anchor is still ahead today.
    const losAngeles = nextAnnualOccurrence({
      startsOn: "1985-04-12",
      tz: "America/Los_Angeles",
      now,
    });
    expect(losAngeles).toEqual({ date: "2026-04-12", startsAt: "2026-04-12T16:00:00.000Z" });
  });

  it("rejects invalid input", () => {
    expect(() => nextAnnualOccurrence({ startsOn: "2026-02-31", tz: "UTC", now: "2026-01-01T00:00:00Z" })).toThrow(
      EventsDomainError,
    );
    expect(() =>
      nextAnnualOccurrence({ startsOn: "1985-04-12", tz: "Not/AZone", now: "2026-01-01T00:00:00Z" }),
    ).toThrow(EventsDomainError);
  });
});

describe("next annual occurrence after an instant", () => {
  it("advances to the next occurrence strictly after the stored one", () => {
    expect(
      nextAnnualOccurrenceAfter({
        startsOn: "1985-04-12",
        tz: "Europe/Madrid",
        after: "2026-04-12T07:00:00Z",
      }),
    ).toEqual({ date: "2027-04-12", startsAt: "2027-04-12T07:00:00.000Z" });

    expect(
      nextAnnualOccurrenceAfter({
        startsOn: "2024-02-29",
        tz: "Europe/Madrid",
        after: "2025-02-28T08:00:00Z",
      }),
    ).toEqual({ date: "2026-02-28", startsAt: "2026-02-28T08:00:00.000Z" });

    expect(
      nextAnnualOccurrenceAfter({
        startsOn: "2024-02-29",
        tz: "Europe/Madrid",
        after: "2027-02-28T08:00:00Z",
      }),
    ).toEqual({ date: "2028-02-29", startsAt: "2028-02-29T08:00:00.000Z" });
  });

  it("does not return the occurrence that is already at the reference instant", () => {
    expect(
      nextAnnualOccurrenceAfter({
        startsOn: "1985-04-12",
        tz: "Europe/Madrid",
        after: "2026-04-12T06:00:00Z",
      }),
    ).toEqual({ date: "2026-04-12", startsAt: "2026-04-12T07:00:00.000Z" });
    expect(
      nextAnnualOccurrenceAfter({
        startsOn: "1985-04-12",
        tz: "Europe/Madrid",
        after: "2026-04-12T07:00:00Z",
      }).date,
    ).toBe("2027-04-12");
  });
});
