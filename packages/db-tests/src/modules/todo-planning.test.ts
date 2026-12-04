import { describe, expect, it } from "vitest";
import { query } from "../pg.js";
import { inRollback, installTodo, rejected, session, todoDeps } from "./todo-fixture.js";
import { createGroup } from "@027apps/todo/domain/groups.js";
import { completeTask, createTask, listTasks, updateTask } from "@027apps/todo/domain/tasks.js";
import { notifyOverdue } from "@027apps/todo/domain/overdue.js";

/**
 * Planning and due dates (spec 2026-11-29, part A): the constraints the database
 * keeps even if the API is bypassed, the order and filter of the list, and the
 * two notices, which are one-shot per date and share one stamp with the job.
 */

const TZ = "Europe/Madrid";
// 2026-12-03 18:00 in Madrid is 17:00Z (CET, winter time).
const EVENING = new Date("2026-12-03T17:00:00Z");
const afterEvening = new Date("2026-12-03T17:01:00Z");
const beforeEvening = new Date("2026-12-03T16:59:00Z");

async function noticeTypes(c: Parameters<typeof query>[0]): Promise<string[]> {
  const { rows } = await query(
    c,
    `select type from public.event_outbox
      where module_key = 'todo' and (type like 'todo.task_planned%' or type like 'todo.task_overdue%')
      order by created_at, type`,
  );
  return rows.map((row) => String(row.type));
}

async function codeOf(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
    return "none";
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  }
}

