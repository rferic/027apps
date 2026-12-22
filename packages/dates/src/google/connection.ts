/**
 * Connection lifecycle for Google Calendar: status, calendar list/selection
 * and disconnect (owner decision 232). Never returns tokens.
 */

import { connectionEncryptionSlot, ensureAccessToken, type GoogleTokenDeps } from "./tokens";
import {
  GoogleConnectionError,
  type GoogleCalendarListEntry,
  type GoogleConnectionView,
  type GoogleSyncStore,
} from "./types";
import type { GoogleConnectionRecord } from "./types";

export interface GoogleConnectionDeps extends GoogleTokenDeps {}

function nowOf(deps: { now?: () => Date }): Date {
  return deps.now ? deps.now() : new Date();
}

export function connectionView(
  connection: Pick<
    GoogleConnectionRecord,
    "googleAccountEmail" | "calendarId" | "calendarSummary" | "status" | "lastSyncAt" | "lastError"
  >,
): GoogleConnectionView {
  return {
    googleAccountEmail: connection.googleAccountEmail,
    calendarId: connection.calendarId,
    calendarSummary: connection.calendarSummary,
    status: connection.status,
    lastSyncAt: connection.lastSyncAt,
    lastError: connection.lastError,
  };
}

export async function getGoogleConnectionView(
  store: GoogleSyncStore,
  userId: string,
): Promise<GoogleConnectionView | null> {
  const record = await store.loadConnectionByUser(userId);
  return record ? connectionView(record) : null;
}

function writable(entry: GoogleCalendarListEntry): boolean {
  return entry.accessRole === "owner" || entry.accessRole === "writer";
}

/** Lists the user's writable calendars (primary first, then by summary). */
export async function listWritableGoogleCalendars(
  deps: GoogleConnectionDeps,
  userId: string,
): Promise<GoogleCalendarListEntry[]> {
  const connection = await deps.store.loadConnectionByUser(userId);
  if (!connection) throw new GoogleConnectionError("not_connected");
  if (connection.status === "needs_reauth") throw new GoogleConnectionError("needs_reauth");
  const token = await ensureAccessToken(deps, connection);
  if (!token.ok) throw new GoogleConnectionError("needs_reauth");
  const entries = await deps.port.listCalendars(token.accessToken);
  const calendars = entries
    .filter((entry) => typeof entry.id === "string" && entry.id.length > 0 && writable(entry))
    .map((entry) => ({
      id: entry.id,
      summary:
        typeof entry.summary === "string" && entry.summary.trim().length > 0
          ? entry.summary.trim()
          : entry.id,
      primary: entry.primary === true,
      accessRole: entry.accessRole,
    }))
    .sort((left, right) => {
      if (left.primary !== right.primary) return left.primary ? -1 : 1;
      return left.summary.localeCompare(right.summary);
    });
  return calendars;
}

/**
 * Picks the calendar to sync. Changing it starts a clean sync for the new
 * calendar: links are cleared, imported Google events are archived and the
 * sync token is reset; local Dates events stay and are pushed to the new
 * calendar on the next sync.
 */
export async function selectGoogleCalendar(
  deps: GoogleConnectionDeps,
  userId: string,
  calendarId: string,
): Promise<GoogleConnectionView> {
  const requested = calendarId.trim();
  if (requested.length < 1 || requested.length > 512) {
    throw new GoogleConnectionError("invalid_calendar");
  }
  const connection = await deps.store.loadConnectionByUser(userId);
  if (!connection) throw new GoogleConnectionError("not_connected");
  const calendars = await listWritableGoogleCalendars(deps, userId);
  const chosen =
    requested === "primary"
      ? calendars.find((entry) => entry.primary)
      : calendars.find((entry) => entry.id === requested);
  if (!chosen) throw new GoogleConnectionError("invalid_calendar");

  const primaryId = calendars.find((entry) => entry.primary)?.id ?? "primary";
  const currentCanonical = connection.calendarId === "primary" ? primaryId : connection.calendarId;
  const changed = currentCanonical !== chosen.id;
  const nowIso = nowOf(deps).toISOString();
  await deps.store.updateConnectionMeta(connection.id, {
    calendarId: chosen.id,
    calendarSummary: chosen.summary,
    updatedAt: nowIso,
  });
  if (changed) {
    await deps.store.deleteLinksForUser(userId);
    await deps.store.archiveImportedGoogleEvents(userId, nowIso);
    await deps.store.updateCredentials(connection.id, { syncToken: null, updatedAt: nowIso });
  }
  const updated = await deps.store.loadConnectionByUser(userId);
  return connectionView(updated ?? { ...connection, calendarId: chosen.id, calendarSummary: chosen.summary });
}

/**
 * Revokes the refresh token at Google when possible and deletes the local
 * connection. Synced events and their links are kept so reconnecting the same
 * calendar resumes without duplicates; sync stops immediately.
 */
export async function disconnectGoogleCalendar(
  deps: GoogleConnectionDeps,
  userId: string,
): Promise<{ disconnected: boolean }> {
  const connection = await deps.store.loadConnectionByUser(userId);
  if (!connection) return { disconnected: false };
  if (deps.encryption) {
    const slot = connectionEncryptionSlot(userId);
    const refresh = await deps.encryption.decrypt(connection.refreshTokenEncrypted, slot);
    if (refresh) {
      try {
        await deps.port.revokeToken(refresh);
      } catch {
        // Best effort: the local connection is removed regardless.
      }
    }
  }
  await deps.store.deleteConnection(userId);
  return { disconnected: true };
}
