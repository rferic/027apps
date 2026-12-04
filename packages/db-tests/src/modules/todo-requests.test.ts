import { describe, expect, it } from "vitest";
import { query } from "../pg.js";
import { inRollback, installTodo, session, todoDeps } from "./todo-fixture.js";
import { addMember, createGroup, removeMember, updateGroup } from "@027apps/todo/domain/groups.js";
import { claimTask, completeTask, createTask, getTask, releaseTask } from "@027apps/todo/domain/tasks.js";
import {
  acceptRequest,
  denyRequest,
  expireRequests,
  listRequests,
  reopenTask,
  requestTask,
} from "@027apps/todo/domain/requests.js";
import { closeSeason } from "@027apps/todo/domain/power.js";
import type { TodoDb } from "@027apps/todo/domain/types.js";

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

describe("todo requests", () => {
  it("asks the holder, who accepts and hands the task over", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user", "Ana");
      const luis = await session(c, "user", "Luis");
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await addMember(deps, me, group.id, luis.userId!);

      const task = await createTask(deps, me, group.id, {
        title: "Sacar la basura",
        assigneeId: ana.userId,
      });

      const request = await requestTask(deps, asLuis, task.id);
      expect(request.state).toBe("pending");
      const hours = (new Date(request.expiresAt).getTime() - Date.now()) / 3_600_000;
      expect(hours).toBeGreaterThan(23);
      expect(hours).toBeLessThan(25);

      // Only one open request per task, and the holder is the one who answers.
      expect(await codeOf(() => requestTask(deps, me, task.id))).toMatch(/(already_assigned|request_exists)/);
      expect(await codeOf(() => acceptRequest(deps, asLuis, request.id))).toBe("not_assignee");

      const accepted = await acceptRequest(deps, me, request.id);
      expect(accepted.state).toBe("accepted");
      expect(accepted).toMatchObject({
        taskTitle: "Sacar la basura",
        groupName: "Casa",
        requesterName: "Luis",
      });
      expect((await getTask(deps, me, task.id)).assigneeId).toBe(luis.userId);

      // Answering twice is not possible.
      expect(await codeOf(() => acceptRequest(deps, me, request.id))).toBe("request_expired");

      // The inbox the app renders carries what a human needs: which task, which
      // group and who is asking. Ids alone would render an empty row.
      const outgoing = await listRequests(deps, asLuis, "outgoing");
      expect(outgoing.map((row) => row.id)).toContain(request.id);
      expect(outgoing[0]).toMatchObject({
        taskTitle: "Sacar la basura",
        groupName: "Casa",
        requesterName: "Luis",
        state: "accepted",
      });
    });
  });

  it("denies without moving the task and expires on its own", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await addMember(deps, me, group.id, luis.userId!);

      const first = await createTask(deps, me, group.id, {
        title: "Regar las plantas",
        assigneeId: ana.userId,
      });
      const request = await requestTask(deps, asLuis, first.id);
      expect((await denyRequest(deps, me, request.id)).state).toBe("denied");
      expect((await getTask(deps, me, first.id)).assigneeId).toBe(ana.userId);

      const second = await createTask(deps, me, group.id, {
        title: "Pintar la valla",
        assigneeId: ana.userId,
      });
      const stale = await requestTask(deps, asLuis, second.id);
      await query(
        c,
        `update module_todo.todo_requests set expires_at = '2026-11-20T10:00:00Z' where id = $1`,
        [stale.id],
      );
      expect(await expireRequests(deps)).toBe(1);
      expect(await codeOf(() => acceptRequest(deps, me, stale.id))).toBe("request_expired");
    });
  });

  it("undoes a completion, but never one from a closed season", async () => {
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
        recurrence: "monthly",
        assigneeId: ana.userId,
      });
      await completeTask(deps, me, task.id);
      expect((await reopenTask(deps, me, task.id)).state).toBe("pending");
      expect((await getTask(deps, me, task.id)).state).toBe("pending");

      // A real close: season 1 is archived and season 2 is the open one. Turning
      // power off afterwards must not reopen season 1 for editing.
      const again = await createTask(deps, me, group.id, {
        title: "Pagar la luz",
        assigneeId: ana.userId,
      });
      await completeTask(deps, me, again.id);
      await closeSeason(deps, me, group.id);
      await updateGroup(deps, me, group.id, { powerEnabled: false });
      expect(await codeOf(() => reopenTask(deps, me, again.id))).toBe("season_closed");
      expect((await getTask(deps, me, again.id)).state).toBe("done");
    });
  });

  it("refuses a request whose deadline passed before the hourly sweep", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await addMember(deps, me, group.id, luis.userId!);
      const task = await createTask(deps, me, group.id, {
        title: "Sacar la basura",
        assigneeId: ana.userId,
      });
      const stale = await requestTask(deps, asLuis, task.id);
      // Expired, but the job has not run yet: the answer itself must refuse it.
      await query(
        c,
        `update module_todo.todo_requests set expires_at = '2026-11-26T10:00:00Z' where id = $1`,
        [stale.id],
      );
      expect(await codeOf(() => acceptRequest(deps, me, stale.id))).toBe("request_expired");
      expect((await getTask(deps, me, task.id)).assigneeId).toBe(ana.userId);
    });
  });

  it("does not overwrite a task somebody claimed while the request was open", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const carla = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await addMember(deps, me, group.id, luis.userId!);
      await addMember(deps, me, group.id, carla.userId!);

      const task = await createTask(deps, me, group.id, {
        title: "Sacar la basura",
        assigneeId: ana.userId,
      });
      const request = await requestTask(deps, asLuis, task.id);
      // The holder freed it and somebody else took it before answering.
      await releaseTask(deps, me, task.id);
      await claimTask(deps, { userId: carla.userId!, role: carla.role }, task.id);

      expect(await codeOf(() => acceptRequest(deps, me, request.id))).toBe("not_assignee");
      expect((await getTask(deps, me, task.id)).assigneeId).toBe(carla.userId);
      // The failed answer is rolled back whole: the request is still open.
      const outgoing = await listRequests(deps, asLuis, "outgoing");
      expect(outgoing.find((row) => row.id === request.id)?.state).toBe("pending");
    });
  });

  it("rolls back the request and the task together when the accept fails halfway", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const real = todoDeps(c, clock);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };
      const group = await createGroup(real, me, { name: "Casa", timezone: TZ });
      await addMember(real, me, group.id, luis.userId!);
      const task = await createTask(real, me, group.id, {
        title: "Sacar la basura",
        assigneeId: ana.userId,
      });
      const request = await requestTask(real, asLuis, task.id);

      // Fail the last write of the accept (its assignment event), after the
      // request state and the task holder have already changed.
      let usedTransaction = false;
      const failing: TodoDb = {
        query: (sql: string, params: unknown[] = []) =>
          sql.includes("insert into public.event_outbox")
            ? Promise.reject(new Error("outbox unavailable"))
            : real.db.query(sql, params),
      };
      const deps = {
        ...real,
        db: failing,
        withTransaction: async <T,>(fn: (db: TodoDb) => Promise<T>): Promise<T> => {
          usedTransaction = true;
          await c.query("savepoint accept_op");
          try {
            const result = await fn(failing);
            await c.query("release savepoint accept_op");
            return result;
          } catch (error) {
            await c.query("rollback to savepoint accept_op");
            throw error;
          }
        },
      };

      await expect(acceptRequest(deps, me, request.id)).rejects.toThrow("outbox unavailable");
      expect(usedTransaction).toBe(true);
      // Nothing half applied: the request is still pending and the holder kept it.
      const { rows: requestRows } = await query(
        c,
        "select state from module_todo.todo_requests where id = $1",
        [request.id],
      );
      expect(requestRows[0]?.state).toBe("pending");
      expect((await getTask(real, me, task.id)).assigneeId).toBe(ana.userId);
    });
  });
});

describe("todo inbox privacy", () => {
  it("stops naming a group once the member is gone", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c, clock);
      const ana = await session(c, "user", "Ana");
      const luis = await session(c, "user", "Luis");
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await addMember(deps, me, group.id, luis.userId!);
      const task = await createTask(deps, me, group.id, {
        title: "Sacar la basura",
        assigneeId: ana.userId,
      });
      await requestTask(deps, asLuis, task.id);
      expect(await listRequests(deps, asLuis, "outgoing")).toHaveLength(1);

      // Out of the group: the inbox must not keep naming its tasks or its name.
      await removeMember(deps, me, group.id, luis.userId!);
      expect(await listRequests(deps, asLuis, "outgoing")).toEqual([]);
      expect(await listRequests(deps, asLuis, "incoming")).toEqual([]);
    });
  });
});
