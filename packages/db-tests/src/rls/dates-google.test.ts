import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, impersonate, query, withClient } from "../pg.js";
import {
  activateModule,
  installModule,
  uninstallModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import type { Caller } from "@027apps/core/api/types.js";

/**
 * Google Calendar sync RLS and schema invariants (migration 1.5.0):
 * - the caller reads only their own connection and link rows;
 * - credentials and OAuth states are service-role only (0 rows, no writes);
 * - authenticated clients cannot write any sync table;
 * - the reserved `google` kind allows yearly all-day recurrences while other
 *   non-annual kinds do not.
 */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dates");
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

async function inRollback(fn: (c: ClientBase) => Promise<void>): Promise<void> {
  await withClient(async (c) => {
    await c.query("BEGIN");
    try {
      await fn(c);
    } finally {
      await c.query("ROLLBACK");
    }
  });
}

function moduleDeps(c: ClientBase): ModulesDeps {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  return {
    db,
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => {
      await c.query("savepoint module_op");
      try {
        const result = await fn(db);
        await c.query("release savepoint module_op");
        return result;
      } catch (error) {
        await c.query("rollback to savepoint module_op");
        throw error;
      }
    },
    moduleRoot: () => ROOT,
    readFile: (path) => readFile(path, "utf8"),
  };
}

async function session(
  c: ClientBase,
  role: "super_admin" | "admin" | "user",
): Promise<Caller & { kind: "session" }> {
  const { id } = await createTestUser(c, { email: `rls-dates-google-${role}-${uniq()}@test.local`, role });
  return { kind: "session", userId: id, role };
}

async function setup(c: ClientBase) {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
  const admin = await session(c, "admin");
  const superAdmin = await session(c, "super_admin");
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'dates'",
  );
  if (installed[0]) {
    await uninstallModule(moduleDeps(c), superAdmin, "dates", manifest, true);
  }
  await installModule(moduleDeps(c), admin, manifest);
  await activateModule(moduleDeps(c), admin, "dates");
  return { admin };
}

const TOKEN = "v1:AAAAAAAAAAAAAAAA:BBBBBBBBBBBBBBBBBBBBBB:CCCCCCCCCCCCCCCC";

