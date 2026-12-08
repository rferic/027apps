import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { DELETE } from "./route";

/** Removing a member used to cast the segment to uuid and fail as a 500 (M1). */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const removeMemberMock = vi.fn();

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
  removeMember: (...args: unknown[]) => removeMemberMock(...args),
}));

const GROUP = "11111111-1111-4111-8111-111111111111";
const MEMBER = "44444444-4444-4444-8444-444444444444";

function params(id = GROUP, userId = MEMBER): { params: Promise<{ id: string; userId: string }> } {
  return { params: Promise.resolve({ id, userId }) };
}

function request(id: string, userId: string): Request {
  return new Request(`http://localhost/api/v1/notnow/groups/${id}/members/${userId}`, { method: "DELETE" });
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["groups:read", "groups:write"];
  removeMemberMock.mockResolvedValue([]);
});

describe("DELETE /api/v1/notnow/groups/{id}/members/{userId}", () => {
  it("answers 404 for a member id that is not a uuid", async () => {
    const response = await DELETE(request(GROUP, "not-a-uuid"), params(GROUP, "not-a-uuid"));
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
    expect(removeMemberMock).not.toHaveBeenCalled();
  });

  it("answers 404 for a group id that is not a uuid", async () => {
    const response = await DELETE(request("not-a-uuid", MEMBER), params("not-a-uuid", MEMBER));
    expect(response.status).toBe(404);
    expect(removeMemberMock).not.toHaveBeenCalled();
  });

  it("removes the member when both ids are uuids", async () => {
    const response = await DELETE(request(GROUP, MEMBER), params());
    expect(response.status).toBe(200);
    expect(removeMemberMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), GROUP, MEMBER);
  });
});
