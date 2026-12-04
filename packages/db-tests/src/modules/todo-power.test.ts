import { describe, expect, it } from "vitest";
import { query } from "../pg.js";
import { inRollback, installTodo, session, todoDeps } from "./todo-fixture.js";
import { addMember, createGroup, updateGroup } from "@027apps/todo/domain/groups.js";
import { completeTask, createTask, getTask } from "@027apps/todo/domain/tasks.js";
import { reopenTask } from "@027apps/todo/domain/requests.js";
import { closeFinishedSeasons, closeSeason, getSeason, listSeasons, powerBoard } from "@027apps/todo/domain/power.js";

const TZ = "Europe/Madrid";
const clock = () => new Date("2026-11-27T10:00:00Z");

describe("todo power", () => {
  it("counts points and tasks on completion, and gives them back on undo", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };
      const group = await createGroup(deps, me, {
        name: "Casa",
        timezone: TZ,
        powerEnabled: true,
        powerPeriod: "monthly",
      });
      await addMember(deps, me, group.id, luis.userId!);

      const task = await createTask(deps, me, group.id, {
        title: "Pintar la valla",
        power: 4,
        assigneeId: ana.userId,
      });
      await completeTask(deps, me, task.id);

      let board = await powerBoard(deps, me, group.id);
      expect(board.rows).toEqual([
        { userId: ana.userId, displayName: expect.any(String), points: 4, tasksDone: 1, position: 1 },
      ]);

      await reopenTask(deps, me, task.id);
      board = await powerBoard(deps, me, group.id);
      expect(board.rows[0]?.points).toBe(0);
      expect(board.rows[0]?.tasksDone).toBe(0);

      // Undo again cannot push the counter below zero.
      const other = await createTask(deps, me, group.id, {
        title: "Regar",
        power: 5,
        assigneeId: ana.userId,
      });
      await completeTask(deps, me, other.id);
      await reopenTask(deps, me, other.id);
      board = await powerBoard(deps, me, group.id);
      expect(board.rows[0]?.points).toBe(0);
    });
  });

  it("ranks with shared positions and archives the season on close", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };
      const group = await createGroup(deps, me, {
        name: "Casa",
        timezone: TZ,
        powerEnabled: true,
        powerPeriod: "monthly",
      });
      await addMember(deps, me, group.id, luis.userId!);

      for (const [owner, title, power] of [
        [me, "Uno", 5],
        [asLuis, "Dos", 5],
        [me, "Tres", 1],
      ] as const) {
        const task = await createTask(deps, owner, group.id, {
          title,
          power,
          assigneeId: owner.userId,
        });
        await completeTask(deps, owner, task.id);
      }

      const board = await powerBoard(deps, me, group.id);
      expect(board.rows.map((row) => [row.points, row.position])).toEqual([
        [6, 1],
        [5, 2],
      ]);

      const closed = await closeSeason(deps, me, group.id);
      expect(closed.seasonNumber).toBe(2);
      expect(closed.rows).toEqual([]);

      const archived = await getSeason(deps, me, group.id, 1);
      expect(archived.closedOn).toBe("2026-11-27");
      expect(archived.rows.map((row) => [row.points, row.position])).toEqual([
        [6, 1],
        [5, 2],
      ]);
      expect((await listSeasons(deps, me, group.id)).map((s) => s.number)).toEqual([2, 1]);
    });
  });

  it("refunds the season that awarded the completion, whatever power is now", async () => {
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
      const task = await createTask(deps, me, group.id, {
        title: "Pintar la valla",
        power: 5,
        assigneeId: ana.userId,
      });
      await completeTask(deps, me, task.id);
      expect((await powerBoard(deps, me, group.id)).rows[0]).toMatchObject({
        points: 5,
        tasksDone: 1,
      });

      // Turning the game off does not erase what the completion already added:
      // undoing it refunds the season it was awarded in.
      await updateGroup(deps, me, group.id, { powerEnabled: false });
      await reopenTask(deps, me, task.id);
      await updateGroup(deps, me, group.id, { powerEnabled: true });
      expect((await powerBoard(deps, me, group.id)).rows[0]).toMatchObject({
        points: 0,
        tasksDone: 0,
      });

      // One completion, one award: completing it again adds five, never ten.
      await completeTask(deps, me, task.id);
      expect((await powerBoard(deps, me, group.id)).rows[0]).toMatchObject({
        points: 5,
        tasksDone: 1,
      });
    });
  });

  it("does not refund points a completion never added", async () => {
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
        power: 4,
        assigneeId: ana.userId,
      });
      await completeTask(deps, me, first.id);

      const second = await createTask(deps, me, group.id, {
        title: "Regar el huerto",
        power: 4,
        assigneeId: ana.userId,
      });
      // Completed with the game off: the occurrence is written, no points are.
      await updateGroup(deps, me, group.id, { powerEnabled: false });
      await completeTask(deps, me, second.id);
      await updateGroup(deps, me, group.id, { powerEnabled: true });

      // Undoing it must not take the other task's four points with it.
      await reopenTask(deps, me, second.id);
      expect((await powerBoard(deps, me, group.id)).rows[0]).toMatchObject({
        points: 4,
        tasksDone: 1,
      });
    });
  });

  it("refuses to undo a completion from a closed season even with power off", async () => {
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
      const task = await createTask(deps, me, group.id, {
        title: "Pagar la comunidad",
        power: 3,
        assigneeId: ana.userId,
      });
      await completeTask(deps, me, task.id);
      await closeSeason(deps, me, group.id);

      // The completion belongs to season 1, which is history; turning power off
      // afterwards must not make it editable.
      await updateGroup(deps, me, group.id, { powerEnabled: false });
      await expect(reopenTask(deps, me, task.id)).rejects.toMatchObject({ code: "season_closed" });
      expect((await getTask(deps, me, task.id)).state).toBe("done");
    });
  });

  it("closes a finished period on its own once the period is over", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, () => new Date("2026-12-03T10:00:00Z"));
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, {
        name: "Casa",
        timezone: TZ,
        powerEnabled: true,
        powerPeriod: "monthly",
      });

      // The season started in November; December has begun.
      await query(
        c,
        `update module_todo.todo_groups set season_started_on = '2026-11-01' where id = $1`,
        [group.id],
      );
      const task = await createTask(deps, me, group.id, {
        title: "Pagar la comunidad",
        power: 3,
        assigneeId: ana.userId,
      });
      await completeTask(deps, me, task.id);

      expect(await closeFinishedSeasons(deps)).toBe(1);
      const archived = await getSeason(deps, me, group.id, 1);
      expect(archived.rows[0]?.points).toBe(3);

      // Running it again the same day changes nothing.
      expect(await closeFinishedSeasons(deps)).toBe(0);
    });
  });

  it("locks the group and answers conflict when another close won the race (L5)", async () => {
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
      const task = await createTask(deps, me, group.id, {
        title: "Pintar la valla",
        power: 4,
        assigneeId: ana.userId,
      });
      await completeTask(deps, me, task.id);

      const seen: string[] = [];
      let raced = false;
      const db = {
        query: async (sql: string, params: unknown[] = []) => {
          seen.push(sql);
          if (/for update/i.test(sql) && !raced) {
            raced = true;
            // The other owner's close commits while this request waits for the
            // lock: the season it read is no longer the open one.
            await deps.db.query(
              `update module_todo.todo_groups set season_number = season_number + 1 where id = $1`,
              [group.id],
            );
          }
          return deps.db.query(sql, params);
        },
      };
      const racing: typeof deps = {
        ...deps,
        db,
        withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => fn(db),
      };

      await expect(closeSeason(racing, me, group.id)).rejects.toMatchObject({
        code: "season_closed",
      });
      expect(
        seen.some((sql) => /from module_todo\.todo_groups[\s\S]*for update/i.test(sql)),
      ).toBe(true);

      // The loser archived nothing: the winner's season is the only one.
      const { rows } = await query(
        c,
        "select count(*)::int as n from module_todo.todo_seasons where group_id = $1",
        [group.id],
      );
      expect(rows[0]?.n).toBe(1);
    });
  });

  it("refuses the board when the group has no power", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await expect(powerBoard(deps, me, group.id)).rejects.toMatchObject({ code: "power_disabled" });

      // Turning it on keeps the group usable; a personal folder never can.
      await updateGroup(deps, me, group.id, { powerEnabled: true, powerPeriod: "weekly" });
      expect((await powerBoard(deps, me, group.id)).seasonNumber).toBe(1);
      const task = await createTask(deps, me, group.id, {
        title: "Una",
        assigneeId: ana.userId,
      });
      expect((await getTask(deps, me, task.id)).power).toBeNull();
    });
  });
});
