import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, query, withClient } from "../pg.js";
import {
  activateModule,
  installModule,
  uninstallModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import type { Caller } from "@027apps/core/api/types.js";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../routines");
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

async function session(c: ClientBase, role: "super_admin" | "admin"): Promise<Caller & { kind: "session" }> {
  const { id } = await createTestUser(c, { email: `routines-widgets-${role}-${uniq()}@test.local`, role });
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

async function insertRoutine(
  c: ClientBase,
  options: {
    title?: string;
    times: string[];
    startDate?: string | null;
    endDate?: string | null;
    weekdays?: string;
    tz?: string;
    paused?: boolean;
  },
): Promise<string> {
  const { rows } = await query(
    c,
    `insert into module_routines.routines
       (title, category, start_date, end_date, weekdays, tz, paused_at)
     values ($1, 'medication',
             coalesce($2::date, (now() at time zone $6)::date),
             $3, $4::smallint[], $6, $5)
     returning id`,
    [
      options.title ?? "Medication",
      options.startDate ?? null,
      options.endDate ?? null,
      options.weekdays ?? "{1,2,3,4,5,6,7}",
      options.paused ? new Date().toISOString() : null,
      options.tz ?? "UTC",
    ],
  );
  const id = String(rows[0]!.id);
  for (const [index, time] of options.times.entries()) {
    await query(
      c,
      `insert into module_routines.routine_times (routine_id, time_of_day, sort_order)
       values ($1, $2::time, $3)`,
      [id, time, index],
    );
  }
  return id;
}

async function addParticipant(c: ClientBase, routineId: string, userId: string): Promise<void> {
  await query(
    c,
    `insert into module_routines.routine_participants (routine_id, user_id, is_creator)
     values ($1, $2, true)`,
    [routineId, userId],
  );
}

async function widget(
  c: ClientBase,
  fn: "widget_next" | "widget_pending" | "widget_next_app" | "widget_today_app",
  userId: string,
) {
  const { rows } = await query(c, `select module_routines.${fn}($1) as result`, [userId]);
  return rows[0]?.result as Record<string, unknown>;
}

describe("routines dashboard widgets", () => {
  it("returns safe empty payloads when the user has no routines", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const user = await createTestUser(c, { email: `w-empty-${uniq()}@test.local` });
      expect(await widget(c, "widget_next", user.id)).toEqual({ value: 0, label: "Next routine" });
      expect(await widget(c, "widget_pending", user.id)).toEqual({
        value: 0,
        label: "Pending today",
      });
      expect(await widget(c, "widget_next_app", user.id)).toEqual({
        value: 0,
        label: "Next routine",
      });
      expect(await widget(c, "widget_today_app", user.id)).toEqual({
        value: 0,
        label: "Pending today",
      });
      expect(await widget(c, "widget_next", "00000000-0000-4000-8000-000000000000")).toMatchObject({
        value: 0,
      });
    });
  });

  it("computes next routine and pending today per user, excluding paused and finished routines", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const alice = await createTestUser(c, { email: `w-alice-${uniq()}@test.local` });
      const bob = await createTestUser(c, { email: `w-bob-${uniq()}@test.local` });
      const { rows: timeRows } = await query(
        c,
        "select to_char(now() + interval '1 hour', 'HH24:MI') as time",
      );
      const nextTime = String(timeRows[0]!.time);
      const nextRoutine = await insertRoutine(c, { title: "Vitamin", times: [nextTime] });
      await addParticipant(c, nextRoutine, alice.id);

      const pendingRoutine = await insertRoutine(c, {
        title: "Medication",
        times: ["00:01", "23:59"],
        startDate: (await query(c, "select (now() at time zone 'UTC')::date::text as d")).rows[0]!
          .d as string,
      });
      await addParticipant(c, pendingRoutine, alice.id);
      // Mark the 00:01 take as done: one of the two expected takes is still pending.
      await query(
        c,
        `insert into module_routines.routine_occurrences
           (routine_id, occurrence_date, scheduled_time, scheduled_at, state, resolved_by, resolved_at)
         values ($1, (now() at time zone 'UTC')::date, '00:01', now(), 'done', $2, now())`,
        [pendingRoutine, alice.id],
      );

      const paused = await insertRoutine(c, {
        title: "Paused",
        times: [nextTime],
        paused: true,
      });
      await addParticipant(c, paused, alice.id);
      const finished = await insertRoutine(c, {
        title: "Finished",
        times: [nextTime],
        startDate: "2020-01-01",
        endDate: "2020-01-02",
      });
      await addParticipant(c, finished, alice.id);

      const next = await widget(c, "widget_next", alice.id);
      expect(next).toMatchObject({
        label: "Next routine",
        detail: "{title}",
        params: { title: expect.any(String) },
      });
      expect(Number.isInteger(next.value)).toBe(true);
      expect(Number(next.value)).toBeGreaterThanOrEqual(0);
      // Generated by next hour, today or tomorrow: matches the title label's keys.
      expect(await widget(c, "widget_next_app", alice.id)).toEqual(next);

      const pending = await widget(c, "widget_pending", alice.id);
      expect(pending).toMatchObject({
        label: "Pending today",
        detail: "Next: {title}",
        params: { title: expect.any(String) },
      });
      expect(pending.value).toBeGreaterThanOrEqual(1);
      expect(await widget(c, "widget_today_app", alice.id)).toEqual(pending);

      // Another person with no shared routine sees only the empty payload.
      expect(await widget(c, "widget_next", bob.id)).toEqual({ value: 0, label: "Next routine" });
      expect(await widget(c, "widget_pending", bob.id)).toEqual({
        value: 0,
        label: "Pending today",
      });
    });
  });

  it("counts only pending takes of today's expected schedule", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const user = await createTestUser(c, { email: `w-pending-${uniq()}@test.local` });
      const routineId = await insertRoutine(c, {
        title: "Medication",
        times: ["00:01", "23:59"],
        startDate: (await query(c, "select (now() at time zone 'UTC')::date::text as d")).rows[0]!
          .d as string,
      });
      await addParticipant(c, routineId, user.id);

      // Nothing materialised yet: both expected takes are pending by projection.
      expect(await widget(c, "widget_pending", user.id)).toMatchObject({ value: 2 });

      await query(
        c,
        `update module_routines.routine_occurrences
            set state = 'skipped', resolved_by = $2, resolved_at = now()
          where routine_id = $1 and scheduled_time = '00:01'::time
            and occurrence_date = (now() at time zone 'UTC')::date`,
        [routineId, user.id],
      );
      // Materialise the row first if absent.
      const { rows: existing } = await query(
        c,
        `select id from module_routines.routine_occurrences
          where routine_id = $1 and scheduled_time = '00:01'::time
            and occurrence_date = (now() at time zone 'UTC')::date`,
        [routineId],
      );
      if (!existing[0]) {
        await query(
          c,
          `insert into module_routines.routine_occurrences
             (routine_id, occurrence_date, scheduled_time, scheduled_at, state, resolved_by, resolved_at)
           values ($1, (now() at time zone 'UTC')::date, '00:01', now(), 'skipped', $2, now())`,
          [routineId, user.id],
        );
      }
      expect(await widget(c, "widget_pending", user.id)).toMatchObject({ value: 1 });

      await query(
        c,
        "update module_routines.routines set paused_at = now() where id = $1",
        [routineId],
      );
      expect(await widget(c, "widget_pending", user.id)).toEqual({
        value: 0,
        label: "Pending today",
      });
      expect(await widget(c, "widget_next", user.id)).toEqual({
        value: 0,
        label: "Next routine",
      });
    });
  });
});
