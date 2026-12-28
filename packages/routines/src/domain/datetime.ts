/**
 * Calendar dates, local HH:MM times, UTC instants and IANA timezones (ADR 0008,
 * sprint 30 spec §5.6). A routine stores a local calendar date and a local
 * wall-clock time per take; `scheduledInstant` derives the UTC instant in the
 * routine's frozen timezone with the explicit DST rules.
 */

import { validationError } from "./errors";

export type InstantInput = string | Date;

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const ISO_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) return 0;
  return month === 2 && isLeapYear(year) ? 29 : (MONTH_DAYS[month - 1] ?? 0);
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = CALENDAR_DATE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

export function requireCalendarDate(value: unknown, field: string): string {
  if (!isCalendarDate(value)) {
    throw validationError(field, `${field} must be a real calendar date YYYY-MM-DD`);
  }
  return value;
}

/** A local wall-clock time `HH:MM` with exact minutes (no seconds). */
export function isLocalTime(value: unknown): value is string {
  return typeof value === "string" && LOCAL_TIME.test(value);
}

export function requireLocalTime(value: unknown, field: string): string {
  if (!isLocalTime(value)) {
    throw validationError(field, `${field} must be a local HH:MM time`);
  }
  return value;
}

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 64 || trimmed !== value) return false;
  if (/^[+-]/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: value });
    return true;
  } catch {
    // Guard: an unknown zone is a false answer, not a domain failure.
    return false;
  }
}

export function requireTimeZone(value: unknown, field = "tz"): string {
  if (!isValidTimeZone(value)) {
    throw validationError(field, `${field} must be a valid IANA timezone`);
  }
  return value;
}

function utcFromParts(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0,
): number {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, millisecond);
  return date.getTime();
}

/** Parses a canonical UTC instant (`...Z`, optional 1–3 decimals) or a Date. */
export function parseInstant(value: InstantInput, field = "instant"): Date {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw validationError(field, `${field} must be a valid instant`);
    return new Date(value.getTime());
  }
  if (typeof value !== "string") {
    throw validationError(field, `${field} must be an ISO 8601 UTC instant`);
  }
  const match = ISO_INSTANT.exec(value);
  if (!match) {
    throw validationError(field, `${field} must be an ISO 8601 UTC instant ending in Z`);
  }
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, fraction] = match;
  if (!isCalendarDate(`${yearText}-${monthText}-${dayText}`)) {
    throw validationError(field, `${field} must be a real date`);
  }
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  if (hour > 23 || minute > 59 || second > 59) {
    throw validationError(field, `${field} has an out-of-range time`);
  }
  const millisecond = fraction ? Number(fraction.padEnd(3, "0")) : 0;
  return new Date(
    utcFromParts(
      Number(yearText),
      Number(monthText),
      Number(dayText),
      hour,
      minute,
      second,
      millisecond,
    ),
  );
}

export function isIsoInstant(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    parseInstant(value);
    return true;
  } catch {
    return false;
  }
}

/** Canonical ISO 8601 UTC string (`YYYY-MM-DDTHH:MM:SS.sssZ`). */
export function toIsoInstant(value: InstantInput, field = "instant"): string {
  return parseInstant(value, field).toISOString();
}

export function addMinutes(value: InstantInput, minutes: number, field = "instant"): string {
  const ms = parseInstant(value, field).getTime();
  return new Date(ms + minutes * 60_000).toISOString();
}

const pad = (value: number, length: number): string => String(value).padStart(length, "0");

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(tz: string): Intl.DateTimeFormat {
  let formatter = formatters.get(tz);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(tz, formatter);
  }
  return formatter;
}

function localParts(utcMs: number, tz: string): LocalParts {
  const parts = formatterFor(tz).formatToParts(new Date(utcMs));
  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = part.value;
  }
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

/** The local wall clock of a UTC millisecond in `tz`, expressed as UTC ms. */
export function localWallMilliseconds(utcMs: number, tz: string): number {
  const parts = localParts(utcMs, tz);
  const millisecond = ((utcMs % 1000) + 1000) % 1000;
  return utcFromParts(
    parts.year,
    parts.month,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    millisecond,
  );
}

/** The calendar date (`YYYY-MM-DD`) of an instant in `tz`. */
export function localDate(value: InstantInput, tz: string): string {
  const instant = parseInstant(value);
  const zone = requireTimeZone(tz);
  const parts = localParts(instant.getTime(), zone);
  return `${pad(parts.year, 4)}-${pad(parts.month, 2)}-${pad(parts.day, 2)}`;
}

/** ISO-8601 weekday of a calendar date: Monday 1 … Sunday 7. */
export function isoWeekday(date: string): number {
  const valid = requireCalendarDate(date, "date");
  const [year, month, day] = valid.split("-").map(Number) as [number, number, number];
  const weekday = new Date(utcFromParts(year, month, day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/** Whole calendar days from `from` to `to` (`to - from`; negative if before). */
export function daysBetween(from: string, to: string): number {
  const a = requireCalendarDate(from, "from");
  const b = requireCalendarDate(to, "to");
  const [ay, am, ad] = a.split("-").map(Number) as [number, number, number];
  const [by, bm, bd] = b.split("-").map(Number) as [number, number, number];
  return Math.round((utcFromParts(by, bm, bd) - utcFromParts(ay, am, ad)) / 86_400_000);
}

/** UTC milliseconds for a wall-clock tuple; supports years before 100. */
export function utcMilliseconds(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0,
): number {
  return utcFromParts(year, month, day, hour, minute, second, millisecond);
}
