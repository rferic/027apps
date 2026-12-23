import { DocumentsDomainError } from "./errors";

/**
 * Per-document reminder offsets (spec 2026-12-23, task 250): the days before
 * `expires_on` on which the linked Dates event reminds the owner. Offsets are
 * whole days 1..365, at most 10 per document, unique and kept in descending
 * order so the largest reminder comes first. Existing documents keep the
 * historical 60/30/7 cadence as their default.
 */
export const DEFAULT_ALERT_DAYS: readonly number[] = [60, 30, 7] as const;
export const MAX_ALERT_DAYS = 10;
export const MIN_ALERT_DAY = 1;
export const MAX_ALERT_DAY = 365;

export const alertDaysSchemaText = `alert_days must be an array of 1 to ${MAX_ALERT_DAYS} unique whole days between ${MIN_ALERT_DAY} and ${MAX_ALERT_DAY}`;

function invalid(message = alertDaysSchemaText): DocumentsDomainError {
  return new DocumentsDomainError("validation_failed", message, { field: "alert_days" });
}

/**
 * Validates and normalizes alert offsets: non-empty array, at most 10 unique
 * integers 1..365, returned sorted descending. Anything else raises
 * `validation_failed` with `field: "alert_days"`.
 */
export function normalizeAlertDays(value: unknown): number[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_ALERT_DAYS) {
    throw invalid();
  }
  const seen = new Set<number>();
  for (const item of value) {
    if (
      typeof item !== "number" ||
      !Number.isInteger(item) ||
      item < MIN_ALERT_DAY ||
      item > MAX_ALERT_DAY
    ) {
      throw invalid();
    }
    if (seen.has(item)) throw invalid();
    seen.add(item);
  }
  return [...seen].sort((left, right) => right - left);
}

/** True when two offset lists hold the same days, regardless of input order. */
export function sameAlertDays(
  left: readonly number[],
  right: readonly number[],
): boolean {
  if (left.length !== right.length) return false;
  const sortedLeft = [...left].sort((a, b) => b - a);
  const sortedRight = [...right].sort((a, b) => b - a);
  return sortedLeft.every((value, index) => value === sortedRight[index]);
}

/** Reads an array column from Postgres (array or JSON text) without trusting its shape. */
export function readAlertDays(value: unknown): number[] {
  let raw: unknown = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return [...DEFAULT_ALERT_DAYS];
    }
  }
  if (!Array.isArray(raw) || raw.length === 0) return [...DEFAULT_ALERT_DAYS];
  try {
    return normalizeAlertDays(raw.map((item) => Number(item)));
  } catch {
    return [...DEFAULT_ALERT_DAYS];
  }
}
