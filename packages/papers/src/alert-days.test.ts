import { describe, expect, it } from "vitest";
import {
  DEFAULT_ALERT_DAYS,
  MAX_ALERT_DAY,
  MAX_ALERT_DAYS,
  normalizeAlertDays,
  readAlertDays,
  sameAlertDays,
} from "./alert-days";
import { DocumentsDomainError } from "./errors";

function errorOf(run: () => unknown): DocumentsDomainError | null {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof DocumentsDomainError ? error : null;
  }
}

describe("alert days", () => {
  it("defaults to the historical 60/30/7 cadence", () => {
    expect(DEFAULT_ALERT_DAYS).toEqual([60, 30, 7]);
  });

  it("normalizes unique whole days 1..365 sorted descending", () => {
    expect(normalizeAlertDays([1, 90, 30, 14])).toEqual([90, 30, 14, 1]);
    expect(normalizeAlertDays([MAX_ALERT_DAY])).toEqual([MAX_ALERT_DAY]);
    expect(normalizeAlertDays(Array.from({ length: MAX_ALERT_DAYS }, (_, i) => i + 1))).toEqual(
      Array.from({ length: MAX_ALERT_DAYS }, (_, i) => MAX_ALERT_DAYS - i),
    );
  });

  it("rejects empty, out-of-range, non-integer, duplicate and oversized lists", () => {
    const invalid: unknown[] = [
      [],
      null,
      undefined,
      "60,30",
      [0],
      [366],
      [1.5],
      ["30"],
      [30, 30],
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
      { days: [30] },
    ];
    for (const value of invalid) {
      const error = errorOf(() => normalizeAlertDays(value));
      expect(error, JSON.stringify(value)).not.toBeNull();
      expect(error?.code).toBe("validation_failed");
      expect(error?.details).toMatchObject({ field: "alert_days" });
    }
  });

  it("compares lists independent of order", () => {
    expect(sameAlertDays([60, 30, 7], [7, 60, 30])).toBe(true);
    expect(sameAlertDays([60, 30], [60, 30, 7])).toBe(false);
    expect(sameAlertDays([60, 14], [60, 30])).toBe(false);
  });

  it("reads stored array columns and falls back safely", () => {
    expect(readAlertDays([90, 14])).toEqual([90, 14]);
    expect(readAlertDays("[30, 7]")).toEqual([30, 7]);
    expect(readAlertDays(null)).toEqual([60, 30, 7]);
    expect(readAlertDays("not json")).toEqual([60, 30, 7]);
    expect(readAlertDays([])).toEqual([60, 30, 7]);
    expect(readAlertDays([0, 999])).toEqual([60, 30, 7]);
  });
});
