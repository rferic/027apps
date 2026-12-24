import { notFound } from "next/navigation";
import { DatesDetailActions } from "@/components/app/dates/detail-actions";
import {
  DatesLastEdited,
  DatesNotes,
  DatesParticipants,
  DatesReminders,
  DatesSourceCard,
} from "@/components/app/dates/detail-sections";
import { DatesGoogleEventSection } from "@/components/app/dates/google-event-section";
import { DatesHeader } from "@/components/app/dates/header";
import { CategoryChip } from "@027apps/dates/admin/components/category-style";
import { loadDatesEventDetail } from "@/lib/app/dates";
import { loadDatesEventGoogleContext } from "@/lib/app/dates-google";
import {
  googleErrorMessage,
  googleOkMessage,
} from "@/lib/app/dates-google-labels";
import {
  eventCategoryStyle,
  eventTimeSummary,
  kindLabel,
  sourceInfoFor,
} from "@/lib/app/dates-display";
import {
  datesContextFields,
  datesContextQuery,
  datesListHref,
  explicitDatesContext,
  type DatesContextQuery,
} from "@/lib/app/dates-context";
import { datesDetailLabels } from "@/lib/app/dates-labels";
import { loadModuleIcon } from "@/lib/app/icons";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Translator } from "@/lib/app/types";

/** Reads the session, the locale and one event per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface DateDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<
    DatesContextQuery & {
      google?: string | string[];
      code?: string | string[];
    }
  >;
}

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function GoogleEventNotice({
  google,
  code,
  tr,
}: {
  google: string | null;
  code: string | null;
  tr: Translator;
}) {
  const kind = google === "error" ? "error" : google === "ok" ? "ok" : null;
  if (!kind) return null;
  const message =
    kind === "ok"
      ? googleOkMessage(code, tr)
      : googleErrorMessage(code, tr);
  if (!message) return null;
  return (
    <p
      role={kind === "error" ? "alert" : "status"}
      className={kind === "error" ? "app-form-error" : "app-dates-google-notice"}
    >
      {message}
    </p>
  );
}

/**
 * One event: its kind, time shape, participants, reminders, notes, last
 * edition and — for a `source` projection — the locked date, origin reference
 * and link to the origin module. Any audience edits, deletes and leaves; the
 * creator's leave is disabled with the domain error `owner_cannot_leave`.
 */
export default async function DateDetailPage({ params, searchParams }: DateDetailPageProps) {
  const user = await requireAppSession();
  const [{ id }, locale, icon, query] = await Promise.all([
    params,
    requestLocale(),
    loadModuleIcon("dates"),
    searchParams ??
      Promise.resolve({} as DatesContextQuery & { google?: string | string[]; code?: string | string[] }),
  ]);
  if (!UUID.test(id)) notFound();

  const detail = await loadDatesEventDetail(user, id);
  if (!detail) notFound();
  const google = await loadDatesEventGoogleContext(user, id);

  const tr = pwaTranslator(locale);
  const context = explicitDatesContext(query);
  const contextQuery = datesContextQuery(context);
  const { event } = detail;
  const isCreator = event.created_by === user.id;
  const isParticipant = event.participants.some(
    (participant) => participant.userId === user.id,
  );
  const source = sourceInfoFor(event, locale, tr);
  const summary = eventTimeSummary(event, locale, tr);
  const style = eventCategoryStyle(event);

  return (
    <div className="app-page app-dates">
      <DatesHeader
        title={event.title}
        backHref={datesListHref(context)}
        backLabel={tr("Back")}
        icon={icon}
        fallbackName={tr("Dates")}
      />

      <GoogleEventNotice
        google={first(query.google)}
        code={first(query.code)}
        tr={tr}
      />

      <section className="app-dates-detail">
        <p className="app-dates-detail-meta">
          <CategoryChip
            label={kindLabel(event.kind, locale)}
            color={style.color}
            icon={style.icon}
          />
          <span>{summary}</span>
        </p>

        <DatesDetailActions
          eventId={event.id}
          editHref={`/app/dates/${event.id}/edit${contextQuery}`}
          contextFields={datesContextFields(context)}
          isCreator={isCreator}
          isParticipant={isParticipant}
          labels={datesDetailLabels(tr)}
        />

        <section className="app-todo-section">
          <h2 className="app-todo-section-title">{tr("Time")}</h2>
          <p className="app-dates-text">{summary}</p>
        </section>

        {source ? <DatesSourceCard info={source} /> : null}
        {google ? (
          <DatesGoogleEventSection
            eventId={event.id}
            configured={google.configured}
            connection={google.connection}
            calendars={google.calendars}
            calendarError={google.calendarError}
            sync={google.sync}
            locale={locale}
            timeZone={event.tz}
            tr={tr}
          />
        ) : null}
        <DatesParticipants event={event} tr={tr} />
        <DatesReminders event={event} tr={tr} />
        <DatesNotes notes={event.notes} tr={tr} />
        <DatesLastEdited
          event={event}
          editorName={detail.editorName}
          locale={locale}
          tr={tr}
        />
      </section>
    </div>
  );
}