describe("dates Google Calendar RLS", () => {
  it("keeps connections and links owner-only and credentials/states service-only, with no client writes", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await createTestUser(c, { email: `ana-${uniq()}@test.local` });
      const luis = await createTestUser(c, { email: `luis-${uniq()}@test.local` });

      const { rows: eventRows } = await query(
        c,
        `insert into module_dates.dates_events
           (title, kind, recurrence, all_day, starts_on, starts_at, tz, created_by)
         values ('Trip', 'google', 'yearly', true, '1990-04-12', '2027-04-12T07:00:00Z', 'UTC', $1)
         returning id`,
        [ana.id],
      );
      const eventId = String(eventRows[0]!.id);

      const { rows: connRows } = await query(
        c,
        `insert into module_dates.dates_google_connections
           (user_id, google_account_email, calendar_id, calendar_summary)
         values ($1, 'ana@example.com', 'primary', 'Family')
         returning id`,
        [ana.id],
      );
      const anaConn = String(connRows[0]!.id);
      await query(
        c,
        `insert into module_dates.dates_google_connections
           (user_id, google_account_email, calendar_id)
         values ($1, 'luis@example.com', 'primary')`,
        [luis.id],
      );
      await query(
        c,
        `insert into module_dates.dates_google_credentials
           (connection_id, refresh_token_encrypted, access_token_encrypted, access_token_expires_at, sync_token)
         values ($1, $2, $2, now() + interval '1 hour', 'sync-1')`,
        [anaConn, TOKEN],
      );
      await query(
        c,
        `insert into module_dates.dates_google_oauth_states (state, user_id, expires_at)
         values ($1, $2, now() + interval '10 minutes')`,
        ["x".repeat(43), ana.id],
      );
      const { rows: linkRows } = await query(
        c,
        `insert into module_dates.dates_google_links
           (user_id, event_id, calendar_id, google_event_id, synced_hash)
         values ($1, $2, 'primary', 'g-1', 'hash')
         returning id`,
        [ana.id, eventId],
      );
      const linkId = String(linkRows[0]!.id);
      const { rows: selectionRows } = await query(
        c,
        `insert into module_dates.dates_google_event_selections
           (user_id, event_id, calendar_id, calendar_summary)
         values ($1, $2, 'primary', 'Ana')
         returning id`,
        [ana.id, eventId],
      );
      const selectionId = String(selectionRows[0]!.id);
      await query(
        c,
        `insert into module_dates.dates_google_event_selections
           (user_id, event_id, calendar_id)
         values ($1, $2, 'primary')`,
        [luis.id, eventId],
      );

      await c.query("savepoint as_ana");
      await impersonate(c, ana.id);
      const ownConnections = await query(c, "select user_id, google_account_email from module_dates.dates_google_connections");
      expect(ownConnections.rows).toEqual([{ user_id: ana.id, google_account_email: "ana@example.com" }]);
      const ownLinks = await query(c, "select id, event_id from module_dates.dates_google_links");
      expect(ownLinks.rows).toEqual([{ id: linkId, event_id: eventId }]);
      const ownSelections = await query(
        c,
        "select id, user_id, calendar_id from module_dates.dates_google_event_selections",
      );
      expect(ownSelections.rows).toEqual([
        { id: selectionId, user_id: ana.id, calendar_id: "primary" },
      ]);
      const credentials = await query(c, "select * from module_dates.dates_google_credentials");
      expect(credentials.rows).toEqual([]);
      const states = await query(c, "select * from module_dates.dates_google_oauth_states");
      expect(states.rows).toEqual([]);
      // No write policy: inserts are rejected and updates/deletes affect 0 rows.
      await c.query("savepoint no_insert");
      await expect(
        query(
          c,
          `insert into module_dates.dates_google_connections (user_id, calendar_id) values ($1, 'primary')`,
          [luis.id],
        ),
      ).rejects.toThrow(/row-level security|permission denied/i);
      await c.query("rollback to savepoint no_insert");
      await query(c, "update module_dates.dates_google_connections set calendar_id = 'hacked' where user_id = $1", [ana.id]);
      const afterUpdate = await query(c, "select calendar_id from module_dates.dates_google_connections");
      expect(afterUpdate.rows[0]?.calendar_id).toBe("primary");
      await query(c, "delete from module_dates.dates_google_links where id = $1", [linkId]);
      const afterDelete = await query(c, "select count(*)::int as n from module_dates.dates_google_links");
      expect(afterDelete.rows[0]?.n).toBe(1);
      await c.query("savepoint no_selection_insert");
      await expect(
        query(
          c,
          `insert into module_dates.dates_google_event_selections
             (user_id, event_id, calendar_id)
           values ($1, $2, 'primary')`,
          [ana.id, eventId],
        ),
      ).rejects.toThrow(/row-level security|permission denied/i);
      await c.query("rollback to savepoint no_selection_insert");
      await query(
        c,
        "update module_dates.dates_google_event_selections set calendar_id = 'hacked' where user_id = $1",
        [ana.id],
      );
      const afterSelectionUpdate = await query(
        c,
        "select calendar_id from module_dates.dates_google_event_selections",
      );
      expect(afterSelectionUpdate.rows[0]?.calendar_id).toBe("primary");
      await query(
        c,
        "delete from module_dates.dates_google_event_selections where id = $1",
        [selectionId],
      );
      const afterSelectionDelete = await query(
        c,
        "select count(*)::int as n from module_dates.dates_google_event_selections",
      );
      expect(afterSelectionDelete.rows[0]?.n).toBe(1);
      await query(c, "update module_dates.dates_google_credentials set claimed_at = now() where connection_id = $1", [anaConn]);
      await c.query("rollback to savepoint as_ana");

      // Luis sees only his connection/link set.
      await c.query("savepoint as_luis");
      await impersonate(c, luis.id);
      const luisConnections = await query(c, "select google_account_email from module_dates.dates_google_connections");
      expect(luisConnections.rows).toEqual([{ google_account_email: "luis@example.com" }]);
      const luisLinks = await query(c, "select * from module_dates.dates_google_links");
      expect(luisLinks.rows).toEqual([]);
      const luisSelections = await query(
        c,
        "select user_id, calendar_id from module_dates.dates_google_event_selections",
      );
      expect(luisSelections.rows).toEqual([{ user_id: luis.id, calendar_id: "primary" }]);
      await c.query("rollback to savepoint as_luis");
    });
  });

  it("allows yearly all-day google events but rejects yearly recurrence on non-annual kinds", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await createTestUser(c, { email: `kinds-${uniq()}@test.local` });
      const insert = (kind: string, recurrence: string, allDay: boolean) =>
        query(
          c,
          `insert into module_dates.dates_events
             (title, kind, recurrence, all_day, starts_on, starts_at, tz, created_by)
           values ('X', $1, $2, $3, case when $3::boolean then '2027-04-12'::date else null end, '2027-04-12T07:00:00Z'::timestamptz, 'UTC', $4)
           returning id`,
          [kind, recurrence, allDay, ana.id],
        );
      const tryInsert = async (kind: string, recurrence: string, allDay: boolean) => {
        await c.query("savepoint kind_insert");
        try {
          await insert(kind, recurrence, allDay);
          await c.query("release savepoint kind_insert");
          return null;
        } catch (error) {
          await c.query("rollback to savepoint kind_insert");
          await c.query("release savepoint kind_insert");
          return error as Error;
        }
      };
      expect(await tryInsert("google", "yearly", true)).toBeNull();
      expect(await tryInsert("google", "none", false)).toBeNull();
      expect((await tryInsert("reminder", "yearly", true))?.message).toMatch(/check constraint/i);
      expect((await tryInsert("source", "yearly", true))?.message).toMatch(/check constraint/i);
    });
  });

  it("reverses 1.5.0 cleanly: drops the sync tables and removes imported google events", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await createTestUser(c, { email: `down-${uniq()}@test.local` });
      await query(
        c,
        `insert into module_dates.dates_events
           (title, kind, all_day, starts_on, starts_at, tz, created_by)
         values ('Imported', 'google', true, '2027-04-12', '2027-04-12T07:00:00Z', 'UTC', $1)`,
        [ana.id],
      );
      await query(
        c,
        `insert into module_dates.dates_google_connections (user_id, calendar_id) values ($1, 'primary')`,
        [ana.id],
      );
      const down = await readFile(resolve(ROOT, "sql/006-google-calendar.down.sql"), "utf8");
      const selectionsDown = await readFile(
        resolve(ROOT, "sql/007-google-event-selections.down.sql"),
        "utf8",
      );
      await c.query("set local search_path to module_dates");
      await c.query(selectionsDown);
      await c.query(down);
      await c.query("set local search_path to public");
      const tables = await query(
        c,
        `select table_name from information_schema.tables
          where table_schema = 'module_dates' and table_name like 'dates_google_%'`,
      );
      expect(tables.rows).toEqual([]);
      const googleEvents = await query(
        c,
        "select count(*)::int as n from module_dates.dates_events where kind = 'google'",
      );
      expect(googleEvents.rows[0]?.n).toBe(0);
      void admin;
    });
  });

  it("backfills active 1.5.0 links as selections, skips tombstones and reverses 1.6.0 cleanly", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await createTestUser(c, { email: `backfill-${uniq()}@test.local` });
      const { rows: eventRows } = await query(
        c,
        `insert into module_dates.dates_events
           (title, kind, all_day, starts_on, starts_at, tz, created_by)
         values ('Local', 'reminder', true, '2027-04-12', '2027-04-12T07:00:00Z', 'UTC', $1)
         returning id`,
        [ana.id],
      );
      const eventId = String(eventRows[0]!.id);
      const { rows: deadEventRows } = await query(
        c,
        `insert into module_dates.dates_events
           (title, kind, all_day, starts_on, starts_at, tz, created_by)
         values ('Tombstoned', 'reminder', true, '2027-04-13', '2027-04-13T07:00:00Z', 'UTC', $1)
         returning id`,
        [ana.id],
      );
      const deadEventId = String(deadEventRows[0]!.id);
      await query(
        c,
        `insert into module_dates.dates_google_connections
           (user_id, google_account_email, calendar_id, calendar_summary)
         values ($1, 'ana@example.com', 'family', 'Family')`,
        [ana.id],
      );
      const { rows: linkRows } = await query(
        c,
        `insert into module_dates.dates_google_links
           (user_id, event_id, calendar_id, google_event_id, synced_hash, deleted_at)
         values ($1, $2, 'family', 'g-active', 'hash', null),
                ($1, $3, 'family', 'g-dead', 'hash', now())
         returning id, google_event_id`,
        [ana.id, eventId, deadEventId],
      );
      expect(linkRows).toHaveLength(2);

      // Re-run the 1.6.0 migration over existing 1.5.0 rows.
      await c.query("set local search_path to module_dates");
      await c.query("drop table module_dates.dates_google_event_selections");
      const up = await readFile(resolve(ROOT, "sql/007-google-event-selections.sql"), "utf8");
      await c.query(up);
      await c.query("set local search_path to public");

      const { rows: selections } = await query(
        c,
        `select user_id, event_id, calendar_id, calendar_summary, state
           from module_dates.dates_google_event_selections`,
      );
      expect(selections).toEqual([
        {
          user_id: ana.id,
          event_id: eventId,
          calendar_id: "family",
          calendar_summary: "Family",
          state: "selected",
        },
      ]);

      const down = await readFile(
        resolve(ROOT, "sql/007-google-event-selections.down.sql"),
        "utf8",
      );
      await c.query("set local search_path to module_dates");
      await c.query(down);
      await c.query("set local search_path to public");
      const tables = await query(
        c,
        `select table_name from information_schema.tables
          where table_schema = 'module_dates' and table_name = 'dates_google_event_selections'`,
      );
      expect(tables.rows).toEqual([]);
      // Existing links and imported events are untouched by the 1.6.0 down.
      const linksLeft = await query(
        c,
        "select count(*)::int as n from module_dates.dates_google_links",
      );
      expect(linksLeft.rows[0]?.n).toBe(2);
    });
  });
});
