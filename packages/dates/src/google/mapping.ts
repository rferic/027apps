/**
 * Pure mapping between Dates events and Google Calendar events (owner decision
 * 232). No I/O: the sync engine and its tests use these functions directly.
 *
 * Supported Google shapes:
 * - single all-day events and all-day ranges (Google end date is exclusive);
 * - single timed instants and ranges (Dates timed instants are written as a
 *   one-hour Google event; Google timed ranges import as Dates ranges);
 * - yearly all-day recurrences (`RRULE:FREQ=YEARLY`, no interval/count/until);
 * - explicit reminder overrides converted to hours/days offsets.
 *
 * Unsupported shapes (other RRULEs, recurring exceptions, yearly timed events,
 * malformed dates) return `{ ok: false }` and are skipped, never corrupted.
 * Attendees are never sent and Google attendees are ignored; Google default
 * reminders (calendar defaults) are not imported.
 */

import { createHash } from "node:crypto";
import type { EventReminderSpec } from "@027apps/core/api/event-links.js";
import { nextAnnualOccurrence } from "../domain/occurrence";
import {
  deriveAllDayAnchor,
  isCalendarDate,
  isValidTimeZone,
} from "../domain/time";
import type {
  GoogleEvent,
  GoogleEventReminders,
  GoogleEventWrite,
  SyncedEventRecord,
} from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const IMPORT_WINDOW_PAST_DAYS = 365;
const IMPORT_WINDOW_FUTURE_DAYS = 730;
const TITLE_MAX = 120;
const NOTES_MAX = 2000;
const GOOGLE_REMINDER_MAX_MINUTES = 40_320; // 4 weeks
const GOOGLE_REMINDER_MAX_OVERRIDES = 5;
const REMINDER_MAX_VALUE = 365;

export interface ParsedGoogleEvent {
  title: string;
  notes: string | null;
  allDay: boolean;
  startsOn: string | null;
  endsOn: string | null;
  startsAt: string;
  endsAt: string | null;
  tz: string;
  recurrence: "none" | "yearly";
  reminders: EventReminderSpec[];
}

export type ParseGoogleEventResult =
  | { ok: true; event: ParsedGoogleEvent }
  | {
      ok: false;
      reason: "unsupported_recurrence" | "unsupported_shape" | "invalid_date";
    };

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}

/** Shifts a `YYYY-MM-DD` calendar date by days in UTC. */
export function addDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return `${pad(parsed.getUTCFullYear(), 4)}-${pad(parsed.getUTCMonth() + 1, 2)}-${pad(parsed.getUTCDate(), 2)}`;
}

