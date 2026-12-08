import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { POST } from "./route";

/**
 * The create-task write is idempotent: `withIdempotency` runs for real over a
 * fake idempotency table, so a retry with the same key replays the stored task
 * and the domain creates it once.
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

const createTaskMock = vi.fn();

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
  createTask: (...args: unknown[]) => createTaskMock(...args),
}));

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

const GROUP = "11111111-1111-4111-8111-111111111111";
const TASK = "22222222-2222-4222-8222-222222222222";

function params(id = GROUP): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function post(key: string, id = GROUP): Promise<Response> {
  return POST(
    new Request(`http://localhost/api/v1/notnow/groups/${id}/tasks`, {
      method: "POST",
      headers: { "idempotency-key": key },
      body: JSON.stringify({ title: "Pintar la valla" }),
    }),
    params(id),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["tasks:write"];
  infra.db = idempotencyDb();
  createTaskMock.mockResolvedValue({ id: TASK });
});

describe("POST /api/v1/notnow/groups/{id}/tasks idempotency", () => {
  it("writes once when two calls share the Idempotency-Key", async () => {
    const first = await post("idem-key-1234");
    const second = await post("idem-key-1234");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual(await first.json());
    expect(createTaskMock).toHaveBeenCalledTimes(1);
  });

  it("writes again for a different key", async () => {
    await post("idem-key-1234");
    await post("idem-key-5678");
    expect(createTaskMock).toHaveBeenCalledTimes(2);
  });
});
