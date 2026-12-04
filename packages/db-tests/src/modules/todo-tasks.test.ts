import { describe, expect, it } from "vitest";
import { query } from "../pg.js";
import { inRollback, installTodo, session, todoDeps } from "./todo-fixture.js";
import { addMember, createGroup } from "@027apps/todo/domain/groups.js";
import {
  advancePeriod,
  claimTask,
  completeTask,
  createTask,
  deleteTask,
  getTask,
  listOccurrences,
  listTasks,
  releaseTask,
  updateTask,
} from "@027apps/todo/domain/tasks.js";
import { reopenTask } from "@027apps/todo/domain/requests.js";
import { closeSeason, getSeason, powerBoard } from "@027apps/todo/domain/power.js";

const TZ = "Europe/Madrid";
const clock = () => new Date("2026-11-27T10:00:00Z");

async function codeOf(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
    return "none";
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  }
}

describe("todo tasks", () => {
  it("belongs to the group while free and to its holder once taken", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };

      const group = await createGroup(deps, me, { name: "🏠 Casa", timezone: TZ });
      await addMember(deps, me, group.id, luis.userId!);

      const task = await createTask(deps, me, group.id, { title: "🧴 Comprar detergente" });
      expect(task.title).toBe("🧴 Comprar detergente");
      expect(task.assigneeId).toBeNull();

      // Free: Luis edits it and takes it.
      const edited = await updateTask(deps, asLuis, task.id, { notes: "El del lavavajillas" });
      expect(edited.notes).toBe("El del lavavajillas");
      const taken = await claimTask(deps, asLuis, task.id);
      expect(taken.assigneeId).toBe(luis.userId);

      // Once held, Ana cannot edit, complete or delete it.
      expect(await codeOf(() => updateTask(deps, me, task.id, { title: "Otra" }))).toBe("forbidden");
      expect(await codeOf(() => completeTask(deps, me, task.id))).toBe("forbidden");
      expect(await codeOf(() => deleteTask(deps, me, task.id))).toBe("forbidden");

      // Only the holder completes it, and only the holder may delete it once done.
      const done = await completeTask(deps, asLuis, task.id);
      expect(done.state).toBe("done");
      expect(await codeOf(() => deleteTask(deps, me, task.id))).toBe("forbidden");

      const { rows: occurrences } = await query(
        c,
        `select outcome, completed_by from module_todo.todo_task_occurrences where task_id = $1`,
        [task.id],
      );
      expect(occurrences).toEqual([{ outcome: "done", completed_by: luis.userId }]);

      await deleteTask(deps, asLuis, task.id);
      const { rows: gone } = await query(c, "select id from module_todo.todo_tasks where id = $1", [task.id]);
      expect(gone).toEqual([]);
    });
  });

  it("lets two members race for a free task and only one win", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await addMember(deps, me, group.id, luis.userId!);
      const task = await createTask(deps, me, group.id, { title: "Sacar la basura" });

      await claimTask(deps, me, task.id);
      expect(await codeOf(() => claimTask(deps, asLuis, task.id))).toBe("already_assigned");

      // The holder hands it back and it is free again for the group.
      const released = await releaseTask(deps, me, task.id);
      expect(released.assigneeId).toBeNull();
      expect((await claimTask(deps, asLuis, task.id)).assigneeId).toBe(luis.userId);
    });
  });

  it("filters by state, holder and overdue date", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });

      await createTask(deps, me, group.id, { title: "Sin fecha" });
      await createTask(deps, me, group.id, { title: "Vencida", dueOn: "2026-11-20" });
      const mine = await createTask(deps, me, group.id, {
        title: "Mía",
        assigneeId: ana.userId,
        dueOn: "2026-12-01",
      });

      const overdue = await listTasks(deps, me, group.id, { overdue: true });
      expect(overdue.tasks.map((task) => task.title)).toEqual(["Vencida"]);

      const own = await listTasks(deps, me, group.id, { mine: true });
      expect(own.tasks.map((task) => task.id)).toEqual([mine.id]);

      const page = await listTasks(deps, me, group.id, { limit: 2 });
      expect(page.tasks).toHaveLength(2);
      expect(page.nextCursor).not.toBeNull();
      const second = await listTasks(deps, me, group.id, { limit: 2, cursor: page.nextCursor! });
      expect(second.tasks).toHaveLength(1);
    });
  });

  it("closes a periodic task: records the miss, resets it and frees it", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      // Created inside the week of 2026-11-23; advanced from after it.
      const deps = todoDeps(c, () => new Date("2026-11-27T10:00:00Z"));
      const later = todoDeps(c, () => new Date("2026-12-02T10:00:00Z"));
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });

      const task = await createTask(deps, me, group.id, {
        title: "🗑️ Sacar la basura",
        recurrence: "weekly",
        assigneeId: ana.userId,
        keepAssignee: false,
      });
      expect(task.periodStart).toBe("2026-11-23");
      expect(task.periodEnd).toBe("2026-11-29");

      const { advanced } = await advancePeriod(later, task.id);
      expect(advanced).toBe(true);

      const after = await getTask(deps, me, task.id);
      expect(after.state).toBe("pending");
      expect(after.assigneeId).toBeNull();
      expect(after.periodStart).toBe("2026-11-30");

      const { rows: occurrences } = await query(
        c,
        `select period_start, outcome from module_todo.todo_task_occurrences where task_id = $1`,
        [task.id],
      );
      expect(occurrences).toEqual([{ period_start: expect.any(Date), outcome: "missed" }]);

      // Running it again for the same task is a no-op: the period is fresh.
      expect((await advancePeriod(later, task.id)).advanced).toBe(false);
    });
  });

  it("edits a periodic task when the client sends four empty dates", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, () => new Date("2026-11-27T10:00:00Z"));
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      const task = await createTask(deps, me, group.id, {
        title: "Regar las plantas",
        recurrence: "weekly",
        assigneeId: ana.userId,
      });

      // The app always sends the four date keys to clear a date; on a periodic
      // task all four nulls mean "nothing to change", not "give it dates".
      const updated = await updateTask(deps, me, task.id, {
        title: "Regar las plantas del salón",
        plannedOn: null,
        plannedTime: null,
        dueOn: null,
        dueTime: null,
      });
      expect(updated.title).toBe("Regar las plantas del salón");
      expect(updated.recurrence).toBe("weekly");

      // A real date is still refused.
      await expect(
        updateTask(deps, me, task.id, { plannedOn: "2026-12-03" }),
      ).rejects.toMatchObject({ code: "validation_failed" });
    });
  });

  it("closes a daily task at its end date, records the last miss and leaves it done", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const day1 = todoDeps(c, () => new Date("2026-11-27T10:00:00Z"));
      const day2 = todoDeps(c, () => new Date("2026-11-28T10:00:00Z"));
      const day3 = todoDeps(c, () => new Date("2026-11-29T10:00:00Z"));
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(day1, me, { name: "Casa", timezone: TZ });

      const task = await createTask(day1, me, group.id, {
        title: "Regar las plantas",
        recurrence: "daily",
        repeatUntil: "2026-11-28",
        assigneeId: ana.userId,
      });
      // A daily task's period is the calendar day in the group's zone.
      expect(task.periodStart).toBe("2026-11-27");
      expect(task.periodEnd).toBe("2026-11-27");

      // The 28th starts on the end date, so the recurrence still opens it.
      const second = await advancePeriod(day2, task.id);
      expect(second.advanced).toBe(true);
      expect(second.task?.state).toBe("pending");
      expect(second.task?.periodStart).toBe("2026-11-28");

      // The 29th would start after it: the recurrence is over.
      const last = await advancePeriod(day3, task.id);
      expect(last.advanced).toBe(true);
      expect(last.task).toMatchObject({
        state: "done",
        recurrence: "none",
        periodStart: null,
        periodEnd: null,
        repeatUntil: null,
      });
      expect(last.task?.completedAt).not.toBeNull();

      const { rows: finished } = await query(
        c,
        `select completed_by, awarded_season from module_todo.todo_tasks where id = $1`,
        [task.id],
      );
      expect(finished[0]).toMatchObject({ completed_by: null, awarded_season: null });

      // Both closed periods stay in the history as misses.
      const { rows: occurrences } = await query(
        c,
        `select to_char(period_start, 'YYYY-MM-DD') as period_start, outcome
           from module_todo.todo_task_occurrences where task_id = $1
          order by period_start`,
        [task.id],
      );
      expect(occurrences).toEqual([
        { period_start: "2026-11-27", outcome: "missed" },
        { period_start: "2026-11-28", outcome: "missed" },
      ]);

      // Nothing is left to advance: it no longer repeats.
      expect((await advancePeriod(day3, task.id)).advanced).toBe(false);
    });
  });

  it("keeps the real completion when the last period was completed", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const day1 = todoDeps(c, () => new Date("2026-11-27T10:00:00Z"));
      const day2 = todoDeps(c, () => new Date("2026-11-28T10:00:00Z"));
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(day1, me, { name: "Casa", timezone: TZ });

      const task = await createTask(day1, me, group.id, {
        title: "Sacar la basura",
        recurrence: "daily",
        repeatUntil: "2026-11-27",
        assigneeId: ana.userId,
      });
      const done = await completeTask(day1, me, task.id);
      expect(done.state).toBe("done");

      const last = await advancePeriod(day2, task.id);
      expect(last.task).toMatchObject({
        state: "done",
        recurrence: "none",
        periodStart: null,
        repeatUntil: null,
      });
      // The completion of the last period is not rewritten by the ending.
      expect(last.task?.completedAt).toBe(done.completedAt);

      const { rows: kept } = await query(
        c,
        `select completed_by from module_todo.todo_tasks where id = $1`,
        [task.id],
      );
      expect(kept[0]?.completed_by).toBe(ana.userId);

      // A completion is not a missed occurrence.
      const { rows: occurrences } = await query(
        c,
        `select outcome from module_todo.todo_task_occurrences where task_id = $1`,
        [task.id],
      );
      expect(occurrences).toEqual([{ outcome: "done" }]);
    });
  });

  it("refuses an end date on a one-off task or before the open period", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, () => new Date("2026-11-27T10:00:00Z"));
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });

      // Only a periodic task has an end date.
      expect(
        await codeOf(() => createTask(deps, me, group.id, { title: "x", repeatUntil: "2026-12-31" })),
      ).toBe("validation_failed");

      // The open period always runs: its start is the floor of the end date.
      expect(
        await codeOf(() =>
          createTask(deps, me, group.id, {
            title: "Regar",
            recurrence: "weekly",
            repeatUntil: "2026-11-22",
          }),
        ),
      ).toBe("validation_failed");
      expect(
        await codeOf(() =>
          createTask(deps, me, group.id, {
            title: "Regar",
            recurrence: "weekly",
            repeatUntil: "2026-02-31",
          }),
        ),
      ).toBe("validation_failed");

      const task = await createTask(deps, me, group.id, {
        title: "Regar",
        recurrence: "weekly",
        repeatUntil: "2026-12-31",
      });
      expect(task.repeatUntil).toBe("2026-12-31");

      // The patch follows the same two rules against the stored row.
      expect(
        await codeOf(() => updateTask(deps, me, task.id, { repeatUntil: "2026-11-01" })),
      ).toBe("validation_failed");
      const oneOff = await createTask(deps, me, group.id, { title: "Comprar pan" });
      expect(
        await codeOf(() => updateTask(deps, me, oneOff.id, { repeatUntil: "2026-12-31" })),
      ).toBe("validation_failed");

      // And an explicit null clears it, leaving the recurrence alone.
      const cleared = await updateTask(deps, me, task.id, { repeatUntil: null });
      expect(cleared.repeatUntil).toBeNull();
      expect(cleared.recurrence).toBe("weekly");
    });
  });

  it("keeps the holder across periods when the task was created that way", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, () => new Date("2026-11-27T10:00:00Z"));
      const later = todoDeps(c, () => new Date("2026-12-02T10:00:00Z"));
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });

      const task = await createTask(deps, me, group.id, {
        title: "Regar las plantas",
        recurrence: "weekly",
        assigneeId: ana.userId,
        keepAssignee: true,
      });
      await advancePeriod(later, task.id);
      const after = await getTask(deps, me, task.id);
      expect(after.assigneeId).toBe(ana.userId);
    });
  });
});

