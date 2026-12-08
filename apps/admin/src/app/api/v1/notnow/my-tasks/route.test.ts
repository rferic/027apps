import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { GET } from "./route";

/**
 * «My tasks» reads every group the caller belongs to, so it needs `tasks:read`
 * and nothing more: the domain still narrows by membership and by assignee.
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

const listMyTasksMock = vi.fn();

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
  listMyTasks: (...args: unknown[]) => listMyTasksMock(...args),
}));

function request(): Request {
  return new Request("http://localhost/api/v1/notnow/my-tasks");
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["tasks:read"];
  listMyTasksMock.mockResolvedValue([]);
});

describe("GET /api/v1/notnow/my-tasks", () => {
  it("answers 401 to an anonymous caller", async () => {
    infra.caller = { kind: "anon" };
    const response = await GET(request());
    expect(response.status).toBe(401);
    expect(listMyTasksMock).not.toHaveBeenCalled();
  });

  it("answers 403 when the module is not granted", async () => {
    infra.scopes = null;
    const response = await GET(request());
    expect(response.status).toBe(403);
    expect(listMyTasksMock).not.toHaveBeenCalled();
  });

  it("answers 403 with only groups:read", async () => {
    infra.scopes = ["groups:read"];
    const response = await GET(request());
    expect(response.status).toBe(403);
    expect(listMyTasksMock).not.toHaveBeenCalled();
  });

  it("lists my tasks with tasks:read", async () => {
    listMyTasksMock.mockResolvedValue([{ id: "task-1", groupName: "Casa" }]);
    const response = await GET(request());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      tasks: [{ id: "task-1", groupName: "Casa" }],
    });
    expect(listMyTasksMock).toHaveBeenCalledWith(expect.anything(), {
      userId: session.userId,
      role: "user",
    });
  });
});
