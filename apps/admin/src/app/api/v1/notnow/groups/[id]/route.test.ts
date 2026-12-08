import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { DELETE, GET, PATCH } from "./route";

/** One group: read with its members, patch the owner fields, delete the group. */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const getGroupMock = vi.fn();
const listMembersMock = vi.fn();
const updateGroupMock = vi.fn();
const deleteGroupMock = vi.fn();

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
  deleteGroup: (...args: unknown[]) => deleteGroupMock(...args),
  getGroup: (...args: unknown[]) => getGroupMock(...args),
  listMembers: (...args: unknown[]) => listMembersMock(...args),
  updateGroup: (...args: unknown[]) => updateGroupMock(...args),
}));

const GROUP = "11111111-1111-4111-8111-111111111111";

function params(id = GROUP): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function request(id = GROUP, init?: RequestInit): Request {
  return new Request(`http://localhost/api/v1/notnow/groups/${id}`, init);
}

function patch(body: unknown, id = GROUP): Promise<Response> {
  return PATCH(request(id, { method: "PATCH", body: JSON.stringify(body) }), params(id));
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["groups:read", "groups:write"];
  getGroupMock.mockResolvedValue({ id: GROUP });
  listMembersMock.mockResolvedValue([{ userId: session.userId, role: "owner" }]);
  updateGroupMock.mockResolvedValue({ id: GROUP, name: "Casa" });
  deleteGroupMock.mockResolvedValue(undefined);
});

describe("GET /api/v1/notnow/groups/{id}", () => {
  it("answers 404 for a group id that is not a uuid", async () => {
    const response = await GET(request("not-a-uuid"), params("not-a-uuid"));
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
    expect(getGroupMock).not.toHaveBeenCalled();
  });

  it("answers 404 when the domain does not find the group", async () => {
    const { TodoDomainError } = await import("@027apps/todo/domain/errors.js");
    getGroupMock.mockRejectedValue(new TodoDomainError("not_found", "group not found"));
    const response = await GET(request(), params());
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
  });

  it("returns the group and its members", async () => {
    const response = await GET(request(), params());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      group: { id: GROUP },
      members: [{ userId: session.userId, role: "owner" }],
    });
    expect(getGroupMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), GROUP);
    expect(listMembersMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), GROUP);
  });
});

describe("PATCH /api/v1/notnow/groups/{id}", () => {
  it("answers 403 without groups:write", async () => {
    infra.scopes = ["groups:read"];
    const response = await patch({ name: "Casa" });
    expect(response.status).toBe(403);
    expect(updateGroupMock).not.toHaveBeenCalled();
  });

  it("answers 400 for an unknown field", async () => {
    const response = await patch({ category_id: GROUP });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(updateGroupMock).not.toHaveBeenCalled();
  });

  it("answers 404 for a malformed id even with a valid body", async () => {
    const response = await patch({ name: "Casa" }, "not-a-uuid");
    expect(response.status).toBe(404);
    expect(updateGroupMock).not.toHaveBeenCalled();
  });

  it("maps the body fields to the domain input", async () => {
    const response = await patch({
      name: "Casa",
      timezone: "Europe/Madrid",
      power_enabled: true,
      power_period: "monthly",
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ group: { id: GROUP, name: "Casa" } });
    expect(updateGroupMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), GROUP, {
      name: "Casa",
      timezone: "Europe/Madrid",
      powerEnabled: true,
      powerPeriod: "monthly",
    });
  });
});

describe("DELETE /api/v1/notnow/groups/{id}", () => {
  it("answers 404 for a malformed id", async () => {
    const response = await DELETE(request("not-a-uuid", { method: "DELETE" }), params("not-a-uuid"));
    expect(response.status).toBe(404);
    expect(deleteGroupMock).not.toHaveBeenCalled();
  });

  it("reports the deletion", async () => {
    const response = await DELETE(request(GROUP, { method: "DELETE" }), params());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ deleted: true });
    expect(deleteGroupMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), GROUP);
  });
});
