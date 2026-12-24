import { getEvent, listEvents, participantCandidates } from "@027apps/dates/service.js";
import {
  calendarMonth,
  monthGrid,
  monthRange,
  readEventsFormSettings,
} from "@027apps/dates/panel.js";
import type { EventView } from "@027apps/dates/service.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import {
  ErrorBanner,
  EventForm,
  KindBadge,
  OkBanner,
  ParticipantNames,
  ReminderList,
  eventTimeSummary,
  formatEventTime,
  kindLabel,
  sourceModuleLabel,
  translator,
  type EventsPanelActions,
  type Translate,
} from "../shared";
import { CategoryChip, CategoryGlyph } from "../components/category-style";
import { localizedCatalogue } from "../../src/catalogue";
import { ConfirmForm } from "../components/confirm-form";

export const MONTH = /^\d{4}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function param(
  searchParams: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const value = searchParams[key];
  return typeof value === "string" ? value : undefined;
}

function shiftMonth(month: string, delta: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const shifted = new Date(Date.UTC(year!, monthNumber! - 1 + delta, 1));
  return `${String(shifted.getUTCFullYear()).padStart(4, "0")}-${String(
    shifted.getUTCMonth() + 1,
  ).padStart(2, "0")}`;
}

function monthLabel(month: string, locale: string): string {
  const label = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(`${month}-01T12:00:00.000Z`));
  if (!label) return label;
  return `${label.slice(0, 1).toLocaleUpperCase(locale)}${label.slice(1)}`;
}

/** Short weekday names, Monday first, in the request language. */
function weekdayLabels(locale: string): string[] {
  const monday = Date.UTC(2024, 0, 1, 12);
  return Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "short" }).format(
      new Date(monday + index * 24 * 60 * 60 * 1000),
    ),
  );
}

/** The day of the month as a localized number (`22`), never the ISO date. */
function dayNumber(date: string, locale: string): string {
  const day = Number(date.slice(8, 10));
  try {
    return new Intl.NumberFormat(locale).format(day);
  } catch {
    return String(day);
  }
}

/** Index (0 = Monday) of a calendar date in the Monday-first weekday labels. */
function weekdayIndex(date: string): number {
  return (new Date(`${date}T12:00:00.000Z`).getUTCDay() + 6) % 7;
}

const PRIMARY_BUTTON =
  "inline-flex min-h-11 items-center justify-center rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const SECONDARY_BUTTON =
  "inline-flex min-h-11 items-center justify-center rounded-control border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const ICON_BUTTON =
  "inline-flex h-11 w-11 items-center justify-center rounded-control border border-border bg-surface text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function dayLabel(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00.000Z`));
}

function instantLabel(instant: string, tz: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: tz,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instant));
}

async function displayName(
  db: ModulePageContext["db"],
  userId: string | null,
): Promise<string | null> {
  if (!userId) return null;
  const { rows } = await db.query(
    "select id, display_name from public.profiles where id = any($1::uuid[])",
    [[userId]],
  );
  const row = rows[0];
  return row && typeof row.display_name === "string" ? row.display_name : null;
}

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

function presentKinds(events: readonly EventView[], locale: string): string[] {
  const catalogue = localizedCatalogue(locale);
  const present = new Set<string>(events.map((event) => event.kind));
  const keys = catalogue.categories.map((category) => category.key as string);
  const ordered = keys.filter((key) => present.has(key));
  if (present.has("source")) ordered.push("source");
  return ordered;
}

