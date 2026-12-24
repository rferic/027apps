import Link from "next/link";
import type {
  GoogleCalendarListEntry,
  GoogleConnectionView,
  GoogleEventSyncState,
} from "@027apps/dates/google/types.js";
import type { Locale } from "@027apps/i18n/types.js";
import type { Translator } from "@/lib/app/types";
import { formatDate } from "@/lib/format-date";
import { googleErrorMessage, googleErrorText } from "@/lib/app/dates-google-labels";
import {
  syncGoogleEventAction,
  unselectGoogleEventAction,
} from "@/app/app/dates/google-actions";
import { ActionRow } from "@/components/ui/action-dock";
import { GoogleCalendarLogo } from "./google-logo";

interface CalendarOption {
  id: string;
  label: string;
}

function calendarOptions(input: {
  calendars: readonly GoogleCalendarListEntry[];
  connection: GoogleConnectionView | null;
  sync: GoogleEventSyncState;
  tr: Translator;
}): CalendarOption[] {
  const options: CalendarOption[] = input.calendars.map((calendar) => ({
    id: calendar.id,
    label: calendar.primary ? `${calendar.summary} (${input.tr("Primary")})` : calendar.summary,
  }));
  if (options.length === 0 && input.connection) {
    options.push({
      id: input.connection.calendarId,
      label: input.connection.calendarSummary ?? input.connection.calendarId,
    });
  }
  if (input.sync.calendarId && !options.some((option) => option.id === input.sync.calendarId)) {
    options.push({
      id: input.sync.calendarId,
      label: input.sync.calendarSummary ?? input.sync.calendarId,
    });
  }
  return options;
}

/** Compact tonal/outlined action content: official Google mark + label. */
function GoogleActionContent({ label }: { label: string }) {
  return (
    <>
      <GoogleCalendarLogo size={20} />
      <span>{label}</span>
    </>
  );
}

function CalendarChooser({
  eventId,
  options,
  defaultValue,
  submitLabel,
  tr,
}: {
  eventId: string;
  options: readonly CalendarOption[];
  defaultValue: string;
  submitLabel: string;
  tr: Translator;
}) {
  const selected = options.some((option) => option.id === defaultValue)
    ? defaultValue
    : options[0]?.id ?? defaultValue;
  return (
    <form action={syncGoogleEventAction} className="app-dates-google-form">
      <input type="hidden" name="event" value={eventId} />
      <label className="app-settings-name" htmlFor={`dates-google-event-${eventId}`}>
        {tr("Choose a writable calendar")}
      </label>
      <select
        id={`dates-google-event-${eventId}`}
        name="calendarId"
        defaultValue={selected}
        className="app-dates-google-select"
      >
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      <ActionRow>
        <button type="submit" className="app-btn app-btn--primary">
          {submitLabel}
        </button>
      </ActionRow>
    </form>
  );
}

function NotConfiguredBlock({ tr }: { tr: Translator }) {
  return (
    <p className="app-dates-hint">
      {tr("Google Calendar is not available on this instance.")}
    </p>
  );
}

function ConnectBlock({ tr }: { tr: Translator }) {
  return (
    <>
      <p className="app-dates-hint">
        {tr("Connect your Google account to sync this event to a calendar you choose.")}
      </p>
      <Link className="app-dates-google-action" href="/app/dates/google">
        <GoogleActionContent label={tr("Connect Google Calendar")} />
      </Link>
    </>
  );
}

function ReconnectBlock({ tr }: { tr: Translator }) {
  return (
    <>
      <p role="alert" className="app-form-error">
        {tr("Google access expired. Reconnect Google Calendar to keep syncing.")}
      </p>
      <Link className="app-dates-google-action" href="/app/dates/google">
        <GoogleActionContent label={tr("Reconnect Google Calendar")} />
      </Link>
    </>
  );
}

function syncedStateLabel({
  needsReauth,
  sync,
  tr,
}: {
  needsReauth: boolean;
  sync: GoogleEventSyncState;
  tr: Translator;
}): string {
  if (needsReauth) return tr("Needs reconnecting");
  if (sync.status === "pending") return tr("Waiting for the next Google Calendar sync.");
  if (sync.status === "error") return googleErrorText(sync.lastError ?? "sync_failed", tr);
  return tr("Event synced with Google Calendar.");
}