function cleanText(value: string | null | undefined, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

function parseInstantText(value: string | null | undefined): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

function validZone(value: string | null | undefined, fallback: string): string {
  if (isValidTimeZone(value)) return value;
  return isValidTimeZone(fallback) ? fallback : "UTC";
}

/**
 * Classifies a Google `recurrence` array. Only a single `RRULE:FREQ=YEARLY`
 * (interval 1) is supported; anything else is reported as unsupported.
 */
export function classifyGoogleRecurrence(
  recurrence: readonly string[] | null | undefined,
): { supported: true; recurrence: "none" | "yearly" } | { supported: false } {
  if (!recurrence || recurrence.length === 0) return { supported: true, recurrence: "none" };
  if (recurrence.length !== 1) return { supported: false };
  const line = String(recurrence[0] ?? "").trim();
  if (!/^RRULE:FREQ=YEARLY(?:;INTERVAL=1)?$/i.test(line)) return { supported: false };
  return { supported: true, recurrence: "yearly" };
}

/** Maps Google reminder overrides to Dates `{ value, unit }` offsets. */
export function remindersFromGoogle(
  reminders: GoogleEventReminders | null | undefined,
): EventReminderSpec[] {
  const overrides = reminders?.overrides;
  if (!Array.isArray(overrides)) return [];
  const result: EventReminderSpec[] = [];
  const seen = new Set<string>();
  for (const override of overrides) {
    const minutes = override?.minutes;
    if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes <= 0) continue;
    let spec: EventReminderSpec | null = null;
    if (minutes % (24 * 60) === 0) {
      const value = minutes / (24 * 60);
      if (value >= 1 && value <= REMINDER_MAX_VALUE) spec = { value, unit: "days" };
    } else if (minutes % 60 === 0) {
      const value = minutes / 60;
      if (value >= 1 && value <= REMINDER_MAX_VALUE) spec = { value, unit: "hours" };
    }
    if (!spec) continue;
    const key = `${spec.unit}:${spec.value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(spec);
    if (result.length >= 10) break;
  }
  return result;
}

/** Maps Dates reminder offsets to Google popup overrides (max 4 weeks, 5 overrides). */
export function remindersToGoogle(
  spec: readonly EventReminderSpec[],
): Array<{ method: "popup"; minutes: number }> {
  const overrides: Array<{ method: "popup"; minutes: number }> = [];
  const seen = new Set<number>();
  for (const item of spec) {
    const minutes = item.unit === "hours" ? item.value * 60 : item.value * 24 * 60;
    if (!Number.isInteger(minutes) || minutes <= 0) continue;
    if (minutes > GOOGLE_REMINDER_MAX_MINUTES) continue;
    if (seen.has(minutes)) continue;
    seen.add(minutes);
    overrides.push({ method: "popup", minutes });
    if (overrides.length >= GOOGLE_REMINDER_MAX_OVERRIDES) break;
  }
  return overrides;
}

/**
 * Parses one Google event into Dates fields. `now` is required so a yearly
 * recurrence gets its next 09:00 anchor (and 29 February clamps to 28).
 */
export function parseGoogleEvent(
  item: GoogleEvent,
  options: { fallbackTz: string; now: string },
): ParseGoogleEventResult {
  if (item.recurringEventId) return { ok: false, reason: "unsupported_shape" };
  const recurrence = classifyGoogleRecurrence(item.recurrence);
  if (!recurrence.supported) return { ok: false, reason: "unsupported_recurrence" };

  const title = cleanText(item.summary, TITLE_MAX) ?? "Untitled event";
  const notes = cleanText(item.description, NOTES_MAX);
  const reminders = remindersFromGoogle(item.reminders);
  const start = item.start ?? null;
  const end = item.end ?? null;

  if (start?.date != null && start.date !== "") {
    const startsOn = start.date;
    if (!isCalendarDate(startsOn)) return { ok: false, reason: "invalid_date" };
    const tz = validZone(start.timeZone, options.fallbackTz);
    let endsOn: string | null = null;
    if (end?.date != null && end.date !== "") {
      if (!isCalendarDate(end.date)) return { ok: false, reason: "invalid_date" };
      const lastDay = addDays(end.date, -1);
      if (lastDay > startsOn) endsOn = lastDay;
    }
    const startsAt =
      recurrence.recurrence === "yearly"
        ? nextAnnualOccurrence({ startsOn, tz, now: options.now }).startsAt
        : deriveAllDayAnchor(startsOn, tz);
    return {
      ok: true,
      event: {
        title,
        notes,
        allDay: true,
        startsOn,
        endsOn,
        startsAt,
        endsAt: null,
        tz,
        recurrence: recurrence.recurrence,
        reminders,
      },
    };
  }

  if (start?.dateTime != null && start.dateTime !== "") {
    if (recurrence.recurrence === "yearly") return { ok: false, reason: "unsupported_shape" };
    const startsAt = parseInstantText(start.dateTime);
    if (!startsAt) return { ok: false, reason: "invalid_date" };
    const endIso = parseInstantText(end?.dateTime);
    const endsAt = endIso && Date.parse(endIso) > Date.parse(startsAt) ? endIso : null;
    const tz = validZone(start.timeZone, validZone(end?.timeZone, options.fallbackTz));
    return {
      ok: true,
      event: {
        title,
        notes,
        allDay: false,
        startsOn: null,
        endsOn: null,
        startsAt,
        endsAt,
        tz,
        recurrence: "none",
        reminders,
      },
    };
  }

  return { ok: false, reason: "unsupported_shape" };
}

/** Builds the Google event body for an insert or patch. */
export function toGoogleEventWrite(event: SyncedEventRecord): GoogleEventWrite {
  const title = cleanText(event.title, TITLE_MAX) ?? "Untitled event";
  const reminders = remindersToGoogle(event.reminderSpec);
  const base = {
    summary: title,
    description: event.notes,
    reminders: { useDefault: false as const, overrides: reminders },
    recurrence: event.recurrence === "yearly" ? ["RRULE:FREQ=YEARLY"] : [],
  };
  if (event.allDay && event.startsOn) {
    const endDate = event.endsOn ? addDays(event.endsOn, 1) : addDays(event.startsOn, 1);
    return {
      ...base,
      start: { date: event.startsOn },
      end: { date: endDate },
    };
  }
  const startMs = Date.parse(event.startsAt);
  const endMs = event.endsAt ? Date.parse(event.endsAt) : startMs + HOUR_MS;
  const endDate = new Date(Number.isNaN(endMs) || endMs <= startMs ? startMs + HOUR_MS : endMs);
  return {
    ...base,
    start: { dateTime: event.startsAt, timeZone: event.tz },
    end: { dateTime: endDate.toISOString(), timeZone: event.tz },
  };
}

/**
 * Canonical hash of the fields a sync owns. A local change is detected by
 * comparing this hash with the stored `synced_hash`; reminder order is
 * normalized so reordering the same offsets is not a change.
 */
export function eventSyncHash(event: Pick<
  SyncedEventRecord,
  | "title"
  | "kind"
  | "recurrence"
  | "allDay"
  | "startsOn"
  | "endsOn"
  | "startsAt"
  | "endsAt"
  | "tz"
  | "notes"
  | "reminderSpec"
>): string {
  const reminders = [...event.reminderSpec]
    .map((item) => ({ value: item.value, unit: item.unit }))
    .sort((left, right) => {
      if (left.unit !== right.unit) return left.unit < right.unit ? -1 : 1;
      return left.value - right.value;
    });
  const canonical = JSON.stringify({
    title: event.title,
    kind: event.kind,
    recurrence: event.recurrence,
    allDay: event.allDay,
    startsOn: event.startsOn,
    endsOn: event.endsOn,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    tz: event.tz,
    notes: event.notes,
    reminders,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

/**
 * Import window: past 1 year to next 2 years, in UTC. Yearly recurrences are
 * always imported (their next occurrence may fall inside the window).
 */
export function withinImportWindow(
  event: Pick<ParsedGoogleEvent, "allDay" | "startsOn" | "endsOn" | "startsAt" | "endsAt" | "recurrence">,
  now: string,
): boolean {
  if (event.recurrence === "yearly") return true;
  const nowMs = Date.parse(now);
  if (Number.isNaN(nowMs)) return true;
  const fromMs = nowMs - IMPORT_WINDOW_PAST_DAYS * DAY_MS;
  const toMs = nowMs + IMPORT_WINDOW_FUTURE_DAYS * DAY_MS;
  if (event.allDay && event.startsOn) {
    const fromDate = new Date(fromMs).toISOString().slice(0, 10);
    const toDate = new Date(toMs).toISOString().slice(0, 10);
    const last = event.endsOn ?? event.startsOn;
    return last >= fromDate && event.startsOn <= toDate;
  }
  const startMs = Date.parse(event.startsAt);
  if (Number.isNaN(startMs)) return false;
  const endMs = event.endsAt ? Date.parse(event.endsAt) : startMs;
  return (Number.isNaN(endMs) ? startMs : endMs) >= fromMs && startMs <= toMs;
}

/** Whether a Google event timestamp is strictly newer than the stored one. */
export function isNewerGoogleUpdate(
  candidate: string | null | undefined,
  stored: string | null | undefined,
): boolean {
  if (!candidate) return false;
  if (!stored) return true;
  const candidateMs = Date.parse(candidate);
  const storedMs = Date.parse(stored);
  if (Number.isNaN(candidateMs)) return false;
  if (Number.isNaN(storedMs)) return true;
  return candidateMs > storedMs;
}
