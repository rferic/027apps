import {
  DOCUMENT_EXPIRY_LABELS,
  DOCUMENT_EXPIRY_UI_LABELS,
  DOCUMENT_LOCALES,
  type DocumentLabelSet,
  type DocumentLocale,
} from "./catalogue.generated";
import { DocumentsDomainError } from "./errors";
import { isCalendarDate, localDate } from "./renewals";

/**
 * Expiry as a read-time projection (spec 2026-12-14 §6).
 *
 * `caducado`, `por vencer` and `al día` are derived from `expires_on` and
 * today; they are never stored, never written by a job and never trigger
 * anything. The 60/30/7 thresholds are visual labels and list ordering only.
 * Nothing here mentions events or promises notifications.
 */
export const EXPIRY_BANDS_DAYS = [60, 30, 7] as const;

/** Panel and list "due soon" window, in days. */
export const DUE_SOON_WINDOW_DAYS = 60;

export type ExpiryStatus = "none" | "expired" | "due_7" | "due_30" | "due_60" | "ok";
export type ExpiryBandDays = 7 | 30 | 60;

export interface ExpiryProjection {
  expires_on: string | null;
  /** Calendar days from today to `expires_on`; null when there is no expiry. */
  days_left: number | null;
  expiry_status: ExpiryStatus;
  /** Visual band only: 7, 30 or 60; null for expired, ok and none. */
  band_days: ExpiryBandDays | null;
}

const DAY_MS = 86_400_000;

function resolveLocale(locale: string | null | undefined): DocumentLocale {
  const base = String(locale ?? "")
    .toLowerCase()
    .split("-")[0];
  return (DOCUMENT_LOCALES as readonly string[]).includes(base)
    ? (base as DocumentLocale)
    : "en";
}

function requireDay(day: string, field: string): string {
  if (typeof day !== "string" || !isCalendarDate(day)) {
    throw new DocumentsDomainError(
      "validation_failed",
      `${field} must be a real day (YYYY-MM-DD)`,
    );
  }
  return day;
}

function dayStart(day: string): number {
  const [year, month, date] = day.split("-").map(Number);
  return Date.UTC(year!, month! - 1, date!);
}

/** Calendar days from `from` to `to`; both are `YYYY-MM-DD` days. */
export function calendarDaysBetween(from: string, to: string): number {
  return Math.round((dayStart(requireDay(to, "to")) - dayStart(requireDay(from, "from"))) / DAY_MS);
}

/** `days_left = expires_on - today`, or null without an expiry. */
export function daysLeft(expiresOn: string | null, today: string): number | null {
  const day = requireDay(today, "today");
  if (expiresOn === null) return null;
  return calendarDaysBetween(day, requireDay(expiresOn, "expires_on"));
}

export function expiryStatusFor(days: number | null): ExpiryStatus {
  if (days === null) return "none";
  if (days < 0) return "expired";
  if (days <= 7) return "due_7";
  if (days <= 30) return "due_30";
  if (days <= 60) return "due_60";
  return "ok";
}

function bandFor(days: number | null): ExpiryBandDays | null {
  if (days === null) return null;
  if (days >= 0 && days <= 7) return 7;
  if (days > 7 && days <= 30) return 30;
  if (days > 30 && days <= 60) return 60;
  return null;
}

export function projectExpiry(expiresOn: string | null, today: string): ExpiryProjection {
  const days = daysLeft(expiresOn, today);
  return {
    expires_on: expiresOn,
    days_left: days,
    expiry_status: expiryStatusFor(days),
    band_days: bandFor(days),
  };
}

/**
 * Same projection with "today" taken in `timezone` (the instance
 * `localization.timezone`, UTC by default; spec §4.6).
 */
export function projectExpiryAt(
  expiresOn: string | null,
  now: Date,
  timezone = "UTC",
): ExpiryProjection {
  let today: string;
  try {
    today = localDate(now, timezone);
  } catch {
    today = localDate(now, "UTC");
  }
  return projectExpiry(expiresOn, today);
}

