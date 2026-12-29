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
import type { Caller } from "@027apps/core/api/types.js";
import {
  addParticipant,
  correctOccurrence,
  createPostgresRoutinesRepository,
  createRoutine,
  deleteRoutine,
  dismissOccurrence,
  getRoutineDetail,
  leaveRoutine,
  listRoutines,
  pauseRoutine,
  removeParticipant,
  resolveOccurrence,
  resumeRoutine,
  routineHistory,
  setPreferences,
  snoozeOccurrence,
  todayOccurrences,
  updateRoutine,
  type RoutinesDeps,
} from "@027apps/routines/service.js";
import { RoutinesDomainError } from "@027apps/routines/domain/errors.js";

/** Real Postgres adapter + application service for Routines (T04). */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../routines");
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const today = new Date().toISOString().slice(0, 10);
const NOW = `${today}T10:00:00.000Z`;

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
  role: "super_admin" | "admin",
): Promise<Caller & { kind: "session" }> {
  const { id } = await createTestUser(c, { email: `rs-${role}-${uniq()}@test.local`, role });
  return { kind: "session", userId: id, role };
}

function serviceDeps(c: ClientBase, now = NOW): RoutinesDeps {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  const repository = createPostgresRoutinesRepository({
    db,
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => {
      await c.query("savepoint service_op");
      try {
        const result = await fn(db);
        await c.query("release savepoint service_op");
        return result;
      } catch (error) {
        await c.query("rollback to savepoint service_op");
        throw error;
      }
    },
  });
  return { repository, now: () => new Date(now) };
}

async function setup(c: ClientBase) {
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
  await query(c, "update public.settings set value = to_jsonb('UTC'::text) where key = 'localization.timezone'");
  const ana = await createTestUser(c, { email: `rs-ana-${uniq()}@test.local`, displayName: "Ana" });
  const luis = await createTestUser(c, { email: `rs-luis-${uniq()}@test.local`, displayName: "Luis" });
  const marta = await createTestUser(c, { email: `rs-marta-${uniq()}@test.local`, displayName: "Marta" });
  const outsider = await createTestUser(c, { email: `rs-out-${uniq()}@test.local`, displayName: "Out" });
  for (const user of [ana, luis, marta]) {
    await grantUserModule(moduleDeps(c), admin, user.id, "routines");
  }
  return { admin, superAdmin, ana, luis, marta, outsider };
}

async function expectDomain(promise: Promise<unknown>, code: string, details?: object) {
  await expect(promise).rejects.toBeInstanceOf(RoutinesDomainError);
  await promise.catch((error: RoutinesDomainError) => {
    expect(error.code).toBe(code);
    if (details) expect(error.details).toMatchObject(details);
  });
}

