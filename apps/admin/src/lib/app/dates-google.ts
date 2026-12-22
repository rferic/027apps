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
import {
  GoogleConnectionError,
  type GoogleCalendarListEntry,
  type GoogleConnectionView,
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
}

export async function loadDatesGooglePage(user: PanelUser): Promise<DatesGooglePageData | null> {
  if (!(await hasDatesAccess(user))) return null;
  const { settingsDeps } = await getInfra();
  const { db, encryption } = settingsDeps;
  const origin = await resolveGoogleOrigin(db, await requestOrigin());
  const [config, connection] = await Promise.all([
    readGoogleOAuthConfig(db, encryption),
    getGoogleConnectionView(createPostgresGoogleStore({ db }), user.id),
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
  };
}
