import Link from "next/link";
import type { EventView } from "@027apps/dates/service.js";
import { localizedCatalogue } from "@027apps/dates/catalogue.js";
import { calendarMonth, monthGrid } from "@027apps/dates/panel.js";
import {
  CategoryChip,
  CategoryGlyph,
} from "@027apps/dates/admin/components/category-style";
import type { Locale } from "@027apps/i18n/types.js";
import {
  currentMonth,
  eventCategoryStyle,
  kindLabel,
  monthLabel,
  shiftMonth,
  weekdayLabels,
} from "@/lib/app/dates-display";
import { datesEventHref, type DatesContext } from "@/lib/app/dates-context";
import type { Translator } from "@/lib/app/types";

function presentKinds(events: readonly EventView[], locale: Locale): string[] {
  const catalogue = localizedCatalogue(locale);
  const present = new Set<string>(events.map((event) => event.kind));
  const ordered = catalogue.categories
    .map((category) => category.key as string)
    .filter((key) => present.has(key));
  if (present.has("source")) ordered.push("source");
  return ordered;
}

function dayLabel(date: string, locale: string): string {
  const parsed = new Date(`${date}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(parsed);
}

function DatesCalendarLegend({
  events,
  locale,
  tr,
}: {
  events: readonly EventView[];
  locale: Locale;
  tr: Translator;
}) {
  const kinds = presentKinds(events, locale);
  if (kinds.length === 0) return null;
  const catalogue = localizedCatalogue(locale);
  return (
    <div
      className="app-dates-legend flex flex-wrap items-center"
      data-calendar-legend="true"
      aria-label={tr("Type")}
    >
      {kinds.map((kind) => {
        if (kind === "source") {
          return (
            <CategoryChip
              key={kind}
              label={catalogue.source.label}
              color={catalogue.source.color}
              icon={catalogue.source.icon}
            />
          );
        }
        const category = catalogue.categories.find((entry) => entry.key === kind);
        if (!category) return null;
        return (
          <CategoryChip
            key={kind}
            label={category.label}
            color={category.color}
            icon={category.icon}
          />
        );
      })}
    </div>
  );
}

/**
 * The month grid of the Dates screen. It uses the module's shared calendar
 * projection: an all-day event occupies every day of `startsOn..endsOn`, a
 * timed range paints every local day it crosses, and a yearly event projects
 * its `(month, day)` into the displayed year. At phone widths the dense grid
 * gives way to a readable agenda whose event rows keep 44 px targets and name
 * the full date in their accessible label.
 */
export function DatesMonthCalendar({
  events,
  month,
  locale,
  tr,
  context,
}: {
  events: readonly EventView[];
  month: string;
  locale: Locale;
  tr: Translator;
  context?: DatesContext;
}) {
  const linkContext = context ?? { tab: "calendar" as const, month };
  const cells = monthGrid(month);
  const byDate = new Map(
    calendarMonth(events, month).map((day) => [day.date, day.events] as const),
  );
  const weekdays = weekdayLabels(locale);
  const agendaDays = cells.filter(
    (date): date is string => date !== null && (byDate.get(date)?.length ?? 0) > 0,
  );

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
        <span className="app-dates-month-label" aria-live="polite">
          {monthLabel(month, locale)}
        </span>
        <Link
          href={`/app/dates?tab=calendar&month=${shiftMonth(month, 1)}`}
          className="app-dates-month-link"
          aria-label={tr("Next month")}
        >
          ›
        </Link>
        <Link
          href={`/app/dates?tab=calendar&month=${currentMonth()}`}
          className="app-dates-today-link"
        >
          {tr("Today")}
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
                {(byDate.get(date) ?? []).map((event) => {
                  const style = eventCategoryStyle(event);
                  const kind = kindLabel(event.kind, locale);
                  return (
                    <li key={`${date}-${event.id}`}>
                      <Link
                        href={datesEventHref(event.id, linkContext)}
                        className={`app-dates-day-event dates-calendar-event dates-tone-${style.color}`}
                        data-event-kind={event.kind}
                        aria-label={`${dayLabel(date, locale)} · ${kind} · ${event.title}`}
                        title={`${kind} · ${event.title}`}
                      >
                        <span className="dates-calendar-event-glyph">
                          <CategoryGlyph icon={style.icon} size={10} />
                        </span>
                        <span className="dates-calendar-event-title">{event.title}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ),
        )}
      </div>

      <div className="app-dates-agenda" data-calendar-agenda="true">
        {agendaDays.map((date) => {
          const dayEvents = byDate.get(date) ?? [];
          return (
            <article key={date} className="app-dates-agenda-day" data-agenda-date={date}>
              <h3 className="app-dates-agenda-date">
                <time dateTime={date}>{dayLabel(date, locale)}</time>
              </h3>
              <ul className="app-dates-agenda-events">
                {dayEvents.map((event) => {
                  const style = eventCategoryStyle(event);
                  const kind = kindLabel(event.kind, locale);
                  return (
                    <li key={`${date}-${event.id}`}>
                      <Link
                        href={datesEventHref(event.id, linkContext)}
                        className={`app-dates-agenda-event dates-tone-${style.color}`}
                        data-event-kind={event.kind}
                        aria-label={`${dayLabel(date, locale)} · ${kind} · ${event.title}`}
                      >
                        <span className="dates-calendar-event-glyph">
                          <CategoryGlyph icon={style.icon} size={14} />
                        </span>
                        <span className="app-dates-agenda-title">{event.title}</span>
                        <span className="app-dates-agenda-kind">{kind}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </article>
          );
        })}
      </div>

      <DatesCalendarLegend events={events} locale={locale} tr={tr} />

      {events.length === 0 ? (
        <p className="app-dates-hint">{tr("No events this month.")}</p>
      ) : null}
    </div>
  );
}
