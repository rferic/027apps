/**
 * Time shapes, calendar dates, UTC instants and the derived all-day anchor
 * (spec §5.6, ADR 0008).
 *
 * An event has one of three exclusive time shapes:
 * - all-day: `allDay: true` + `startsOn` and optional `endsOn >= startsOn`, no
 *   chosen time. `startsAt` is only its derived anchor: 09:00 of `tz`.
 * - timed instant: `allDay: false` + `startsAt`, no `endsAt`.
 * - timed range: `allDay: false` + `startsAt` and `endsAt > startsAt`.
 *
 * Calendar dates are `YYYY-MM-DD`; instants are canonical ISO 8601 UTC (`Z`).
 */

import { validationError } from "./errors";

/** Hour of the derived anchor of an all-day event, in its event timezone. */
export const ALL_DAY_ANCHOR_HOUR = 9;

export type Instant = string | Date;

export type EventKind = "birthday" | "anniversary" | "reminder" | "source";
export type EventRecurrence = "none" | "yearly";

export interface AllDayTime {
  allDay: true;
  startsOn: string;
  endsOn: string | null;
  startsAt: string;
  endsAt: null;
}

export interface TimedTime {
  allDay: false;
  startsOn: null;
  endsOn: null;
  startsAt: string;
  endsAt: string | null;
}

export type EventTime = AllDayTime | TimedTime;

export interface EventTimeInput {
  allDay?: boolean;
  startsOn?: string | null;
  endsOn?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
}

export interface ResolveEventTimeInput extends EventTimeInput {
  tz: string;
  kind?: EventKind;
  recurrence?: EventRecurrence;
}

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/;
const EVENT_KINDS: readonly EventKind[] = ["birthday", "anniversary", "reminder", "source"];
const EVENT_RECURRENCES: readonly EventRecurrence[] = ["none", "yearly"];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Days in a month, leap years included (2100-02 has 28, 2000-02 has 29). */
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

/**
 * A named IANA timezone (`Europe/Madrid`, `Asia/Kolkata`, `UTC`). Intl also
 * accepts numeric offset strings such as `+02:00`; those are not a zone the
 * instance can save, so they are rejected here.
 */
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

export function requireTimeZone(value: unknown): string {
  if (!isValidTimeZone(value)) {
    throw validationError("tz must be a valid IANA timezone", { field: "tz" });
  }
  return value;
}

export function isIsoInstant(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    parseInstant(value);
    return true;
  } catch {
    // Guard: malformed input is a false answer, not a domain failure.
    return false;
  }
}

/**
 * Parses a canonical ISO 8601 UTC instant (`2026-04-12T07:00:00Z` or with
 * milliseconds) or accepts a `Date`. Rejects offsets, date-only strings and
 * impossible dates or times.
 */
