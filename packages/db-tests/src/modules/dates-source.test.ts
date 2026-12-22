import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, impersonate, query, withClient } from "../pg.js";
import {
  activateModule,
  compareVersions,
  installModule,
  uninstallModule,
  upgradeModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import type { Caller } from "@027apps/core/api/types.js";

/**
 * 1.1.0 source projection: source columns, dismissal, one projection per terna
 * (dismissal does not free it), link trace surviving event deletion, the
 * replaced audience view and the upgrade/down path.
 */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dates");
const email = (name: string) => `dates-source-${name}-${Date.now()}-${Math.random()}@test.local`;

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
  const { id } = await createTestUser(c, { email: email(role), role });
  return { kind: "session", userId: id, role };
}

async function shippedManifest() {
  return JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8")) as {
    version: string;
    migrations: {
      version: string;
      up: string;
      down: string;
      digest: string;
      down_digest: string;
    }[];
    [key: string]: unknown;
  };
}

async function setup(c: ClientBase) {
  const manifest = await shippedManifest();
  const admin = await session(c, "admin");
  const superAdmin = await session(c, "super_admin");
  const { rows: installed } = await query(
    c,
    "select state from public.module_registry where key = 'dates'",
  );
  if (installed[0]) {
    await uninstallModule(moduleDeps(c), superAdmin, "dates", manifest, true);
  }
  await installModule(moduleDeps(c), admin, manifest);
  await activateModule(moduleDeps(c), admin, "dates");
  return { manifest, admin, superAdmin };
}

interface SourceEvent {
  title?: string;
  kind?: string;
  sourceModuleKey?: string | null;
  sourceRecordId?: string | null;
  sourceField?: string | null;
  dismissedAt?: string | null;
  dismissedBy?: string | null;
  createdBy?: string | null;
}

function sourceRow(overrides: SourceEvent = {}) {
  return {
    title: "Passport expiry",
    kind: "source",
    sourceModuleKey: "documents",
    sourceRecordId: "doc-1",
    sourceField: "expires_on",
    dismissedAt: null,
    dismissedBy: null,
    createdBy: null,
    ...overrides,
  };
}

async function insertSource(c: ClientBase, overrides: SourceEvent = {}): Promise<string> {
  const row = sourceRow(overrides);
  const { rows } = await query(
    c,
    `insert into module_dates.dates_events
       (title, kind, recurrence, all_day, starts_on, starts_at, tz, created_by,
        source_module_key, source_record_id, source_field, dismissed_at, dismissed_by)
     values ($1, $2, 'none', true, '2027-01-15', '2027-01-15T08:00:00Z', 'UTC', $3,
             $4, $5, $6, $7, $8)
     returning id`,
    [
      row.title,
      row.kind,
      row.createdBy,
      row.sourceModuleKey,
      row.sourceRecordId,
      row.sourceField,
      row.dismissedAt,
      row.dismissedBy,
    ],
  );
  return String(rows[0]!.id);
}

async function tryInsertSource(
  c: ClientBase,
  overrides: SourceEvent = {},
): Promise<{ id?: string; error?: string }> {
  await c.query("savepoint expect_source");
  try {
    const id = await insertSource(c, overrides);
    await c.query("release savepoint expect_source");
    return { id };
  } catch (error) {
    await c.query("rollback to savepoint expect_source");
    return { error: (error as Error).message };
  }
}

