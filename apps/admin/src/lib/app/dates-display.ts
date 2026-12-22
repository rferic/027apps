import type { EventReminderSpec } from "@027apps/core/api/event-links.js";
import type { EventView } from "@027apps/dates/service.js";
import { categoryLabel, categoryStyleFor } from "@027apps/dates/catalogue.js";
import { localDate } from "@027apps/dates/domain/time.js";
import { monthRange } from "@027apps/dates/panel.js";
import type { Locale } from "@027apps/i18n/types.js";
import { formatCalendarDate } from "@/lib/app/format";
import type { Translator } from "@/lib/app/types";

/**
 * Presentation helpers for the Dates screen of the PWA. Instants are formatted
 * at the edge in the event's own `tz` (ADR 0008); calendar dates are formatted
 * in UTC so a day never shifts with the viewer's zone.
 */

const MONTH = /^\d{4}-\d{2}$/;

/** Translated category label for any event kind, including reserved `source`. */
export function kindLabel(kind: string, locale: Locale | string): string {
  return categoryLabel(kind, locale);
}

/** Static style from the API projection, with a catalogue fallback for old mocks. */
export function eventCategoryStyle(
  event: Pick<EventView, "kind" | "category">,
) {
  return event.category ?? categoryStyleFor(event.kind);
}

/** `Documents` from `documents`, `Owe No` from `owe-no`. */
export function sourceModuleLabel(moduleKey: string): string {
  return moduleKey
    .split(/[-_]/)
    .filter((part) => part.length > 0)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

function formatLocalInstant(
  instant: string,
  tz: string,
  locale: Locale,
  withTime: boolean,
): string {
  const parsed = new Date(instant);
  if (Number.isNaN(parsed.getTime())) return instant;
  const options: Intl.DateTimeFormatOptions = {
    timeZone: tz,
    day: "numeric",
    month: "short",
    year: "numeric",
  };
  if (withTime) {
    options.hour = "2-digit";
    options.minute = "2-digit";
    options.hourCycle = "h23";
  }
  try {
    return new Intl.DateTimeFormat(locale, options).format(parsed);
  } catch {
    return instant;
  }
}

export function formatEventInstant(instant: string, tz: string, locale: Locale): string {
  return formatLocalInstant(instant, tz, locale, true);
}

export function formatEventTime(instant: string, tz: string, locale: Locale): string {
  const parsed = new Date(instant);
  if (Number.isNaN(parsed.getTime())) return instant;
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(parsed);
  } catch {
    return instant;
  }
}

/** `All day on {date}`, `All day from {start} to {end}` or the timed summary. */
export function eventTimeSummary(event: EventView, locale: Locale, tr: Translator): string {
  if (event.allDay) {
    const start = formatCalendarDate(event.startsOn ?? "", locale);
    if (event.endsOn) {
      return tr("All day from {start} to {end}", {
        start,
        end: formatCalendarDate(event.endsOn, locale),
      });
    }
    return tr("All day on {date}", { date: start });
  }
  if (event.endsAt) {
    return tr("From {start} to {end}", {
      start: formatEventInstant(event.startsAt, event.tz, locale),
      end: formatEventInstant(event.endsAt, event.tz, locale),
    });
  }
  return tr("Starts {start}", {
    start: formatEventInstant(event.startsAt, event.tz, locale),
  });
}

/** The time badge of an upcoming card: "All day", "09:00" or "09:00 – 11:00". */
export function eventCardBadge(event: EventView, locale: Locale, tr: Translator): string {
  if (event.allDay) return tr("All day");
  const start = formatEventTime(event.startsAt, event.tz, locale);
  if (!event.endsAt) return start;
  return `${start} – ${formatEventTime(event.endsAt, event.tz, locale)}`;
}

/**
 * The date line of an upcoming card: the calendar day, or the date range when
 * an all-day range or a timed range crosses midnight.
 */
export function eventCardDate(event: EventView, locale: Locale): string {
  if (event.allDay) {
    const start = formatCalendarDate(event.startsOn ?? "", locale);
    if (event.endsOn) {
      const end = formatCalendarDate(event.endsOn, locale);
      if (end !== start) return `${start} – ${end}`;
    }
    return start;
  }
  try {
    const startDay = localDate(event.startsAt, event.tz);
    const endDay = event.endsAt ? localDate(event.endsAt, event.tz) : startDay;
    const start = formatCalendarDate(startDay, locale);
    if (endDay !== startDay) return `${start} – ${formatCalendarDate(endDay, locale)}`;
    return start;
  } catch {
    return event.startsAt;
  }
}

export function reminderText(reminder: EventReminderSpec, tr: Translator): string {
  if (reminder.unit === "hours") {
    return reminder.value === 1
      ? tr("1 hour before")
      : tr("{value} hours before", { value: reminder.value });
  }
  return reminder.value === 1
    ? tr("1 day before")
    : tr("{value} days before", { value: reminder.value });
}

export function monthLabel(month: string, locale: Locale): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      month: "long",
      year: "numeric",
    }).format(new Date(`${month}-01T12:00:00.000Z`));
  } catch {
    return month;
  }
}

export function dayLabel(date: string, locale: Locale): string {
  return formatCalendarDate(date, locale);
}

/** Short weekday names, Monday first, in the request language. */
export function weekdayLabels(locale: Locale): string[] {
  const monday = Date.UTC(2024, 0, 1, 12);
  return Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "short" }).format(
      new Date(monday + index * 24 * 60 * 60 * 1000),
    ),
  );
}

/** The current month in UTC, `YYYY-MM`. */
export function currentMonth(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}

/** A valid month query or the current one; never a 500 on a hand-edited URL. */
export function safeMonth(value: string | undefined, now: Date = new Date()): string {
  if (value !== undefined && MONTH.test(value)) {
    try {
      monthRange(value);
      return value;
    } catch {
      // fall through to the current month
    }
  }
  return currentMonth(now);
}

export function shiftMonth(month: string, delta: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const shifted = new Date(Date.UTC(year!, monthNumber! - 1 + delta, 1));
  return `${String(shifted.getUTCFullYear()).padStart(4, "0")}-${String(
    shifted.getUTCMonth() + 1,
  ).padStart(2, "0")}`;
}

export interface SourceInfo {
  summary: string;
  managedBy: string;
  locked: string;
  reference: string;
  openLabel: string;
  href: string;
}

/** The read-only projection card shared by the detail and edit screens. */
export function sourceInfoFor(
  event: EventView,
  locale: Locale,
  tr: Translator,
): SourceInfo | null {
  const source = event.source;
  if (!source) return null;
  const moduleLabel = sourceModuleLabel(source.moduleKey);
  return {
    summary: eventTimeSummary(event, locale, tr),
    managedBy: tr("Managed by {module}", { module: moduleLabel }),
    locked: tr(
      "This event is linked to another module. Its date is read-only here; the title and reminders are edited here.",
    ),
    reference: tr("Reference: {reference}", {
      reference: `${source.moduleKey} / ${source.recordId} / ${source.field}`,
    }),
    openLabel: tr("Open {module}", { module: moduleLabel }),
    href: `/app/${encodeURIComponent(source.moduleKey)}`,
  };
}
