import { describe, expect, it, vi } from "vitest";
import { panelDeleteTask } from "./panel";

/**
 * The panel's only write: who may ask, what may go, and the trace it leaves.
 * The fake database is enough because the domain decides before the SQL does.
 */
const TASK = {
  id: "22222222-2222-4222-8222-222222222222",
  group_id: "11111111-1111-4111-8111-111111111111",
  title: "💡💡 Cambiar la bombilla",
  state: "pending",
  kind: "group" as "group" | "personal",
};

function fakeDb(task: Record<string, unknown> | null, deleted = true) {
  const calls: { sql: string; params?: unknown[] }[] = [];
  const db = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      if (/^delete from module_todo\.todo_tasks/.test(sql)) return { rows: deleted ? [{ id: TASK.id }] : [] };
      if (/from module_todo\.todo_tasks\b/.test(sql)) return { rows: task ? [task] : [] };
      if (/from module_todo\.todo_groups g/.test(sql)) {
        return { rows: [{ group_name: "🏠 Casa", actor_name: "Admin" }] };
      }
      if (/insert into public\.event_outbox/.test(sql)) return { rows: [] };
      return { rows: [] };
    }),
  };
  return { calls, db };
}

const ADMIN = { userId: "admin-1", role: "admin" as const };

describe("panelDeleteTask", () => {
  it("refuses a caller who is not an administrator", async () => {
    const { calls, db } = fakeDb(TASK);

    await expect(
      panelDeleteTask({ db }, { userId: "user-1", role: "user" }, TASK.id),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(calls).toHaveLength(0);
  });

  it("accepts a super administrator", async () => {
    const { db } = fakeDb(TASK);

    await expect(
      panelDeleteTask({ db }, { userId: "root-1", role: "super_admin" }, TASK.id),
    ).resolves.toBeUndefined();
  });

  it("never deletes a completed task", async () => {
    const { calls, db } = fakeDb({ ...TASK, state: "done" });

    await expect(panelDeleteTask({ db }, ADMIN, TASK.id)).rejects.toMatchObject({
      code: "task_done",
    });
    expect(calls.some((call) => /^delete from/.test(call.sql))).toBe(false);
  });

  it("answers not_found for an unknown id", async () => {
    const { db } = fakeDb(null);

    await expect(panelDeleteTask({ db }, ADMIN, TASK.id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("answers not_found for a task in a personal group, and never deletes it", async () => {
    const { calls, db } = fakeDb({ ...TASK, kind: "personal" });

    await expect(panelDeleteTask({ db }, ADMIN, TASK.id)).rejects.toMatchObject({ code: "not_found" });
    expect(calls.some((call) => /^delete from/.test(call.sql))).toBe(false);
  });

  it("deletes only while the task is still pending", async () => {
    const { calls, db } = fakeDb(TASK);

    await panelDeleteTask({ db }, ADMIN, TASK.id);

    const deletion = calls.find((call) => /^delete from/.test(call.sql));
    expect(deletion?.sql).toContain("state = 'pending'");
  });

  it("turns a lost race into task_done", async () => {
    const { db } = fakeDb(TASK, false);

    await expect(panelDeleteTask({ db }, ADMIN, TASK.id)).rejects.toMatchObject({
      code: "task_done",
    });
  });

  it("leaves an outbox event with the actor and no push for the group", async () => {
    const { calls, db } = fakeDb(TASK);

    await panelDeleteTask({ db }, ADMIN, TASK.id);

    const event = calls.find((call) => /insert into public\.event_outbox/.test(call.sql));
    expect(event?.params?.[1]).toBe("todo");
    expect(event?.params?.[2]).toBe("todo.task_deleted");
    expect(event?.params?.[3]).toBe("admins");
    expect(event?.params?.[7]).toBeNull();
    expect(JSON.parse(String(event?.params?.[5]))).toMatchObject({
      task_id: TASK.id,
      group_id: TASK.group_id,
      title: TASK.title,
      actor_id: ADMIN.userId,
    });
  });
});
