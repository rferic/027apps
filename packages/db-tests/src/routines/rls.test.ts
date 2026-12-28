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
 * Routines is service-only (spec §5.5): every module table has RLS enabled with
 * no policy. `authenticated` reads zero rows from all six tables and cannot
 * write any of them, even when it is the creator or a participant. The module
 * service with `service_role` is the only reader and writer.
 */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../routines");
const TABLES = [
  "routine_history",
  "routine_occurrences",
  "routine_participants",
  "routine_person_states",
  "routine_times",
  "routines",
];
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
  const { id } = await createTestUser(c, { email: `rls-routines-${role}-${uniq()}@test.local`, role });
  return { kind: "session", userId: id, role };
}

async function setup(c: ClientBase): Promise<void> {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
  const admin = await session(c, "admin");
  const superAdmin = await session(c, "super_admin");
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'routines'",
  );
  if (installed[0]) {
    await uninstallModule(moduleDeps(c), superAdmin, "routines", manifest, true);
  }
  await installModule(moduleDeps(c), admin, manifest);
  await activateModule(moduleDeps(c), admin, "routines");
}

async function seed(c: ClientBase, creatorId: string, participantId: string) {
  const { rows: routineRows } = await query(
    c,
    `insert into module_routines.routines
       (title, category, start_date, tz, created_by, last_edited_by)
     values ('Medication', 'medication', '2026-04-12', 'Europe/Madrid', $1, $1)
     returning id`,
    [creatorId],
  );
  const routineId = String(routineRows[0]!.id);
  const { rows: timeRows } = await query(
    c,
    `insert into module_routines.routine_times (routine_id, time_of_day, sort_order)
     values ($1, '09:00', 1) returning id`,
    [routineId],
  );
  const timeId = String(timeRows[0]!.id);
  await query(
    c,
    `insert into module_routines.routine_participants (routine_id, user_id, is_creator)
     values ($1, $2, true), ($1, $3, false)`,
    [routineId, creatorId, participantId],
  );
  const { rows: occurrenceRows } = await query(
    c,
    `insert into module_routines.routine_occurrences
       (routine_id, occurrence_date, scheduled_time, scheduled_at)
     values ($1, '2026-04-12', '09:00', '2026-04-12T07:00:00Z')
     returning id`,
    [routineId],
  );
  const occurrenceId = String(occurrenceRows[0]!.id);
  const { rows: stateRows } = await query(
    c,
    `insert into module_routines.routine_person_states (occurrence_id, user_id)
     values ($1, $2) returning id`,
    [occurrenceId, participantId],
  );
  const stateId = String(stateRows[0]!.id);
  const { rows: historyRows } = await query(
    c,
    `insert into module_routines.routine_history
       (routine_id, occurrence_id, occurrence_date, scheduled_time, from_state, to_state, actor_id, source)
     values ($1, $2, '2026-04-12', '09:00', null, 'done', $3, 'manual')
     returning id`,
    [routineId, occurrenceId, creatorId],
  );
  const historyId = String(historyRows[0]!.id);
  return { routineId, timeId, occurrenceId, stateId, historyId };
}

async function counts(c: ClientBase): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  for (const table of TABLES) {
    const { rows } = await query(
      c,
      `select count(*)::int as count from module_routines.${table}`,
    );
    result[table] = Number(rows[0]?.count ?? -1);
  }
  return result;
}

