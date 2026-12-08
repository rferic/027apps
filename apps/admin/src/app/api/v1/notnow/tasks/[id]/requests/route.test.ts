import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import { POST } from "./route";

/**
 * Asking the holder for a task: the module settings feed the request TTL, the
 * real `withIdempotency` guards the write, and a second open request is a 409.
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
  settingsReads: 0,
}));

const requestTaskMock = vi.fn();

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: {
      db: {
        query: async (sql: string, params?: unknown[]) => {
          if (sql.includes("from public.settings")) infra.settingsReads += 1;
          return infra.db.query(sql, params);
        },
      },
    },
  }),
  runInTransaction: async (fn: (db: Db) => Promise<unknown>) => fn(infra.db),
}));

vi.mock("@027apps/todo/domain/requests.js", () => ({
  requestTask: (...args: unknown[]) => requestTaskMock(...args),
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

const TASK = "22222222-2222-4222-8222-222222222222";
const REQUEST = "55555555-5555-4555-8555-555555555555";

function params(id = TASK): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function post(key?: string, id = TASK): Promise<Response> {
  return POST(
    new Request(`http://localhost/api/v1/notnow/tasks/${id}/requests`, {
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
  infra.settingsReads = 0;
  requestTaskMock.mockResolvedValue({ id: REQUEST, state: "pending" });
});

describe("POST /api/v1/notnow/tasks/{id}/requests", () => {
  it("answers 401 to an anonymous caller before reading module settings", async () => {
    infra.caller = { kind: "anon" };
    const response = await post("idem-key-1234");
    expect(response.status).toBe(401);
    expect(infra.settingsReads).toBe(0);
    expect(requestTaskMock).not.toHaveBeenCalled();
  });

  it("answers 400 without an Idempotency-Key", async () => {
    const response = await post();
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(requestTaskMock).not.toHaveBeenCalled();
  });

  it("answers 409 with the domain code when a request is already open", async () => {
    requestTaskMock.mockRejectedValue(
      new TodoDomainError("request_exists", "somebody already asked for it"),
    );
    const response = await post("idem-key-1234");
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "conflict", details: { code: "request_exists" } },
    });
  });

  it("creates the request and returns it", async () => {
    const response = await post("idem-key-1234");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      request: { id: REQUEST, state: "pending" },
    });
    expect(requestTaskMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), TASK);
    // The TTL setting was read for this write.
    expect(infra.settingsReads).toBe(1);
  });

  it("writes once when two calls share the Idempotency-Key", async () => {
    const first = await post("idem-key-1234");
    const second = await post("idem-key-1234");

    expect(second.status).toBe(200);
    expect(await second.json()).toEqual(await first.json());
    expect(requestTaskMock).toHaveBeenCalledTimes(1);
  });
});
