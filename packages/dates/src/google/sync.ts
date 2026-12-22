/**
 * Bidirectional Google Calendar sync engine (owner decision 232).
 *
 * Rules:
 * - Only events created by the connection owner are pushed (no other user's
 *   data reaches the calendar). Participants are never sent as attendees.
 * - Google changes arrive incrementally with `syncToken`; a 410 (expired
 *   token) falls back to a bounded full scan. Deletions propagate both ways;
 *   links carry a `deleted_at` tombstone so deleted events never resurrect.
 * - Last write wins: when both sides changed, the newer `last_edited_at` /
 *   Google `updated` timestamp wins. Echoes of our own writes are skipped by
 *   comparing the stored Google `updated` with the incoming one.
 * - Source projections (`kind = 'source'`) win over Google: Google-side edits
 *   or deletes of their copy are overwritten/recreated from Dates.
 * - Imported Google events use the reserved `google` kind, stay within the
 *   import window (past 1 year to next 2 years) for non-recurring events, and
 *   support single events, all-day ranges and yearly all-day recurrences.
 *   Other recurring shapes and recurring exceptions are skipped.
 */

import type { EncryptionKeyPort } from "@027apps/core/crypto.js";
import type { EventReminderSpec } from "@027apps/core/api/event-links.js";
import { armReminders } from "../domain/reminders";
import {
  eventSyncHash,
  isNewerGoogleUpdate,
  parseGoogleEvent,
  toGoogleEventWrite,
  withinImportWindow,
  type ParsedGoogleEvent,
} from "./mapping";
import { ensureAccessToken, type GoogleTokenDeps } from "./tokens";
import {
  GoogleApiError,
  GoogleConnectionError,
  type GoogleCalendarPort,
  type GoogleConnectionRecord,
  type GoogleEvent,
  type GoogleLinkRecord,
  type GoogleSyncStore,
  type InsertSyncedEvent,
  type SyncedEventRecord,
} from "./types";

const CLAIM_STALE_MS = 15 * 60 * 1000;
const DEFAULT_MAX_PUSH_EVENTS = 100;
const DEFAULT_DUE_LIMIT = 5;

export interface GoogleSyncDeps extends GoogleTokenDeps {
  store: GoogleSyncStore;
  encryption: EncryptionKeyPort | null;
  port: GoogleCalendarPort;
  clientId: string;
  clientSecret: string;
  now?: () => Date;
  maxPushEvents?: number;
}

export interface GoogleSyncOutcome {
  status: "synced" | "needs_reauth" | "busy" | "error";
  pushed: number;
  pulled: number;
  deleted: number;
  lastSyncAt?: string | null;
  lastError?: string | null;
}

export interface DueGoogleSyncResult {
  connections: number;
  synced: number;
  needs_reauth: number;
  errors: number;
}

function nowOf(deps: { now?: () => Date }): Date {
  return deps.now ? deps.now() : new Date();
}