function SyncedBlock({
  eventId,
  options,
  chooserDefault,
  connection,
  sync,
  needsReauth,
  locale,
  timeZone,
  tr,
}: {
  eventId: string;
  options: readonly CalendarOption[];
  chooserDefault: string;
  connection: GoogleConnectionView;
  sync: GoogleEventSyncState;
  needsReauth: boolean;
  locale: Locale;
  timeZone: string;
  tr: Translator;
}) {
  const stateLabel = syncedStateLabel({ needsReauth, sync, tr });
  const failed = !needsReauth && sync.status === "error";
  return (
    <>
      <div className="app-dates-google-card" data-google-event-card="true">
        <div className="app-dates-google-card-head">
          <GoogleCalendarLogo size={28} />
          <div className="app-dates-google-card-title">
            <strong>{tr("In Google Calendar")}</strong>
            <span>{sync.calendarSummary ?? sync.calendarId}</span>
          </div>
        </div>
        <dl className="app-dates-google-info">
          <div>
            <dt>{tr("Account")}</dt>
            <dd>{connection.googleAccountEmail ?? tr("Unknown account")}</dd>
          </div>
          <div>
            <dt>{tr("Status")}</dt>
            <dd role={failed ? "alert" : undefined} className={failed ? "app-form-error" : undefined}>
              {stateLabel}
            </dd>
          </div>
          <div>
            <dt>{tr("Last sync")}</dt>
            <dd>
              {sync.lastSyncedAt
                ? formatDate(sync.lastSyncedAt, { locale, timeZone })
                : tr("Never")}
            </dd>
          </div>
        </dl>
      </div>
      {needsReauth ? null : (
        <div className="app-dates-google-actions">
          <form action={unselectGoogleEventAction}>
            <input type="hidden" name="event" value={eventId} />
            <button type="submit" className="app-btn app-btn--danger-soft">
              {tr("Stop syncing")}
            </button>
          </form>
          <details className="app-dates-google-details">
            <summary className="app-btn app-btn--ghost">
              {tr("Change calendar")}
            </summary>
            <CalendarChooser
              eventId={eventId}
              options={options}
              defaultValue={chooserDefault}
              submitLabel={tr("Save calendar")}
              tr={tr}
            />
          </details>
        </div>
      )}
    </>
  );
}

function ChooseBlock({
  eventId,
  options,
  chooserDefault,
  tr,
}: {
  eventId: string;
  options: readonly CalendarOption[];
  chooserDefault: string;
  tr: Translator;
}) {
  return (
    <details className="app-dates-google-details">
      <summary className="app-dates-google-action">
        <GoogleActionContent label={tr("Sync with Google Calendar")} />
      </summary>
      <CalendarChooser
        eventId={eventId}
        options={options}
        defaultValue={chooserDefault}
        submitLabel={tr("Sync event")}
        tr={tr}
      />
    </details>
  );
}

interface SectionProps {
  eventId: string;
  configured: boolean;
  connection: GoogleConnectionView | null;
  calendars: readonly GoogleCalendarListEntry[];
  calendarError: string | null;
  sync: GoogleEventSyncState;
  locale: Locale;
  timeZone: string;
  tr: Translator;
}

function ConnectedContent({
  eventId,
  connection,
  calendars,
  calendarError,
  sync,
  locale,
  timeZone,
  tr,
}: SectionProps & { connection: GoogleConnectionView }) {
  const needsReauth = connection.status === "needs_reauth";
  const options = calendarOptions({ calendars, connection, sync, tr });
  const chooserDefault = sync.calendarId ?? connection.calendarId ?? "primary";
  return (
    <>
      {needsReauth ? <ReconnectBlock tr={tr} /> : null}
      {sync.selected ? (
        <SyncedBlock
          eventId={eventId}
          options={options}
          chooserDefault={chooserDefault}
          connection={connection}
          sync={sync}
          needsReauth={needsReauth}
          locale={locale}
          timeZone={timeZone}
          tr={tr}
        />
      ) : null}
      {!sync.selected && !needsReauth ? (
        <ChooseBlock
          eventId={eventId}
          options={options}
          chooserDefault={chooserDefault}
          tr={tr}
        />
      ) : null}
      {calendarError ? (
        <p role="alert" className="app-form-error">
          {googleErrorMessage(calendarError, tr)}
        </p>
      ) : null}
    </>
  );
}

function SectionContent(props: SectionProps) {
  if (!props.configured) return <NotConfiguredBlock tr={props.tr} />;
  if (!props.connection) return <ConnectBlock tr={props.tr} />;
  return <ConnectedContent {...props} connection={props.connection} />;
}

/**
 * The Google Calendar section inside one event detail: it explains the
 * explicit per-event opt-in, offers the connect/reconnect link when needed and
 * lets any audience member choose a calendar, change it or stop syncing their
 * own Google copy (other users' selections are untouched). Its actions are
 * compact secondary rows (with the official Google logo) so the bottom dock's
 * Edit stays the screen's only primary action.
 */
export function DatesGoogleEventSection(props: SectionProps) {
  return (
    <section className="app-todo-section app-dates-google-event">
      <h2 className="app-todo-section-title">{props.tr("Google Calendar")}</h2>
      <SectionContent {...props} />
    </section>
  );
}
