import { upcomingEvents } from "@027apps/dates/service.js";
import type { EventView } from "@027apps/dates/service.js";
import { localDate } from "@027apps/dates/domain/time.js";
import { isEventKind } from "@027apps/dates/catalogue.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import {
  ErrorBanner,
  KindBadge,
  OkBanner,
  eventTimeSummary,
  formatEventTime,
  translator,
  type EventsPanelActions,
  type Translate,
} from "../shared";
import { localizedCatalogue } from "../../src/catalogue";

function param(
  searchParams: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const value = searchParams[key];
  return typeof value === "string" ? value : undefined;
}

function dateLabel(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00.000Z`));
}

function eventDate(event: EventView): string {
  if (event.allDay) return event.startsOn ?? "";
  return localDate(event.startsAt, event.tz);
}

function startLabel(event: EventView, locale: string, tr: Translate): string {
  if (event.allDay) return tr("All day");
  const start = formatEventTime(event.startsAt, event.tz, locale);
  if (!event.endsAt) return start;
  return `${start} – ${formatEventTime(event.endsAt, event.tz, locale)}`;
}

function UpcomingList({
  context,
  events,
  actions,
  tr,
}: {
  context: ModulePageContext;
  events: readonly EventView[];
  actions: EventsPanelActions;
  tr: Translate;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {events.map((event) => (
        <li
          key={event.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border bg-surface p-3 text-xs"
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            <a
              href={`/panel/dates?event=${encodeURIComponent(event.id)}`}
              className="truncate font-semibold text-accent hover:underline"
            >
              {event.title}
            </a>
            <span className="text-muted-foreground">
              {dateLabel(eventDate(event), context.locale)} · {startLabel(event, context.locale, tr)}
            </span>
            <span className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <KindBadge kind={event.kind} locale={context.locale} />
              <span>{eventTimeSummary(event, context.locale, tr)}</span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/panel/dates?edit=${encodeURIComponent(event.id)}`}
              className="inline-flex min-h-9 items-center rounded-control border border-border bg-background px-3 text-xs font-semibold"
            >
              {tr("Edit")}
            </a>
            <form action={actions.remove}>
              <input type="hidden" name="event" value={event.id} />
              <input type="hidden" name="returnTo" value="upcoming" />
              <button
                type="submit"
                className="min-h-9 rounded-control border border-destructive/40 px-3 text-xs font-semibold text-destructive"
              >
                {tr("Delete event")}
              </button>
            </form>
          </div>
        </li>
      ))}
    </ul>
  );
}

export interface EventsUpcomingPageProps {
  context: ModulePageContext;
  actions: EventsPanelActions;
}

export default async function EventsUpcomingPage({ context, actions }: EventsUpcomingPageProps) {
  const tr = translator(context);
  const searchParams = context.searchParams;
  const error = param(searchParams, "error");
  const ok = param(searchParams, "ok");
  const rawKind = param(searchParams, "kind");
  const kind = rawKind && isEventKind(rawKind) ? rawKind : undefined;
  const catalogue = localizedCatalogue(context.locale);
  let events: EventView[] = [];
  let loadFailed = false;
  try {
    const result = await upcomingEvents({ db: context.db }, context.caller.userId, { days: 30 });
    events = kind ? result.filter((event) => event.kind === kind) : result;
  } catch {
    loadFailed = true;
  }
  return (
    <section aria-labelledby="events-upcoming-title" className="flex flex-col gap-4">
      <ErrorBanner code={error ?? (loadFailed ? "failed" : undefined)} tr={tr} />
      <OkBanner code={ok} tr={tr} />
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 id="events-upcoming-title" className="text-base font-bold">
            {tr("Upcoming")}
          </h1>
          <p className="text-xs text-muted-foreground">{tr("The next 30 days of your events and shared events.")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form method="get" className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
              {tr("Type")}
              <select
                name="kind"
                defaultValue={kind ?? ""}
                className="min-h-11 rounded-control border border-border bg-background px-2 text-sm text-foreground"
              >
                <option value="">{tr("All")}</option>
                {catalogue.groups.map((group) => (
                  <optgroup key={group.key} label={group.label}>
                    {catalogue.categories
                      .filter((category) => category.group_key === group.key)
                      .map((category) => (
                        <option key={category.key} value={category.key}>
                          {category.label}
                        </option>
                      ))}
                  </optgroup>
                ))}
                <option value="source">{catalogue.source.label}</option>
              </select>
            </label>
            <button
              type="submit"
              className="min-h-11 rounded-control border border-border bg-surface px-3 text-xs font-semibold"
            >
              {tr("Filter")}
            </button>
          </form>
          <a
            href="/panel/dates"
            className="inline-flex min-h-11 items-center rounded-control border border-border bg-surface px-3 text-xs font-semibold"
          >
            {tr("Calendar")}
          </a>
          <a
            href="/panel/dates?new=1"
            className="inline-flex min-h-11 items-center rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground"
          >
            {tr("New event")}
          </a>
        </div>
      </header>
      {events.length === 0 ? (
        <p className="text-xs text-muted-foreground">{tr("No upcoming events.")}</p>
      ) : (
        <UpcomingList context={context} events={events} actions={actions} tr={tr} />
      )}
    </section>
  );
}
