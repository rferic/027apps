import Link from "next/link";
import { notFound } from "next/navigation";
import { DatesEventList } from "@/components/app/dates/event-list";
import { DatesHeader } from "@/components/app/dates/header";
import { DatesMonthCalendar } from "@/components/app/dates/month-calendar";
import { loadDatesCalendar, loadDatesUpcoming } from "@/lib/app/dates";
import { loadDatesGoogleSyncedEventIds } from "@/lib/app/dates-google";
import { safeMonth } from "@/lib/app/dates-display";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { requireAppSession } from "@/lib/app/session";
import type { EventView } from "@027apps/dates/service.js";
import type { Locale } from "@027apps/i18n/types.js";
import type { PanelUser } from "@/lib/panel-guard";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Translator } from "@/lib/app/types";
import { ActionRow } from "@/components/ui/action-dock";

/** Reads the session, the locale, the module icon and the caller's events per request. */
export const instant = false;

type DatesTab = "upcoming" | "calendar";

interface DatesPageProps {
  searchParams: Promise<{
    tab?: string | string[];
    view?: string | string[];
    month?: string | string[];
  }>;
}

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function resolveTab(query: { tab?: string | string[]; view?: string | string[] }): DatesTab {
  const requested = firstValue(query.tab) ?? firstValue(query.view);
  return requested === "calendar" ? "calendar" : "upcoming";
}

function loadEvents(
  user: PanelUser,
  tab: DatesTab,
  month: string,
): Promise<EventView[] | null> {
  return tab === "calendar" ? loadDatesCalendar(user, month) : loadDatesUpcoming(user);
}

function DatesTabs({
  tab,
  title,
  tr,
}: {
  tab: DatesTab;
  title: string;
  tr: Translator;
}) {
  return (
    <nav className="app-dates-tabs" aria-label={title}>
      <Link
        href="/app/dates"
        className="app-dates-tab"
        aria-current={tab === "upcoming" ? "page" : undefined}
      >
        {tr("Upcoming")}
      </Link>
      <Link
        href="/app/dates?tab=calendar"
        className="app-dates-tab"
        aria-current={tab === "calendar" ? "page" : undefined}
      >
        {tr("Calendar")}
      </Link>
    </nav>
  );
}

function DatesBody({
  tab,
  events,
  googleSyncedIds,
  month,
  locale,
  tr,
}: {
  tab: DatesTab;
  events: readonly EventView[];
  googleSyncedIds: ReadonlySet<string>;
  month: string;
  locale: Locale;
  tr: Translator;
}) {
  if (tab === "calendar") {
    return <DatesMonthCalendar events={events} month={month} locale={locale} tr={tr} />;
  }
  return (
    <DatesEventList
      events={events}
      locale={locale}
      tr={tr}
      emptyMessage={tr("No upcoming events.")}
      googleSyncedIds={googleSyncedIds}
    />
  );
}

/**
 * Dates: Upcoming is the main screen (the owner's requirement) and the month
 * calendar is the second tab. Both show only the caller's events and the ones
 * shared with them. Creating opens `/app/dates/new`, an event opens its detail.
 */
export default async function DatesPage({ searchParams }: DatesPageProps) {
  const user = await requireAppSession();
  const [query, locale, icon, modules] = await Promise.all([
    searchParams,
    requestLocale(),
    loadModuleIcon("dates"),
    loadAppModules(),
  ]);
  const tab = resolveTab(query);
  const month = safeMonth(firstValue(query.month));
  let loadFailed = false;
  let events: EventView[] | null = [];
  let syncedIds: string[] = [];
  try {
    [events, syncedIds] = await Promise.all([
      loadEvents(user, tab, month),
      loadDatesGoogleSyncedEventIds(user),
    ]);
  } catch {
    loadFailed = true;
  }
  if (!loadFailed && events === null) notFound();
  const googleSyncedIds = new Set(syncedIds);

  const tr = pwaTranslator(locale);
  const title = appModuleFor(modules, "dates")?.name ?? tr("Dates");
  const subtitle =
    tab === "calendar"
      ? tr("Your events and the ones shared with you.")
      : tr("Your upcoming events and the ones shared with you.");

  return (
    <div className="app-page app-dates">
      <DatesHeader
        title={title}
        subtitle={subtitle}
        backHref="/app/modules"
        backLabel={tr("Back")}
        icon={icon}
        fallbackName={title}
      />
      <DatesTabs tab={tab} title={title} tr={tr} />
      <ActionRow className="app-dates-actions">
        <Link className="app-btn app-btn--ghost" href="/app/dates/google">
          {tr("Google Calendar")}
        </Link>
        <Link className="app-btn app-btn--primary" href="/app/dates/new">
          {tr("New event")}
        </Link>
      </ActionRow>
      {loadFailed ? (
        <div role="alert" className="app-form-error app-form-error--dock">
          <p>{tr("That did not work.")}</p>
          <a
            className="app-retry"
            href={tab === "calendar" ? `/app/dates?tab=calendar&month=${month}` : "/app/dates"}
          >
            {tr("Try again")}
          </a>
        </div>
      ) : (
        <DatesBody
          tab={tab}
          events={events ?? []}
          googleSyncedIds={googleSyncedIds}
          month={month}
          locale={locale}
          tr={tr}
        />
      )}
    </div>
  );
}