describe("todo task detail", () => {
  it("names the holder and lists the periods it went through", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user", "Ana");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });

      const task = await createTask(deps, me, group.id, {
        title: "Regar las plantas",
        recurrence: "weekly",
        assigneeId: ana.userId,
      });
      expect((await getTask(deps, me, task.id)).assigneeName).toBe("Ana");

      await completeTask(deps, me, task.id);
      const history = await listOccurrences(deps, me, task.id);
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({
        outcome: "done",
        completedByName: "Ana",
        periodStart: task.periodStart,
        periodEnd: task.periodEnd,
      });
    });
  });
});

/**
 * The rules the plan named and only the routes exercised: who may claim,
 * complete and undo, and which season a completion is credited to.
 */
describe("todo task claim, complete and undo", () => {
  it("never lets a non-holder claim a held task, complete it or undo it", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await addMember(deps, me, group.id, luis.userId!);

      const held = await createTask(deps, me, group.id, {
        title: "Pintar la valla",
        assigneeId: ana.userId,
      });
      expect(await codeOf(() => claimTask(deps, asLuis, held.id))).toBe("already_assigned");
      expect(await codeOf(() => completeTask(deps, asLuis, held.id))).toBe("forbidden");

      const done = await completeTask(deps, me, held.id);
      expect(done.state).toBe("done");
      expect(await codeOf(() => reopenTask(deps, asLuis, held.id))).toBe("forbidden");

      // An open task has nothing to undo, not even for its holder.
      const free = await createTask(deps, me, group.id, { title: "Sacar la basura" });
      await claimTask(deps, asLuis, free.id);
      expect(await codeOf(() => reopenTask(deps, asLuis, free.id))).toBe("forbidden");
      expect((await getTask(deps, asLuis, free.id)).state).toBe("pending");
    });
  });

  it("credits the completion to the open season and never rewrites a closed one", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, {
        name: "Casa",
        timezone: TZ,
        powerEnabled: true,
        powerPeriod: "monthly",
      });

      const first = await createTask(deps, me, group.id, {
        title: "Pintar la valla",
        power: 3,
        assigneeId: ana.userId,
      });
      await completeTask(deps, me, first.id);
      await closeSeason(deps, me, group.id);

      // The closed season ended on the 30th; December opens the next one.
      const later = todoDeps(c, () => new Date("2026-12-03T10:00:00Z"));
      const second = await createTask(later, me, group.id, {
        title: "Regar el huerto",
        power: 2,
        assigneeId: ana.userId,
      });
      await completeTask(later, me, second.id);

      const { rows: awarded } = await query(
        c,
        "select id, awarded_season from module_todo.todo_tasks where id = any($1::uuid[])",
        [[first.id, second.id]],
      );
      const seasonOf = new Map(awarded.map((row) => [String(row.id), row.awarded_season]));
      expect(seasonOf.get(first.id)).toBe(1);
      expect(seasonOf.get(second.id)).toBe(2);

      // Undoing the fresh one refunds season 2 and leaves the archive alone.
      await reopenTask(later, me, second.id);
      expect((await powerBoard(later, me, group.id)).rows[0]).toMatchObject({
        points: 0,
        tasksDone: 0,
      });
      expect((await getSeason(later, me, group.id, 1)).rows[0]?.points).toBe(3);

      // The one from season 1 is history: it stays done and no points move.
      expect(await codeOf(() => reopenTask(later, me, first.id))).toBe("season_closed");
      expect((await getTask(later, me, first.id)).state).toBe("done");
      expect((await getSeason(later, me, group.id, 1)).rows[0]?.points).toBe(3);
    });
  });
});

describe("todo task cursor", () => {
  it("refuses a cursor that is not a timestamp and a uuid before querying", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await createTask(deps, me, group.id, { title: "Sacar la basura" });

      const cursor = (text: string) => Buffer.from(text).toString("base64url");
      // PostgreSQL used to answer `22007`/`22P02`, which the door turned into a 500.
      expect(await codeOf(() => listTasks(deps, me, group.id, { cursor: cursor("nope|nope") }))).toBe(
        "validation_failed",
      );
      expect(
        await codeOf(() =>
          listTasks(deps, me, group.id, { cursor: cursor("2026-11-27T10:00:00.000000Z|nope") }),
        ),
      ).toBe("validation_failed");
      expect(
        await codeOf(() =>
          listTasks(deps, me, group.id, { cursor: cursor("2026-02-31T10:00:00.000000Z|not-a-uuid") }),
        ),
      ).toBe("validation_failed");
    });
  });
});
