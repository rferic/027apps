import { describe, expect, it } from "vitest";
import { query } from "../pg.js";
import { inRollback, installTodo, session, todoDeps } from "./todo-fixture.js";
import { addMember, createGroup } from "@027apps/todo/domain/groups.js";
import { completeTask, createTask, listMyTasks } from "@027apps/todo/domain/tasks.js";

/**
 * «My tasks» (spec 2026-11-30): the caller's tasks across every group they
 * belong to, pending and done, ordered like a group's list. Another member's
 * tasks and a group the caller is not in never appear.
 */

const TZ = "Europe/Madrid";
const clock = () => new Date("2026-11-27T10:00:00Z");

describe("todo my tasks", () => {
  it("lists only mine, across my groups, done included and in list order", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };

      const casa = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      const trabajo = await createGroup(deps, me, { name: "Trabajo", timezone: TZ });
      await addMember(deps, me, casa.id, luis.userId!);

      // Luis's task in a group we share: it is his, not mine.
      await createTask(deps, { userId: luis.userId!, role: luis.role }, casa.id, {
        title: "De Luis",
        assigneeId: luis.userId,
        plannedOn: "2026-11-01",
      });

      // A group Ana is not a member of, holding a task assigned to her: the
      // membership join must drop it even though the assignee matches.
      const ajena = await createGroup(deps, { userId: luis.userId!, role: luis.role }, {
        name: "Ajena",
        timezone: TZ,
      });
      await query(
        c,
        `insert into module_todo.todo_tasks (group_id, title, assignee_id, created_by, planned_on)
         values ($1, 'Grupo ajeno', $2, $3, '2026-10-01')`,
        [ajena.id, ana.userId, luis.userId],
      );

      const primera = await createTask(deps, me, trabajo.id, {
        title: "Primera",
        assigneeId: ana.userId,
        plannedOn: "2026-12-01",
      });
      const hecha = await createTask(deps, me, casa.id, {
        title: "Terminada",
        assigneeId: ana.userId,
        plannedOn: "2026-12-02",
      });
      await completeTask(deps, me, hecha.id);
      await createTask(deps, me, casa.id, {
        title: "Misma planificación, antes vence",
        assigneeId: ana.userId,
        plannedOn: "2026-12-05",
        dueOn: "2026-12-01",
      });
      await createTask(deps, me, casa.id, {
        title: "Misma planificación, después vence",
        assigneeId: ana.userId,
        plannedOn: "2026-12-05",
        dueOn: "2026-12-10",
      });
      // Same dates, so the title decides: SQL's lower() puts "alfa" first.
      await createTask(deps, me, casa.id, {
        title: "Zeta",
        assigneeId: ana.userId,
        plannedOn: "2026-12-06",
      });
      await createTask(deps, me, casa.id, {
        title: "alfa",
        assigneeId: ana.userId,
        plannedOn: "2026-12-06",
      });
      await createTask(deps, me, casa.id, { title: "Sin fecha", assigneeId: ana.userId });

      const mine = await listMyTasks(deps, me);

      expect(mine.map((task) => task.title)).toEqual([
        "Primera",
        "Terminada",
        "Misma planificación, antes vence",
        "Misma planificación, después vence",
        "alfa",
        "Zeta",
        "Sin fecha",
      ]);
      // Done travels too; the app decides whether to show it.
      expect(mine.find((task) => task.id === hecha.id)?.state).toBe("done");
      // The group name comes with each row.
      expect(mine[0]).toMatchObject({ groupName: "Trabajo" });
      expect(mine.find((task) => task.id === primera.id)?.groupId).toBe(trabajo.id);
      // Nothing from the shared group's other holder or from a foreign group.
      expect(mine.map((task) => task.title)).not.toContain("De Luis");
      expect(mine.map((task) => task.title)).not.toContain("Grupo ajeno");
    });
  });
});
