import { notFound } from "next/navigation";
import { DatesHeader } from "@/components/app/dates/header";
import { requireAppSession } from "@/lib/app/session";
import { loadDatesGooglePage, type DatesGooglePageData } from "@/lib/app/dates-google";
import {
  googleErrorMessage,
  googleErrorText,
  googleOkMessage,
} from "@/lib/app/dates-google-labels";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { formatDate } from "@/lib/format-date";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Locale } from "@027apps/i18n/types.js";
import type { Translator } from "@/lib/app/types";
import type { GoogleConnectionView } from "@027apps/dates/google/types.js";
import {
  connectGoogleAction,
  disconnectGoogleAction,
  selectCalendarAction,
  syncNowAction,
} from "./actions";

/** Reads the session, the locale and the connection per request. */
export const instant = false;

interface GooglePageProps {
  searchParams: Promise<{
    google?: string | string[];
    code?: string | string[];
  }>;
}

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function statusLabel(status: string, tr: Translator): string {
  return status === "needs_reauth" ? tr("Needs reconnecting") : tr("Connected");
}

function GoogleNotice({
  google,
  code,
  tr,
}: {
  google: string | null;
  code: string | null;
  tr: Translator;
}) {
  const kind = google === "connected" ? "ok" : google;
  const message =
    kind === "ok"
      ? googleOkMessage(google === "connected" ? "connected" : code, tr)
      : kind === "error"
        ? googleErrorMessage(code, tr)
        : null;
  if (!message) return null;
  const isError = kind === "error";
  return (
    <p
      role={isError ? "alert" : "status"}
      className={isError ? "app-form-error" : "app-dates-google-notice"}
    >
      {message}
    </p>
  );
}

function RedirectSection({ redirectUri, tr }: { redirectUri: string; tr: Translator }) {
  return (
    <section className="app-settings-section">
      <h2 className="app-settings-title">{tr("Authorized redirect URI")}</h2>
      <code className="app-dates-google-uri">{redirectUri}</code>
      <p className="app-settings-muted">
        {tr("Register this exact redirect URI in your Google Cloud OAuth web client.")}
      </p>
    </section>
  );
}

function ConnectForm({ label }: { label: string }) {
  return (
    <form action={connectGoogleAction}>
      <button type="submit" className="app-btn app-btn--primary app-btn--block">
        {label}
      </button>
    </form>
  );
}

function ConnectionSection({
  connection,
  locale,
  tr,
}: {
  connection: GoogleConnectionView;
  locale: Locale;
  tr: Translator;
}) {
  const needsReauth = connection.status === "needs_reauth";
  return (
    <section className="app-settings-section">
      <h2 className="app-settings-title">{tr("Connection")}</h2>
      {needsReauth ? (
        <p role="alert" className="app-settings-error">
          {tr("Google access expired. Reconnect Google Calendar to keep syncing.")}
        </p>
      ) : null}
      <div className="app-settings-row">
        <span className="app-settings-name">{tr("Account")}</span>
        <span className="app-settings-value">
          {connection.googleAccountEmail ?? tr("Unknown account")}
        </span>
      </div>
      <div className="app-settings-row">
        <span className="app-settings-name">{tr("Status")}</span>
        <span className="app-settings-value">{statusLabel(connection.status, tr)}</span>
      </div>
      <div className="app-settings-row">
        <span className="app-settings-name">{tr("Calendar")}</span>
        <span className="app-settings-value">
          {connection.calendarSummary ?? connection.calendarId}
        </span>
      </div>
      <div className="app-settings-row">
        <span className="app-settings-name">{tr("Last sync")}</span>
        <span className="app-settings-value">
          {connection.lastSyncAt
            ? formatDate(connection.lastSyncAt, { locale, timeZone: "UTC" })
            : tr("Never")}
        </span>
      </div>
      {connection.lastError ? (
        <p className="app-settings-muted">
          {tr("Last error: {error}", { error: googleErrorText(connection.lastError, tr) })}
        </p>
      ) : null}
      {needsReauth ? (
        <ConnectForm label={tr("Reconnect Google Calendar")} />
      ) : null}
    </section>
  );
}

