import Link from "next/link";
import type { EventView } from "@027apps/dates/service.js";
import { CategoryChip } from "@027apps/dates/admin/components/category-style";
import type { Locale } from "@027apps/i18n/types.js";
import { EmptyState } from "@/components/app/states";
import {
  eventCardBadge,
  eventCardDate,
  eventCategoryStyle,
  eventTimeSummary,
  kindLabel,
  reminderText,
} from "@/lib/app/dates-display";
import type { Translator } from "@/lib/app/types";
import { datesEventHref, type DatesContext } from "@/lib/app/dates-context";

/**
 * Upcoming events of the caller: each card shows the start time (or «All day»),
 * the date or range, the kind, the participants and the reminders, and opens
 * the event's detail. An event with a time range shows its start and end time
 * and the summary line paints the range from start to end.
 */
export function DatesEventList({
  events,
  locale,
  tr,
  emptyMessage,
  googleSyncedIds,
  context,
}: {
  events: readonly EventView[];
  locale: Locale;
  tr: Translator;
  emptyMessage: string;
  googleSyncedIds?: ReadonlySet<string>;
  context?: DatesContext;
}) {
  if (events.length === 0) return <EmptyState message={emptyMessage} />;
  const linkContext = context ?? { tab: "upcoming" as const, month: null };

  return (
    <ul role="list" className="app-dates-list">
      {events.map((event) => {
        const style = eventCategoryStyle(event);
        return (
        <li key={event.id}>
          <Link href={datesEventHref(event.id, linkContext)} className="app-dates-card">
            <span className="app-dates-card-top">
              <span className="app-dates-badge">{eventCardBadge(event, locale, tr)}</span>
              <span className="app-dates-card-date">{eventCardDate(event, locale)}</span>
              <CategoryChip
                label={kindLabel(event.kind, locale)}
                color={style.color}
                icon={style.icon}
              />
              {googleSyncedIds?.has(event.id) ? (
                <span className="app-dates-card-google" data-google-synced="true">
                  {tr("Google Calendar")}
                </span>
              ) : null}
            </span>
            <span className="app-dates-card-title">{event.title}</span>
            <span className="app-dates-card-meta">{eventTimeSummary(event, locale, tr)}</span>
            {event.participants.length > 0 ? (
              <span className="app-dates-card-meta">
                {event.participants.map((participant) => participant.displayName).join(", ")}
              </span>
            ) : null}
            {event.reminders.length > 0 ? (
              <span className="app-dates-card-meta">
                {event.reminders.map((reminder) => reminderText(reminder, tr)).join(" · ")}
              </span>
            ) : null}
          </Link>
        </li>
        );
      })}
    </ul>
  );
}
