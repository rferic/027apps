import type { Locale } from "@027apps/i18n/types.js";

const DEFAULT_TIME_ZONE = "UTC";

const DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
};

const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  ...DATE_OPTIONS,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
};

/**
 * A stored IANA identifier can be stale after a configuration change. Creating
 * a formatter is the cheapest runtime validation; an invalid zone throws.
 */
export function resolveTimeZone(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format(0);
    return value;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/**
 * Formats an instant at the presentation edge (ADR 0008 §2). Server and client
 * must pass the same explicit `timeZone`; otherwise the server formats in UTC
 * and hydration compares two different calendar days.
 */
export function formatDate(
  value: string,
  { locale, timeZone }: { locale: Locale; timeZone: string },
): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(locale, {
    ...DATE_OPTIONS,
    timeZone: resolveTimeZone(timeZone),
  }).format(date);
}

/**
 * Formats an instant with its local date, time and minutes at the
 * presentation edge, in the user's profile timezone.
 */
export function formatDateTime(
  value: string,
  { locale, timeZone }: { locale: Locale; timeZone: string },
): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(locale, {
    ...DATE_TIME_OPTIONS,
    timeZone: resolveTimeZone(timeZone),
  }).format(date);
}

/** Calendar day (`YYYY-MM-DD`) of an instant in the presentation time zone. */
export function calendarDayInTimeZone(value: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: resolveTimeZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