describe("routines service over Postgres", () => {
  it("creates, lists, projects today, resolves with audit + outbox and enforces access", async () => {
    await inRollback(async (c) => {
      const { ana, luis, marta, outsider } = await setup(c);
      const deps = serviceDeps(c);
      const routine = await createRoutine(deps, ana.id, {
        title: "Medication",
        times: ["09:00", "21:00"],
        startDate: today,
        category: "medication",
        notes: "after breakfast",
      });
      expect(routine).toMatchObject({
        title: "Medication",
        tz: "UTC",
        times: ["09:00", "21:00"],
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        state: "active",
        notes: "after breakfast",
      });
      expect(routine.participants).toEqual([
        {
          userId: ana.id,
          displayName: "Ana",
          isCreator: true,
          alarmMode: "inherit",
          courtesyPush: true,
        },
      ]);
      expect(routine.today).toEqual({ total: 2, done: 0, skipped: 0, missed: 0, pending: 2 });
      expect(routine.nextOccurrence).toEqual({
        date: today,
        time: "21:00",
        scheduledAt: `${today}T21:00:00.000Z`,
      });

      // Membership: a no-access user is refused uniformly, a module user outside is 404.
      await expectDomain(listRoutines(deps, outsider.id), "insufficient_scope");
      await expectDomain(getRoutineDetail(deps, marta.id, routine.id), "not_found");

      // Before any write, today projects both takes with no row; reads do not write.
      const projected = await todayOccurrences(deps, ana.id);
      expect(projected.occurrences.map((entry) => [entry.time, entry.state, entry.occurrence_id])).toEqual([
        ["09:00", "pending", null],
        ["21:00", "pending", null],
      ]);
      const { rows: beforeRows } = await query(
        c,
        "select count(*)::int as n from module_routines.routine_occurrences where routine_id = $1",
        [routine.id],
      );
      expect(beforeRows[0]!.n).toBe(0);

      // Add Luis as participant and set Marta's courtesy push off below.
      await addParticipant(deps, ana.id, routine.id, luis.id);
      await expectDomain(addParticipant(deps, luis.id, routine.id, marta.id), "forbidden");
      await expectDomain(
        addParticipant(deps, ana.id, routine.id, outsider.id),
        "validation_failed",
        { field: "participants" },
      );
      await addParticipant(deps, ana.id, routine.id, marta.id);
      await setPreferences(deps, marta.id, routine.id, { courtesy_push: false });

      // Resolve lazily creates the row, audits and enqueues courtesy only for Luis.
      const first = await resolveOccurrence(deps, ana.id, routine.id, {
        date: today,
        time: "09:00",
        state: "done",
      });
      expect(first.occurrence).toMatchObject({
        state: "done",
        resolved_by: ana.id,
        resolved_by_name: "Ana",
      });
      const occurrenceId = first.occurrence.occurrence_id!;
      expect(occurrenceId).toBeTruthy();

      // Idempotent same-state retry writes nothing new.
      await resolveOccurrence(deps, ana.id, routine.id, {
        date: today,
        time: "09:00",
        state: "done",
      });
      await expectDomain(
        resolveOccurrence(deps, luis.id, routine.id, {
          date: today,
          time: "09:00",
          state: "skipped",
        }),
        "occurrence_closed",
        { state: "done", resolved_by: ana.id },
      );

      const history = await routineHistory(deps, ana.id, routine.id, {});
      expect(history.history).toHaveLength(1);
      expect(history.history[0]).toMatchObject({
        from_state: null,
        to_state: "done",
        source: "manual",
        actor_id: ana.id,
        actor_name: "Ana",
        occurrence_date: today,
        scheduled_time: "09:00",
      });
      expect(history.nextCursor).toBeNull();

      const { rows: outbox } = await query(
        c,
        `select type, target, subject_id, notify, resource
           from public.event_outbox
          where module_key = 'routines' and resource->>'routine_id' = $1
          order by event_id asc`,
        [routine.id],
      );
      expect(outbox).toHaveLength(1);
      expect(outbox[0]).toMatchObject({
        type: "routines.courtesy",
        target: "user",
        subject_id: luis.id,
        notify: ["push"],
        resource: {
          routine_id: routine.id,
          title: "Medication",
          date: today,
          time: "09:00",
          state: "done",
          actor_name: "Ana",
        },
      });
      expect(JSON.stringify(outbox[0]!.resource)).not.toContain("after breakfast");

      // Today view now shows the materialised take.
      const todayView = await todayOccurrences(deps, ana.id);
      expect(todayView.occurrences[0]).toMatchObject({
        time: "09:00",
        state: "done",
        occurrence_id: occurrenceId,
        resolved_by: ana.id,
        resolved_by_name: "Ana",
      });

      // Correction is audited with its note and emits a courtesy to the rest.
      const corrected = await correctOccurrence(deps, luis.id, routine.id, {
        date: today,
        time: "09:00",
        state: "skipped",
        note: "Wrong button",
      });
      expect(corrected.occurrence).toMatchObject({ state: "skipped", resolved_by: luis.id });
      const secondHistory = await routineHistory(deps, ana.id, routine.id, {});
      expect(secondHistory.history).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            from_state: "done",
            to_state: "skipped",
            source: "correction",
            actor_id: luis.id,
            actor_name: "Luis",
            note: "Wrong button",
          }),
        ]),
      );
      const { rows: outboxAfter } = await query(
        c,
        `select subject_id from public.event_outbox
          where module_key = 'routines' and resource->>'routine_id' = $1
          order by created_at asc`,
        [routine.id],
      );
      expect(outboxAfter.map((row) => row.subject_id).sort()).toEqual([ana.id, luis.id].sort());

      // Personal actions: snooze caps, dismiss stays pending for everyone.
      const snoozed = await snoozeOccurrence(deps, luis.id, routine.id, {
        date: today,
        time: "21:00",
      });
      expect(snoozed).toMatchObject({
        my: { snooze_count: 1, snoozed_until: `${today}T10:10:00.000Z` },
        remaining: 2,
      });
      const dismissed = await dismissOccurrence(deps, luis.id, routine.id, {
        date: today,
        time: "21:00",
      });
      expect(dismissed.occurrence.state).toBe("pending");
      expect(dismissed.my.dismissed_at).not.toBeNull();
    });
  });

  it("reprojects on edit, pauses/resumes and leaves cleanly", async () => {
    await inRollback(async (c) => {
      const { ana, luis } = await setup(c);
      const deps = serviceDeps(c);
      const routine = await createRoutine(deps, ana.id, {
        title: "Medication",
        times: ["09:00", "21:00"],
        startDate: today,
        category: "medication",
      });
      await addParticipant(deps, ana.id, routine.id, luis.id);
      await resolveOccurrence(deps, ana.id, routine.id, {
        date: today,
        time: "09:00",
        state: "done",
      });
      // Materialise 21:00 too so pause/edit can delete it.
      await dismissOccurrence(deps, ana.id, routine.id, { date: today, time: "21:00" });
      const updated = await updateRoutine(deps, luis.id, routine.id, {
        title: "Meds",
        times: ["09:30", "22:00"],
      });
      expect(updated).toMatchObject({
        title: "Meds",
        times: ["09:30", "22:00"],
        lastEditedBy: luis.id,
      });
      const { rows: rows } = await query(
        c,
        `select to_char(scheduled_time, 'HH24:MI') as time, state
           from module_routines.routine_occurrences where routine_id = $1 order by scheduled_time`,
        [routine.id],
      );
      // 09:30 is already past at 10:00 UTC and never created; 21:00 pending is gone,
      // 22:00 is created for the rest of today.
      expect(rows).toEqual([
        { time: "09:00", state: "done" },
        { time: "22:00", state: "pending" },
      ]);

      const paused = await pauseRoutine(deps, luis.id, routine.id);
      expect(paused.state).toBe("paused");
      const { rows: afterPause } = await query(
        c,
        `select to_char(scheduled_time, 'HH24:MI') as time, state
           from module_routines.routine_occurrences where routine_id = $1 order by scheduled_time`,
        [routine.id],
      );
      expect(afterPause).toEqual([{ time: "09:00", state: "done" }]);
      await expectDomain(
        resolveOccurrence(deps, luis.id, routine.id, {
          date: today,
          time: "22:00",
          state: "done",
        }),
        "occurrence_not_found",
      );

      const resumed = await resumeRoutine(deps, luis.id, routine.id);
      expect(resumed.state).toBe("active");
      const { rows: afterResume } = await query(
        c,
        `select to_char(scheduled_time, 'HH24:MI') as time, state
           from module_routines.routine_occurrences where routine_id = $1 order by scheduled_time`,
        [routine.id],
      );
      // Resume creates today's future time 22:00 again; 09:30 stays absent.
      expect(afterResume).toEqual([
        { time: "09:00", state: "done" },
        { time: "22:00", state: "pending" },
      ]);

      await expectDomain(leaveRoutine(deps, ana.id, routine.id), "owner_cannot_leave");
      await expectDomain(removeParticipant(deps, ana.id, routine.id, ana.id), "owner_protected");
      // Luis leaves: he stops seeing the routine, history keeps his name.
      await resolveOccurrence(deps, luis.id, routine.id, {
        date: today,
        time: "22:00",
        state: "done",
      });
      await leaveRoutine(deps, luis.id, routine.id);
      await expectDomain(getRoutineDetail(deps, luis.id, routine.id), "not_found");
      const history = await routineHistory(deps, ana.id, routine.id, {});
      expect(history.history).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ actor_id: luis.id, actor_name: "Luis" }),
        ]),
      );
    });
  });

  it("updates the lazy created occurrence atomically for concurrent marks", async () => {
    await inRollback(async (c) => {
      const { ana, luis } = await setup(c);
      const deps = serviceDeps(c);
      const routine = await createRoutine(deps, ana.id, {
        title: "Medication",
        times: ["09:00"],
        startDate: today,
        category: "medication",
      });
      await addParticipant(deps, ana.id, routine.id, luis.id);
      // Simulate another transaction winning after both loaded a pending row:
      // the conditional update must refuse the loser.
      const occurrence = await deps.repository.createOccurrence({
        routineId: routine.id,
        date: today,
        time: "09:00",
        scheduledAt: `${today}T09:00:00.000Z`,
      });
      await resolveOccurrence(deps, ana.id, routine.id, {
        date: today,
        time: "09:00",
        state: "done",
      });
      await expectDomain(
        resolveOccurrence(deps, luis.id, routine.id, {
          date: today,
          time: "09:00",
          state: "skipped",
        }),
        "occurrence_closed",
        { state: "done" },
      );
      const { rows } = await query(
        c,
        `select count(*)::int as n from module_routines.routine_history where occurrence_id = $1`,
        [occurrence.id],
      );
      expect(rows[0]!.n).toBe(1);
    });
  });

  it("nulls user references when accounts are deleted and leaves orphan routines invisible and unmaterialised", async () => {
    await inRollback(async (c) => {
      const { ana, luis, marta } = await setup(c);
      const deps = serviceDeps(c);
      const routine = await createRoutine(deps, ana.id, {
        title: "Shared",
        times: ["09:00"],
        startDate: today,
        category: "medication",
      });
      await addParticipant(deps, ana.id, routine.id, luis.id);
      await resolveOccurrence(deps, luis.id, routine.id, {
        date: today,
        time: "09:00",
        state: "done",
      });

      // Deleting Luis's account keeps his participant row without a user and
      // nulls whoever acted on the take: the routine and its history stay.
      await query(c, "delete from auth.users where id = $1", [luis.id]);
      const { rows: participants } = await query(
        c,
        `select user_id, is_creator from module_routines.routine_participants
          where routine_id = $1 order by is_creator desc, user_id nulls last`,
        [routine.id],
      );
      expect(participants).toEqual([
        { user_id: ana.id, is_creator: true },
        { user_id: null, is_creator: false },
      ]);
      const { rows: historyActor } = await query(
        c,
        `select actor_id from module_routines.routine_history where routine_id = $1`,
        [routine.id],
      );
      expect(historyActor).toEqual([{ actor_id: null }]);
      const detail = await getRoutineDetail(deps, ana.id, routine.id);
      expect(detail.today).toMatchObject({ done: 1, total: 1 });

      // With no participant that still has an account the routine is orphan:
      // nobody sees it and the tick creates no takes for it.
      const future = await createRoutine(deps, ana.id, {
        title: "Orphan",
        times: ["09:00"],
        startDate: today,
        category: "home",
      });
      await query(c, "delete from auth.users where id = $1", [ana.id]);
      const listed = await listRoutines(deps, marta.id);
      expect(listed.some((item) => item.id === routine.id || item.id === future.id)).toBe(false);
      await query(c, "select set_config('app.module_settings', '{}', true)");
      await c.query("set local search_path to module_routines");
      await c.query("select job_tick()");
      await c.query("set local search_path to public");
      const { rows: occurrences } = await query(
        c,
        `select count(*)::int as n from module_routines.routine_occurrences where routine_id = $1`,
        [future.id],
      );
      expect(occurrences[0]!.n).toBe(0);
    });
  });

  it("deletes the routine and cascades its rows", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const deps = serviceDeps(c);
      const routine = await createRoutine(deps, ana.id, {
        title: "Medication",
        times: ["09:00"],
        startDate: today,
        category: "medication",
      });
      await resolveOccurrence(deps, ana.id, routine.id, {
        date: today,
        time: "09:00",
        state: "done",
      });
      await deleteRoutine(deps, ana.id, routine.id);
      for (const table of [
        "routines",
        "routine_times",
        "routine_participants",
        "routine_occurrences",
        "routine_history",
      ]) {
        const { rows } = await query(
          c,
          `select count(*)::int as n from module_routines.${table} where ${
            table === "routines" ? "id" : "routine_id"
          } = $1`,
          [routine.id],
        );
        expect(rows[0]!.n, table).toBe(0);
      }
    });
  });
});
