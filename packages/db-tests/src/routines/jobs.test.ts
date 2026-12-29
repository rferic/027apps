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

/** Routines job_tick: materialization, expiry, take notices, cap and idempotency. */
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

async function session(
  c: ClientBase,
  role: "super_admin" | "admin" | "user",
): Promise<Caller & { kind: "session" }> {
  const { id } = await createTestUser(c, { email: `routines-jobs-${role}-${uniq()}@test.local`, role });
  return { kind: "session", userId: id, role };
}

async function setup(c: ClientBase) {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
  const admin = await session(c, "admin");
  const superAdmin = await session(c, "super_admin");
  const { rows: installed } = await query(
    c,
    "select state from public.module_registry where key = 'routines'",
  );
  if (installed[0]) {
    await uninstallModule(moduleDeps(c), superAdmin, "routines", manifest, true);
  }
  await installModule(moduleDeps(c), admin, manifest);
  await activateModule(moduleDeps(c), admin, "routines");
  return { manifest, admin, superAdmin };
}

async function runTick(c: ClientBase, settings: Record<string, unknown> = {}) {
  await query(c, "select set_config('app.module_settings', $1, true)", [JSON.stringify(settings)]);
  await c.query("set local search_path to module_routines");
  const { rows } = await query(c, "select job_tick() as result");
  await c.query("set local search_path to public");
  return (rows[0]?.result ?? { notices: [] }) as {
    notices: {
      type: string;
      target: string;
      subject_id: string;
      notify: string[];
      resource: Record<string, unknown>;
    }[];
  };
}

