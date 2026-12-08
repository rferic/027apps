import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import { POST } from "./route";

/** Releasing a task: only its holder, and only while it is pending. */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const releaseTaskMock = vi.fn();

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
  releaseTask: (...args: unknown[]) => releaseTaskMock(...args),
}));

const TASK = "22222222-2222-4222-8222-222222222222";

function params(id = TASK): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function request(id = TASK): Request {
  return new Request(`http://localhost/api/v1/notnow/tasks/${id}/release`, { method: "POST" });
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["tasks:write"];
  releaseTaskMock.mockResolvedValue({ id: TASK, assigneeId: null });
});

describe("POST /api/v1/notnow/tasks/{id}/release", () => {
  it("answers 403 when the caller is not the holder", async () => {
    releaseTaskMock.mockRejectedValue(
      new TodoDomainError("not_assignee", "only the holder releases a task"),
    );
    const response = await POST(request(), params());
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "insufficient_scope", details: { code: "not_assignee" } },
    });
  });

  it("answers 409 when the task is already done", async () => {
    releaseTaskMock.mockRejectedValue(new TodoDomainError("task_done", "the task is already done"));
    const response = await POST(request(), params());
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "conflict" } });
  });

  it("answers 404 for a task id that is not a uuid", async () => {
    const response = await POST(request("not-a-uuid"), params("not-a-uuid"));
    expect(response.status).toBe(404);
    expect(releaseTaskMock).not.toHaveBeenCalled();
  });

  it("returns the released task", async () => {
    const response = await POST(request(), params());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ task: { id: TASK, assigneeId: null } });
    expect(releaseTaskMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), TASK);
  });
});
