/**
 * Postgres implementation of `GoogleSyncStore` (owner decision 232).
 *
 * All statements are parameterized and scoped to the `module_dates` schema.
 * The service role (the API door and the cron runner) owns every write; RLS
 * only exposes the user's own safe connection/link rows with no write policy.
 */

import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { EventReminderSpec } from "@027apps/core/api/event-links.js";
import { DEFAULT_MAX_REMINDERS } from "../domain/reminders";
import { isValidTimeZone } from "../domain/time";
import type {
  GoogleConnectionRecord,
  GoogleConnectionStatus,
  GoogleLinkRecord,
  GoogleSyncSettings,
  GoogleSyncStore,
  InsertGoogleLink,
  InsertSyncedEvent,
  SaveGoogleConnectionInput,
  SyncedEventRecord,
  UpdateSyncedEvent,
} from "./types";

type Row = Record<string, unknown>;

interface StoreDeps {
  db: QueryClient;
  withTransaction?: <T>(fn: (db: QueryClient) => Promise<T>) => Promise<T>;
}

const CONNECTION_SELECT = `
  select g.id, g.user_id, g.google_account_email, g.calendar_id, g.calendar_summary,
         g.status, g.last_sync_at, g.last_error,
         c.refresh_token_encrypted, c.access_token_encrypted, c.access_token_expires_at,
         c.sync_token, c.claimed_at, g.created_at, g.updated_at
    from module_dates.dates_google_connections g
    join module_dates.dates_google_credentials c on c.connection_id = g.id
`;

const EVENT_COLUMNS = `
  id, title, kind, recurrence, all_day,
  to_char(starts_on, 'YYYY-MM-DD') as starts_on_text,
  to_char(ends_on, 'YYYY-MM-DD') as ends_on_text,
  starts_at, ends_at, tz, notes, reminder_spec, created_by,
  last_edited_at, updated_at, archived_at, dismissed_at
`;

function iso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function storedReminderSpec(value: unknown): EventReminderSpec[] {
  let raw: unknown = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const spec: EventReminderSpec[] = [];
  for (const item of raw) {
    if (item === null || typeof item !== "object") continue;
    const { value: amount, unit } = item as { value?: unknown; unit?: unknown };
    if (typeof amount === "number" && (unit === "hours" || unit === "days")) {
      spec.push({ value: amount, unit });
    }
  }
  return spec;
}

function toConnection(row: Row): GoogleConnectionRecord {
  return {
    id: String(row.id),
    userId: textOrNull(row.user_id) ?? "",
    googleAccountEmail: textOrNull(row.google_account_email),
    calendarId: String(row.calendar_id ?? "primary"),
    calendarSummary: textOrNull(row.calendar_summary),
    status: (row.status === "needs_reauth" ? "needs_reauth" : "connected") as GoogleConnectionStatus,
    lastSyncAt: iso(row.last_sync_at),
    lastError: textOrNull(row.last_error),
    refreshTokenEncrypted: String(row.refresh_token_encrypted ?? ""),
    accessTokenEncrypted: textOrNull(row.access_token_encrypted),
    accessTokenExpiresAt: iso(row.access_token_expires_at),
    syncToken: textOrNull(row.sync_token),
    claimedAt: iso(row.claimed_at),
    createdAt: iso(row.created_at) ?? new Date(0).toISOString(),
    updatedAt: iso(row.updated_at) ?? new Date(0).toISOString(),
  };
}

function toLink(row: Row): GoogleLinkRecord {
  return {
    id: String(row.id),
    userId: textOrNull(row.user_id) ?? "",
    eventId: String(row.event_id),
    calendarId: String(row.calendar_id),
    googleEventId: String(row.google_event_id),
    googleEtag: textOrNull(row.google_etag),
    googleUpdatedAt: iso(row.google_updated_at),
    syncedHash: String(row.synced_hash),
    lastSyncedAt: iso(row.last_synced_at) ?? new Date(0).toISOString(),
    deletedAt: iso(row.deleted_at),
    createdAt: iso(row.created_at) ?? new Date(0).toISOString(),
    updatedAt: iso(row.updated_at) ?? new Date(0).toISOString(),
  };
}

