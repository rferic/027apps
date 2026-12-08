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

describe("GET /api/v1/notnow/groups/{id}/tasks", () => {
  it("answers 404 for a group id that is not a uuid", async () => {
    const response = await GET(request(`/api/v1/notnow/groups/not-a-uuid/tasks`), params("not-a-uuid"));
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
    expect(listTasksMock).not.toHaveBeenCalled();
  });

  it("refuses the category filter the module retired", async () => {
    // 1.8.0 dropped categories: `category` is no longer a filter, and the query
    // schema is strict, so it is a client error instead of being ignored.
    const response = await GET(request(`/api/v1/notnow/groups/${GROUP}/tasks?category=nope`), params());
    expect(response.status).toBe(400);
    expect(listTasksMock).not.toHaveBeenCalled();
  });

  it("passes the planned filter through, and refuses a value it does not know", async () => {
    const response = await GET(request(`/api/v1/notnow/groups/${GROUP}/tasks?planned=1`), params());
    expect(response.status).toBe(200);
    expect(listTasksMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      GROUP,
      expect.objectContaining({ planned: true }),
    );

    expect(
      (await GET(request(`/api/v1/notnow/groups/${GROUP}/tasks?planned=0`), params())).status,
    ).toBe(400);
  });
});

describe("POST /api/v1/notnow/groups/{id}/tasks", () => {
  function post(body: unknown, id = GROUP): Promise<Response> {
    return POST(
      request(`/api/v1/notnow/groups/${id}/tasks`, {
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

  it("refuses category_id as an unknown field", async () => {
    // The catalog left the module in 1.8.0: a client still sending it is told.
    const response = await post({
      title: "Pintar la valla",
      category_id: "22222222-2222-4222-8222-222222222222",
    });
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

  it("creates a daily task with an end date and passes both to the domain", async () => {
    const response = await post({
      title: "Regar las plantas",
      recurrence: "daily",
      repeat_until: "2026-12-31",
    });
    expect(response.status).toBe(200);
    expect(createTaskMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      GROUP,
      expect.objectContaining({ recurrence: "daily", repeatUntil: "2026-12-31" }),
    );
  });

  it("answers 400 for an end date that does not exist in the calendar", async () => {
    const response = await post({
      title: "Regar las plantas",
      recurrence: "daily",
      repeat_until: "2026-02-31",
    });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(createTaskMock).not.toHaveBeenCalled();
  });

  it("answers 400 for a recurrence it does not know", async () => {
    expect((await post({ title: "x", recurrence: "hourly" })).status).toBe(400);
    expect(createTaskMock).not.toHaveBeenCalled();
  });

  it("passes a planned day and both times to the domain", async () => {
    const response = await post({
      title: "Llamar al seguro",
      planned_on: "2026-12-03",
      planned_time: "18:00",
      due_on: "2026-12-05",
      due_time: "09:30",
    });
    expect(response.status).toBe(200);
    expect(createTaskMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      GROUP,
      expect.objectContaining({
        plannedOn: "2026-12-03",
        plannedTime: "18:00",
        dueOn: "2026-12-05",
        dueTime: "09:30",
      }),
    );
  });

  it("answers 400, naming the field, for a time with no day", async () => {
    const planned = await post({ title: "x", planned_time: "18:00" });
    expect(planned.status).toBe(400);
    const body = (await planned.json()) as {
      error: { code: string; details: { fieldErrors: Record<string, string[]> } };
    };
    expect(body.error.code).toBe("validation_failed");
    expect(body.error.details.fieldErrors.planned_time).toBeDefined();

    expect((await post({ title: "x", due_time: "18:00" })).status).toBe(400);
    expect((await post({ title: "x", planned_on: "2026-12-03", planned_time: "24:00" })).status).toBe(
      400,
    );
    expect(createTaskMock).not.toHaveBeenCalled();
  });
});
