import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import { POST } from "./route";

/** Taking a free task: the domain decides, the door keeps the envelope. */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const claimTaskMock = vi.fn();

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
  claimTask: (...args: unknown[]) => claimTaskMock(...args),
}));

const TASK = "22222222-2222-4222-8222-222222222222";

function params(id = TASK): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function request(id = TASK): Request {
  return new Request(`http://localhost/api/v1/notnow/tasks/${id}/claim`, { method: "POST" });
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["tasks:write"];
  claimTaskMock.mockResolvedValue({ id: TASK, assigneeId: session.userId });
});

describe("POST /api/v1/notnow/tasks/{id}/claim", () => {
  it("answers 401 to an anonymous caller", async () => {
    infra.caller = { kind: "anon" };
    const response = await POST(request(), params());
    expect(response.status).toBe(401);
    expect(claimTaskMock).not.toHaveBeenCalled();
  });

  it("answers 403 without tasks:write", async () => {
    infra.scopes = ["tasks:read"];
    const response = await POST(request(), params());
    expect(response.status).toBe(403);
    expect(claimTaskMock).not.toHaveBeenCalled();
  });

  it("answers 404 for a task id that is not a uuid", async () => {
    const response = await POST(request("not-a-uuid"), params("not-a-uuid"));
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
    expect(claimTaskMock).not.toHaveBeenCalled();
  });

  it("answers 409 with the domain code when somebody took it first", async () => {
    claimTaskMock.mockRejectedValue(
      new TodoDomainError("already_assigned", "somebody took it first"),
    );
    const response = await POST(request(), params());
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "conflict", details: { code: "already_assigned" } },
    });
  });

  it("returns the claimed task", async () => {
    const response = await POST(request(), params());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      task: { id: TASK, assigneeId: session.userId },
    });
    expect(claimTaskMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), TASK);
  });
});
