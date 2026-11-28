import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { GET, POST } from "./route";

/**
 * The group's task list and creation at the door (M1): a non-uuid group id and
 * a date outside the calendar are client errors, not PostgreSQL 500s.
 */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
  settingsReads: 0,
}));

const listTasksMock = vi.fn();
const createTaskMock = vi.fn();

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
        query: async () => {
          infra.settingsReads += 1;
          return { rows: [] };
        },
      },
    },
  }),
  runInTransaction: vi.fn(),
}));

vi.mock("@027apps/todo/domain/tasks.js", () => ({
  createTask: (...args: unknown[]) => createTaskMock(...args),
  listTasks: (...args: unknown[]) => listTasksMock(...args),
}));

vi.mock("@027apps/todo/domain/idempotency.js", () => ({
  withIdempotency: async (
    _deps: unknown,
    _caller: unknown,
    _key: unknown,
    write: (scoped: unknown) => Promise<unknown>,
  ) => write({}),
}));

const GROUP = "11111111-1111-4111-8111-111111111111";

function params(id = GROUP): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function request(url: string, init?: RequestInit): Request {
  return new Request(`http://localhost${url}`, init);
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["tasks:read", "tasks:write"];
  infra.settingsReads = 0;
  listTasksMock.mockResolvedValue({ tasks: [], nextCursor: null });
  createTaskMock.mockResolvedValue({ id: "22222222-2222-4222-8222-222222222222" });
});

describe("GET /api/v1/todo/groups/{id}/tasks", () => {
  it("answers 404 for a group id that is not a uuid", async () => {
    const response = await GET(request(`/api/v1/todo/groups/not-a-uuid/tasks`), params("not-a-uuid"));
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
    expect(listTasksMock).not.toHaveBeenCalled();
  });

  it("answers 400 for a filter that is not a uuid", async () => {
    const response = await GET(request(`/api/v1/todo/groups/${GROUP}/tasks?category=nope`), params());
    expect(response.status).toBe(400);
    expect(listTasksMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/todo/groups/{id}/tasks", () => {
  function post(body: unknown, id = GROUP): Promise<Response> {
    return POST(
      request(`/api/v1/todo/groups/${id}/tasks`, {
        method: "POST",
        headers: { "idempotency-key": "key-1" },
        body: JSON.stringify(body),
      }),
      params(id),
    );
  }

  it("answers 400 for a due date that does not exist in the calendar", async () => {
    const response = await post({ title: "Pintar la valla", due_on: "2026-02-31" });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(createTaskMock).not.toHaveBeenCalled();
  });

  it("answers 404 for a group id that is not a uuid with a valid body", async () => {
    const response = await post({ title: "Pintar la valla" }, "not-a-uuid");
    expect(response.status).toBe(404);
    expect(createTaskMock).not.toHaveBeenCalled();
  });

  it("answers 403 when the module is not granted", async () => {
    infra.scopes = null;
    const response = await post({ title: "Pintar la valla" });
    expect(response.status).toBe(403);
    expect(createTaskMock).not.toHaveBeenCalled();
  });

  it("never reads module settings before the door has authenticated (L1)", async () => {
    infra.caller = { kind: "anon" };
    const response = await post({ title: "Pintar la valla" });
    expect(response.status).toBe(401);
    expect(infra.settingsReads).toBe(0);
    expect(createTaskMock).not.toHaveBeenCalled();
  });

  it("creates a task with a real calendar date", async () => {
    const response = await post({ title: "Pintar la valla", due_on: "2026-02-28" });
    expect(response.status).toBe(200);
    expect(createTaskMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      GROUP,
      expect.objectContaining({ title: "Pintar la valla", dueOn: "2026-02-28" }),
    );
  });
});
