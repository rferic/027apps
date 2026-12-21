import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, query, withClient } from "../pg.js";
import {
  activateModule,
  grantUserModule,
  installModule,
  uninstallModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import { getDashboardWidgets } from "@027apps/core/modules/widgets.js";
import type { Caller } from "@027apps/core/api/types.js";

/**
 * 1.2.0 dashboard widgets: per-user audience filtering, active-event filtering,
 * the 7-day window using `starts_at` (the derived anchor for all-day events),
 * the next event and the English keys + params the panel and app translate.
 */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dates");
const DAY_MS = 24 * 60 * 60 * 1000;
const email = (name: string) => `dates-widgets-${name}-${Date.now()}-${Math.random()}@test.local`;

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

async function setup(c: ClientBase) {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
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

/** The transaction clock: `now()` is fixed for the whole test transaction. */
async function transactionNow(c: ClientBase): Promise<Date> {
  const { rows } = await query(c, "select now() as now");
  return new Date(String(rows[0]!.now));
}

interface EventOverrides {
  title?: string;
  kind?: string;
  allDay?: boolean;
  startsOn?: string | null;
  startsAt?: string;
  createdBy?: string | null;
  archivedAt?: string | null;
  sourceModuleKey?: string | null;
  sourceRecordId?: string | null;
  sourceField?: string | null;
  dismissedAt?: string | null;
  dismissedBy?: string | null;
}

async function insertEvent(
  c: ClientBase,
  now: Date,
  overrides: EventOverrides = {},
): Promise<string> {
  const row = {
    title: "Event",
    kind: "reminder",
    allDay: false,
    startsOn: null,
    startsAt: new Date(now.getTime() + 2 * DAY_MS).toISOString(),
    createdBy: null,
    archivedAt: null,
    sourceModuleKey: null,
    sourceRecordId: null,
    sourceField: null,
    dismissedAt: null,
    dismissedBy: null,
    ...overrides,
  };
  const { rows } = await query(
    c,
    `insert into module_dates.dates_events
       (title, kind, recurrence, all_day, starts_on, starts_at, tz, reminder_spec,
        created_by, archived_at, source_module_key, source_record_id, source_field,
        dismissed_at, dismissed_by)
     values ($1, $2, 'none', $3, $4, $5, 'UTC', '[]'::jsonb,
             $6, $7, $8, $9, $10, $11, $12)
     returning id`,
    [
      row.title,
      row.kind,
      row.allDay,
      row.startsOn,
      row.startsAt,
      row.createdBy,
      row.archivedAt,
      row.sourceModuleKey,
      row.sourceRecordId,
      row.sourceField,
      row.dismissedAt,
      row.dismissedBy,
    ],
  );
  return String(rows[0]!.id);
}

async function addParticipant(
  c: ClientBase,
  eventId: string,
  userId: string | null,
  displayName = "Guest",
): Promise<void> {
  await query(
    c,
    `insert into module_dates.dates_event_participants (event_id, display_name, user_id)
     values ($1, $2, $3)`,
    [eventId, displayName, userId],
  );
}

async function widget(
  c: ClientBase,
  fn: "widget_upcoming" | "widget_next",
  userId: string,
): Promise<unknown> {
  const { rows } = await query(c, `select module_dates.${fn}($1::uuid) as data`, [userId]);
  return rows[0]?.data;
}

describe("dates 1.2.0 dashboard widgets", () => {
  it("widget_upcoming counts the caller's events in the next 7 days and names the next title", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const now = await transactionNow(c);
      const alice = (await session(c, "user")).userId;
      const bob = (await session(c, "user")).userId;
      const carol = (await session(c, "user")).userId;
      const at = (days: number) => new Date(now.getTime() + days * DAY_MS).toISOString();

      // Alice's events in the window: her own and one shared as a participant.
      await insertEvent(c, now, { title: "Dentist", createdBy: alice, startsAt: at(2) });
      const shared = await insertEvent(c, now, {
        title: "Birthday",
        createdBy: bob,
        startsAt: at(3),
      });
      await addParticipant(c, shared, alice, "Alice");
      await insertEvent(c, now, { title: "Seventh day", createdBy: alice, startsAt: at(7) });

      // Events that must not count for Alice: another owner without her as a
      // participant, a free-text participant, archived, dismissed, past and
      // beyond the 7-day window.
      await insertEvent(c, now, { title: "Bob trip", createdBy: bob, startsAt: at(1) });
      const freeText = await insertEvent(c, now, {
        title: "Free text guest",
        createdBy: bob,
        startsAt: at(1),
      });
      await addParticipant(c, freeText, null, "Alice by name");
      await insertEvent(c, now, {
        title: "Archived",
        createdBy: alice,
        startsAt: at(1),
        archivedAt: now.toISOString(),
      });
      await insertEvent(c, now, {
        title: "Dismissed source",
        kind: "source",
        sourceModuleKey: "documents",
        sourceRecordId: "doc-1",
        sourceField: "expires_on",
        createdBy: alice,
        startsAt: at(1),
        dismissedAt: now.toISOString(),
        dismissedBy: alice,
      });
      await insertEvent(c, now, { title: "Past", createdBy: alice, startsAt: at(-1) });
      await insertEvent(c, now, { title: "Far", createdBy: alice, startsAt: at(8) });

      expect(await widget(c, "widget_upcoming", alice)).toEqual({
        value: 3,
        label: "Upcoming events",
        detail: "Next: {title}",
        params: { title: "Dentist" },
      });

      expect(await widget(c, "widget_upcoming", carol)).toEqual({
        value: 0,
        label: "Upcoming events",
      });
    });
  });

  it("widget_next returns the days to the caller's next event using starts_at and its title", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const now = await transactionNow(c);
      const alice = (await session(c, "user")).userId;
      const bob = (await session(c, "user")).userId;
      const dave = (await session(c, "user")).userId;
      const at = (days: number) => new Date(now.getTime() + days * DAY_MS).toISOString();

      await insertEvent(c, now, { title: "Past", createdBy: alice, startsAt: at(-1) });
      await insertEvent(c, now, { title: "Bob soon", createdBy: bob, startsAt: at(1) });
      await insertEvent(c, now, {
        title: "Archived",
        createdBy: alice,
        startsAt: at(1),
        archivedAt: now.toISOString(),
      });
      await insertEvent(c, now, {
        title: "Dismissed",
        kind: "source",
        sourceModuleKey: "documents",
        sourceRecordId: "doc-2",
        sourceField: "expires_on",
        createdBy: alice,
        startsAt: at(1),
        dismissedAt: now.toISOString(),
        dismissedBy: alice,
      });
      const shared = await insertEvent(c, now, {
        title: "Birthday",
        createdBy: bob,
        startsAt: at(4),
      });
      await addParticipant(c, shared, alice, "Alice");
      await insertEvent(c, now, { title: "Dentist", createdBy: alice, startsAt: at(3) });

      expect(await widget(c, "widget_next", alice)).toEqual({
        value: 3,
        label: "Days to next event",
        detail: "{title}",
        params: { title: "Dentist" },
      });

      // An all-day event uses its derived starts_at anchor; starts_on alone
      // never decides the count.
      const anchor = new Date(now.getTime() + 2 * DAY_MS);
      await insertEvent(c, now, {
        title: "All day",
        allDay: true,
        startsOn: anchor.toISOString().slice(0, 10),
        startsAt: anchor.toISOString(),
        createdBy: dave,
      });
      expect(await widget(c, "widget_next", dave)).toEqual({
        value: 2,
        label: "Days to next event",
        detail: "{title}",
        params: { title: "All day" },
      });

      expect(await widget(c, "widget_next", bob)).toMatchObject({
        value: 1,
        detail: "{title}",
        params: { title: "Bob soon" },
      });
    });
  });

  it("serves the panel and app widgets through the dashboard and omits a failing resolver", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const now = await transactionNow(c);
      const user = await session(c, "user");
      const at = (days: number) => new Date(now.getTime() + days * DAY_MS).toISOString();
      await insertEvent(c, now, { title: "Dentist", createdBy: user.userId, startsAt: at(3) });
      await grantUserModule(moduleDeps(c), admin, user.userId, "dates");

      const panel = (await getDashboardWidgets(moduleDeps(c), user, "panel")).filter(
        (entry) => entry.module_key === "dates",
      );
      expect(panel).toHaveLength(1);
      expect(panel[0]).toMatchObject({
        key: "dates.upcoming",
        data: {
          value: 1,
          label: "Upcoming events",
          detail: "Next: {title}",
          params: { title: "Dentist" },
        },
      });

      const app = (await getDashboardWidgets(moduleDeps(c), user, "app")).filter(
        (entry) => entry.module_key === "dates",
      );
      expect(app).toHaveLength(1);
      expect(app[0]).toMatchObject({
        key: "dates.next",
        data: {
          value: 3,
          label: "Days to next event",
          detail: "{title}",
          params: { title: "Dentist" },
        },
      });

      // A broken resolver is omitted; the dashboard call still succeeds.
      await c.query(
        `create or replace function module_dates.widget_upcoming(user_id uuid) returns jsonb
         language plpgsql as $$ begin raise exception 'broken'; end $$`,
      );
      const afterFailure = (await getDashboardWidgets(moduleDeps(c), user, "panel")).filter(
        (entry) => entry.module_key === "dates",
      );
      expect(afterFailure).toEqual([]);
    });
  });

  it("widget_next has a safe empty payload when the caller has no upcoming event", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const nobody = (await session(c, "user")).userId;
      expect(await widget(c, "widget_next", nobody)).toEqual({
        value: 0,
        label: "Days to next event",
      });
      expect(await widget(c, "widget_upcoming", nobody)).toEqual({
        value: 0,
        label: "Upcoming events",
      });
    });
  });
});