function staleBefore(now: Date): string {
  return new Date(now.getTime() - CLAIM_STALE_MS).toISOString();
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

function linkKey(calendarId: string, googleEventId: string): string {
  return `${calendarId}\u0000${googleEventId}`;
}

interface LinkMaps {
  byGoogle: Map<string, GoogleLinkRecord>;
  byEvent: Map<string, GoogleLinkRecord>;
  tombstonedGoogle: Set<string>;
}

function buildLinkMaps(links: GoogleLinkRecord[], calendarId: string): LinkMaps {
  const byGoogle = new Map<string, GoogleLinkRecord>();
  const byEvent = new Map<string, GoogleLinkRecord>();
  const tombstonedGoogle = new Set<string>();
  for (const link of links) {
    byEvent.set(link.eventId, link);
    if (link.deletedAt) {
      if (link.calendarId === calendarId) tombstonedGoogle.add(link.googleEventId);
      continue;
    }
    if (link.calendarId === calendarId) byGoogle.set(link.googleEventId, link);
  }
  return { byGoogle, byEvent, tombstonedGoogle };
}

function reminderSpecFor(parsed: EventReminderSpec[], maxReminders: number): EventReminderSpec[] {
  return parsed.slice(0, Math.max(1, Math.min(10, maxReminders)));
}

function eventWithFields(
  existing: SyncedEventRecord,
  parsed: ParsedGoogleEvent,
  lastEditedAt: string,
): SyncedEventRecord {
  return {
    ...existing,
    title: parsed.title,
    recurrence: parsed.recurrence,
    allDay: parsed.allDay,
    startsOn: parsed.startsOn,
    endsOn: parsed.endsOn,
    startsAt: parsed.startsAt,
    endsAt: parsed.endsAt,
    tz: parsed.tz,
    notes: parsed.notes,
    reminderSpec: parsed.reminders,
    lastEditedAt,
  };
}

function canApplyGoogleShape(existing: SyncedEventRecord, parsedRecurrence: "none" | "yearly", allDay: boolean): boolean {
  if (parsedRecurrence === "yearly") {
    if (existing.kind !== "google" && existing.kind !== "birthday" && existing.kind !== "anniversary") {
      return false;
    }
  }
  if (existing.kind === "birthday" || existing.kind === "anniversary") {
    return parsedRecurrence === "yearly" && allDay;
  }
  return true;
}

async function runSync(
  deps: GoogleSyncDeps,
  claimed: GoogleConnectionRecord,
): Promise<GoogleSyncOutcome> {
  const store = deps.store;
  const now = nowOf(deps);
  const nowIso = now.toISOString();
  const userId = claimed.userId;
  const maxPushEvents = deps.maxPushEvents ?? DEFAULT_MAX_PUSH_EVENTS;
  const settings = await store.readSettings();

  const tokenResult = await ensureAccessToken(deps, claimed);
  if (!tokenResult.ok) {
    await store.releaseClaim(claimed.id, nowIso);
    return { status: "needs_reauth", pushed: 0, pulled: 0, deleted: 0, lastError: "reauth_required" };
  }
  let currentConnection = tokenResult.connection;
  let accessToken = tokenResult.accessToken;

  async function withAuth<T>(fn: (access: string) => Promise<T>): Promise<T> {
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
  }

  let outcome: GoogleSyncOutcome;
  try {
    const calendarId = currentConnection.calendarId || "primary";

    // 1. Pull Google changes (incremental, full resync on 410/missing token).
    let eventsResult;
    try {
      eventsResult = await withAuth((access) =>
        deps.port.listEvents(access, calendarId, { syncToken: currentConnection.syncToken }),
      );
    } catch (error) {
      if (error instanceof GoogleApiError && error.status === 410) {
        eventsResult = await withAuth((access) =>
          deps.port.listEvents(access, calendarId, { syncToken: null }),
        );
      } else {
        throw error;
      }
    }

    const links = await store.listLinks(userId);
    const maps = buildLinkMaps(links, calendarId);
    let pushed = 0;
    let pulled = 0;
    let deleted = 0;

    const applyGoogleToLocal = async (
      link: GoogleLinkRecord,
      item: GoogleEvent,
      parsed: ParsedGoogleEvent,
    ): Promise<boolean> => {
      const existing = await store.getEvent(link.eventId);
      if (!existing || existing.archivedAt || existing.dismissedAt) return false;
      if (!canApplyGoogleShape(existing, parsed.recurrence, parsed.allDay)) return false;
      const spec = reminderSpecFor(parsed.reminders, settings.maxReminders);
      const updated = eventWithFields(existing, { ...parsed, reminders: spec }, normalizeUpdated(item.updated) ?? nowIso);
      const existingReminders = await store.loadReminderRows(existing.id);
      const plan = armReminders({
        existing: existingReminders,
        spec,
        occurrenceAt: updated.startsAt,
        tz: updated.tz,
        now: nowIso,
        maxReminders: settings.maxReminders,
      });
      await store.updateEvent(existing.id, {
        title: updated.title,
        recurrence: updated.recurrence,
        allDay: updated.allDay,
        startsOn: updated.startsOn,
        endsOn: updated.endsOn,
        startsAt: updated.startsAt,
        endsAt: updated.endsAt,
        tz: updated.tz,
        notes: updated.notes,
        reminderSpec: spec,
        lastEditedAt: updated.lastEditedAt ?? nowIso,
        updatedAt: nowIso,
      });
      await store.applyReminderPlan(existing.id, plan);
      const hash = eventSyncHash(updated);
      link.googleEtag = item.etag ?? null;
      link.googleUpdatedAt = normalizeUpdated(item.updated) ?? nowIso;
      link.syncedHash = hash;
      link.lastSyncedAt = nowIso;
      link.updatedAt = nowIso;
      await store.updateLink(link.id, {
        googleEtag: link.googleEtag,
        googleUpdatedAt: link.googleUpdatedAt,
        syncedHash: hash,
        lastSyncedAt: nowIso,
        updatedAt: nowIso,
      });
      return true;
    };

    const createFromGoogle = async (
      item: GoogleEvent,
      parsed: ParsedGoogleEvent,
    ): Promise<void> => {
      const spec = reminderSpecFor(parsed.reminders, settings.maxReminders);
      const lastEditedAt = normalizeUpdated(item.updated) ?? nowIso;
      const insert: InsertSyncedEvent = {
        title: parsed.title,
        kind: "google",
        recurrence: parsed.recurrence,
        allDay: parsed.allDay,
        startsOn: parsed.startsOn,
        endsOn: parsed.endsOn,
        startsAt: parsed.startsAt,
        endsAt: parsed.endsAt,
        tz: parsed.tz,
        notes: parsed.notes,
        reminderSpec: spec,
        createdBy: userId,
        lastEditedAt,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const created = await store.insertEvent(insert);
      const plan = armReminders({
        existing: [],
        spec,
        occurrenceAt: parsed.startsAt,
        tz: parsed.tz,
        now: nowIso,
        maxReminders: settings.maxReminders,
      });
      await store.applyReminderPlan(created.id, plan);
      const link = await store.insertLink({
        userId,
        eventId: created.id,
        calendarId,
        googleEventId: item.id,
        googleEtag: item.etag ?? null,
        googleUpdatedAt: normalizeUpdated(item.updated) ?? nowIso,
        syncedHash: eventSyncHash(created),
        lastSyncedAt: nowIso,
      });
      await store.upsertSelection({
        userId,
        eventId: created.id,
        calendarId,
        calendarSummary: currentConnection.calendarSummary,
        state: "selected",
        lastError: null,
        now: nowIso,
      });
      maps.byGoogle.set(item.id, link);
      maps.byEvent.set(created.id, link);
      pulled += 1;
    };

    for (const item of eventsResult.items) {
      if (!item.id) continue;
      const link = maps.byGoogle.get(item.id) ?? null;

      if (item.status === "cancelled") {
        if (!link || link.deletedAt) continue;
        const existing = await store.getEvent(link.eventId);
        if (!existing) continue;
        const googleUpdated = normalizeUpdated(item.updated) ?? nowIso;
        const localUpdated = existing.lastEditedAt ?? existing.updatedAt;
        const localHash = eventSyncHash(existing);
        const localChanged = localHash !== link.syncedHash;
        const localNewer = localChanged && Date.parse(localUpdated) > Date.parse(googleUpdated);

        if (existing.kind === "source") {
          // Source wins: tombstone so the push stage recreates the copy.
          if (existing.archivedAt || existing.dismissedAt) {
            link.deletedAt = nowIso;
            await store.updateLink(link.id, { deletedAt: nowIso, updatedAt: nowIso });
          } else {
            link.deletedAt = nowIso;
            await store.updateLink(link.id, { deletedAt: nowIso, updatedAt: nowIso });
          }
          continue;
        }
        if (localNewer && !existing.archivedAt && !existing.dismissedAt) {
          // Local edit is newer than the Google deletion: recreate on push.
          link.deletedAt = nowIso;
          await store.updateLink(link.id, { deletedAt: nowIso, updatedAt: nowIso });
          continue;
        }
        if (!existing.archivedAt) await store.archiveEvent(existing.id, nowIso);
        await store.deleteSelection(userId, existing.id);
        link.deletedAt = nowIso;
        link.googleUpdatedAt = googleUpdated;
        await store.updateLink(link.id, {
          deletedAt: nowIso,
          googleUpdatedAt: googleUpdated,
          updatedAt: nowIso,
        });
        pulled += 1;
        continue;
      }

      if (link) {
        if (link.deletedAt) continue;
        const existing = await store.getEvent(link.eventId);
        if (!existing || existing.archivedAt || existing.dismissedAt) continue;
        const googleUpdated = normalizeUpdated(item.updated);
        if (!isNewerGoogleUpdate(googleUpdated, link.googleUpdatedAt)) continue;

        if (existing.kind === "source") {
          // Dates source wins: overwrite the Google-side edit immediately.
          const write = toGoogleEventWrite(existing);
          try {
            const response = await withAuth((access) =>
              deps.port.patchEvent(access, calendarId, link.googleEventId, write),
            );
            link.googleEtag = response.etag ?? null;
            link.googleUpdatedAt = normalizeUpdated(response.updated) ?? googleUpdated ?? nowIso;
            link.syncedHash = eventSyncHash(existing);
            link.lastSyncedAt = nowIso;
            link.updatedAt = nowIso;
            const patch = {
              googleEtag: link.googleEtag,
              googleUpdatedAt: link.googleUpdatedAt,
              syncedHash: link.syncedHash,
              lastSyncedAt: nowIso,
              updatedAt: nowIso,
            };
            await store.updateLink(link.id, patch);
            pushed += 1;
          } catch (error) {
            if (error instanceof GoogleApiError && (error.status === 404 || error.status === 410)) {
              link.deletedAt = nowIso;
              await store.updateLink(link.id, { deletedAt: nowIso, updatedAt: nowIso });
            } else {
              throw error;
            }
          }
          continue;
        }

        const localHash = eventSyncHash(existing);
        const localChanged = localHash !== link.syncedHash;
        const localUpdated = Date.parse(existing.lastEditedAt ?? existing.updatedAt);
        const googleUpdatedMs = Date.parse(googleUpdated ?? nowIso);
        if (localChanged && localUpdated > googleUpdatedMs) {
          // Local edit is newer: the push stage patches Google.
          continue;
        }
        const parsed = parseGoogleEvent(item, { fallbackTz: settings.tz, now: nowIso });
        if (!parsed.ok) continue;
        if (await applyGoogleToLocal(link, item, parsed.event)) pulled += 1;
        continue;
      }

      // Unlinked Google event.
      if (maps.tombstonedGoogle.has(item.id)) continue;
      const parsed = parseGoogleEvent(item, { fallbackTz: settings.tz, now: nowIso });
      if (!parsed.ok) continue;
      if (!withinImportWindow(parsed.event, nowIso)) continue;
      await createFromGoogle(item, parsed.event);
    }

    // 2. Push local changes only for selections this user explicitly opted in.
    const freshLinks = await store.listLinks(userId);
    const pushMaps = buildLinkMaps(freshLinks, calendarId);
    const selected = await store.listSelectedEvents(userId);
    let writeOps = 0;

    const markSelectionError = async (selectionId: string, error: unknown): Promise<void> => {
      try {
        await store.updateSelection(selectionId, {
          state: "error",
          lastError: describeError(error),
          updatedAt: nowIso,
        });
      } catch {
        // Recording the selection error must never replace the sync failure.
      }
    };

    for (const item of selected) {
      if (writeOps >= maxPushEvents) break;
      const { selection } = item;
      const event = item.event;
      const link = pushMaps.byEvent.get(selection.eventId) ?? null;
      const inactive =
        event === null ||
        !item.canAccess ||
        event.archivedAt !== null ||
        event.dismissedAt !== null;

      try {
        if (inactive) {
          if (link && !link.deletedAt) {
            try {
              await withAuth((access) =>
                deps.port.deleteEvent(access, link.calendarId, link.googleEventId),
              );
            } catch (error) {
              if (!(error instanceof GoogleApiError && (error.status === 404 || error.status === 410))) {
                throw error;
              }
            }
            await store.updateLink(link.id, {
              deletedAt: nowIso,
              lastSyncedAt: nowIso,
              updatedAt: nowIso,
            });
            deleted += 1;
            writeOps += 1;
          }
          await store.deleteSelection(userId, selection.eventId);
          continue;
        }

        const desiredCalendar = selection.calendarId || calendarId;
        const activeLink =
          link && !link.deletedAt && link.calendarId === desiredCalendar ? link : null;

        if (!activeLink) {
          if (link) {
            // Move/revive: remove the old Google copy best-effort (404/410 are gone).
            try {
              await withAuth((access) =>
                deps.port.deleteEvent(access, link.calendarId, link.googleEventId),
              );
            } catch (error) {
              if (!(error instanceof GoogleApiError && (error.status === 404 || error.status === 410))) {
                throw error;
              }
            }
          }
          const write = toGoogleEventWrite(event);
          const response = await withAuth((access) =>
            deps.port.insertEvent(access, desiredCalendar, write),
          );
          if (!response.id) throw new GoogleApiError(500, "missing_event_id");
          const hash = eventSyncHash(event);
          const updatedAt = normalizeUpdated(response.updated) ?? nowIso;
          if (link) {
            await store.updateLink(link.id, {
              calendarId: desiredCalendar,
              googleEventId: response.id,
              googleEtag: response.etag ?? null,
              googleUpdatedAt: updatedAt,
              syncedHash: hash,
              lastSyncedAt: nowIso,
              deletedAt: null,
              updatedAt: nowIso,
            });
          } else {
            await store.insertLink({
              userId,
              eventId: event.id,
              calendarId: desiredCalendar,
              googleEventId: response.id,
              googleEtag: response.etag ?? null,
              googleUpdatedAt: updatedAt,
              syncedHash: hash,
              lastSyncedAt: nowIso,
            });
          }
          await store.updateSelection(selection.id, {
            state: "selected",
            lastError: null,
            updatedAt: nowIso,
          });
          pushed += 1;
          writeOps += 1;
          continue;
        }

        const localHash = eventSyncHash(event);
        if (localHash === activeLink.syncedHash) {
          if (selection.state !== "selected" || selection.lastError !== null) {
            await store.updateSelection(selection.id, {
              state: "selected",
              lastError: null,
              updatedAt: nowIso,
            });
          }
          continue;
        }
        const localUpdatedMs = Date.parse(event.lastEditedAt ?? event.updatedAt);
        const googleUpdatedMs = activeLink.googleUpdatedAt
          ? Date.parse(activeLink.googleUpdatedAt)
          : 0;

        if (activeLink.googleUpdatedAt && googleUpdatedMs > localUpdatedMs && event.kind !== "source") {
          // Google is newer than the local edit: apply the Google copy.
          const googleEvent = await withAuth((access) =>
            deps.port.getEvent(access, activeLink.calendarId, activeLink.googleEventId),
          );
          if (!googleEvent || googleEvent.status === "cancelled") {
            await store.archiveEvent(event.id, nowIso);
            await store.updateLink(activeLink.id, {
              deletedAt: nowIso,
              googleUpdatedAt: normalizeUpdated(googleEvent?.updated) ?? activeLink.googleUpdatedAt,
              lastSyncedAt: nowIso,
              updatedAt: nowIso,
            });
            await store.deleteSelection(userId, event.id);
            pulled += 1;
          } else {
            const parsed = parseGoogleEvent(googleEvent, { fallbackTz: settings.tz, now: nowIso });
            if (parsed.ok && (await applyGoogleToLocal(activeLink, googleEvent, parsed.event))) {
              pulled += 1;
            }
            await store.updateSelection(selection.id, {
              state: "selected",
              lastError: null,
              updatedAt: nowIso,
            });
          }
          continue;
        }

        const write = toGoogleEventWrite(event);
        try {
          const response = await withAuth((access) =>
            deps.port.patchEvent(access, activeLink.calendarId, activeLink.googleEventId, write),
          );
          await store.updateLink(activeLink.id, {
            googleEtag: response.etag ?? null,
            googleUpdatedAt: normalizeUpdated(response.updated) ?? nowIso,
            syncedHash: localHash,
            lastSyncedAt: nowIso,
            updatedAt: nowIso,
          });
          await store.updateSelection(selection.id, {
            state: "selected",
            lastError: null,
            updatedAt: nowIso,
          });
          pushed += 1;
        } catch (error) {
          if (error instanceof GoogleApiError && (error.status === 404 || error.status === 410)) {
            const response = await withAuth((access) =>
              deps.port.insertEvent(access, activeLink.calendarId, write),
            );
            if (!response.id) throw new GoogleApiError(500, "missing_event_id");
            await store.updateLink(activeLink.id, {
              googleEventId: response.id,
              googleEtag: response.etag ?? null,
              googleUpdatedAt: normalizeUpdated(response.updated) ?? nowIso,
              syncedHash: localHash,
              lastSyncedAt: nowIso,
              updatedAt: nowIso,
            });
            await store.updateSelection(selection.id, {
              state: "selected",
              lastError: null,
              updatedAt: nowIso,
            });
            pushed += 1;
          } else {
            throw error;
          }
        }
        writeOps += 1;
      } catch (error) {
        await markSelectionError(selection.id, error);
        throw error;
      }
    }

    const nextToken = eventsResult.truncated ? null : eventsResult.nextSyncToken ?? null;
    await store.updateCredentials(currentConnection.id, {
      syncToken: nextToken,
      updatedAt: nowIso,
    });
    await store.updateConnectionMeta(currentConnection.id, {
      status: "connected",
      lastSyncAt: nowIso,
      lastError: null,
      updatedAt: nowIso,
    });
    outcome = { status: "synced", pushed, pulled, deleted, lastSyncAt: nowIso, lastError: null };
  } catch (error) {
    const needsReauth =
      error instanceof GoogleConnectionError && error.code === "needs_reauth";
    const message = needsReauth ? "reauth_required" : describeError(error);
    try {
      await store.updateConnectionMeta(claimed.id, {
        status: needsReauth ? "needs_reauth" : "connected",
        lastError: message,
        updatedAt: nowIso,
      });
    } catch {
      // Recording the error must never replace the sync failure.
    }
    outcome = {
      status: needsReauth ? "needs_reauth" : "error",
      pushed: 0,
      pulled: 0,
      deleted: 0,
      lastError: message,
    };
  }
  try {
    await store.releaseClaim(claimed.id, nowIso);
  } catch {
    // The claim expires on its own after the stale window.
  }
  return outcome;
}

/** Claims and syncs one connection already claimed by the caller. */
export async function syncClaimedConnection(
  deps: GoogleSyncDeps,
  connection: GoogleConnectionRecord,
): Promise<GoogleSyncOutcome> {
  return runSync(deps, connection);
}

/** "Sync now": claims the caller's connection or reports `busy`. */
export async function syncNowForUser(
  deps: GoogleSyncDeps,
  userId: string,
): Promise<GoogleSyncOutcome> {
  const now = nowOf(deps);
  const existing = await deps.store.loadConnectionByUser(userId);
  if (!existing) throw new GoogleConnectionError("not_connected");
  if (existing.status === "needs_reauth") {
    return { status: "needs_reauth", pushed: 0, pulled: 0, deleted: 0, lastError: "reauth_required" };
  }
  const claimed = await deps.store.claimConnectionForUser(userId, now.toISOString(), staleBefore(now));
  if (!claimed) {
    return { status: "busy", pushed: 0, pulled: 0, deleted: 0 };
  }
  return runSync(deps, claimed);
}

/** Cron tick: claims due connections one by one and never throws. */
export async function runDueGoogleSyncs(
  deps: GoogleSyncDeps,
  options: { limit?: number } = {},
): Promise<DueGoogleSyncResult> {
  const limit = options.limit ?? DEFAULT_DUE_LIMIT;
  const result: DueGoogleSyncResult = { connections: 0, synced: 0, needs_reauth: 0, errors: 0 };
  const seen = new Set<string>();
  for (let index = 0; index < limit; index += 1) {
    const now = nowOf(deps);
    let claimed: GoogleConnectionRecord | null = null;
    try {
      claimed = await deps.store.claimDueConnection(
        now.toISOString(),
        staleBefore(now),
        [...seen],
      );
    } catch {
      result.errors += 1;
      break;
    }
    if (!claimed) break;
    seen.add(claimed.id);
    result.connections += 1;
    let outcome: GoogleSyncOutcome;
    try {
      outcome = await runSync(deps, claimed);
    } catch (error) {
      outcome = {
        status: "error",
        pushed: 0,
        pulled: 0,
        deleted: 0,
        lastError: describeError(error),
      };
      try {
        await deps.store.releaseClaim(claimed.id, now.toISOString());
      } catch {
        // Claim expires by itself.
      }
    }
    if (outcome.status === "synced") result.synced += 1;
    else if (outcome.status === "needs_reauth") result.needs_reauth += 1;
    else result.errors += 1;
  }
  return result;
}