describe("RLS: routines module is service-only", () => {
  it("authenticated reads zero rows and cannot write any module table", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const stranger = await session(c, "user");
      const seeded = await seed(c, ana.userId, luis.userId);

      // The service role sees the seeded rows.
      expect(Object.values(await counts(c)).every((value) => value >= 1)).toBe(true);

      for (const [label, userId] of [
        ["creator", ana.userId],
        ["participant", luis.userId],
        ["stranger", stranger.userId],
      ] as const) {
        await c.query("reset role");
        await impersonate(c, userId);
        expect(await counts(c), label).toEqual(
          Object.fromEntries(TABLES.map((table) => [table, 0])),
        );
        // No write policy: updates and deletes affect zero rows.
        expect(
          (
            await c.query(
              "update module_routines.routines set title = 'Spoof' where id = $1",
              [seeded.routineId],
            )
          ).rowCount,
          `${label} update routines`,
        ).toBe(0);
        expect(
          (
            await c.query(
              "delete from module_routines.routine_participants where routine_id = $1",
              [seeded.routineId],
            )
          ).rowCount,
          `${label} delete participants`,
        ).toBe(0);
        expect(
          (
            await c.query("delete from module_routines.routine_history where id = $1", [
              seeded.historyId,
            ])
          ).rowCount,
          `${label} delete history`,
        ).toBe(0);
        expect(
          (
            await c.query("update module_routines.routine_occurrences set state = 'done' where id = $1", [
              seeded.occurrenceId,
            ])
          ).rowCount,
          `${label} update occurrences`,
        ).toBe(0);
        expect(
          (
            await c.query("delete from module_routines.routine_times where id = $1", [
              seeded.timeId,
            ])
          ).rowCount,
          `${label} delete times`,
        ).toBe(0);
        expect(
          (
            await c.query(
              "update module_routines.routine_person_states set snooze_count = 1 where id = $1",
              [seeded.stateId],
            )
          ).rowCount,
          `${label} update person states`,
        ).toBe(0);

        // Every insert is rejected by RLS.
        await c.query("savepoint rls_checks");
        await expect(
          query(
            c,
            `insert into module_routines.routines (title, category, start_date, tz)
             values ('Spoof', 'medication', '2026-04-12', 'UTC')`,
          ),
        ).rejects.toThrow(/row-level security/i);
        await c.query("rollback to savepoint rls_checks");

        await c.query("savepoint rls_time");
        await expect(
          query(
            c,
            "insert into module_routines.routine_times (routine_id, time_of_day) values ($1, '21:00')",
            [seeded.routineId],
          ),
        ).rejects.toThrow(/row-level security/i);
        await c.query("rollback to savepoint rls_time");

        await c.query("savepoint rls_participant");
        await expect(
          query(
            c,
            "insert into module_routines.routine_participants (routine_id, user_id) values ($1, $2)",
            [seeded.routineId, stranger.userId],
          ),
        ).rejects.toThrow(/row-level security/i);
        await c.query("rollback to savepoint rls_participant");

        await c.query("savepoint rls_occurrence");
        await expect(
          query(
            c,
            `insert into module_routines.routine_occurrences
               (routine_id, occurrence_date, scheduled_time, scheduled_at)
             values ($1, '2026-04-12', '21:00', '2026-04-12T19:00:00Z')`,
            [seeded.routineId],
          ),
        ).rejects.toThrow(/row-level security/i);
        await c.query("rollback to savepoint rls_occurrence");

        await c.query("savepoint rls_state");
        await expect(
          query(
            c,
            "insert into module_routines.routine_person_states (occurrence_id, user_id) values ($1, $2)",
            [seeded.occurrenceId, stranger.userId],
          ),
        ).rejects.toThrow(/row-level security/i);
        await c.query("rollback to savepoint rls_state");

        await c.query("savepoint rls_history");
        await expect(
          query(
            c,
            `insert into module_routines.routine_history
               (routine_id, occurrence_date, scheduled_time, to_state, source)
             values ($1, '2026-04-12', '09:00', 'done', 'manual')`,
            [seeded.routineId],
          ),
        ).rejects.toThrow(/row-level security/i);
        await c.query("rollback to savepoint rls_history");
      }

      // The service role still sees every row after all denied attempts.
      await c.query("reset role");
      expect(await counts(c)).toEqual({
        routine_history: 1,
        routine_occurrences: 1,
        routine_participants: 2,
        routine_person_states: 1,
        routine_times: 1,
        routines: 1,
      });
    });
  });
});
