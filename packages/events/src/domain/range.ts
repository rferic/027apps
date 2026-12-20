/**
 * Range membership for the calendar query (spec §6.2, §9.1).
 *
 * `GET /api/v1/events?from&to` answers the events that occupy at least one
 * calendar day of the inclusive range, interpreted in each event's own `tz`:
 * - an all-day event occupies every day `starts_on..ends_on` (one day without
 *   `ends_on`);
 * - a yearly event is projected by its `(month, day)` identity to each year
 *   the range touches (29 February clamps to 28 in non-leap years);
 * - a timed instant or range occupies the local days its `[starts_at, ends_at]`
 *   interval crosses, including ranges that span midnight.
 */

import { annualOccurrenceDate } from "./occurrence";
import { localDate } from "./time";

export interface RangeEventShape {
  allDay: boolean;
  startsOn: string | null;
  endsOn: string | null;
  startsAt: string;
  endsAt: string | null;
  tz: string;
  recurrence: string;
}

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isDateText(value: unknown): value is string {
  return typeof value === "string" && CALENDAR_DATE.test(value);
}

/**
 * Whether the event occupies any calendar day of the inclusive `[from, to]`
 * range. Dates are `YYYY-MM-DD` calendar days.
 */
export function overlapsRange(
  event: RangeEventShape,
  from: string,
  to: string,
): boolean {
  if (!isDateText(from) || !isDateText(to) || from > to) return false;

  if (event.allDay) {
    if (!event.startsOn) return false;
    if (event.recurrence === "yearly") {
      const fromYear = Number(from.slice(0, 4));
      const toYear = Number(to.slice(0, 4));
      for (let year = fromYear; year <= toYear; year += 1) {
        const projected = annualOccurrenceDate(event.startsOn, year);
        if (projected >= from && projected <= to) return true;
      }
      return false;
    }
    const lastDay = event.endsOn ?? event.startsOn;
    return event.startsOn <= to && lastDay >= from;
  }

  const startDay = localDate(event.startsAt, event.tz);
  const endDay = event.endsAt ? localDate(event.endsAt, event.tz) : startDay;
  return startDay <= to && endDay >= from;
}
