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
 * The module's RLS is the second lock: the API writes with `service_role`, so
 * these policies matter when someone reaches the schema as `authenticated`.
 * They must agree with the audience model: the creator and participants with a
 * `user_id` read; free-text participants, outsiders and archived events do not;
 * nothing is writable through the authenticated role.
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
  const { id } = await createTestUser(c, { email: `rls-dates-${role}-${uniq()}@test.local`, role });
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
  return manifest;
}

async function seedEvent(
  c: ClientBase,
  input: {
    creatorId: string;
    title: string;
    startsAt: string;
    allDay?: boolean;
    startsOn?: string | null;
    archived?: boolean;
  },
): Promise<string> {
  const { rows } = await query(
    c,
    `insert into module_dates.dates_events
       (title, kind, recurrence, all_day, starts_on, starts_at, tz, created_by, archived_at)
     values ($1, 'birthday', 'yearly', $2, $3, $4, 'UTC', $5,
             case when $6 then now() end)
     returning id`,
    [
      input.title,
      input.allDay ?? true,
      input.startsOn ?? "2026-12-20",
      input.startsAt,
      input.creatorId,
      input.archived ?? false,
    ],
  );
  return String(rows[0]!.id);
}

async function addParticipant(
  c: ClientBase,
  eventId: string,
  input: { displayName: string; userId: string | null },
): Promise<string> {
  const { rows } = await query(
    c,
    `insert into module_dates.dates_event_participants (event_id, display_name, user_id)
     values ($1, $2, $3) returning id`,
    [eventId, input.displayName, input.userId],
  );
  return String(rows[0]!.id);
}

async function addReminder(c: ClientBase, eventId: string): Promise<string> {
  const { rows } = await query(
    c,
    `insert into module_dates.dates_event_reminders
       (event_id, value, unit, occurrence_at, remind_at)
     values ($1, 1, 'days', '2027-01-01T09:00:00Z', '2026-12-31T09:00:00Z')
     returning id`,
    [eventId],
  );
  return String(rows[0]!.id);
}

async function visibleEvents(c: ClientBase): Promise<string[]> {
  const { rows } = await query(c, "select id from module_dates.dates_events order by id");
  return rows.map((row) => String(row.id));
}

async function visibleFromView(c: ClientBase): Promise<string[]> {
  const { rows } = await query(
    c,
    "select event_id from module_dates.dates_my_events order by event_id",
  );
  return rows.map((row) => String(row.event_id));
}

async function visibleIds(c: ClientBase, table: string, column = "id"): Promise<string[]> {
  const { rows } = await query(
    c,
    `select ${column} from module_dates.${table} order by ${column}`,
  );
  return rows.map((row) => String(row[column]));
}