describe("todo planning dates", () => {
  it("refuses a time without its day and dates on a periodic task", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, () => new Date("2026-11-27T10:00:00Z"));
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      const gid = group.id;

      // The database is the last line: the API validates first, and this still holds.
      expect(
        await rejected(
          c,
          `insert into module_todo.todo_tasks (group_id, title, planned_time)
           values ($1, 'sin día', '18:00')`,
          [gid],
        ),
      ).toMatch(/todo_tasks_planned_time_needs_day/);
      expect(
        await rejected(
          c,
          `insert into module_todo.todo_tasks (group_id, title, due_time)
           values ($1, 'sin día', '18:00')`,
          [gid],
        ),
      ).toMatch(/todo_tasks_due_time_needs_day/);
      expect(
        await rejected(
          c,
          `insert into module_todo.todo_tasks
             (group_id, title, recurrence, period_start, period_end, planned_on)
           values ($1, 'semanal', 'weekly', '2026-11-23', '2026-11-29', '2026-11-25')`,
          [gid],
        ),
      ).toMatch(/todo_tasks_periodic_no_plan/);

      // The domain says the same before any write, with a readable code.
      expect(await codeOf(() => createTask(deps, me, gid, { title: "x", plannedTime: "18:00" }))).toBe(
        "validation_failed",
      );
      expect(await codeOf(() => createTask(deps, me, gid, { title: "x", dueTime: "18:00" }))).toBe(
        "validation_failed",
      );
      expect(
        await codeOf(() =>
          createTask(deps, me, gid, { title: "x", recurrence: "weekly", plannedOn: "2026-12-03" }),
        ),
      ).toBe("validation_failed");
    });
  });

  it("stores and returns the four dates", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, () => new Date("2026-11-27T10:00:00Z"));
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });

      const task = await createTask(deps, me, group.id, {
        title: "Llamar al seguro",
        plannedOn: "2026-12-03",
        plannedTime: "18:00",
        dueOn: "2026-12-05",
        dueTime: "09:30",
      });
      expect(task).toMatchObject({
        plannedOn: "2026-12-03",
        plannedTime: "18:00",
        dueOn: "2026-12-05",
        dueTime: "09:30",
      });

      // Only the plan, and only the deadline, are both valid shapes.
      const planOnly = await createTask(deps, me, group.id, {
        title: "Regar",
        plannedOn: "2026-12-04",
      });
      expect(planOnly).toMatchObject({ plannedOn: "2026-12-04", plannedTime: null, dueOn: null });

      const dueOnly = await createTask(deps, me, group.id, {
        title: "Pagar",
        dueOn: "2026-12-06",
        dueTime: "08:00",
      });
      expect(dueOnly).toMatchObject({ plannedOn: null, dueOn: "2026-12-06", dueTime: "08:00" });

      // Clearing the day from the API clears its time too.
      const cleared = await updateTask(deps, me, task.id, { plannedOn: null });
      expect(cleared).toMatchObject({ plannedOn: null, plannedTime: null, dueOn: "2026-12-05" });
    });
  });

  it("orders by plan, then deadline, then title and filters the planned ones", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, () => new Date("2026-11-27T10:00:00Z"));
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });

      await createTask(deps, me, group.id, { title: "Sin nada" });
      await createTask(deps, me, group.id, { title: "Mañana", plannedOn: "2026-12-04" });
      await createTask(deps, me, group.id, {
        title: "Hoy tarde",
        plannedOn: "2026-12-03",
        plannedTime: "18:00",
      });
      await createTask(deps, me, group.id, {
        title: "Hoy pronto",
        plannedOn: "2026-12-03",
        plannedTime: "09:00",
      });
      await createTask(deps, me, group.id, { title: "Vence antes", dueOn: "2026-12-01" });
      await createTask(deps, me, group.id, {
        title: "Empate B",
        plannedOn: "2026-12-03",
        plannedTime: "09:00",
      });

      const all = await listTasks(deps, me, group.id);
      expect(all.tasks.map((task) => task.title)).toEqual([
        "Empate B",
        "Hoy pronto",
        "Hoy tarde",
        "Mañana",
        "Vence antes",
        "Sin nada",
      ]);

      const planned = await listTasks(deps, me, group.id, { planned: true });
      expect(planned.tasks.map((task) => task.title)).toEqual([
        "Empate B",
        "Hoy pronto",
        "Hoy tarde",
        "Mañana",
      ]);

      // The cursor follows the new order: one task per page, none lost or repeated.
      const seen: string[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 6; page += 1) {
        const chunk = await listTasks(deps, me, group.id, { limit: 1, ...(cursor ? { cursor } : {}) });
        seen.push(...chunk.tasks.map((task) => task.title));
        cursor = chunk.nextCursor ?? undefined;
        if (!cursor) break;
      }
      expect(seen).toEqual(all.tasks.map((task) => task.title));
    });
  });

  it("keeps a completed task's plan as history, and filters with it", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, () => new Date("2026-11-27T10:00:00Z"));
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });

      const task = await createTask(deps, me, group.id, {
        title: "Pintar la valla",
        plannedOn: "2026-11-25",
        plannedTime: "10:00",
        assigneeId: ana.userId,
      });
      const done = await completeTask(deps, me, task.id);
      expect(done).toMatchObject({ state: "done", plannedOn: "2026-11-25", plannedTime: "10:00" });

      // The filter is "has a plan", independent of the state tab.
      const planned = await listTasks(deps, me, group.id, { planned: true });
      expect(planned.tasks.map((row) => row.id)).toEqual([task.id]);
      const pending = await listTasks(deps, me, group.id, { state: "pending", planned: true });
      expect(pending.tasks).toEqual([]);
    });
  });

  it("marks a task overdue by its instant, not by its day", async () => {    await inRollback(async (c) => {
      await installTodo(c);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };

      const before = todoDeps(c, () => beforeEvening);
      const group = await createGroup(before, me, { name: "Casa", timezone: TZ });
      await createTask(before, me, group.id, {
        title: "Cena",
        dueOn: "2026-12-03",
        dueTime: "18:00",
      });
      // An evening deadline is not overdue at lunchtime, though its day is today.
      expect(await listTasks(before, me, group.id, { overdue: true })).toMatchObject({ tasks: [] });

      const after = todoDeps(c, () => afterEvening);
      const overdue = await listTasks(after, me, group.id, { overdue: true });
      expect(overdue.tasks.map((task) => task.title)).toEqual(["Cena"]);
    });
  });

  it("announces the planned instant once, and re-arms when the plan changes", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };

      const deps = todoDeps(c, () => beforeEvening);
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      const task = await createTask(deps, me, group.id, {
        title: "Llamar al seguro",
        plannedOn: "2026-12-03",
        plannedTime: "18:00",
      });

      // Not yet: the notice waits for the instant.
      expect(await notifyOverdue(deps, me)).toBe(0);

      const reached = todoDeps(c, () => afterEvening);
      expect(await notifyOverdue(reached, me)).toBe(1);
      expect(await noticeTypes(c)).toEqual(["todo.task_planned"]);
      // One warning, not a reminder loop.
      expect(await notifyOverdue(reached, me)).toBe(0);
      expect(await noticeTypes(c)).toHaveLength(1);

      // Retitling does not re-arm it; moving the plan does.
      await updateTask(reached, me, task.id, { title: "Llamar a Mapfre" });
      expect(await notifyOverdue(reached, me)).toBe(0);
      await updateTask(reached, me, task.id, {
        plannedOn: "2026-12-04",
        plannedTime: "18:00",
      });
      expect(await notifyOverdue(reached, me)).toBe(0);
      const tomorrow = todoDeps(c, () => new Date("2026-12-04T17:01:00Z"));
      expect(await notifyOverdue(tomorrow, me)).toBe(1);
      expect(await noticeTypes(c)).toEqual(["todo.task_planned", "todo.task_planned"]);
    });
  });

  it("does not announce a plan the task was completed before", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };

      const deps = todoDeps(c, () => beforeEvening);
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      const task = await createTask(deps, me, group.id, {
        title: "Llamar al seguro",
        plannedOn: "2026-12-03",
        plannedTime: "18:00",
        assigneeId: ana.userId,
      });
      await completeTask(deps, me, task.id);

      const reached = todoDeps(c, () => afterEvening);
      expect(await notifyOverdue(reached, me)).toBe(0);
      expect(await noticeTypes(c)).toEqual([]);
    });
  });

  it("sends one notice when the plan and the deadline share the instant", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };

      const deps = todoDeps(c, () => new Date("2026-12-03T22:55:00Z"));
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await createTask(deps, me, group.id, {
        title: "Entregar la llave",
        plannedOn: "2026-12-04",
        plannedTime: "00:00",
        dueOn: "2026-12-04",
        dueTime: "00:00",
      });

      // 2026-12-04 00:00 in Madrid is 23:00Z the day before.
      const after = todoDeps(c, () => new Date("2026-12-03T23:01:00Z"));
      expect(await notifyOverdue(after, me)).toBe(1);
      expect(await noticeTypes(c)).toEqual(["todo.task_overdue"]);
      expect(await notifyOverdue(after, me)).toBe(0);
    });
  });

  it("resolves a local time with the offset of that day across DST", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };

      const deps = todoDeps(c, () => new Date("2026-03-01T10:00:00Z"));
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      // Madrid changes to summer time on 2026-03-29: 08:00 is 07:00Z on the 28th
      // and 06:00Z on the 29th.
      await createTask(deps, me, group.id, {
        title: "Sábado",
        dueOn: "2026-03-28",
        dueTime: "08:00",
      });
      await createTask(deps, me, group.id, {
        title: "Domingo",
        dueOn: "2026-03-29",
        dueTime: "08:00",
      });

      const saturday = todoDeps(c, () => new Date("2026-03-28T07:01:00Z"));
      expect(await notifyOverdue(saturday, me)).toBe(1);
      expect(await noticeTypes(c)).toEqual(["todo.task_overdue"]);

      // 06:01Z would be 07:01 local, still before 08:00 if the offset were wrong.
      const sunday = todoDeps(c, () => new Date("2026-03-29T06:01:00Z"));
      expect(await notifyOverdue(sunday, me)).toBe(1);
      expect(await noticeTypes(c)).toEqual(["todo.task_overdue", "todo.task_overdue"]);
    });
  });
});
