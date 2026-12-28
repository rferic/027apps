import { describe, expect, it } from "vitest";
import { DST_CASES } from "./dst-cases";
import { RoutinesDomainError } from "./errors";
import { scheduledInstant } from "./scheduled-instant";

function rejected(run: () => unknown): RoutinesDomainError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(RoutinesDomainError);
    const domainError = error as RoutinesDomainError;
    expect(domainError.code).toBe("validation_failed");
    return domainError;
  }
  throw new Error("expected the domain to reject the input");
}

describe("scheduledInstant: shared DST table", () => {
  it("covers normal times, gaps, overlaps and zone changes", () => {
    expect(DST_CASES.some((entry) => entry.kind === "normal")).toBe(true);
    expect(DST_CASES.some((entry) => entry.kind === "gap")).toBe(true);
    expect(DST_CASES.some((entry) => entry.kind === "overlap")).toBe(true);
    expect(DST_CASES.some((entry) => entry.kind === "zone")).toBe(true);
    expect(DST_CASES.length).toBeGreaterThanOrEqual(15);
  });

  for (const entry of DST_CASES) {
    it(`${entry.name} (${entry.date} ${entry.time} ${entry.tz})`, () => {
      expect(scheduledInstant(entry.date, entry.time, entry.tz)).toBe(entry.expected);
    });
  }

  it("never moves an existing instant when another zone is used for new routines", () => {
    const madrid = scheduledInstant("2026-06-15", "09:00", "Europe/Madrid");
    const newYork = scheduledInstant("2026-06-15", "09:00", "America/New_York");
    expect(madrid).toBe("2026-06-15T07:00:00.000Z");
    expect(newYork).toBe("2026-06-15T13:00:00.000Z");
    expect(madrid).not.toBe(newYork);
  });

  it("resolves an overlap to exactly one instant (the first occurrence)", () => {
    const first = scheduledInstant("2026-10-25", "02:30", "Europe/Madrid");
    expect(first).toBe("2026-10-25T00:30:00.000Z");
    // 00:30Z is 02:30 CEST; the second 02:30 would be 01:30Z.
    expect(first).not.toBe("2026-10-25T01:30:00.000Z");
  });

  it("resolves a gap to the first valid instant after the jump, not the next day", () => {
    const gap = scheduledInstant("2026-03-29", "02:30", "Europe/Madrid");
    expect(gap).toBe("2026-03-29T01:00:00.000Z");
    expect(gap.startsWith("2026-03-29")).toBe(true);
  });

  it("rejects malformed dates, times and zones", () => {
    rejected(() => scheduledInstant("2026-02-30", "09:00", "UTC"));
    rejected(() => scheduledInstant("2026-01-01", "9:00", "UTC"));
    rejected(() => scheduledInstant("2026-01-01", "09:00:00", "UTC"));
    rejected(() => scheduledInstant("2026-01-01", "24:00", "UTC"));
    rejected(() => scheduledInstant("2026-01-01", "09:60", "UTC"));
    rejected(() => scheduledInstant("2026-01-01", "09:00", "Mars/Olympus"));
  });
});
