/**
 * Explicit per-user, per-event Google Calendar opt-in (item 238).
 *
 * Connecting Google Calendar no longer pushes every event the user created.
 * Any event audience member (creator or participant with a `user_id`) can
 * select one event for their own Google account and a writable calendar;
 * selecting pushes the copy immediately when possible and the sync engine
 * retries pending/error selections on the next tick. Unselecting deletes only
 * that user's Google copy and tombstones its link; the local event remains the
 * shared record.
 */

import { eventSyncHash, toGoogleEventWrite } from "./mapping";
import { listWritableGoogleCalendars } from "./connection";
import { ensureAccessToken, type GoogleTokenDeps } from "./tokens";
import {
  GoogleApiError,
  GoogleConnectionError,
  type GoogleCalendarListEntry,
  type GoogleConnectionRecord,
  type GoogleEvent,
  type GoogleEventSyncState,
  type GoogleSelectionRecord,
  type GoogleSyncStore,
} from "./types";

export interface GoogleSelectionDeps extends GoogleTokenDeps {}

function nowOf(deps: { now?: () => Date }): Date {
  return deps.now ? deps.now() : new Date();
}

function normalizeUpdated(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

function describeError(error: unknown): string {
  if (error instanceof GoogleApiError) return `google_error_${error.status}`;
  if (error instanceof GoogleConnectionError) return error.code;
  const text = error instanceof Error ? error.message : "sync_failed";
  return text.slice(0, 200);
}

function isGone(error: unknown): boolean {
  return (
    error instanceof GoogleApiError &&
    (error.status === 404 || error.status === 410)
  );
}

async function markNeedsReauth(
  deps: GoogleSelectionDeps,
  connection: GoogleConnectionRecord,
  nowIso: string,
): Promise<void> {
  try {
    await deps.store.updateConnectionMeta(connection.id, {
      status: "needs_reauth",
      lastError: "reauth_required",
      updatedAt: nowIso,
    });
  } catch {
    // The error mapping still reports needs_reauth.
  }
}

/** Builds the caller's sync state for one event from the store (no network). */
export async function getGoogleEventSyncState(
  store: GoogleSyncStore,
  userId: string,
  eventId: string,
): Promise<GoogleEventSyncState> {
  const [connection, selection, link] = await Promise.all([
    store.loadConnectionByUser(userId),
    store.loadSelection(userId, eventId),
    store.loadLink(userId, eventId),
  ]);
  if (!selection) {
    return {
      selected: false,
      calendarId: null,
      calendarSummary: null,
      googleEventId: null,
      status: "not_selected",
      lastError: null,
      lastSyncedAt: null,
    };
  }
  const activeLink =
    link && !link.deletedAt && link.calendarId === selection.calendarId ? link : null;
  let status: GoogleEventSyncState["status"];
  if (!connection) status = "not_connected";
  else if (connection.status === "needs_reauth") status = "needs_reauth";
  else if (selection.state === "error") status = "error";
  else if (activeLink) status = "synced";
  else status = "pending";
  return {
    selected: true,
    calendarId: selection.calendarId,
    calendarSummary: selection.calendarSummary,
    googleEventId: activeLink?.googleEventId ?? null,
    status,
    lastError: selection.lastError,
    lastSyncedAt: activeLink?.lastSyncedAt ?? null,
  };
}

function pickCalendar(
  calendars: readonly GoogleCalendarListEntry[],
  requested: string,
): GoogleCalendarListEntry | null {
  if (requested === "primary") {
    return calendars.find((entry) => entry.primary) ?? null;
  }
  return calendars.find((entry) => entry.id === requested) ?? null;
}

/**
 * Selects (or changes the calendar of) the caller's Google sync for one
 * visible event. The copy is pushed immediately to the chosen calendar; a
 * calendar change deletes the old Google copy before creating the new one so
 * duplicates are avoided. Failures leave the selection pending/error for the
 * next tick and rethrow the bounded error.
 */
export async function selectGoogleEvent(
  deps: GoogleSelectionDeps,
  userId: string,
  eventId: string,
  calendarId?: string | null,
): Promise<GoogleEventSyncState> {
  if (!eventId) throw new GoogleConnectionError("not_found");
  const requestedRaw = calendarId?.trim();
  if (requestedRaw !== undefined && (requestedRaw.length < 1 || requestedRaw.length > 512)) {
    throw new GoogleConnectionError("invalid_calendar");
  }
  const event = await deps.store.getVisibleEvent(userId, eventId);
  if (!event) throw new GoogleConnectionError("not_found");
  const connection = await deps.store.loadConnectionByUser(userId);
  if (!connection) throw new GoogleConnectionError("not_connected");
  if (connection.status === "needs_reauth") throw new GoogleConnectionError("needs_reauth");

  const calendars = await listWritableGoogleCalendars(deps, userId);
  const requested = requestedRaw && requestedRaw.length > 0 ? requestedRaw : connection.calendarId || "primary";
  const chosen = pickCalendar(calendars, requested);
  if (!chosen) throw new GoogleConnectionError("invalid_calendar");

  const nowIso = nowOf(deps).toISOString();
  const [existingSelection, existingLink] = await Promise.all([
    deps.store.loadSelection(userId, eventId),
    deps.store.loadLink(userId, eventId),
  ]);
  const selection: GoogleSelectionRecord = await deps.store.upsertSelection({
    userId,
    eventId,
    calendarId: chosen.id,
    calendarSummary: chosen.summary,
    state: existingSelection?.state === "error" ? "error" : "selected",
    lastError: existingSelection?.lastError ?? null,
    now: nowIso,
  });

  const activeLink =
    existingLink &&
    !existingLink.deletedAt &&
    existingLink.calendarId === chosen.id
      ? existingLink
      : null;
  if (activeLink) {
    // Already selected on the same calendar: ensure the selection is clean.
    if (selection.state !== "selected" || selection.lastError !== null) {
      await deps.store.updateSelection(selection.id, {
        state: "selected",
        lastError: null,
        updatedAt: nowIso,
      });
    }
    return getGoogleEventSyncState(deps.store, userId, eventId);
  }

  const token = await ensureAccessToken(deps, connection);
  if (!token.ok) throw new GoogleConnectionError("needs_reauth");
  let accessToken = token.accessToken;
  let currentConnection = token.connection;

  const withAuth = async <T>(fn: (access: string) => Promise<T>): Promise<T> => {
    try {
      return await fn(accessToken);
    } catch (error) {
      if (error instanceof GoogleApiError && error.status === 401) {
        const retry = await ensureAccessToken(deps, currentConnection, { forceRefresh: true });
        if (!retry.ok) throw new GoogleConnectionError("needs_reauth");
        accessToken = retry.accessToken;
        currentConnection = retry.connection;
        return await fn(accessToken);
      }
      throw error;
    }
  };

  try {
    if (existingLink) {
      // Changing calendar or reviving a tombstoned selection: remove the old
      // copy first (404/410 means it is already gone).
      try {
        const oldLink = existingLink;
        await withAuth((access) =>
          deps.port.deleteEvent(access, oldLink.calendarId, oldLink.googleEventId),
        );
      } catch (error) {
        if (!isGone(error)) throw error;
      }
    }
    const write = toGoogleEventWrite(event);
    const response: GoogleEvent = await withAuth((access) =>
      deps.port.insertEvent(access, chosen.id, write),
    );
    if (!response.id) throw new GoogleConnectionError("failed");
    const hash = eventSyncHash(event);
    const updatedAt = normalizeUpdated(response.updated) ?? nowIso;
    if (existingLink) {
      await deps.store.updateLink(existingLink.id, {
        calendarId: chosen.id,
        googleEventId: response.id,
        googleEtag: response.etag ?? null,
        googleUpdatedAt: updatedAt,
        syncedHash: hash,
        lastSyncedAt: nowIso,
        deletedAt: null,
        updatedAt: nowIso,
      });
    } else {
      await deps.store.insertLink({
        userId,
        eventId,
        calendarId: chosen.id,
        googleEventId: response.id,
        googleEtag: response.etag ?? null,
        googleUpdatedAt: updatedAt,
        syncedHash: hash,
        lastSyncedAt: nowIso,
      });
    }
    await deps.store.updateSelection(selection.id, {
      state: "selected",
      lastError: null,
      calendarSummary: chosen.summary,
      updatedAt: nowIso,
    });
  } catch (error) {
    if (error instanceof GoogleApiError && error.status === 401) {
      await markNeedsReauth(deps, currentConnection, nowIso);
      await deps.store.updateSelection(selection.id, {
        state: "error",
        lastError: "needs_reauth",
        updatedAt: nowIso,
      });
      throw new GoogleConnectionError("needs_reauth");
    }
    try {
      await deps.store.updateSelection(selection.id, {
        state: "error",
        lastError: describeError(error),
        updatedAt: nowIso,
      });
    } catch {
      // Recording the error must not mask the original failure.
    }
    if (error instanceof GoogleConnectionError) throw error;
    if (error instanceof GoogleApiError) throw new GoogleConnectionError("failed");
    throw error;
  }
  return getGoogleEventSyncState(deps.store, userId, eventId);
}

/**
 * Removes the caller's selection and deletes only their Google copy
 * (best-effort; the link stays as a tombstone). The local event remains.
 */
export async function unselectGoogleEvent(
  deps: GoogleSelectionDeps,
  userId: string,
  eventId: string,
): Promise<GoogleEventSyncState> {
  if (!eventId) throw new GoogleConnectionError("not_found");
  const event = await deps.store.getVisibleEvent(userId, eventId);
  if (!event) throw new GoogleConnectionError("not_found");
  const nowIso = nowOf(deps).toISOString();
  const [connection, selection, link] = await Promise.all([
    deps.store.loadConnectionByUser(userId),
    deps.store.loadSelection(userId, eventId),
    deps.store.loadLink(userId, eventId),
  ]);
  if (link && !link.deletedAt) {
    if (connection && connection.status !== "needs_reauth") {
      try {
        const token = await ensureAccessToken(deps, connection);
        if (!token.ok) throw new GoogleConnectionError("needs_reauth");
        let accessToken = token.accessToken;
        let currentConnection = token.connection;
        try {
          await deps.port.deleteEvent(accessToken, link.calendarId, link.googleEventId);
        } catch (error) {
          if (error instanceof GoogleApiError && error.status === 401) {
            const retry = await ensureAccessToken(deps, currentConnection, { forceRefresh: true });
            if (!retry.ok) throw new GoogleConnectionError("needs_reauth");
            accessToken = retry.accessToken;
            currentConnection = retry.connection;
            await deps.port.deleteEvent(accessToken, link.calendarId, link.googleEventId);
          } else if (!isGone(error)) {
            throw error;
          }
        }
      } catch {
        // Best effort: unselecting still removes the local selection/tombstone.
      }
    }
    await deps.store.updateLink(link.id, {
      deletedAt: nowIso,
      lastSyncedAt: nowIso,
      updatedAt: nowIso,
    });
  }
  if (selection) await deps.store.deleteSelection(userId, eventId);
  return getGoogleEventSyncState(deps.store, userId, eventId);
}
