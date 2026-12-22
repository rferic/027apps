import type { Translator } from "@/lib/app/types";

const ERROR_MESSAGES: Record<string, (tr: Translator) => string> = {
  not_configured: (tr) =>
    tr("Google Calendar sync is not configured. Ask a super admin to add the OAuth client in Settings."),
  needs_reauth: (tr) => tr("Google access expired. Reconnect Google Calendar to keep syncing."),
  reauth_required: (tr) => tr("Google access expired. Reconnect Google Calendar to keep syncing."),
  invalid_grant: (tr) => tr("Google access expired. Reconnect Google Calendar to keep syncing."),
  missing_refresh_token: (tr) =>
    tr("Google did not return a refresh token. Remove this app's access in your Google account and connect again."),
  invalid_state: (tr) => tr("The Google connection could not be completed. Try again."),
  missing_code: (tr) => tr("The Google connection could not be completed. Try again."),
  exchange_failed: (tr) => tr("The Google connection could not be completed. Try again."),
  encryption_unavailable: (tr) =>
    tr("The server cannot store Google credentials because the encryption key is missing."),
  invalid_calendar: (tr) => tr("Choose one of your writable calendars."),
  not_connected: (tr) => tr("Google Calendar is not connected."),
  not_found: (tr) => tr("Event not found."),
  busy: (tr) => tr("A sync is already running. Try again in a moment."),
  sync_failed: (tr) => tr("Google Calendar sync failed. Try again later."),
  failed: (tr) => tr("Google Calendar sync failed. Try again later."),
  maintenance: (tr) =>
    tr("Maintenance mode is on: writes are blocked until it is turned off."),
  rate_limited: (tr) => tr("Too many requests. Wait a moment and try again."),
  forbidden: (tr) => tr("You do not have permission to use Google Calendar sync."),
};

/** Bounded error code → translated message for the Google settings screen. */
export function googleErrorMessage(code: string | null | undefined, tr: Translator): string {
  const message = code ? ERROR_MESSAGES[code] : undefined;
  return message ? message(tr) : tr("Something went wrong. Please try again.");
}

export function googleErrorText(code: string, tr: Translator): string {
  const message = ERROR_MESSAGES[code];
  return message ? message(tr) : code;
}

const OK_MESSAGES: Record<string, (tr: Translator) => string> = {
  connected: (tr) => tr("Google Calendar connected. Sync will start in the next few minutes."),
  disconnected: (tr) => tr("Google Calendar disconnected. Your synced events stay in Dates."),
  calendar_saved: (tr) => tr("Calendar saved. Imported Google events from the old calendar were archived; your selected events stay on their calendars."),
  synced: (tr) => tr("Sync finished."),
  google_synced: (tr) => tr("Event synced with Google Calendar."),
  google_unselected: (tr) => tr("Event removed from Google Calendar."),
};

export function googleOkMessage(code: string | null | undefined, tr: Translator): string | null {
  const message = code ? OK_MESSAGES[code] : undefined;
  return message ? message(tr) : null;
}