describe("dates 1.1.0 source projection", () => {
  it("enforces the source terna and dismissal checks", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");

      const source = await tryInsertSource(c, { createdBy: ana.userId });
      expect(source.error).toBeUndefined();
      const dismissed = await tryInsertSource(c, {
        sourceRecordId: "doc-2",
        dismissedAt: "2026-12-20T10:00:00Z",
        dismissedBy: ana.userId,
      });
      expect(dismissed.error).toBeUndefined();

      const invalid: SourceEvent[] = [
        // A source projection needs the full terna.
        { sourceModuleKey: null },
        { sourceRecordId: null },
        { sourceField: null },
        { sourceModuleKey: "   " },
        { sourceModuleKey: "x".repeat(65) },
        { sourceRecordId: "x".repeat(129) },
        { sourceField: "x".repeat(65) },
        // Non-source kinds carry no source terna.
        {
          kind: "reminder",
          sourceRecordId: "doc-9",
          sourceField: "other",
        },
        {
          kind: "reminder",
          sourceModuleKey: null,
          sourceRecordId: null,
          sourceField: null,
          dismissedAt: "2026-12-20T10:00:00Z",
          dismissedBy: ana.userId,
        },
        // Dismissal exists only on a source projection and goes with its author.
        { dismissedAt: "2026-12-20T10:00:00Z" },
        { dismissedBy: ana.userId },
        { sourceRecordId: "doc-3", dismissedAt: "2026-12-20T10:00:00Z" },
        { sourceRecordId: "doc-4", dismissedBy: ana.userId },
      ];
      for (const shape of invalid) {
        const result = await tryInsertSource(c, shape);
        expect(result.error, JSON.stringify(shape)).toBeTruthy();
      }

      // A reminder row with no source columns remains valid.
      const reminder = await query(
        c,
        `insert into module_dates.dates_events
           (title, kind, starts_at, tz)
         values ('Dentist', 'reminder', '2026-12-20T17:00:00Z', 'UTC')
         returning id`,
      );
      expect(reminder.rows).toHaveLength(1);
    });
  });

  it("allows one projection per terna and keeps the terna taken after dismissal", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");

      const first = await tryInsertSource(c, { createdBy: ana.userId });
      expect(first.error).toBeUndefined();
      const duplicate = await tryInsertSource(c, { createdBy: ana.userId });
      expect(duplicate.error).toMatch(/dates_source_unique|duplicate key/i);

      // Another field of the same record is a different projection.
      const otherField = await tryInsertSource(c, {
        sourceField: "issued_on",
        title: "Passport issued",
      });
      expect(otherField.error).toBeUndefined();

      // Dismissing the projection does not free the terna.
      await query(
        c,
        `update module_dates.dates_events
            set dismissed_at = now(), dismissed_by = $2
          where id = $1`,
        [first.id, ana.userId],
      );
      const afterDismiss = await tryInsertSource(c, { createdBy: ana.userId });
      expect(afterDismiss.error).toMatch(/dates_source_unique|duplicate key/i);
      const { rows: dismissed } = await query(
        c,
        "select dismissed_at is not null as dismissed, dismissed_by from module_dates.dates_events where id = $1",
        [first.id],
      );
      expect(dismissed[0]).toEqual({ dismissed: true, dismissed_by: ana.userId });

      // Deleting the projection (remove) is what frees the terna.
      await query(c, "delete from module_dates.dates_events where id = $1", [first.id]);
      const recreated = await tryInsertSource(c, { createdBy: ana.userId });
      expect(recreated.error).toBeUndefined();
      expect(recreated.id).not.toBe(first.id);
    });
  });

  it("replaces dates_my_events so dismissed projections are hidden from the audience", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");
      const luis = await session(c, "user");

      const live = await insertSource(c, { createdBy: ana.userId, sourceRecordId: "doc-live" });
      const dismissed = await insertSource(c, {
        createdBy: ana.userId,
        sourceRecordId: "doc-dismissed",
        dismissedAt: "2026-12-20T10:00:00Z",
        dismissedBy: ana.userId,
      });
      await query(
        c,
        `insert into module_dates.dates_event_participants (event_id, display_name, user_id)
         values ($1, 'Luis', $2)`,
        [dismissed, luis.userId],
      );

      const visibleFromView = async () => {
        const { rows } = await query(
          c,
          "select event_id from module_dates.dates_my_events order by event_id",
        );
        return rows.map((row) => String(row.event_id));
      };
      const visibleEvents = async () => {
        const { rows } = await query(c, "select id from module_dates.dates_events order by id");
        return rows.map((row) => String(row.id));
      };

      await impersonate(c, ana.userId);
      expect(await visibleEvents()).toEqual([live]);
      expect(await visibleFromView()).toEqual([live]);

      await c.query("reset role");
      await impersonate(c, luis.userId);
      expect(await visibleEvents()).toEqual([]);
      expect(await visibleFromView()).toEqual([]);
    });
  });

  it("keeps the link trace after its event is deleted", async () => {
    await inRollback(async (c) => {
      const { superAdmin } = await setup(c);
      const ana = await session(c, "user");
      const eventId = await insertSource(c, { createdBy: ana.userId });

      const { rows: opRows } = await query(
        c,
        `insert into module_dates.dates_event_link_ops
           (source_module_key, source_record_id, source_field, op, actor_id, outcome, code)
         values ('documents', 'doc-1', 'expires_on', 'create', $1, 'ok', null)
         returning id`,
        [ana.userId],
      );
      const opId = String(opRows[0]!.id);

      await query(c, "delete from module_dates.dates_events where id = $1", [eventId]);
      const { rows: trace } = await query(
        c,
        `select source_module_key, source_record_id, source_field, op, actor_id, outcome, code
           from module_dates.dates_event_link_ops where id = $1`,
        [opId],
      );
      expect(trace).toEqual([
        {
          source_module_key: "documents",
          source_record_id: "doc-1",
          source_field: "expires_on",
          op: "create",
          actor_id: ana.userId,
          outcome: "ok",
          code: null,
        },
      ]);

      const { rows: indexes } = await query(
        c,
        `select indexdef from pg_indexes
          where schemaname = 'module_dates' and indexname = 'dates_event_link_ops_source'`,
      );
      expect(indexes).toHaveLength(1);
      expect(String(indexes[0]!.indexdef)).toContain("created_at DESC");

      for (const bad of [
        { op: "get" },
        { outcome: "failed" },
      ]) {
        await c.query("savepoint bad_trace");
        await expect(
          query(
            c,
            `insert into module_dates.dates_event_link_ops
               (source_module_key, source_record_id, source_field, op, outcome)
             values ('documents', 'doc-1', 'expires_on', $1, $2)`,
            [bad.op ?? "create", bad.outcome ?? "ok"],
          ),
        ).rejects.toThrow(/check constraint/i);
        await c.query("rollback to savepoint bad_trace");
      }

      // The trace is service-only: even a super admin querying through the
      // module down migrations/elevated pool can still uninstall cleanly.
      await uninstallModule(moduleDeps(c), superAdmin, "dates", await shippedManifest(), true);
    });
  });

  it("upgrades 1.0.0 to 1.1.0 keeping events and reverses 1.1.0 cleanly", async () => {
    await inRollback(async (c) => {
      const shipped = await shippedManifest();
      // Fix the target at 1.1.0 so this test keeps covering that upgrade after
      // the later migrations ship.
      const manifest = {
        ...shipped,
        version: "1.1.0",
        migrations: shipped.migrations.filter(
          (migration) => compareVersions(migration.version, "1.1.0") <= 0,
        ),
      };
      const admin = await session(c, "admin");
      const superAdmin = await session(c, "super_admin");
      const previous = {
        ...manifest,
        version: "1.0.0",
        migrations: manifest.migrations.filter(
          (migration) => compareVersions(migration.version, "1.0.0") <= 0,
        ),
      };
      const { rows: installed } = await query(
        c,
        "select state from public.module_registry where key = 'dates'",
      );
      if (installed[0]) {
        await uninstallModule(moduleDeps(c), superAdmin, "dates", manifest, true);
      }

      await installModule(moduleDeps(c), admin, previous);
      await activateModule(moduleDeps(c), admin, "dates");

      const { rows: before } = await query(
        c,
        `insert into module_dates.dates_events
           (title, kind, recurrence, all_day, starts_on, starts_at, tz, reminder_spec)
         values ('Ana birthday', 'birthday', 'yearly', true, '1985-04-12',
                 '2027-04-12T07:00:00Z', 'Europe/Madrid', '[{"value":1,"unit":"days"}]'::jsonb)
         returning id, starts_on, ends_on, all_day, starts_at, ends_at, last_edited_at`,
      );
      const keptId = String(before[0]!.id);
      const { rows: sourceColumnsBefore } = await query(
        c,
        `select column_name from information_schema.columns
          where table_schema = 'module_dates' and table_name = 'dates_events'
            and column_name in ('source_module_key', 'dismissed_at')`,
      );
      expect(sourceColumnsBefore).toEqual([]);
      const { rows: tablesBefore } = await query(
        c,
        `select table_name from information_schema.tables
          where table_schema = 'module_dates' and table_name = 'dates_event_link_ops'`,
      );
      expect(tablesBefore).toEqual([]);

      // The Core accepts the update (its version is strictly newer).
      const upgraded = await upgradeModule(moduleDeps(c), admin, "dates", manifest);
      expect(upgraded.version).toBe("1.1.0");
      expect(upgraded.state).toBe("active");
      const { rows: migrations } = await query(
        c,
        `select version from public.module_migrations
          where module_key = 'dates' and direction = 'up'`,
      );
      expect(migrations.map((row) => String(row.version)).sort()).toEqual(["1.0.0", "1.1.0"]);

      // The 1.0.0 event and its time shape survive untouched.
      const { rows: after } = await query(
        c,
        `select id, title, kind, recurrence, all_day, to_char(starts_on, 'YYYY-MM-DD') as starts_on,
                ends_on, starts_at, ends_at, last_edited_at
           from module_dates.dates_events where id = $1`,
        [keptId],
      );
      expect(after[0]).toMatchObject({
        id: keptId,
        title: "Ana birthday",
        kind: "birthday",
        recurrence: "yearly",
        all_day: true,
        starts_on: "1985-04-12",
        ends_on: null,
        ends_at: null,
      });
      expect(Date.parse(String(after[0]!.starts_at))).toBe(Date.parse("2027-04-12T07:00:00Z"));

      // Now a source projection with a reminder can exist.
      const sourceId = await insertSource(c, { createdBy: null });
      await query(
        c,
        `insert into module_dates.dates_event_reminders
           (event_id, value, unit, occurrence_at, remind_at)
         values ($1, 1, 'days', '2027-01-14T08:00:00Z', '2027-01-13T08:00:00Z')`,
        [sourceId],
      );
      await query(
        c,
        `insert into module_dates.dates_event_link_ops
           (source_module_key, source_record_id, source_field, op, outcome)
         values ('documents', 'doc-1', 'expires_on', 'remove', 'ok')`,
      );

      // Run the 1.1.0 down migration: it deletes source projections and their
      // reminders, drops the trace and source columns, and restores the 1.0.0 view.
      const downSql = await readFile(resolve(ROOT, "sql/002-source.down.sql"), "utf8");
      await c.query("set local search_path = module_dates, public");
      await c.query(downSql);

      const { rows: sourceLeft } = await query(
        c,
        "select id from module_dates.dates_events where id = $1",
        [sourceId],
      );
      expect(sourceLeft).toEqual([]);
      const { rows: sourceReminders } = await query(
        c,
        "select id from module_dates.dates_event_reminders where event_id = $1",
        [sourceId],
      );
      expect(sourceReminders).toEqual([]);
      const { rows: kept } = await query(
        c,
        "select title, all_day, to_char(starts_on, 'YYYY-MM-DD') as starts_on from module_dates.dates_events where id = $1",
        [keptId],
      );
      expect(kept).toEqual([{ title: "Ana birthday", all_day: true, starts_on: "1985-04-12" }]);
      const { rows: sourceColumnsAfter } = await query(
        c,
        `select column_name from information_schema.columns
          where table_schema = 'module_dates' and table_name = 'dates_events'
            and column_name in ('source_module_key', 'source_record_id', 'source_field',
                                'dismissed_at', 'dismissed_by')`,
      );
      expect(sourceColumnsAfter).toEqual([]);
      const { rows: tableAfter } = await query(
        c,
        `select table_name from information_schema.tables
          where table_schema = 'module_dates' and table_name = 'dates_event_link_ops'`,
      );
      expect(tableAfter).toEqual([]);
      const { rows: view } = await query(
        c,
        `select definition from pg_views
          where schemaname = 'module_dates' and viewname = 'dates_my_events'`,
      );
      expect(view).toHaveLength(1);
      expect(String(view[0]!.definition)).toContain("archived_at");
      expect(String(view[0]!.definition)).not.toContain("dismissed_at");
      const { rows: untouchable } = await query(
        c,
        `select table_name from information_schema.tables
          where table_schema = 'module_dates'
            and table_name in ('dates_events', 'dates_event_participants', 'dates_event_reminders')
          order by table_name`,
      );
      expect(untouchable.map((row) => row.table_name)).toEqual([
        "dates_event_participants",
        "dates_event_reminders",
        "dates_events",
      ]);
    });
  });
});
