import type {
  EventLinkInput,
  EventLinkSource,
  EventReminderSpec,
} from "@027apps/core/api/event-links.js";
import { DEFAULT_ALERT_DAYS, normalizeAlertDays } from "./alert-days";
import { localizedCatalogue } from "./catalogue";
import { DocumentsDomainError } from "./errors";
import { expiryText } from "./expiry";
import { isCalendarDate } from "./renewals";

/**
 * Pure domain helpers for the optional bridge to the dates module (spec
 * 2026-12-14 §7). The module never imports the dates package: it only fills
 * the `EventLinkPort` input and interprets its answers.
 *
 * A document expiry is a calendar date with no time. It travels as
 * `startsAt: "YYYY-MM-DD"`; the dates adapter stores an all-day event
 * (`all_day = true` + `starts_on`) and derives its anchor at 09:00 of
 * `localization.timezone`. Reminder offsets are the document's `alert_days`
 * (60/30/7 unless configured otherwise) measured before expiry at that same
 * derived anchor; any offset whose reminder is already past is omitted so the
 * dates module does not reject the create.
 */
export const DOCUMENT_EVENT_MODULE_KEY = "papers";
export const DOCUMENT_EVENT_SOURCE_FIELD = "expires_on";
/** Historical default offsets; kept as the default for documents without `alert_days`. */
export const RENEWAL_REMINDER_DAYS = DEFAULT_ALERT_DAYS;
export const ALL_DAY_ANCHOR_HOUR = 9;
/** Bounded lazy reconciliation page (spec §7.7). */
export const RECONCILE_PER_PAGE = 10;

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function validation(message: string, field?: string): DocumentsDomainError {
  return new DocumentsDomainError(
    "validation_failed",
    message,
    field ? { field } : undefined,
  );
}

function requireDay(value: unknown, field: string): string {
  if (typeof value !== "string" || !isCalendarDate(value)) {
    throw validation(`${field} must be a real calendar date (YYYY-MM-DD)`, field);
  }
  return value;
}