function labelSet(locale: string | null | undefined): (key: string) => string {
  const resolved = resolveLocale(locale);
  return (key: string) => {
    const entry =
      DOCUMENT_EXPIRY_LABELS.find((row) => row.key === key) ??
      (DOCUMENT_EXPIRY_UI_LABELS as readonly DocumentLabelSet[]).find((row) => row.key === key);
    return entry?.labels[resolved] ?? entry?.labels.en ?? key;
  };
}

function fill(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{([^{}]+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

/** Label for one expiry projection in the requested locale. */
export function expiryLabel(
  projection: ExpiryProjection,
  locale: string | null | undefined,
  options: { document?: string } = {},
): string {
  const text = labelSet(locale);
  switch (projection.expiry_status) {
    case "none":
      return text("No expiry date");
    case "ok":
      return text("Up to date");
    case "expired": {
      const days = Math.abs(projection.days_left ?? 0);
      if (days === 1) return text("Expired 1 day ago");
      return fill(text("Expired {days} days ago"), { days });
    }
    case "due_7":
    case "due_30":
    case "due_60": {
      const days = projection.days_left ?? 0;
      if (days === 0) return text("Expires today");
      if (options.document) {
        return days === 1
          ? fill(text("{document} expires in 1 day"), { document: options.document })
          : fill(text("{document} expires in {days} days"), {
              document: options.document,
              days,
            });
      }
      if (days === 1) return text("Expires in 1 day");
      return fill(text("Expires in {days} days"), { days });
    }
  }
}

/** Visual band label (`≤ 7 days`, `≤ 30 days`, `≤ 60 days`), or null. */
export function bandLabel(
  projection: Pick<ExpiryProjection, "band_days">,
  locale: string | null | undefined,
): string | null {
  if (projection.band_days === null) return null;
  return fill(labelSet(locale)("≤ {days} days"), { days: projection.band_days });
}

/** One of the module's expiry copy keys in the requested locale. */
export function expiryText(key: string, locale: string | null | undefined): string {
  return labelSet(locale)(key);
}

/** True when the document is upcoming and inside the due-soon window. */
export function isDueSoon(
  projection: ExpiryProjection,
  windowDays: number = DUE_SOON_WINDOW_DAYS,
): boolean {
  const days = projection.days_left;
  return days !== null && days >= 0 && days <= windowDays;
}

/**
 * The "due soon" block: upcoming documents inside the window, soonest first.
 * Expired, archived and no-expiry documents are not part of it. It names only
 * the data: never events, alerts or reminders.
 */
export function dueSoon<T extends { expires_on: string | null; archived_at?: string | null }>(
  documents: readonly T[],
  today: string,
  windowDays: number = DUE_SOON_WINDOW_DAYS,
): { document: T; expiry: ExpiryProjection }[] {
  const rows: { document: T; expiry: ExpiryProjection; index: number }[] = [];
  documents.forEach((document, index) => {
    if (document.archived_at) return;
    const expiry = projectExpiry(document.expires_on, today);
    const days = expiry.days_left;
    if (days === null || days < 0 || days > windowDays) return;
    rows.push({ document, expiry, index });
  });
  rows.sort((left, right) => {
    const byDays = (left.expiry.days_left ?? 0) - (right.expiry.days_left ?? 0);
    if (byDays !== 0) return byDays;
    return left.index - right.index;
  });
  return rows.map(({ document, expiry }) => ({ document, expiry }));
}

/**
 * Whether the alerts switch may be shown: an expiry date, not archived and
 * the Core event port available (spec §7.5, §7.10). Without the port nothing
 * is painted or mentioned; without an expiry there is no switch.
 */
export function canOfferAlertsSwitch(
  document: { expires_on: string | null; archived_at?: string | null },
  eventLinkAvailable: boolean,
): boolean {
  if (eventLinkAvailable !== true) return false;
  if (document.expires_on === null || document.expires_on.length === 0) return false;
  return !document.archived_at;
}
