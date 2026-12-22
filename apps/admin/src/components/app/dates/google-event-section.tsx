import Link from "next/link";
import type {
  GoogleCalendarListEntry,
  GoogleConnectionView,
  GoogleEventSyncState,
} from "@027apps/dates/google/types.js";
import type { Translator } from "@/lib/app/types";
import { googleErrorMessage, googleErrorText } from "@/lib/app/dates-google-labels";
import {
  syncGoogleEventAction,
  unselectGoogleEventAction,
} from "@/app/app/dates/google-actions";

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
      <button type="submit" className="app-btn app-btn--primary app-btn--block">
        {submitLabel}
      </button>
    </form>
  );
}

function NotConfiguredBlock({ tr }: { tr: Translator }) {
  return (
    <>
      <p className="app-dates-hint">
        {tr("Google Calendar sync is not configured. Ask a super admin to add the OAuth client in Settings.")}
      </p>
      <Link className="app-dates-link" href="/app/dates/google">
        {tr("Open Google Calendar settings")}
      </Link>
    </>
  );
}

function ConnectBlock({ tr }: { tr: Translator }) {
  return (
    <>
      <p className="app-dates-hint">
        {tr("Connect your Google account to sync this event to a calendar you choose.")}
      </p>
      <Link className="app-btn app-btn--primary app-btn--block" href="/app/dates/google">
        {tr("Connect Google Calendar")}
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
      <Link className="app-btn app-btn--ghost app-btn--block" href="/app/dates/google">
        {tr("Reconnect Google Calendar")}
      </Link>
    </>
  );
}

function SyncedBlock({
  eventId,
  options,
  chooserDefault,
  sync,
  needsReauth,
  tr,
}: {
  eventId: string;
  options: readonly CalendarOption[];
  chooserDefault: string;
  sync: GoogleEventSyncState;
  needsReauth: boolean;
  tr: Translator;
}) {
  return (
    <>
      <p className="app-dates-google-state">
        <strong>{tr("In Google Calendar")}</strong>
        <span>{sync.calendarSummary ?? sync.calendarId}</span>
      </p>
      {sync.status === "pending" ? (
        <p className="app-dates-hint">
          {tr("Waiting for the next Google Calendar sync.")}
        </p>
      ) : null}
      {sync.status === "error" ? (
        <p role="alert" className="app-form-error">
          {googleErrorText(sync.lastError ?? "sync_failed", tr)}
        </p>
      ) : null}
      {needsReauth ? null : (
        <>
          <details className="app-dates-google-details">
            <summary className="app-btn app-btn--ghost app-btn--block">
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
          <form action={unselectGoogleEventAction}>
            <input type="hidden" name="event" value={eventId} />
            <button type="submit" className="app-btn app-btn--ghost app-btn--block">
              {tr("Stop syncing")}
            </button>
          </form>
        </>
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
      <summary className="app-btn app-btn--primary app-btn--block">
        {tr("Sync with Google Calendar")}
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
  tr: Translator;
}

function ConnectedContent({
  eventId,
  connection,
  calendars,
  calendarError,
  sync,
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
          sync={sync}
          needsReauth={needsReauth}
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
 * own Google copy (other users' selections are untouched).
 */
export function DatesGoogleEventSection(props: SectionProps) {
  return (
    <section className="app-todo-section app-dates-google-event">
      <h2 className="app-todo-section-title">{props.tr("Google Calendar")}</h2>
      <SectionContent {...props} />
    </section>
  );
}