function requireTimezone(timezone: string): string {
  if (typeof timezone !== "string" || timezone.length === 0 || /^[+-]/.test(timezone)) {
    throw validation("timezone must be a valid IANA timezone", "timezone");
  }
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: timezone });
  } catch {
    throw validation("timezone must be a valid IANA timezone", "timezone");
  }
  return timezone;
}

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function localParts(at: Date, timezone: string): LocalParts {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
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

function utcMilliseconds(parts: LocalParts): number {
  const date = new Date(0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  date.setUTCHours(parts.hour, parts.minute, parts.second, 0);
  return date.getTime();
}

/**
 * UTC instant of a local wall-clock time in `timezone`, corrected up to three
 * times so DST edges resolve to the real wall-clock hour.
 */
function resolveLocalWallTime(parts: LocalParts, timezone: string): Date {
  const target = utcMilliseconds(parts);
  let guess = target;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const actual = localParts(new Date(guess), timezone);
    const actualWall = utcMilliseconds(actual);
    const difference = target - actualWall;
    if (difference === 0) break;
    guess += difference;
  }
  return new Date(guess);
}

/**
 * Derived anchor of the all-day event for a document expiry: 09:00 of
 * `timezone` on `startsOn`, as a UTC ISO instant. Mirrors the events
 * adapter's anchor derivation without importing its package.
 */
export function deriveAllDayAnchor(startsOn: string, timezone = "UTC"): string {
  const day = requireDay(startsOn, "startsOn");
  const zone = requireTimezone(timezone);
  const [year, month, date] = day.split("-").map(Number);
  return resolveLocalWallTime(
    {
      year: year!,
      month: month!,
      day: date!,
      hour: ALL_DAY_ANCHOR_HOUR,
      minute: 0,
      second: 0,
    },
    zone,
  ).toISOString();
}

function shiftCalendarDate(day: string, days: number): string {
  const value = requireDay(day, "expires_on");
  if (!Number.isInteger(days)) {
    throw validation("days must be an integer", "days");
  }
  const [year, month, date] = value.split("-").map(Number);
  const shifted = new Date(Date.UTC(year!, month! - 1, date!));
  shifted.setUTCDate(shifted.getUTCDate() + days);
  const y = String(shifted.getUTCFullYear()).padStart(4, "0");
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * `remind_at` of the `days`-before reminder against the expiry's derived
 * all-day anchor, keeping the 09:00 local wall time across DST changes.
 */
export function documentReminderAt(
  expiresOn: string,
  days: number,
  timezone = "UTC",
): string {
  const day = requireDay(expiresOn, "expires_on");
  if (!Number.isInteger(days) || days < 0) {
    throw validation("reminder offset must be a non-negative integer", "days");
  }
  return deriveAllDayAnchor(shiftCalendarDate(day, -days), timezone);
}

/**
 * Only the configured `alert_days` reminders whose `remind_at` is still in
 * the future, in descending order. A document expiring in two days with the
 * default cadence sends none (the event is created with `reminders: []` and
 * the owner can add their own in events).
 */
export function futureDocumentReminders(
  expiresOn: string,
  timezone: string,
  now: Date,
  alertDays: readonly number[] = DEFAULT_ALERT_DAYS,
): EventReminderSpec[] {
  const day = requireDay(expiresOn, "expires_on");
  const zone = requireTimezone(timezone);
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw validation("now must be a valid date", "now");
  }
  const days = normalizeAlertDays(alertDays);
  const reminders: EventReminderSpec[] = [];
  for (const value of days) {
    const remindAt = Date.parse(documentReminderAt(day, value, zone));
    if (remindAt > now.getTime()) {
      reminders.push({ value, unit: "days" });
    }
  }
  return reminders;
}

/** The source identity of a document's expiry projection. */
export function documentEventSource(recordId: string): EventLinkSource {
  if (typeof recordId !== "string" || recordId.length === 0) {
    throw validation("recordId is required", "recordId");
  }
  return {
    moduleKey: DOCUMENT_EVENT_MODULE_KEY,
    recordId,
    field: DOCUMENT_EVENT_SOURCE_FIELD,
  };
}

/**
 * Event title: `Renew: {category label}` in the creator's locale. It never
 * carries the subject or document number because the push travels
 * with this title (spec §7.4, §8.1).
 */
export function documentEventTitle(
  categoryKey: string,
  locale: string | null | undefined,
): string {
  const catalogue = localizedCatalogue(locale);
  const category = catalogue.categories.find((entry) => entry.key === categoryKey);
  if (!category) {
    throw new DocumentsDomainError(
      "category_not_found",
      `unknown document category: ${categoryKey}`,
    );
  }
  const template = expiryText("Renew: {document}", locale);
  return template.replace("{document}", category.label);
}

export interface DocumentEventDocument {
  id: string;
  category_key: string;
  expires_on: string | null;
  /** Days before expiry to remind; defaults to the historical 60/30/7. */
  alert_days?: readonly number[] | null;
}

export interface DocumentEventInputOptions {
  locale?: string | null;
  timezone?: string;
  now: Date;
}

/**
 * Fills `EventLinkInput` for `create` (or the ignored payload of `update`):
 * date-only `startsAt`, title from the category label and only future
 * reminders. Without an expiry the switch cannot be enabled.
 */
export function documentEventInput(
  document: DocumentEventDocument,
  options: DocumentEventInputOptions,
): EventLinkInput {
  if (document.expires_on === null || document.expires_on === undefined) {
    throw new DocumentsDomainError(
      "alerts_require_expiry",
      "alerts require an expiry date on the document",
    );
  }
  const expiresOn = requireDay(document.expires_on, "expires_on");
  const timezone = requireTimezone(options.timezone ?? "UTC");
  const source = documentEventSource(document.id);
  const alertDays = document.alert_days ?? DEFAULT_ALERT_DAYS;
  return {
    moduleKey: source.moduleKey,
    recordId: source.recordId,
    title: documentEventTitle(document.category_key, options.locale),
    startsAt: expiresOn,
    reminders: futureDocumentReminders(expiresOn, timezone, options.now, alertDays),
  };
}

/** A date-only `startsAt` is a real calendar day; used when parsing `get`. */
export function isDocumentEventDate(value: unknown): value is string {
  return typeof value === "string" && DATE_ONLY.test(value) && isCalendarDate(value);
}

/** Calendar arithmetic helper for callers that need the reminder window. */
export function calendarDateShift(day: string, days: number): string {
  return shiftCalendarDate(day, days);
}