describe("RLS: dates module", () => {
  it("lets the creator and linked participants read, hides everyone else and denies writes", async () => {
    await inRollback(async (c) => {
      await setup(c);

      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const marta = await session(c, "user");
      const other = await session(c, "user");
      const stranger = await session(c, "user");

      // Ana owns a birthday shared with Luis (linked) and Marta (free text).
      const eventId = await seedEvent(c, {
        creatorId: ana.userId,
        title: "Ana's birthday",
        startsAt: "2026-12-20T09:00:00Z",
      });
      const luisParticipant = await addParticipant(c, eventId, {
        displayName: "Luis",
        userId: luis.userId,
      });
      const martaParticipant = await addParticipant(c, eventId, {
        displayName: "Marta",
        userId: null,
      });
      const reminderId = await addReminder(c, eventId);

      // An archived event never reaches the audience, even its creator.
      const archivedId = await seedEvent(c, {
        creatorId: ana.userId,
        title: "Archived birthday",
        startsAt: "2026-12-21T09:00:00Z",
        archived: true,
      });
      await addParticipant(c, archivedId, { displayName: "Luis", userId: luis.userId });

      // Someone else's event: its own creator sees only that one.
      const otherEventId = await seedEvent(c, {
        creatorId: other.userId,
        title: "Other birthday",
        startsAt: "2026-12-22T09:00:00Z",
      });

      // Creator: sees her live event, its participants and its reminder.
      await impersonate(c, ana.userId);
      expect(await visibleEvents(c)).toEqual([eventId]);
      expect(await visibleFromView(c)).toEqual([eventId]);
      expect(await visibleIds(c, "dates_event_participants")).toEqual(
        [luisParticipant, martaParticipant].sort(),
      );
      expect(await visibleIds(c, "dates_event_reminders")).toEqual([reminderId]);

      // No direct write policy: authenticated can read but never change data.
      expect((await c.query("update module_dates.dates_events set title = 'x' where id = $1", [eventId])).rowCount).toBe(0);
      expect((await c.query("delete from module_dates.dates_events where id = $1", [eventId])).rowCount).toBe(0);
      await c.query("savepoint write_denied");
      await expect(
        query(
          c,
          `insert into module_dates.dates_events (title, kind, starts_at, tz)
           values ('Spoof', 'reminder', now(), 'UTC')`,
        ),
      ).rejects.toThrow(/row-level security/i);
      await c.query("rollback to savepoint write_denied");
      await c.query("savepoint participant_write");
      await expect(
        query(
          c,
          `insert into module_dates.dates_event_participants (event_id, display_name)
           values ($1, 'Spoof')`,
          [eventId],
        ),
      ).rejects.toThrow(/row-level security/i);
      await c.query("rollback to savepoint participant_write");
      await c.query("savepoint reminder_write");
      await expect(
        query(
          c,
          `insert into module_dates.dates_event_reminders
             (event_id, value, unit, occurrence_at, remind_at)
           values ($1, 2, 'days', now() + interval '2 days', now() + interval '1 day')`,
          [eventId],
        ),
      ).rejects.toThrow(/row-level security/i);
      await c.query("rollback to savepoint reminder_write");

      // Linked participant: sees the shared event and can neither change it.
      await c.query("reset role");
      await impersonate(c, luis.userId);
      expect(await visibleEvents(c)).toEqual([eventId]);
      expect(await visibleFromView(c)).toEqual([eventId]);
      expect(await visibleIds(c, "dates_event_reminders")).toEqual([reminderId]);
      expect((await c.query("update module_dates.dates_events set title = 'x' where id = $1", [eventId])).rowCount).toBe(0);
      expect((await c.query("delete from module_dates.dates_events where id = $1", [eventId])).rowCount).toBe(0);

      // Free-text participant (no user_id) does not grant access.
      await c.query("reset role");
      await impersonate(c, marta.userId);
      expect(await visibleEvents(c)).toEqual([]);
      expect(await visibleFromView(c)).toEqual([]);
      expect(await visibleIds(c, "dates_event_reminders")).toEqual([]);

      // Another creator sees only their own event, never Ana's.
      await c.query("reset role");
      await impersonate(c, other.userId);
      expect(await visibleEvents(c)).toEqual([otherEventId]);
      expect(await visibleFromView(c)).toEqual([otherEventId]);

      // Unrelated user sees nothing.
      await c.query("reset role");
      await impersonate(c, stranger.userId);
      expect(await visibleEvents(c)).toEqual([]);
      expect(await visibleFromView(c)).toEqual([]);

      // Leaving deletes the participant row: Luis stops seeing the event and
      // its reminders; the creator keeps seeing it.
      await c.query("reset role");
      await query(
        c,
        "delete from module_dates.dates_event_participants where event_id = $1 and user_id = $2",
        [eventId, luis.userId],
      );
      await impersonate(c, luis.userId);
      expect(await visibleEvents(c)).toEqual([]);
      expect(await visibleFromView(c)).toEqual([]);
      expect(await visibleIds(c, "dates_event_reminders")).toEqual([]);
      await c.query("reset role");
      await impersonate(c, ana.userId);
      expect(await visibleEvents(c)).toEqual([eventId]);
    });
  });

  it("hides dismissed projections and never exposes the link trace to authenticated", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");
      const luis = await session(c, "user");

      const live = await seedEvent(c, {
        creatorId: ana.userId,
        title: "Live source",
        startsAt: "2026-12-20T09:00:00Z",
      });
      const { rows: sourceRows } = await query(
        c,
        `insert into module_dates.dates_events
           (title, kind, recurrence, all_day, starts_on, starts_at, tz, created_by,
            source_module_key, source_record_id, source_field, dismissed_at, dismissed_by)
         values ('Dismissed source', 'source', 'none', true, '2026-12-20',
                 '2026-12-20T09:00:00Z', 'UTC', $1,
                 'documents', 'doc-1', 'expires_on', now(), $2)
         returning id`,
        [ana.userId, ana.userId],
      );
      const dismissed = String(sourceRows[0]!.id);
      await addParticipant(c, dismissed, { displayName: "Luis", userId: luis.userId });
      await addReminder(c, dismissed);
      await query(
        c,
        `insert into module_dates.dates_event_link_ops
           (source_module_key, source_record_id, source_field, op, actor_id, outcome)
         values ('documents', 'doc-1', 'expires_on', 'create', $1, 'ok')`,
        [ana.userId],
      );

      // Ana created the live event and sees only it; Luis was shared only the
      // dismissed projection, so he sees neither.
      for (const [userId, expected] of [
        [ana.userId, [live]],
        [luis.userId, []],
      ] as const) {
        await c.query("reset role");
        await impersonate(c, userId);
        expect(await visibleFromView(c)).toEqual(expected);
        expect(await visibleEvents(c)).toEqual(expected);
        expect(await visibleIds(c, "dates_event_reminders")).toEqual([]);
        const { rows: trace } = await query(
          c,
          "select id from module_dates.dates_event_link_ops",
        );
        expect(trace).toEqual([]);
      }

      // Authenticated cannot write the trace either (RLS, no policy).
      await c.query("savepoint trace_write");
      await expect(
        query(
          c,
          `insert into module_dates.dates_event_link_ops
             (source_module_key, source_record_id, source_field, op, outcome)
           values ('documents', 'doc-2', 'expires_on', 'create', 'ok')`,
        ),
      ).rejects.toThrow(/row-level security/i);
      await c.query("rollback to savepoint trace_write");
      await c.query("reset role");
    });
  });
});