function toEvent(row: Row): SyncedEventRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    kind: String(row.kind),
    recurrence: row.recurrence === "yearly" ? "yearly" : "none",
    allDay: row.all_day === true,
    startsOn: textOrNull(row.starts_on_text ?? row.starts_on),
    endsOn: textOrNull(row.ends_on_text ?? row.ends_on),
    startsAt: iso(row.starts_at) ?? new Date(0).toISOString(),
    endsAt: iso(row.ends_at),
    tz: String(row.tz),
    notes: textOrNull(row.notes),
    reminderSpec: storedReminderSpec(row.reminder_spec),
    createdBy: textOrNull(row.created_by),
    lastEditedAt: iso(row.last_edited_at),
    updatedAt: iso(row.updated_at) ?? new Date(0).toISOString(),
    archivedAt: iso(row.archived_at),
    dismissedAt: iso(row.dismissed_at),
  };
}

interface UpdatePlan {
  sets: string[];
  params: unknown[];
}

function setIfPresent(
  plan: UpdatePlan,
  column: string,
  value: unknown,
): void {
  if (value === undefined) return;
  plan.params.push(value);
  plan.sets.push(`${column} = $${plan.params.length}`);
}

function patchWhereId(table: string, id: string, plan: UpdatePlan): { sql: string; params: unknown[] } {
  plan.params.push(id);
  return {
    sql: `update ${table} set ${plan.sets.join(", ")} where id = $${plan.params.length}`,
    params: plan.params,
  };
}

