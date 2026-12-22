/**
 * Server-side data for the Google Calendar settings screen of `/app/dates`.
 * It checks the module grant and loads the OAuth configuration, the caller's
 * connection (never tokens) and, when connected, the writable calendars.
 */

import { createPostgresGoogleStore } from "@027apps/dates/google/store-postgres.js";
import {
  getGoogleConnectionView,
  listWritableGoogleCalendars,
} from "@027apps/dates/google/connection.js";
import { getGoogleEventSyncState } from "@027apps/dates/google/selection.js";
import {
  GoogleConnectionError,
  type GoogleCalendarListEntry,
  type GoogleConnectionView,
  type GoogleEventSyncState,
} from "@027apps/dates/google/types.js";
import { getInfra, runInTransaction } from "@/lib/api/door";
import { hasDatesAccess } from "@/lib/app/dates";
import type { PanelUser } from "@/lib/panel-guard";
import { createGoogleRuntime, readGoogleOAuthConfig, resolveGoogleOrigin } from "@/lib/dates-google";
import { requestOrigin } from "@/lib/request-origin";

export interface DatesGooglePageData {
  configured: boolean;
  redirectUri: string;
  connection: GoogleConnectionView | null;
  calendars: GoogleCalendarListEntry[];
  calendarError: string | null;
  selectionCount: number;
}

export async function loadDatesGooglePage(user: PanelUser): Promise<DatesGooglePageData | null> {
  if (!(await hasDatesAccess(user))) return null;
  const { settingsDeps } = await getInfra();
  const { db, encryption } = settingsDeps;
  const origin = await resolveGoogleOrigin(db, await requestOrigin());
  const store = createPostgresGoogleStore({ db });
  const [config, connection, selections] = await Promise.all([
    readGoogleOAuthConfig(db, encryption),
    getGoogleConnectionView(store, user.id),
    store.listSelections(user.id),
  ]);
  let calendars: GoogleCalendarListEntry[] = [];
  let calendarError: string | null = null;
  if (config && connection && connection.status === "connected") {
    try {
      const runtime = await createGoogleRuntime({
        db,
        encryption,
        withTransaction: runInTransaction,
      });
      if (runtime) calendars = await listWritableGoogleCalendars(runtime.deps, user.id);
    } catch (error) {
      calendarError =
        error instanceof GoogleConnectionError ? error.code : "failed";
    }
  }
  return {
    configured: config !== null,
    redirectUri: `${origin.replace(/\/+$/, "")}/api/v1/dates/google/callback`,
    connection,
    calendars,
    calendarError,
    selectionCount: selections.length,
  };
}

export interface DatesEventGoogleContext {
  configured: boolean;
  connection: GoogleConnectionView | null;
  calendars: GoogleCalendarListEntry[];
  calendarError: string | null;
  sync: GoogleEventSyncState;
}

/**
 * Data for the per-event Google Calendar section of `/app/dates/[id]`: the
 * caller's own sync state (selection + link) and, when connected, the
 * writable calendars for the chooser. Returns null when the event is not
 * visible to the caller.
 */
export async function loadDatesEventGoogleContext(
  user: PanelUser,
  eventId: string,
): Promise<DatesEventGoogleContext | null> {
  if (!(await hasDatesAccess(user))) return null;
  const { settingsDeps } = await getInfra();
  const { db, encryption } = settingsDeps;
  const store = createPostgresGoogleStore({ db });
  const event = await store.getVisibleEvent(user.id, eventId);
  if (!event) return null;
  const [config, connection, sync] = await Promise.all([
    readGoogleOAuthConfig(db, encryption),
    getGoogleConnectionView(store, user.id),
    getGoogleEventSyncState(store, user.id, eventId),
  ]);
  let calendars: GoogleCalendarListEntry[] = [];
  let calendarError: string | null = null;
  if (config && connection && connection.status === "connected") {
    try {
      const runtime = await createGoogleRuntime({
        db,
        encryption,
        withTransaction: runInTransaction,
      });
      if (runtime) calendars = await listWritableGoogleCalendars(runtime.deps, user.id);
    } catch (error) {
      calendarError =
        error instanceof GoogleConnectionError ? error.code : "failed";
    }
  }
  return {
    configured: config !== null,
    connection,
    calendars,
    calendarError,
    sync,
  };
}

/** Event ids the caller currently selected for Google Calendar (list badge). */
export async function loadDatesGoogleSyncedEventIds(user: PanelUser): Promise<string[]> {
  try {
    if (!(await hasDatesAccess(user))) return [];
    const { settingsDeps } = await getInfra();
    const store = createPostgresGoogleStore({ db: settingsDeps.db });
    const selections = await store.listSelections(user.id);
    return selections.map((selection) => selection.eventId);
  } catch {
    return [];
  }
}
