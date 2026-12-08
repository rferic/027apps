import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { DELETE, GET, PATCH } from "./route";

/**
 * The task routes through the real door (M1): a malformed id and a date that
 * is not in the calendar must answer 4xx, never the 500 a PostgreSQL cast error
 * used to produce.
 */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const getTaskMock = vi.fn();
const listOccurrencesMock = vi.fn();
const updateTaskMock = vi.fn();
const deleteTaskMock = vi.fn();

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: { query: async () => ({ rows: [] }) } },
  }),
  runInTransaction: vi.fn(),
}));

vi.mock("@027apps/todo/domain/tasks.js", () => ({
  deleteTask: (...args: unknown[]) => deleteTaskMock(...args),
  getTask: (...args: unknown[]) => getTaskMock(...args),
  listOccurrences: (...args: unknown[]) => listOccurrencesMock(...args),
  updateTask: (...args: unknown[]) => updateTaskMock(...args),
}));

const TASK = "22222222-2222-4222-8222-222222222222";

function params(id = TASK): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["tasks:read", "tasks:write"];
  getTaskMock.mockResolvedValue({ id: TASK });
  listOccurrencesMock.mockResolvedValue([]);
  updateTaskMock.mockResolvedValue({ id: TASK });
});

describe("GET /api/v1/notnow/tasks/{id}", () => {
  it("answers 401 to an anonymous caller", async () => {
    infra.caller = { kind: "anon" };
    const response = await GET(new Request(`http://localhost/api/v1/notnow/tasks/${TASK}`), params());
    expect(response.status).toBe(401);
    expect(getTaskMock).not.toHaveBeenCalled();
  });

  it("answers 403 when the module is not granted", async () => {
    infra.scopes = null;
    const response = await GET(new Request(`http://localhost/api/v1/notnow/tasks/${TASK}`), params());
    expect(response.status).toBe(403);
    expect(getTaskMock).not.toHaveBeenCalled();
  });

  it("answers 404 for an id that is not a uuid, before touching the domain", async () => {
    const response = await GET(new Request("http://localhost/api/v1/notnow/tasks/not-a-uuid"), params("not-a-uuid"));
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
    expect(getTaskMock).not.toHaveBeenCalled();
  });

  it("still answers 404 when the domain does not find the task", async () => {
    const { TodoDomainError } = await import("@027apps/todo/domain/errors.js");
    getTaskMock.mockRejectedValue(new TodoDomainError("not_found", "task not found"));
    const response = await GET(new Request(`http://localhost/api/v1/notnow/tasks/${TASK}`), params());
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
  });
});

describe("PATCH /api/v1/notnow/tasks/{id}", () => {
  function patch(body: unknown, id = TASK): Promise<Response> {
    return PATCH(
      new Request(`http://localhost/api/v1/notnow/tasks/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
      params(id),
    );
  }

  it("answers 400 for a calendar date that does not exist", async () => {
    const response = await patch({ due_on: "2026-02-31" });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(updateTaskMock).not.toHaveBeenCalled();
  });

  it("refuses category_id as an unknown field", async () => {
    const response = await patch({ category_id: "22222222-2222-4222-8222-222222222222" });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(updateTaskMock).not.toHaveBeenCalled();
  });

  it("answers 404 for a malformed id even with a valid body", async () => {
    const response = await patch({ due_on: "2026-02-28" }, "not-a-uuid");
    expect(response.status).toBe(404);
    expect(updateTaskMock).not.toHaveBeenCalled();
  });

  it("accepts the 28th of February", async () => {
    const response = await patch({ due_on: "2026-02-28" });
    expect(response.status).toBe(200);
    expect(updateTaskMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), TASK, {
      dueOn: "2026-02-28",
      dueTime: undefined,
      plannedOn: undefined,
      plannedTime: undefined,
      repeatUntil: undefined,
      title: undefined,
      notes: undefined,
      power: undefined,
    });
  });

  it("accepts a repeat-until date and refuses one outside the calendar", async () => {
    const response = await patch({ repeat_until: "2026-12-31" });
    expect(response.status).toBe(200);
    expect(updateTaskMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      TASK,
      expect.objectContaining({ repeatUntil: "2026-12-31" }),
    );

    expect((await patch({ repeat_until: "2026-02-31" })).status).toBe(400);
    await expect(
      (await patch({ repeat_until: "2026-02-31" })).json(),
    ).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(updateTaskMock).toHaveBeenCalledTimes(1);
  });

  it("passes a plan and a deadline time to the domain and refuses a bad time", async () => {    const response = await patch({
      planned_on: "2026-12-03",
      planned_time: "18:00",
      due_on: "2026-12-05",
      due_time: "09:30",
    });
    expect(response.status).toBe(200);
    expect(updateTaskMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      TASK,
      expect.objectContaining({
        plannedOn: "2026-12-03",
        plannedTime: "18:00",
        dueOn: "2026-12-05",
        dueTime: "09:30",
      }),
    );

    expect((await patch({ planned_on: "2026-12-03", planned_time: "18:60" })).status).toBe(400);
    expect(updateTaskMock).toHaveBeenCalledTimes(1);

    // A time alone is the domain's call: the row may already have the day, so
    // the edge lets it through instead of inventing a 400.
    expect((await patch({ due_time: "18:00" })).status).toBe(200);
    expect(updateTaskMock).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      TASK,
      expect.objectContaining({ dueTime: "18:00" }),
    );
  });
});

describe("DELETE /api/v1/notnow/tasks/{id}", () => {
  it("answers 404 for a malformed id instead of a 500", async () => {
    const response = await DELETE(
      new Request("http://localhost/api/v1/notnow/tasks/not-a-uuid", { method: "DELETE" }),
      params("not-a-uuid"),
    );
    expect(response.status).toBe(404);
    expect(deleteTaskMock).not.toHaveBeenCalled();
  });
});
