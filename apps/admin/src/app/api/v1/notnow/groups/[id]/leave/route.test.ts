import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { POST } from "./route";

/** Leaving needs nothing from the body: the caller is the member who leaves. */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const leaveGroupMock = vi.fn();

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

vi.mock("@027apps/todo/domain/groups.js", () => ({
  leaveGroup: (...args: unknown[]) => leaveGroupMock(...args),
}));

const GROUP = "11111111-1111-4111-8111-111111111111";

function params(id = GROUP): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function request(id: string): Request {
  return new Request(`http://localhost/api/v1/notnow/groups/${id}/leave`, { method: "POST" });
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["groups:read", "groups:write"];
  leaveGroupMock.mockResolvedValue(undefined);
});

describe("POST /api/v1/notnow/groups/{id}/leave", () => {
  it("answers 404 for a group id that is not a uuid", async () => {
    const response = await POST(request("not-a-uuid"), params("not-a-uuid"));
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
    expect(leaveGroupMock).not.toHaveBeenCalled();
  });

  it("leaves with 204 and no body when the id is a uuid", async () => {
    const response = await POST(request(GROUP), params());
    expect(response.status).toBe(204);
    await expect(response.text()).resolves.toBe("");
    expect(leaveGroupMock).toHaveBeenCalledWith(
      expect.anything(),
      { userId: session.userId, role: "user" },
      GROUP,
    );
  });
});
