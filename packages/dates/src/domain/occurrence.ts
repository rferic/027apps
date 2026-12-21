/**
 * Annual occurrence of a `yearly` event (spec §6.1).
 *
 * The identity is `(month, day)` of `starts_on`; the year is informative. In
 * a non-leap year 29 February is celebrated on 28 February, the last valid day
 * of its month. Every occurrence is anchored to 09:00 of the event's `tz`.
 */

import { validationError } from "./errors";
import {
  daysInMonth,
  deriveAllDayAnchor,
  isCalendarDate,
  localDate,
  parseInstant,
  requireTimeZone,
  type Instant,
} from "./time";

export interface AnnualOccurrence {
  /** Calendar date of the occurrence, `YYYY-MM-DD`. */
  date: string;
  /** Derived 09:00 `tz` anchor of that date, ISO 8601 UTC. */
  startsAt: string;
}

/** The date a monthly/day identity falls on in `year`, clamping 29 Feb to 28. */
export function annualOccurrenceDate(startsOn: string, year: number): string {
  if (!isCalendarDate(startsOn)) {
    throw validationError("startsOn must be a real calendar date YYYY-MM-DD", { field: "startsOn" });
  }
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    throw validationError("year must be an integer between 1 and 9999", { field: "year" });
  }
  const month = Number(startsOn.slice(5, 7));
  const day = Number(startsOn.slice(8, 10));
  const clampedDay = Math.min(day, daysInMonth(year, month));
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

function occurrenceInYear(startsOn: string, tz: string, year: number): AnnualOccurrence {
  const date = annualOccurrenceDate(startsOn, year);
  return { date, startsAt: deriveAllDayAnchor(date, tz) };
}

/**
 * The next occurrence that has not passed at `now` in the event's `tz`: the
 * first date with the identity's month and day whose 09:00 anchor is at or
 * after `now`. At exactly 09:00 the occurrence is still today's; a second
 * later it is next year's.
 */
export function nextAnnualOccurrence(input: {
  startsOn: string;
  tz: string;
  now: Instant;
}): AnnualOccurrence {
  const zone = requireTimeZone(input.tz);
  const now = parseInstant(input.now, "now");
  if (!isCalendarDate(input.startsOn)) {
    throw validationError("startsOn must be a real calendar date YYYY-MM-DD", { field: "startsOn" });
  }
  const year = Number(localDate(now, zone).slice(0, 4));
  const candidate = occurrenceInYear(input.startsOn, zone, year);
  if (Date.parse(candidate.startsAt) >= now.getTime()) return candidate;
  return occurrenceInYear(input.startsOn, zone, year + 1);
}

/**
 * The next occurrence strictly after `after`, used to advance a stored
 * `starts_at` when the current occurrence has passed (reconcile).
 */
export function nextAnnualOccurrenceAfter(input: {
  startsOn: string;
  tz: string;
  after: Instant;
}): AnnualOccurrence {
  const zone = requireTimeZone(input.tz);
  const after = parseInstant(input.after, "after");
  if (!isCalendarDate(input.startsOn)) {
    throw validationError("startsOn must be a real calendar date YYYY-MM-DD", { field: "startsOn" });
  }
  const year = Number(localDate(after, zone).slice(0, 4));
  const candidate = occurrenceInYear(input.startsOn, zone, year);
  if (Date.parse(candidate.startsAt) > after.getTime()) return candidate;
  return occurrenceInYear(input.startsOn, zone, year + 1);
}
