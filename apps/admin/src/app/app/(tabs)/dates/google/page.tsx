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
import { formatDateTime } from "@/lib/format-date";
import { loadProfileTimezone } from "@/lib/app/profile";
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
import { ActionRow } from "@/components/ui/action-dock";
import { CalendarSelectForm, DisconnectForm, SubmitButton } from "./google-forms";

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

function ConnectForm({
  label,
  pendingLabel,
}: {
  label: string;
  pendingLabel: string;
}) {
  return (
    <ActionRow>
      <form action={connectGoogleAction}>
        <SubmitButton label={label} pendingLabel={pendingLabel} />
      </form>
    </ActionRow>
  );
}

function ConnectionSection({
  connection,
  locale,
  timeZone,
  tr,
}: {
  connection: GoogleConnectionView;
  locale: Locale;
  timeZone: string;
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
            ? formatDateTime(connection.lastSyncAt, { locale, timeZone })
            : tr("Never")}
        </span>
      </div>
      {connection.lastError ? (
        <p className="app-settings-muted">
          {tr("Last error: {error}", { error: googleErrorText(connection.lastError, tr) })}
        </p>
      ) : null}
      {needsReauth ? (
        <ConnectForm
          label={tr("Reconnect Google Calendar")}
          pendingLabel={tr("Reconnecting…")}
        />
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
      <CalendarSelectForm
        action={selectCalendarAction}
        initialId={connection.calendarId}
        options={options}
        labels={{
          selectLabel: tr("Choose a writable calendar"),
          warning: tr(
            "Changing the default calendar archives imported Google events from the old calendar and resets import; your selected events stay on their calendars.",
          ),
          save: tr("Save calendar"),
          saving: tr("Saving…"),
          confirmTitle: tr("Change default calendar?"),
          cancel: tr("Cancel"),
        }}
      />
      <p className="app-settings-muted">
        {tr("The default calendar for newly selected events and Google→Dates import. Each event chooses its own calendar when you sync it.")}
      </p>
    </section>
  );
}

function SyncSection({ selectionCount, tr }: { selectionCount: number; tr: Translator }) {
  return (
    <section className="app-settings-section">
      <h2 className="app-settings-title">{tr("Sync")}</h2>
      <ActionRow>
        <form action={syncNowAction}>
          <SubmitButton label={tr("Sync now")} pendingLabel={tr("Syncing…")} />
        </form>
      </ActionRow>
      <ActionRow>
        <DisconnectForm
          action={disconnectGoogleAction}
          labels={{
            disconnect: tr("Disconnect Google Calendar"),
            disconnecting: tr("Disconnecting…"),
            confirmTitle: tr("Disconnect Google Calendar?"),
            confirmBody: tr(
              "Your synced events stay in Dates, and sync stops until you connect again.",
            ),
            cancel: tr("Cancel"),
          }}
        />
      </ActionRow>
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
  timeZone,
  tr,
}: {
  data: DatesGooglePageData;
  locale: Locale;
  timeZone: string;
  tr: Translator;
}) {
  if (!data.configured) {
    return (
      <section className="app-settings-section">
        <p className="app-settings-muted">
          {tr("Google Calendar is not available on this instance.")}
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
        <ConnectForm
          label={tr("Connect Google Calendar")}
          pendingLabel={tr("Connecting…")}
        />
      </section>
    );
  }
  return (
    <>
      <ConnectionSection connection={data.connection} locale={locale} timeZone={timeZone} tr={tr} />
      <CalendarSection data={data} connection={data.connection} tr={tr} />
      <SyncSection selectionCount={data.selectionCount} tr={tr} />
    </>
  );
}

export default async function DatesGooglePage({ searchParams }: GooglePageProps) {
  const user = await requireAppSession();
  const [query, locale, icon, modules, timeZone] = await Promise.all([
    searchParams,
    requestLocale(),
    loadModuleIcon("dates"),
    loadAppModules(),
    loadProfileTimezone(user.id),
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
      <GoogleBody data={data} locale={locale} timeZone={timeZone} tr={tr} />
    </div>
  );
}