export function parseInstant(value: Instant, field = "instant"): Date {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw validationError(`${field} must be a valid instant`, { field });
    }
    return new Date(value.getTime());
  }
  if (typeof value !== "string") {
    throw validationError(`${field} must be an ISO 8601 UTC instant`, { field });
  }
  const match = ISO_INSTANT.exec(value);
  if (!match) {
    throw validationError(`${field} must be an ISO 8601 UTC instant`, { field });
  }
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, fraction] = match;
  if (!isCalendarDate(`${yearText}-${monthText}-${dayText}`)) {
    throw validationError(`${field} must be a real date`, { field });
  }
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  if (hour > 23 || minute > 59 || second > 59) {
    throw validationError(`${field} has an out-of-range time`, { field });
  }
  const millisecond = fraction ? Number(fraction.padEnd(3, "0")) : 0;
  return new Date(
    utcMilliseconds(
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

function calendarDateParts(
  value: unknown,
  field: string,
): { year: number; month: number; day: number } {
  if (!isCalendarDate(value)) {
    throw validationError(`${field} must be a real calendar date YYYY-MM-DD`, { field });
  }
  return {
    year: Number(value.slice(0, 4)),
    month: Number(value.slice(5, 7)),
    day: Number(value.slice(8, 10)),
  };
}

function utcMilliseconds(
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

function localParts(at: Date, tz: string): LocalParts {
  const raw = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const values: Record<string, string> = {};
  for (const part of raw) {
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

/** The UTC instant of a local wall-clock time in `tz`, corrected twice for DST edges. */
function resolveLocalWallTime(parts: LocalParts, tz: string): Date {
  const target = utcMilliseconds(
    parts.year,
    parts.month,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  let guess = target;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const actual = localParts(new Date(guess), tz);
    const actualWall = utcMilliseconds(
      actual.year,
      actual.month,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
    );
    const difference = target - actualWall;
    if (difference === 0) break;
    guess += difference;
  }
  return new Date(guess);
}

const pad = (value: number, length: number): string => String(value).padStart(length, "0");

/** The calendar date of `at` in `tz`, as `YYYY-MM-DD`. */
export function localDate(at: Instant, tz: string): string {
  const instant = parseInstant(at, "instant");
  const zone = requireTimeZone(tz);
  const parts = localParts(instant, zone);
  return `${pad(parts.year, 4)}-${pad(parts.month, 2)}-${pad(parts.day, 2)}`;
}

/**
 * The local wall-clock calendar date and `HH:MM` time of an instant in `tz`.
 * The panel form reads and writes local dates and times in the event's timezone,
 * the same zone its stored UTC instant and all-day anchor use.
 */
export function localDateTime(at: Instant, tz: string): { date: string; time: string } {
  const instant = parseInstant(at, "instant");
  const zone = requireTimeZone(tz);
  const parts = localParts(instant, zone);
  return {
    date: `${pad(parts.year, 4)}-${pad(parts.month, 2)}-${pad(parts.day, 2)}`,
    time: `${pad(parts.hour, 2)}:${pad(parts.minute, 2)}`,
  };
}

const LOCAL_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Turns a local calendar date (`YYYY-MM-DD`) and wall-clock time (`HH:MM`) in
 * `tz` into the canonical UTC ISO instant stored by the API (`Z`). A local
 * time that does not exist or exists twice still resolves deterministically.
 */
export function instantFromLocalDateTime(date: string, time: string, tz: string): string {
  const zone = requireTimeZone(tz);
  const calendar = calendarDateParts(date, "startsAt");
  const match = LOCAL_TIME.exec(time);
  if (!match) {
    throw validationError("startsAt time must be a local HH:MM time", { field: "startsAt" });
  }
  const resolved = resolveLocalWallTime(
    {
      year: calendar.year,
      month: calendar.month,
      day: calendar.day,
      hour: Number(match[1]),
      minute: Number(match[2]),
      second: 0,
    },
    zone,
  );
  return resolved.toISOString();
}

/**
 * Shifts `at` by calendar days in `tz`, keeping the local wall-clock time. Two
 * calendar days across a DST change is 23 or 25 real hours, not always 48.
 */
export function shiftLocalDays(at: Instant, days: number, tz: string): Date {
  const instant = parseInstant(at, "instant");
  const zone = requireTimeZone(tz);
  if (!Number.isInteger(days)) {
    throw validationError("days must be an integer", { field: "days" });
  }
  const parts = localParts(instant, zone);
  const shifted = new Date(0);
  shifted.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  shifted.setUTCHours(0, 0, 0, 0);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  const targetParts: LocalParts = {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
  const resolved = resolveLocalWallTime(targetParts, zone);
  return new Date(resolved.getTime() + instant.getUTCMilliseconds());
}

/** The derived `starts_at` anchor of an all-day event: 09:00 of `tz` on `startsOn`. */
export function deriveAllDayAnchor(startsOn: string, tz: string): string {
  const zone = requireTimeZone(tz);
  const date = calendarDateParts(startsOn, "startsOn");
  const anchor = resolveLocalWallTime(
    {
      year: date.year,
      month: date.month,
      day: date.day,
      hour: ALL_DAY_ANCHOR_HOUR,
      minute: 0,
      second: 0,
    },
    zone,
  );
  return anchor.toISOString();
}

function validateKindAndRecurrence(
  kind: EventKind | undefined,
  recurrence: EventRecurrence | undefined,
  allDay: boolean,
): void {
  if (kind !== undefined && !EVENT_KINDS.includes(kind)) {
    throw validationError("kind is not a known event kind", { field: "kind" });
  }
  if (recurrence !== undefined && !EVENT_RECURRENCES.includes(recurrence)) {
    throw validationError("recurrence must be none or yearly", { field: "recurrence" });
  }
  const effective = recurrence ?? "none";
  if (effective === "yearly" && !allDay) {
    throw validationError("a yearly event must be all-day", { field: "recurrence" });
  }
  if (kind === undefined) return;
  const annualKind = kind === "birthday" || kind === "anniversary";
  if (annualKind && effective !== "yearly") {
    throw validationError(`${kind} events must repeat yearly`, { field: "recurrence" });
  }
  if (!annualKind && effective === "yearly") {
    throw validationError("only birthday and anniversary events may repeat yearly", {
      field: "recurrence",
    });
  }
}

/**
 * Validates the requested time shape and returns the persisted fields:
 * rejects mixed shapes (`startsAt` with `allDay: true`, `endsOn` without
 * `allDay`, `endsAt` with `allDay`, `endsAt <= startsAt`), derives the 09:00
 * anchor of all-day events, and enforces `yearly` → all-day and the kind ↔
 * recurrence checks of the schema (spec §5.2, §5.6).
 */
export function resolveEventTime(input: ResolveEventTimeInput): EventTime {
  const tz = requireTimeZone(input.tz);
  const allDay = input.allDay === undefined ? false : input.allDay;
  if (typeof allDay !== "boolean") {
    throw validationError("allDay must be a boolean", { field: "allDay" });
  }
  validateKindAndRecurrence(input.kind, input.recurrence, allDay);

  if (allDay) {
    if (input.startsAt != null) {
      throw validationError("startsAt is not accepted on an all-day event", { field: "startsAt" });
    }
    if (input.endsAt != null) {
      throw validationError("endsAt is not accepted on an all-day event", { field: "endsAt" });
    }
    if (input.startsOn == null) {
      throw validationError("an all-day event requires startsOn", { field: "startsOn" });
    }
    calendarDateParts(input.startsOn, "startsOn");
    let endsOn: string | null = null;
    if (input.endsOn != null) {
      calendarDateParts(input.endsOn, "endsOn");
      if (input.endsOn < input.startsOn) {
        throw validationError("endsOn must be on or after startsOn", { field: "endsOn" });
      }
      endsOn = input.endsOn;
    }
    return {
      allDay: true,
      startsOn: input.startsOn,
      endsOn,
      startsAt: deriveAllDayAnchor(input.startsOn, tz),
      endsAt: null,
    };
  }

  if (input.startsOn != null) {
    throw validationError("startsOn requires allDay: true", { field: "startsOn" });
  }
  if (input.endsOn != null) {
    throw validationError("endsOn requires allDay: true", { field: "endsOn" });
  }
  if (input.startsAt == null) {
    throw validationError("a timed event requires startsAt", { field: "startsAt" });
  }
  const startsAt = parseInstant(input.startsAt, "startsAt");
  let endsAt: string | null = null;
  if (input.endsAt != null) {
    const ends = parseInstant(input.endsAt, "endsAt");
    if (ends.getTime() <= startsAt.getTime()) {
      throw validationError("endsAt must be strictly after startsAt", { field: "endsAt" });
    }
    endsAt = ends.toISOString();
  }
  return {
    allDay: false,
    startsOn: null,
    endsOn: null,
    startsAt: startsAt.toISOString(),
    endsAt,
  };
}