function CalendarSection({
  data,
  connection,
  tr,
}: {
  data: DatesGooglePageData;
  connection: GoogleConnectionView;
  tr: Translator;
}) {
  const options =
    data.calendars.length === 0
      ? [{ id: connection.calendarId, label: connection.calendarSummary ?? connection.calendarId }]
      : data.calendars.map((calendar) => ({
          id: calendar.id,
          label: calendar.primary ? `${calendar.summary} (${tr("Primary")})` : calendar.summary,
        }));
  return (
    <section className="app-settings-section">
      <h2 className="app-settings-title">{tr("Default calendar")}</h2>
      {data.calendarError ? (
        <p className="app-settings-muted">{googleErrorMessage(data.calendarError, tr)}</p>
      ) : null}
      <form action={selectCalendarAction} className="app-dates-google-form">
        <label className="app-settings-name" htmlFor="dates-google-calendar">
          {tr("Choose a writable calendar")}
        </label>
        <select
          id="dates-google-calendar"
          name="calendarId"
          defaultValue={connection.calendarId}
          className="app-dates-google-select"
        >
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
        <button type="submit" className="app-btn app-btn--ghost app-btn--block">
          {tr("Save calendar")}
        </button>
      </form>
      <p className="app-settings-muted">
        {tr("The default calendar for newly selected events and Google→Dates import. Each event chooses its own calendar when you sync it.")}
      </p>
      <p className="app-settings-muted">
        {tr("Changing the default calendar archives imported Google events from the old calendar and resets import; your selected events stay on their calendars.")}
      </p>
    </section>
  );
}

function SyncSection({ selectionCount, tr }: { selectionCount: number; tr: Translator }) {
  return (
    <section className="app-settings-section">
      <h2 className="app-settings-title">{tr("Sync")}</h2>
      <form action={syncNowAction}>
        <button type="submit" className="app-btn app-btn--primary app-btn--block">
          {tr("Sync now")}
        </button>
      </form>
      <form action={disconnectGoogleAction}>
        <button type="submit" className="app-btn app-btn--ghost app-btn--block">
          {tr("Disconnect Google Calendar")}
        </button>
      </form>
      <p className="app-settings-muted">
        {tr("Events synced to Google: {count}", { count: selectionCount })}
      </p>
      <p className="app-settings-muted">
        {tr("Choose events to sync from each event: open an event and use Google Calendar to select it and its calendar.")}
      </p>
      <p className="app-settings-muted">
        {tr("Only events you select are synced. Invitations are never sent and Google attendees are ignored. Disconnecting keeps your synced events in Dates.")}
      </p>
    </section>
  );
}

function GoogleBody({
  data,
  locale,
  tr,
}: {
  data: DatesGooglePageData;
  locale: Locale;
  tr: Translator;
}) {
  if (!data.configured) {
    return (
      <section className="app-settings-section">
        <p className="app-settings-muted">
          {tr("Google Calendar sync is not configured. Ask a super admin to add the OAuth client in Settings.")}
        </p>
      </section>
    );
  }
  if (!data.connection) {
    return (
      <section className="app-settings-section">
        <p className="app-settings-muted">
          {tr("Connect your Google account to pick the default calendar for new selections and Google import, then choose events to sync from each event.")}
        </p>
        <ConnectForm label={tr("Connect Google Calendar")} />
      </section>
    );
  }
  return (
    <>
      <ConnectionSection connection={data.connection} locale={locale} tr={tr} />
      <CalendarSection data={data} connection={data.connection} tr={tr} />
      <SyncSection selectionCount={data.selectionCount} tr={tr} />
    </>
  );
}

export default async function DatesGooglePage({ searchParams }: GooglePageProps) {
  const user = await requireAppSession();
  const [query, locale, icon, modules] = await Promise.all([
    searchParams,
    requestLocale(),
    loadModuleIcon("dates"),
    loadAppModules(),
  ]);
  const data = await loadDatesGooglePage(user);
  if (data === null) notFound();

  const tr = pwaTranslator(locale);
  const moduleName = appModuleFor(modules, "dates")?.name ?? tr("Dates");

  return (
    <div className="app-page app-dates app-dates-google">
      <DatesHeader
        title={tr("Google Calendar")}
        subtitle={tr("Connect once, then choose in each event whether to sync it to your own calendar.")}
        backHref="/app/dates"
        backLabel={tr("Back")}
        icon={icon}
        fallbackName={moduleName}
      />
      <GoogleNotice google={first(query.google)} code={first(query.code)} tr={tr} />
      <RedirectSection redirectUri={data.redirectUri} tr={tr} />
      <GoogleBody data={data} locale={locale} tr={tr} />
    </div>
  );
}