function CalendarLegend({
  events,
  locale,
  tr,
}: {
  events: readonly EventView[];
  locale: string;
  tr: Translate;
}) {
  const kinds = presentKinds(events, locale);
  if (kinds.length === 0) return null;
  const catalogue = localizedCatalogue(locale);
  return (
    <div
      className="flex flex-wrap items-center gap-1.5"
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

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={direction === "left" ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
    </svg>
  );
}

function CalendarEventChip({
  event,
  locale,
}: {
  event: EventView;
  locale: string;
}) {
  const kind = kindLabel(event.kind, locale);
  const time = event.allDay ? null : formatEventTime(event.startsAt, event.tz, locale);
  const tooltip = time ? `${kind} · ${time} · ${event.title}` : `${kind} · ${event.title}`;
  return (
    <a
      href={`/panel/dates?event=${encodeURIComponent(event.id)}`}
      data-event-kind={event.kind}
      title={tooltip}
      className={`dates-calendar-event dates-tone-${event.category.color} min-h-11 w-full min-w-0 text-[11px] leading-4 no-underline`}
    >
      <span className="dates-calendar-event-glyph">
        <CategoryGlyph icon={event.category.icon} size={12} />
      </span>
      <span className="sr-only">{kind}</span>
      {time ? (
        <span className="flex-none text-[10px] font-medium tabular-nums text-muted-foreground">
          {time}
        </span>
      ) : null}
      <span className="dates-calendar-event-title flex-1">{event.title}</span>
    </a>
  );
}

function CalendarView({
  context,
  events,
  month,
  loadFailed,
  tr,
}: {
  context: ModulePageContext;
  events: readonly EventView[];
  month: string;
  loadFailed: boolean;
  tr: Translate;
}) {
  const cells = monthGrid(month);
  const byDate = new Map(calendarMonth(events, month).map((day) => [day.date, day.events]));
  const weeks: Array<Array<string | null>> = [];
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));
  const weekdays = weekdayLabels(context.locale);
  const today = new Date().toISOString().slice(0, 10);
  const todayMonth = today.slice(0, 7);
  const monthTitle = monthLabel(month, context.locale);
  const agendaDays = cells.filter(
    (date): date is string =>
      date !== null && (date === today || (byDate.get(date)?.length ?? 0) > 0),
  );

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-base font-bold">{tr("Calendar")}</h1>
          <p className="text-xs text-muted-foreground">{tr("Your events and the ones shared with you.")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/panel/dates?month=${todayMonth}`} className={SECONDARY_BUTTON}>
            {tr("Today")}
          </a>
          <a href="/panel/dates/upcoming" className={SECONDARY_BUTTON}>
            {tr("Upcoming")}
          </a>
          <a href="/panel/dates?new=1" className={PRIMARY_BUTTON}>
            {tr("New event")}
          </a>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav className="flex min-w-0 items-center gap-1.5" aria-label={tr("Calendar")}>
          <a
            href={`/panel/dates?month=${shiftMonth(month, -1)}`}
            aria-label={tr("Previous month")}
            className={ICON_BUTTON}
          >
            <Chevron direction="left" />
          </a>
          <h2 className="min-w-0 px-1 text-sm font-bold text-foreground sm:text-base" aria-live="polite">
            {monthTitle}
          </h2>
          <a
            href={`/panel/dates?month=${shiftMonth(month, 1)}`}
            aria-label={tr("Next month")}
            className={ICON_BUTTON}
          >
            <Chevron direction="right" />
          </a>
        </nav>
        <CalendarLegend events={events} locale={context.locale} tr={tr} />
      </div>

      <div className="hidden overflow-hidden rounded-card border border-border bg-surface md:block">
        <table className="w-full table-fixed border-collapse text-xs">
          <caption className="sr-only">{monthTitle}</caption>
          <thead>
            <tr className="bg-muted">
              {weekdays.map((weekday) => (
                <th
                  key={weekday}
                  scope="col"
                  className="border-b border-border px-2 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  {weekday}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, weekIndex) => {
              const lastRow = weekIndex === weeks.length - 1;
              return (
                <tr key={weekIndex}>
                  {week.map((date, dayIndex) => {
                    const isToday = date !== null && date === today;
                    const dayEvents = date ? (byDate.get(date) ?? []) : [];
                    const classes = [
                      "h-24 align-top p-1.5",
                      lastRow ? "" : "border-b border-border",
                      dayIndex < 6 ? "border-r border-border" : "",
                      date === null ? "bg-muted/40" : isToday ? "bg-accent/5" : "",
                    ]
                      .filter(Boolean)
                      .join(" ");
                    return (
                      <td
                        key={`${weekIndex}-${dayIndex}`}
                        {...(date ? { "data-date": date } : {})}
                        {...(isToday ? { "data-today": "true" } : {})}
                        className={classes}
                      >
                        {date ? (
                          <>
                            <div className="mb-1 flex items-center">
                              <time
                                dateTime={date}
                                aria-current={isToday ? "date" : undefined}
                                className={
                                  isToday
                                    ? "inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-accent-foreground"
                                    : "inline-flex h-6 min-w-6 items-center justify-center px-1 text-[11px] font-semibold text-muted-foreground"
                                }
                              >
                                {dayNumber(date, context.locale)}
                              </time>
                            </div>
                            <ul className="flex min-w-0 flex-col gap-1">
                              {dayEvents.map((event) => (
                                <li key={`${date}-${event.id}`} className="min-w-0">
                                  <CalendarEventChip event={event} locale={context.locale} />
                                </li>
                              ))}
                            </ul>
                          </>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-2 md:hidden" data-calendar-agenda="true">
        {agendaDays.map((date) => {
          const isToday = date === today;
          const dayEvents = byDate.get(date) ?? [];
          return (
            <article
              key={date}
              data-agenda-date={date}
              {...(isToday ? { "data-today": "true" } : {})}
              className={`flex flex-col gap-2 rounded-card border p-3 ${
                isToday ? "border-accent/50 bg-accent/5" : "border-border bg-surface"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {weekdays[weekdayIndex(date)]}
                </span>
                <time
                  dateTime={date}
                  aria-current={isToday ? "date" : undefined}
                  className={
                    isToday
                      ? "inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-bold text-accent-foreground"
                      : "text-sm font-semibold text-foreground"
                  }
                >
                  {dayNumber(date, context.locale)}
                </time>
                {isToday ? (
                  <span className="rounded-full border border-accent/40 px-2 py-0.5 text-[10px] font-semibold text-accent">
                    {tr("Today")}
                  </span>
                ) : null}
              </div>
              {dayEvents.length > 0 ? (
                <ul className="flex min-w-0 flex-col gap-1.5">
                  {dayEvents.map((event) => (
                    <li key={`${date}-${event.id}`} className="min-w-0">
                      <CalendarEventChip event={event} locale={context.locale} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </article>
          );
        })}
      </div>

      {events.length === 0 && !loadFailed ? (
        <p className="text-xs text-muted-foreground">{tr("No events this month.")}</p>
      ) : null}
    </>
  );
}

function DetailView({
  context,
  event,
  editedByName,
  actions,
  tr,
}: {
  context: ModulePageContext;
  event: EventView;
  editedByName: string | null;
  actions: EventsPanelActions;
  tr: Translate;
}) {
  const userId = context.caller.userId;
  const isCreator = event.created_by === userId;
  const isParticipant = event.participants.some((participant) => participant.userId === userId);
  const editedAt = event.last_edited_at
    ? instantLabel(event.last_edited_at, event.tz, context.locale)
    : null;
  const source = event.source;
  const sourceLabel = source ? sourceModuleLabel(source.moduleKey) : null;

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <a href="/panel/dates" className="text-xs font-semibold text-accent hover:underline">
            {tr("Back to calendar")}
          </a>
          <h1 className="text-base font-bold">{event.title}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <KindBadge kind={event.kind} locale={context.locale} />
            <span>{eventTimeSummary(event, context.locale, tr)}</span>
          </div>
        </div>
      </header>

      {source ? (
        <section className="flex flex-col gap-1 rounded-card border border-border bg-surface p-3 text-xs">
          <p className="font-semibold">
            {tr("Managed by {module}", { module: sourceLabel! })}
          </p>
          <p className="text-muted-foreground">
            {tr("This event is linked to another module. Its date is read-only here; the title and reminders are edited here.")}
          </p>
          <p className="text-muted-foreground">
            {tr("Reference: {reference}", {
              reference: `${source.moduleKey} / ${source.recordId} / ${source.field}`,
            })}
          </p>
          <a
            href={`/panel/${encodeURIComponent(source.moduleKey)}`}
            className="font-semibold text-accent hover:underline"
          >
            {tr("Open {module}", { module: sourceLabel! })}
          </a>
        </section>
      ) : null}

      <section className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {tr("Participants")}
        </h2>
        <ParticipantNames event={event} tr={tr} />
      </section>

      <section className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {tr("Reminders")}
        </h2>
        <ReminderList reminders={event.reminders} tr={tr} />
      </section>

      {event.notes ? (
        <section className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {tr("Notes")}
          </h2>
          <p className="whitespace-pre-wrap text-xs">{event.notes}</p>
        </section>
      ) : null}

      {editedAt ? (
        <p className="text-xs text-muted-foreground">
          {editedByName
            ? tr("Last edited by {name} on {date}", { name: editedByName, date: editedAt })
            : tr("Last edited on {date}", { date: editedAt })}
        </p>
      ) : null}

      <div className="action-dock">
        <div className="action-dock__start">
          <ConfirmForm
            action={actions.remove}
            fields={{ event: event.id }}
            label={tr("Delete event")}
            title={tr("Delete this event?")}
            body={tr("This event will be deleted for everyone.")}
            confirmLabel={tr("Delete event")}
            cancelLabel={tr("Cancel")}
          />
        </div>
        <div className="action-dock__actions">
          {isCreator ? (
            <button
              type="button"
              disabled
              aria-disabled="true"
              title={tr("The event owner cannot leave.")}
              className="inline-flex min-h-11 items-center rounded-control border border-border px-3 text-xs font-semibold opacity-50"
            >
              {tr("Leave event")}
            </button>
          ) : isParticipant ? (
            <form action={actions.leave}>
              <input type="hidden" name="event" value={event.id} />
              <button
                type="submit"
                className="inline-flex min-h-11 items-center rounded-control border border-border bg-surface px-3 text-xs font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {tr("Leave event")}
              </button>
            </form>
          ) : null}
          <a
            href={`/panel/dates?edit=${encodeURIComponent(event.id)}`}
            className="inline-flex min-h-11 items-center rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {tr("Edit")}
          </a>
        </div>
      </div>
      {isCreator ? (
        <p role="alert" data-code="owner_cannot_leave" className="text-xs font-semibold text-destructive">
          {tr("The event owner cannot leave.")}
        </p>
      ) : null}
    </>
  );
}

