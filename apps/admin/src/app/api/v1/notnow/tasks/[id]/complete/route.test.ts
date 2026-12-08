import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import { POST } from "./route";

/**
 * Completing a task: the real `withIdempotency` runs here, over a fake
 * idempotency table, so a retry with the same key replays the stored task and
 * does not write twice.
 */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

type Db = {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
  db: { query: async () => ({ rows: [] }) } as Db,
}));

const completeTaskMock = vi.fn();

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: infra.db },
  }),
  runInTransaction: async (fn: (db: Db) => Promise<unknown>) => fn(infra.db),
}));

vi.mock("@027apps/todo/domain/tasks.js", () => ({
  completeTask: (...args: unknown[]) => completeTaskMock(...args),
}));

/** The slice of `module_todo.todo_idempotency` that `withIdempotency` reads. */
function idempotencyDb(): Db {
  const rows = new Map<string, { endpoint: string; response: unknown }>();
  return {
    async query(sql, params = []) {
      if (sql.includes("insert into module_todo.todo_idempotency")) {
        rows.set(`${params[1]}:${params[0]}`, {
          endpoint: String(params[2]),
          response: JSON.parse(String(params[3])),
        });
        return { rows: [] };
      }
      if (sql.includes("select endpoint, response")) {
        const row = rows.get(`${params[1]}:${params[0]}`);
        return { rows: row ? [row] : [] };
      }
      return { rows: [] };
    },
  };
}

const TASK = "22222222-2222-4222-8222-222222222222";

function params(id = TASK): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function post(key?: string, id = TASK): Promise<Response> {
  return POST(
    new Request(`http://localhost/api/v1/notnow/tasks/${id}/complete`, {
      method: "POST",
      ...(key === undefined ? {} : { headers: { "idempotency-key": key } }),
    }),
    params(id),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["tasks:write"];
  infra.db = idempotencyDb();
  completeTaskMock.mockResolvedValue({ id: TASK, state: "done" });
});

describe("POST /api/v1/notnow/tasks/{id}/complete", () => {
  it("answers 400 without an Idempotency-Key, before touching the domain", async () => {
    const response = await post();
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(completeTaskMock).not.toHaveBeenCalled();
  });

  it("answers 404 for a task id that is not a uuid", async () => {
    const response = await post("idem-key-1234", "not-a-uuid");
    expect(response.status).toBe(404);
    expect(completeTaskMock).not.toHaveBeenCalled();
  });

  it("answers 409 with the domain code when the task is already done", async () => {
    completeTaskMock.mockRejectedValue(
      new TodoDomainError("task_done", "the task is already done"),
    );
    const response = await post("idem-key-1234");
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "conflict", details: { code: "task_done" } },
    });
  });

  it("completes the task and returns it", async () => {
    const response = await post("idem-key-1234");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ task: { id: TASK, state: "done" } });
    expect(completeTaskMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), TASK);
  });

  it("writes once when two calls share the Idempotency-Key", async () => {
    const first = await post("idem-key-1234");
    const second = await post("idem-key-1234");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const firstBody = await first.json();
    const secondBody = await second.json();
    expect(secondBody).toEqual(firstBody);
    expect(completeTaskMock).toHaveBeenCalledTimes(1);
  });

  it("writes again for a different key", async () => {
    await post("idem-key-1234");
    await post("idem-key-5678");
    expect(completeTaskMock).toHaveBeenCalledTimes(2);
  });
});
