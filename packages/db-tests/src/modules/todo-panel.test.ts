import { describe, expect, it } from "vitest";
import { query } from "../pg.js";
import { inRollback, installTodo, session, todoDeps } from "./todo-fixture.js";
import { addMember, createGroup } from "@027apps/todo/domain/groups.js";
import { completeTask, createTask } from "@027apps/todo/domain/tasks.js";
import { panelOverview } from "@027apps/todo/domain/panel.js";

const TZ = "Europe/Madrid";
const clock = () => new Date("2026-11-27T10:00:00Z");

describe("todo panel", () => {
  it("summarises the groups of the instance, with their counts", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };

      const group = await createGroup(deps, me, { name: "🏠 Casa", timezone: TZ });
      await addMember(deps, me, group.id, luis.userId!);
      const one = await createTask(deps, me, group.id, {
        title: "Pintar la valla",
        assigneeId: ana.userId,
      });
      await createTask(deps, me, group.id, { title: "Comprar detergente" });
      await completeTask(deps, me, one.id);

      const overview = await panelOverview(deps);
      const row = overview.groups.find((candidate) => candidate.id === group.id);
      expect(row).toMatchObject({
        name: "🏠 Casa",
        kind: "group",
        memberCount: 2,
        pending: 1,
        done: 1,
        powerEnabled: false,
      });
      expect(overview.pending).toBe(1);
      expect(overview.done).toBe(1);
    });
  });
});

describe("todo widgets and demo", () => {
  it("counts the caller's pending tasks and names why none has a date", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      const mine = await createTask(deps, me, group.id, { title: "Mía", assigneeId: ana.userId });
      await createTask(deps, me, group.id, { title: "Libre" });

      const widget = async () => {
        const { rows } = await query(
          c,
          "select module_todo.widget_my_tasks($1) as result",
          [ana.userId],
        );
        return rows[0]?.result as { value: number; detail: string };
      };

      // Backlog entry 2: pending tasks with no due date are not "nothing pending".
      expect(await widget()).toMatchObject({ value: 1, detail: "No due dates" });

      // A dated pending task keeps the original detail.
      const dated = await createTask(deps, me, group.id, {
        title: "Con fecha",
        assigneeId: ana.userId,
        dueOn: "2026-12-01",
      });
      expect(await widget()).toMatchObject({ value: 2, detail: "With a date" });

      // Only zero pending tasks says "Nothing pending".
      await completeTask(deps, me, mine.id);
      await completeTask(deps, me, dated.id);
      expect(await widget()).toMatchObject({ value: 0, detail: "Nothing pending" });

      const { rows: all } = await query(c, "select module_todo.widget_metric($1) as result", [ana.userId]);
      expect(all[0]?.result).toMatchObject({ value: 1 });
    });
  });

  it("seeds the demo once and clears only its own group", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const ids = JSON.stringify({ users: [{ id: ana.userId }, { id: luis.userId }] });

      const { rows: first } = await query(c, "select module_todo.seed_demo($1::jsonb) as result", [ids]);
      expect(first[0]?.result).toMatchObject({ groups: 1, tasks: 5 });
      // The demo shows planning: one task on a day, another at a time.
      const { rows: planned } = await query(
        c,
        `select count(*) filter (where planned_on is not null)::int as days,
                count(*) filter (where planned_time is not null)::int as times
           from module_todo.todo_tasks where group_id = (
             select id from module_todo.todo_groups where name = 'Demo family'
           )`,
      );
      expect(planned[0]).toMatchObject({ days: 2, times: 1 });
      const { rows: again } = await query(c, "select module_todo.seed_demo($1::jsonb) as result", [ids]);
      expect(again[0]?.result).toMatchObject({ groups: 0 });

      const { rows: cleared } = await query(c, "select module_todo.clear_demo() as result");
      expect(cleared[0]?.result).toMatchObject({ groups: 1 });
      const { rows: left } = await query(
        c,
        "select count(*)::int as n from module_todo.todo_groups where kind = 'personal' and owner_id = $1",
        [ana.userId],
      );
      expect(left[0]?.n).toBe(1);
    });
  });
});
