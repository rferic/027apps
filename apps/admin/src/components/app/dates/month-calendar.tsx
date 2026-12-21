import Link from "next/link";
import type { EventView } from "@027apps/dates/service.js";
import { calendarMonth, monthGrid } from "@027apps/dates/panel.js";
import type { Locale } from "@027apps/i18n/types.js";
import {
  monthLabel,
  shiftMonth,
  weekdayLabels,
} from "@/lib/app/dates-display";
import type { Translator } from "@/lib/app/types";

/**
 * The month grid of the Dates screen. It uses the module's shared calendar
 * projection: an all-day event occupies every day of `startsOn..endsOn`, a
 * timed range paints every local day it crosses, and a yearly event projects
 * its `(month, day)` into the displayed year.
 */
export function DatesMonthCalendar({
  events,
  month,
  locale,
  tr,
}: {
  events: readonly EventView[];
  month: string;
  locale: Locale;
  tr: Translator;
}) {
  const cells = monthGrid(month);
  const byDate = new Map(
    calendarMonth(events, month).map((day) => [day.date, day.events] as const),
  );
  const weekdays = weekdayLabels(locale);

  return (
    <div className="app-dates-month">
      <nav className="app-dates-month-nav" aria-label={monthLabel(month, locale)}>
        <Link
          href={`/app/dates?tab=calendar&month=${shiftMonth(month, -1)}`}
          className="app-dates-month-link"
          aria-label={tr("Previous month")}
        >
          ‹
        </Link>
        <span className="app-dates-month-label">{monthLabel(month, locale)}</span>
        <Link
          href={`/app/dates?tab=calendar&month=${shiftMonth(month, 1)}`}
          className="app-dates-month-link"
          aria-label={tr("Next month")}
        >
          ›
        </Link>
      </nav>

      <div className="app-dates-weekdays" aria-hidden="true">
        {weekdays.map((weekday) => (
          <span key={weekday} className="app-dates-weekday">
            {weekday}
          </span>
        ))}
      </div>

      <div className="app-dates-grid">
        {cells.map((date, index) =>
          date === null ? (
            <div
              key={`empty-${index}`}
              className="app-dates-day app-dates-day--empty"
              aria-hidden="true"
            />
          ) : (
            <div key={date} data-date={date} className="app-dates-day">
              <span className="app-dates-day-num">{Number(date.slice(8, 10))}</span>
              <ul className="app-dates-day-events">
                {(byDate.get(date) ?? []).map((event) => (
                  <li key={`${date}-${event.id}`}>
                    <Link
                      href={`/app/dates/${event.id}`}
                      className="app-dates-day-event"
                      title={event.title}
                    >
                      {event.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ),
        )}
      </div>

      {events.length === 0 ? (
        <p className="app-dates-hint">{tr("No events this month.")}</p>
      ) : null}
    </div>
  );
}