async function insertRoutine(
  c: ClientBase,
  options: {
    title?: string;
    times: string[];
    defaultAlarmMode?: string;
    startDate?: string;
    endDate?: string | null;
    paused?: boolean;
    createdBy?: string | null;
  },
): Promise<string> {
  const { rows } = await query(
    c,
    `insert into module_routines.routines
       (title, category, start_date, end_date, weekdays, tz, default_alarm_mode, paused_at, created_by, last_edited_by, last_edited_at)
     values ($1, 'medication', coalesce($2::date, (now() at time zone 'UTC')::date), $3,
             '{1,2,3,4,5,6,7}', 'UTC', $4, $5, $6, $6, now())
     returning id`,
    [
      options.title ?? "Medication",
      options.startDate ?? null,
      options.endDate ?? null,
      options.defaultAlarmMode ?? "full_screen",
      options.paused ? new Date().toISOString() : null,
      options.createdBy ?? null,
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

async function addParticipant(
  c: ClientBase,
  routineId: string,
  userId: string,
  options: { isCreator?: boolean; alarmMode?: string; courtesyPush?: boolean } = {},
): Promise<void> {
  await query(
    c,
    `insert into module_routines.routine_participants
       (routine_id, user_id, is_creator, alarm_mode, courtesy_push)
     values ($1, $2, $3, $4, $5)`,
    [
      routineId,
      userId,
      options.isCreator ?? false,
      options.alarmMode ?? "inherit",
      options.courtesyPush ?? true,
    ],
  );
}

describe("routines job_tick", () => {
  it("materializes today, emits take notices without notes and is idempotent in the same minute", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await createTestUser(c, { email: `jt-ana-${uniq()}@test.local`, displayName: "Ana" });
      const luis = await createTestUser(c, { email: `jt-luis-${uniq()}@test.local`, displayName: "Luis" });
      const marta = await createTestUser(c, { email: `jt-marta-${uniq()}@test.local`, displayName: "Marta" });
      const { rows: nowRows } = await query(
        c,
        "select to_char(now() at time zone 'UTC', 'HH24:MI') as time",
      );
      const currentTime = String(nowRows[0]!.time);
      const routineId = await insertRoutine(c, {
        title: "Medication",
        times: [currentTime],
        createdBy: ana.id,
      });
      await addParticipant(c, routineId, ana.id, { isCreator: true });
      await addParticipant(c, routineId, luis.id, { alarmMode: "none" });
      await addParticipant(c, routineId, marta.id, { alarmMode: "notification" });

      const first = await runTick(c);
      expect(first.notices).toHaveLength(2);
      const recipients = first.notices.map((notice) => notice.subject_id).sort();
      expect(recipients).toEqual([ana.id, marta.id].sort());
      for (const notice of first.notices) {
        expect(notice).toMatchObject({
          type: "routines.take",
          target: "user",
          notify: ["push"],
          resource: {
            routine_id: routineId,
            title: "Medication",
            time: currentTime,
            category: "medication",
          },
        });
        expect(notice.resource).not.toHaveProperty("notes");
        expect(notice.resource).not.toHaveProperty("note");
      }
      // The take was materialized once and marked notified.
      const { rows: occurrences } = await query(
        c,
        "select state, take_notified_at, to_char(scheduled_time, 'HH24:MI') as time from module_routines.routine_occurrences where routine_id = $1",
        [routineId],
      );
      expect(occurrences).toHaveLength(1);
      expect(occurrences[0]).toMatchObject({ state: "pending", time: currentTime });
      expect(occurrences[0]!.take_notified_at).not.toBeNull();

      const second = await runTick(c);
      expect(second.notices).toEqual([]);
      const { rows: after } = await query(
        c,
        "select count(*)::int as n from module_routines.routine_occurrences where routine_id = $1",
        [routineId],
      );
      expect(after[0]!.n).toBe(1);
    });
  });

  it("does not send retroactive take notices to someone added after the take was notified", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await createTestUser(c, { email: `jt-add-a-${uniq()}@test.local`, displayName: "Ana" });
      const luis = await createTestUser(c, { email: `jt-add-l-${uniq()}@test.local`, displayName: "Luis" });
      const { rows: nowRows } = await query(
        c,
        "select to_char(now() at time zone 'UTC', 'HH24:MI') as time",
      );
      const currentTime = String(nowRows[0]!.time);
      const routineId = await insertRoutine(c, {
        title: "Medication",
        times: [currentTime],
        createdBy: ana.id,
      });
      await addParticipant(c, routineId, ana.id, { isCreator: true });

      // The tick notifies Ana and stamps the take as notified.
      const first = await runTick(c);
      expect(first.notices.map((notice) => notice.subject_id)).toEqual([ana.id]);

      // Luis joins mid-day: the already-notified take does not ring again.
      await addParticipant(c, routineId, luis.id, { alarmMode: "notification" });
      const second = await runTick(c);
      expect(second.notices).toEqual([]);

      // A take notified after he joined does reach both people.
      const otherTime = currentTime === "23:59" ? "23:58" : "23:59";
      await query(
        c,
        `insert into module_routines.routine_occurrences
           (routine_id, occurrence_date, scheduled_time, scheduled_at, state)
         values ($1, (now() at time zone 'UTC')::date, $2::time, now() - interval '1 minute', 'pending')`,
        [routineId, otherTime],
      );
      const third = await runTick(c);
      expect(third.notices.map((notice) => notice.subject_id).sort()).toEqual([ana.id, luis.id].sort());
    });
  });

  it("expires pending takes past missed_after_minutes and writes an auto_missed history row once", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await createTestUser(c, { email: `jt-exp-${uniq()}@test.local` });
      // Start tomorrow so materialization creates nothing today; the occurrence is expiring.
      const routineId = await insertRoutine(c, {
        times: ["09:00"],
        startDate: "2999-01-01",
        createdBy: ana.id,
      });
      await addParticipant(c, routineId, ana.id, { isCreator: true });
      const { rows: inserted } = await query(
        c,
        `insert into module_routines.routine_occurrences
           (routine_id, occurrence_date, scheduled_time, scheduled_at, state)
         values ($1, (now() at time zone 'UTC')::date, '09:00', now() - interval '2 hours', 'pending')
         returning id`,
        [routineId],
      );
      const occurrenceId = String(inserted[0]!.id);

      const setting = await runTick(c, { "routines.missed_after_minutes": 60 });
      expect(setting.notices).toEqual([]);
      const { rows: expired } = await query(
        c,
        `select state, resolved_by, resolved_at = scheduled_at + interval '60 minutes' as on_deadline,
                to_char((scheduled_at + interval '60 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as expected
           from module_routines.routine_occurrences where id = $1`,
        [occurrenceId],
      );
      expect(expired[0]).toMatchObject({ state: "missed", resolved_by: null, on_deadline: true });
      const { rows: history } = await query(
        c,
        `select from_state, to_state, actor_id, source from module_routines.routine_history where occurrence_id = $1`,
        [occurrenceId],
      );
      expect(history).toEqual([
        { from_state: null, to_state: "missed", actor_id: null, source: "auto_missed" },
      ]);

      // Running again does not expire or audit a second time.
      await runTick(c, { "routines.missed_after_minutes": 60 });
      const { rows: again } = await query(
        c,
        "select count(*)::int as n from module_routines.routine_history where occurrence_id = $1",
        [occurrenceId],
      );
      expect(again[0]!.n).toBe(1);
    });
  });

  it("caps the notice batch at 400 counting recipients and leaves the rest for the next tick", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await createTestUser(c, { email: `jt-cap-a-${uniq()}@test.local` });
      const luis = await createTestUser(c, { email: `jt-cap-l-${uniq()}@test.local` });
      const marta = await createTestUser(c, { email: `jt-cap-m-${uniq()}@test.local` });
      // Future routine date so step 1 creates nothing; occurrences are inserted due now.
      const routineId = await insertRoutine(c, {
        times: ["09:00"],
        startDate: "2999-01-01",
        createdBy: ana.id,
      });
      for (const [index, userId] of [ana.id, luis.id, marta.id].entries()) {
        await addParticipant(c, routineId, userId, { isCreator: index === 0 });
      }
      // 140 occurrences with distinct identities and scheduled_at inside the tick window.
      for (let i = 0; i < 140; i += 1) {
        const hour = String(Math.floor(i / 60) + 1).padStart(2, "0");
        const minute = String(i % 60).padStart(2, "0");
        await query(
          c,
          `insert into module_routines.routine_occurrences
             (routine_id, occurrence_date, scheduled_time, scheduled_at, state)
           values ($1, (now() at time zone 'UTC')::date, $2::time, now() - interval '1 minute', 'pending')`,
          [routineId, `${hour}:${minute}`],
        );
      }
      const tick = await runTick(c);
      expect(tick.notices).toHaveLength(399);
      const notified = new Set(tick.notices.map((notice) => String(notice.resource.scheduled_at)));
      expect(notified.size).toBeLessThan(140);
      const { rows: remaining } = await query(
        c,
        `select count(*)::int as n from module_routines.routine_occurrences
          where routine_id = $1 and take_notified_at is null
            and scheduled_at <= now() and scheduled_at >= now() - interval '5 minutes'`,
        [routineId],
      );
      expect(remaining[0]!.n).toBeGreaterThan(0);
    });
  });
});
