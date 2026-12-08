import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { GET, POST } from "./route";

/** The members of a group: list with groups:read, add with groups:write. */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const listMembersMock = vi.fn();
const addMemberMock = vi.fn();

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
  addMember: (...args: unknown[]) => addMemberMock(...args),
  listMembers: (...args: unknown[]) => listMembersMock(...args),
}));

const GROUP = "11111111-1111-4111-8111-111111111111";
const MEMBER = "44444444-4444-4444-8444-444444444444";

function params(id = GROUP): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function request(id = GROUP, init?: RequestInit): Request {
  return new Request(`http://localhost/api/v1/notnow/groups/${id}/members`, init);
}

function post(body: unknown, id = GROUP): Promise<Response> {
  return POST(request(id, { method: "POST", body: JSON.stringify(body) }), params(id));
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["groups:read", "groups:write"];
  listMembersMock.mockResolvedValue([{ userId: MEMBER, role: "member" }]);
  addMemberMock.mockResolvedValue([{ userId: MEMBER, role: "member" }]);
});

describe("GET /api/v1/notnow/groups/{id}/members", () => {
  it("answers 404 for a group id that is not a uuid", async () => {
    const response = await GET(request("not-a-uuid"), params("not-a-uuid"));
    expect(response.status).toBe(404);
    expect(listMembersMock).not.toHaveBeenCalled();
  });

  it("lists the members", async () => {
    const response = await GET(request(), params());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      members: [{ userId: MEMBER, role: "member" }],
    });
    expect(listMembersMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), GROUP);
  });
});

describe("POST /api/v1/notnow/groups/{id}/members", () => {
  it("answers 400 when user_id is not a uuid", async () => {
    const response = await post({ user_id: "not-a-uuid" });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(addMemberMock).not.toHaveBeenCalled();
  });

  it("answers 400 for an unknown field", async () => {
    const response = await post({ user_id: MEMBER, role: "owner" });
    expect(response.status).toBe(400);
    expect(addMemberMock).not.toHaveBeenCalled();
  });

  it("adds the member and returns the refreshed list", async () => {
    const response = await post({ user_id: MEMBER });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      members: [{ userId: MEMBER, role: "member" }],
    });
    expect(addMemberMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      GROUP,
      MEMBER,
    );
  });
});
