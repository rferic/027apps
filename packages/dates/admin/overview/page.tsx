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
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(`${month}-01T12:00:00.000Z`));
}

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

function CalendarView({
  context,
  events,
  month,
  tr,
}: {
  context: ModulePageContext;
  events: readonly EventView[];
  month: string;
  tr: Translate;
}) {
  const cells = monthGrid(month);
  const byDate = new Map(calendarMonth(events, month).map((day) => [day.date, day.events]));
  const weeks: Array<Array<string | null>> = [];
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 className="text-base font-bold">{tr("Calendar")}</h1>
          <p className="text-xs text-muted-foreground">{tr("Your events and the ones shared with you.")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/panel/dates?month=${shiftMonth(month, -1)}`}
            aria-label={tr("Previous month")}
            className="inline-flex min-h-9 items-center rounded-control border border-border bg-surface px-3 text-xs font-semibold"
          >
            ←
          </a>
          <span className="min-w-36 text-center text-xs font-semibold">{monthLabel(month, context.locale)}</span>
          <a
            href={`/panel/dates?month=${shiftMonth(month, 1)}`}
            aria-label={tr("Next month")}
            className="inline-flex min-h-9 items-center rounded-control border border-border bg-surface px-3 text-xs font-semibold"
          >
            →
          </a>
          <a
            href="/panel/dates/upcoming"
            className="inline-flex min-h-9 items-center rounded-control border border-border bg-surface px-3 text-xs font-semibold"
          >
            {tr("Upcoming")}
          </a>
          <a
            href="/panel/dates?new=1"
            className="inline-flex min-h-9 items-center rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground"
          >
            {tr("New event")}
          </a>
        </div>
      </header>
      <div className="overflow-x-auto rounded-card border border-border bg-surface p-2">
        <table className="w-full table-fixed border-collapse text-xs">
          <caption className="sr-only">{monthLabel(month, context.locale)}</caption>
          <tbody>
            {weeks.map((week, weekIndex) => (
              <tr key={weekIndex}>
                {week.map((date, dayIndex) => (
                  <td
                    key={`${weekIndex}-${dayIndex}`}
                    {...(date ? { "data-date": date } : {})}
                    className="h-24 w-[14.28%] border border-border p-1 align-top"
                  >
                    {date ? (
                      <>
                        <span className="block text-[11px] font-semibold text-muted-foreground">
                          {date}
                        </span>
                        <ul className="mt-1 flex flex-col gap-1">
                          {(byDate.get(date) ?? []).map((event) => (
                            <li key={`${date}-${event.id}`}>
                              <a
                                href={`/panel/dates?event=${encodeURIComponent(event.id)}`}
                                data-event-kind={event.kind}
                                className={`dates-calendar-event dates-tone-${event.category.color}`}
                              >
                                <span className="dates-calendar-event-glyph">
                                  <CategoryGlyph icon={event.category.icon} size={11} />
                                </span>
                                <span className="dates-calendar-event-label">
                                  {kindLabel(event.kind, context.locale)}
                                </span>
                                <span className="dates-calendar-event-title">
                                  {event.title}
                                </span>
                                {!event.allDay ? (
                                  <span className="ml-1 flex-none font-normal text-muted-foreground">
                                    {formatEventTime(event.startsAt, event.tz, context.locale)}
                                  </span>
                                ) : null}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <CalendarLegend events={events} locale={context.locale} tr={tr} />
      {events.length === 0 ? (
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
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/panel/dates?edit=${encodeURIComponent(event.id)}`}
            className="inline-flex min-h-9 items-center rounded-control border border-border bg-surface px-3 text-xs font-semibold"
          >
            {tr("Edit")}
          </a>
          <form action={actions.remove}>
            <input type="hidden" name="event" value={event.id} />
            <button
              type="submit"
              className="min-h-9 rounded-control border border-destructive/40 px-3 text-xs font-semibold text-destructive"
            >
              {tr("Delete event")}
            </button>
          </form>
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

      <section className="flex flex-wrap items-center gap-3">
        {isCreator ? (
          <>
            <button
              type="button"
              disabled
              aria-disabled="true"
              title={tr("The event owner cannot leave.")}
              className="min-h-9 rounded-control border border-border px-3 text-xs font-semibold opacity-50"
            >
              {tr("Leave event")}
            </button>
            <p role="alert" data-code="owner_cannot_leave" className="text-xs font-semibold text-destructive">
              {tr("The event owner cannot leave.")}
            </p>
          </>
        ) : isParticipant ? (
          <form action={actions.leave}>
            <input type="hidden" name="event" value={event.id} />
            <button
              type="submit"
              className="min-h-9 rounded-control border border-border bg-surface px-3 text-xs font-semibold"
            >
              {tr("Leave event")}
            </button>
          </form>
        ) : null}
      </section>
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
        <CalendarView context={context} events={events} month={month} tr={tr} />
      </div>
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