export function createPostgresGoogleStore(deps: StoreDeps): GoogleSyncStore {
  const { db } = deps;
  const run = <T>(fn: (client: QueryClient) => Promise<T>): Promise<T> =>
    deps.withTransaction ? deps.withTransaction(fn) : fn(db);

  async function readConnectionByUser(userId: string, client: QueryClient = db): Promise<GoogleConnectionRecord | null> {
    const { rows } = await client.query(`${CONNECTION_SELECT} where g.user_id = $1 limit 1`, [userId]);
    return rows[0] ? toConnection(rows[0]) : null;
  }

  async function loadConnectionById(id: string, client: QueryClient = db): Promise<GoogleConnectionRecord | null> {
    const { rows } = await client.query(`${CONNECTION_SELECT} where g.id = $1 limit 1`, [id]);
    return rows[0] ? toConnection(rows[0]) : null;
  }

  return {
    async pruneOAuthStates(now) {
      await db.query("delete from module_dates.dates_google_oauth_states where expires_at <= $1", [now]);
    },
    async insertOAuthState(row) {
      await db.query(
        `insert into module_dates.dates_google_oauth_states (state, user_id, expires_at, created_at)
         values ($1, $2, $3, $4)`,
        [row.state, row.userId, row.expiresAt, row.createdAt],
      );
    },
    async consumeOAuthState(state, now) {
      const { rows } = await db.query(
        `delete from module_dates.dates_google_oauth_states
          where state = $1 and expires_at > $2
          returning user_id`,
        [state, now],
      );
      return rows[0] && typeof rows[0].user_id === "string"
        ? { userId: rows[0].user_id }
        : null;
    },

    async loadConnectionByUser(userId) {
      return readConnectionByUser(userId);
    },
    async saveConnection(input: SaveGoogleConnectionInput) {
      return run(async (client) => {
        const existing = await readConnectionByUser(input.userId, client);
        if (existing) {
          await client.query(
            `update module_dates.dates_google_connections
                set google_account_email = $2, status = 'connected', last_error = null, updated_at = $3
              where id = $1`,
            [existing.id, input.googleAccountEmail, input.now],
          );
          await client.query(
            `update module_dates.dates_google_credentials
                set refresh_token_encrypted = $2, access_token_encrypted = $3,
                    access_token_expires_at = $4, sync_token = null, claimed_at = null, updated_at = $5
              where connection_id = $1`,
            [
              existing.id,
              input.refreshTokenEncrypted,
              input.accessTokenEncrypted,
              input.accessTokenExpiresAt,
              input.now,
            ],
          );
          return (await readConnectionByUser(input.userId, client))!;
        }
        await client.query(
          `insert into module_dates.dates_google_connections
             (id, user_id, google_account_email, calendar_id, calendar_summary, status, created_at, updated_at)
           values ($1, $2, $3, $4, $5, 'connected', $6, $6)`,
          [
            input.connectionId,
            input.userId,
            input.googleAccountEmail,
            input.calendarId,
            input.calendarSummary,
            input.now,
          ],
        );
        await client.query(
          `insert into module_dates.dates_google_credentials
             (connection_id, refresh_token_encrypted, access_token_encrypted, access_token_expires_at, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $5)`,
          [
            input.connectionId,
            input.refreshTokenEncrypted,
            input.accessTokenEncrypted,
            input.accessTokenExpiresAt,
            input.now,
          ],
        );
        return (await readConnectionByUser(input.userId, client))!;
      });
    },
    async updateConnectionMeta(connectionId, patch) {
      const plan: UpdatePlan = { sets: [], params: [] };
      setIfPresent(plan, "google_account_email", patch.googleAccountEmail);
      setIfPresent(plan, "calendar_id", patch.calendarId);
      setIfPresent(plan, "calendar_summary", patch.calendarSummary);
      setIfPresent(plan, "status", patch.status);
      setIfPresent(plan, "last_sync_at", patch.lastSyncAt);
      setIfPresent(plan, "last_error", patch.lastError);
      setIfPresent(plan, "updated_at", patch.updatedAt);
      if (plan.sets.length === 0) return;
      const { sql, params } = patchWhereId("module_dates.dates_google_connections", connectionId, plan);
      await db.query(sql, params);
    },
    async updateCredentials(connectionId, patch) {
      const plan: UpdatePlan = { sets: [], params: [] };
      setIfPresent(plan, "refresh_token_encrypted", patch.refreshTokenEncrypted);
      setIfPresent(plan, "access_token_encrypted", patch.accessTokenEncrypted);
      setIfPresent(plan, "access_token_expires_at", patch.accessTokenExpiresAt);
      setIfPresent(plan, "sync_token", patch.syncToken);
      setIfPresent(plan, "claimed_at", patch.claimedAt);
      setIfPresent(plan, "updated_at", patch.updatedAt);
      if (plan.sets.length === 0) return;
      plan.params.push(connectionId);
      await db.query(
        `update module_dates.dates_google_credentials set ${plan.sets.join(", ")} where connection_id = $${plan.params.length}`,
        plan.params,
      );
    },
    async deleteConnection(userId) {
      await db.query("delete from module_dates.dates_google_connections where user_id = $1", [userId]);
    },
    async claimConnectionForUser(userId, now, staleBefore) {
      const { rows } = await db.query(
        `update module_dates.dates_google_credentials c
            set claimed_at = $2, updated_at = $2
          where c.connection_id = (
            select g.id
              from module_dates.dates_google_connections g
              join module_dates.dates_google_credentials c2 on c2.connection_id = g.id
             where g.user_id = $1
               and (c2.claimed_at is null or c2.claimed_at < $3)
             limit 1)
          returning c.connection_id`,
        [userId, now, staleBefore],
      );
      if (!rows[0]) return null;
      return loadConnectionById(String(rows[0].connection_id));
    },
    async claimDueConnection(now, staleBefore, excludeIds = []) {
      const { rows } = await db.query(
        `update module_dates.dates_google_credentials c
            set claimed_at = $1, updated_at = $1
          where c.connection_id = (
            select g.id
              from module_dates.dates_google_connections g
              join module_dates.dates_google_credentials c2 on c2.connection_id = g.id
             where g.status = 'connected'
               and g.user_id is not null
               and (c2.claimed_at is null or c2.claimed_at < $2)
               and g.id <> all($3::uuid[])
             order by g.last_sync_at asc nulls first, g.id asc
             limit 1)
          returning c.connection_id`,
        [now, staleBefore, excludeIds],
      );
      if (!rows[0]) return null;
      return loadConnectionById(String(rows[0].connection_id));
    },
    async releaseClaim(connectionId, now) {
      await db.query(
        `update module_dates.dates_google_credentials
            set claimed_at = null, updated_at = $2
          where connection_id = $1`,
        [connectionId, now],
      );
    },

    async listLinks(userId) {
      const { rows } = await db.query(
        `select id, user_id, event_id, calendar_id, google_event_id, google_etag,
                google_updated_at, synced_hash, last_synced_at, deleted_at, created_at, updated_at
           from module_dates.dates_google_links
          where user_id = $1
          order by created_at asc, id asc`,
        [userId],
      );
      return rows.map(toLink);
    },
    async insertLink(link: InsertGoogleLink) {
      const { rows } = await db.query(
        `insert into module_dates.dates_google_links
           (user_id, event_id, calendar_id, google_event_id, google_etag,
            google_updated_at, synced_hash, last_synced_at, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $8, $8)
         returning id, user_id, event_id, calendar_id, google_event_id, google_etag,
                   google_updated_at, synced_hash, last_synced_at, deleted_at, created_at, updated_at`,
        [
          link.userId,
          link.eventId,
          link.calendarId,
          link.googleEventId,
          link.googleEtag,
          link.googleUpdatedAt,
          link.syncedHash,
          link.lastSyncedAt,
        ],
      );
      return toLink(rows[0]!);
    },
    async updateLink(linkId, patch) {
      const plan: UpdatePlan = { sets: [], params: [] };
      setIfPresent(plan, "calendar_id", patch.calendarId);
      setIfPresent(plan, "google_event_id", patch.googleEventId);
      setIfPresent(plan, "google_etag", patch.googleEtag);
      setIfPresent(plan, "google_updated_at", patch.googleUpdatedAt);
      setIfPresent(plan, "synced_hash", patch.syncedHash);
      setIfPresent(plan, "last_synced_at", patch.lastSyncedAt);
      setIfPresent(plan, "deleted_at", patch.deletedAt);
      setIfPresent(plan, "updated_at", patch.updatedAt);
      if (plan.sets.length === 0) return;
      const { sql, params } = patchWhereId("module_dates.dates_google_links", linkId, plan);
      await db.query(sql, params);
    },
    async deleteLinksForUser(userId) {
      await db.query("delete from module_dates.dates_google_links where user_id = $1", [userId]);
    },
    async deleteLinksOutsideCalendar(userId, calendarId) {
      await db.query(
        "delete from module_dates.dates_google_links where user_id = $1 and calendar_id <> $2",
        [userId, calendarId],
      );
    },

    async readSettings(): Promise<GoogleSyncSettings> {
      const { rows } = await db.query(
        "select key, value from public.settings where key in ($1, $2)",
        ["localization.timezone", "dates.max_reminders"],
      );
      const values = new Map<string, unknown>();
      for (const row of rows) {
        if (typeof row.key === "string") values.set(row.key, row.value);
      }
      const tzValue = values.get("localization.timezone");
      const maxValue = values.get("dates.max_reminders");
      return {
        tz: isValidTimeZone(tzValue) ? tzValue : "UTC",
        maxReminders:
          typeof maxValue === "number" &&
          Number.isInteger(maxValue) &&
          maxValue >= 1 &&
          maxValue <= 10
            ? maxValue
            : DEFAULT_MAX_REMINDERS,
      };
    },
    async listOwnedEvents(userId) {
      const { rows } = await db.query(
        `select ${EVENT_COLUMNS}
           from module_dates.dates_events
          where created_by = $1
          order by starts_at asc, id asc`,
        [userId],
      );
      return rows.map(toEvent);
    },
    async getEvent(eventId) {
      const { rows } = await db.query(
        `select ${EVENT_COLUMNS} from module_dates.dates_events where id = $1 limit 1`,
        [eventId],
      );
      return rows[0] ? toEvent(rows[0]) : null;
    },
    async insertEvent(input: InsertSyncedEvent) {
      const { rows } = await db.query(
        `insert into module_dates.dates_events
           (title, kind, recurrence, all_day, starts_on, ends_on, starts_at, ends_at,
            tz, notes, reminder_spec, created_by, last_edited_by, last_edited_at,
            created_at, updated_at)
         values ($1, 'google', $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, null, $12, $13, $14)
         returning ${EVENT_COLUMNS}`,
        [
          input.title,
          input.recurrence,
          input.allDay,
          input.startsOn,
          input.endsOn,
          input.startsAt,
          input.endsAt,
          input.tz,
          input.notes,
          JSON.stringify(input.reminderSpec),
          input.createdBy,
          input.lastEditedAt,
          input.createdAt,
          input.updatedAt,
        ],
      );
      return toEvent(rows[0]!);
    },
    async updateEvent(eventId: string, input: UpdateSyncedEvent) {
      const { rows } = await db.query(
        `update module_dates.dates_events
            set title = $2, recurrence = $3, all_day = $4, starts_on = $5, ends_on = $6,
                starts_at = $7, ends_at = $8, tz = $9, notes = $10, reminder_spec = $11::jsonb,
                last_edited_at = $12, updated_at = $13
          where id = $1
          returning ${EVENT_COLUMNS}`,
        [
          eventId,
          input.title,
          input.recurrence,
          input.allDay,
          input.startsOn,
          input.endsOn,
          input.startsAt,
          input.endsAt,
          input.tz,
          input.notes,
          JSON.stringify(input.reminderSpec),
          input.lastEditedAt,
          input.updatedAt,
        ],
      );
      if (!rows[0]) throw new Error("event not found");
      return toEvent(rows[0]);
    },
    async archiveEvent(eventId, now) {
      await db.query(
        `update module_dates.dates_events
            set archived_at = $2, last_edited_at = $2, updated_at = $2
          where id = $1 and archived_at is null`,
        [eventId, now],
      );
      await db.query(
        `update module_dates.dates_event_reminders
            set state = 'cancelled', reason_code = 'archived', updated_at = $2
          where event_id = $1 and state = 'scheduled'`,
        [eventId, now],
      );
    },
    async archiveImportedGoogleEvents(userId, now) {
      await db.query(
        `with archived as (
           update module_dates.dates_events
              set archived_at = $2, updated_at = $2
            where created_by = $1 and kind = 'google' and archived_at is null
            returning id
         )
         update module_dates.dates_event_reminders
            set state = 'cancelled', reason_code = 'archived', updated_at = $2
          where event_id in (select id from archived) and state = 'scheduled'`,
        [userId, now],
      );
    },
    async loadReminderRows(eventId) {
      const { rows } = await db.query(
        `select id, value, unit, occurrence_at, remind_at, state, reason_code, sent_at
           from module_dates.dates_event_reminders
          where event_id = $1`,
        [eventId],
      );
      return rows.map((row) => ({
        id: String(row.id),
        value: Number(row.value),
        unit: row.unit === "hours" ? "hours" : "days",
        occurrenceAt: iso(row.occurrence_at) ?? new Date(0).toISOString(),
        remindAt: iso(row.remind_at) ?? new Date(0).toISOString(),
        state: String(row.state) as "scheduled" | "sent" | "cancelled" | "skipped",
        reasonCode: (row.reason_code as
          | "date_changed"
          | "spec_changed"
          | "archived"
          | "dismissed"
          | "no_recipients"
          | "late"
          | null) ?? null,
        sentAt: iso(row.sent_at),
      }));
    },
    async applyReminderPlan(eventId, plan) {
      for (const cancellation of plan.cancel) {
        await db.query(
          `update module_dates.dates_event_reminders
              set state = 'cancelled', reason_code = $2, updated_at = now()
            where id = $1 and state = 'scheduled'`,
          [cancellation.id, cancellation.reasonCode],
        );
      }
      for (const insert of plan.insert) {
        await db.query(
          `insert into module_dates.dates_event_reminders
             (event_id, value, unit, occurrence_at, remind_at, state)
           values ($1, $2, $3, $4, $5, 'scheduled')
           on conflict (event_id, value, unit, occurrence_at) where state <> 'cancelled' do nothing`,
          [eventId, insert.value, insert.unit, insert.occurrenceAt, insert.remindAt],
        );
      }
    },
  };
}