export interface EventsOverviewPageProps {
  context: ModulePageContext;
  actions: EventsPanelActions;
}

export default async function EventsOverviewPage({ context, actions }: EventsOverviewPageProps) {
  const tr = translator(context);
  const searchParams = context.searchParams;
  const error = param(searchParams, "error");
  const ok = param(searchParams, "ok");
  const deps = { db: context.db };
  const userId = context.caller.userId;

  if (param(searchParams, "new") === "1") {
    const settings = await readEventsFormSettings(context.db);
    const candidates = await participantCandidates(deps, {});
    return (
      <section aria-labelledby="events-form-title" className="flex flex-col gap-4">
        <ErrorBanner code={error} tr={tr} />
        <OkBanner code={ok} tr={tr} />
        <div id="events-form-title">
          <EventForm
            mode="create"
            context={context}
            actions={actions}
            candidates={candidates}
            settings={settings}
            tr={tr}
          />
        </div>
      </section>
    );
  }

  const editId = param(searchParams, "edit");
  if (editId !== undefined) {
    if (!UUID.test(editId)) return <p className="text-xs">{tr("Event not found.")}</p>;
    let event: EventView;
    try {
      const result = await getEvent(deps, userId, editId);
      event = result;
    } catch {
      return (
        <section className="flex flex-col gap-3">
          <ErrorBanner code={error ?? "not_found"} tr={tr} />
          <a href="/panel/dates" className="text-xs font-semibold text-accent hover:underline">
            {tr("Back to calendar")}
          </a>
        </section>
      );
    }
    const settings = await readEventsFormSettings(context.db);
    const isCreator = event.created_by === userId;
    const candidates = isCreator ? await participantCandidates(deps, {}) : [];
    return (
      <section aria-labelledby="events-form-title" className="flex flex-col gap-4">
        <ErrorBanner code={error} tr={tr} />
        <OkBanner code={ok} tr={tr} />
        <div id="events-form-title">
          <EventForm
            mode="edit"
            context={context}
            actions={actions}
            event={event}
            candidates={candidates}
            settings={settings}
            tr={tr}
          />
        </div>
      </section>
    );
  }

  const eventId = param(searchParams, "event");
  if (eventId !== undefined) {
    if (!UUID.test(eventId)) {
      return <section><ErrorBanner code={error ?? "not_found"} tr={tr} /></section>;
    }
    let event: EventView;
    try {
      event = await getEvent(deps, userId, eventId);
    } catch {
      return (
        <section className="flex flex-col gap-3">
          <ErrorBanner code={error ?? "not_found"} tr={tr} />
          <a href="/panel/dates" className="text-xs font-semibold text-accent hover:underline">
            {tr("Back to calendar")}
          </a>
        </section>
      );
    }
    const editedByName = await displayName(context.db, event.last_edited_by);
    return (
      <section aria-labelledby="event-detail-title" className="flex flex-col gap-4">
        <ErrorBanner code={error} tr={tr} />
        <OkBanner code={ok} tr={tr} />
        <div id="event-detail-title">
          <DetailView
            context={context}
            event={event}
            editedByName={editedByName}
            actions={actions}
            tr={tr}
          />
        </div>
      </section>
    );
  }

  const requestedMonth = param(searchParams, "month");
  const month = defaultMonth(requestedMonth);
  let events: EventView[] = [];
  let loadFailed = false;
  try {
    const bounds = monthRange(month);
    events = await listEvents(deps, userId, bounds);
  } catch {
    loadFailed = true;
  }
  return (
    <section aria-labelledby="events-calendar-title" className="flex flex-col gap-4">
      <ErrorBanner code={error ?? (loadFailed ? "failed" : undefined)} tr={tr} />
      <OkBanner code={ok} tr={tr} />
      <div id="events-calendar-title">
        <CalendarView
          context={context}
          events={events}
          month={month}
          loadFailed={loadFailed}
          tr={tr}
        />
      </div>
      {loadFailed ? (
        <a
          href={`/panel/dates?month=${month}`}
          className="inline-flex min-h-11 w-fit items-center text-xs font-semibold text-accent hover:underline"
        >
          {tr("Try again")}
        </a>
      ) : null}
    </section>
  );
}

function defaultMonth(requestedMonth: string | undefined): string {
  if (requestedMonth !== undefined && MONTH.test(requestedMonth)) {
    try {
      monthRange(requestedMonth);
      return requestedMonth;
    } catch {
      // fall through to the current month
    }
  }
  return currentMonth();
}
