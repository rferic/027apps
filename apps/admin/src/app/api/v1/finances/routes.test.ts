import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { GET as listMembers, POST as inviteMember } from "./accounts/[id]/members/route";
import { DELETE as removeMember, PATCH as changeRole } from "./accounts/[id]/members/[memberId]/route";
import { POST as leaveAccount } from "./accounts/[id]/leave/route";

/**
 * Finances member routes at the door: reads need `finanzas:read`, writes need
 * `finanzas:read_write`, and the handlers delegate the rules to the module.
 */
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const service = vi.hoisted(() => ({
  listMembers: vi.fn(),
  inviteMember: vi.fn(),
  changeMemberRole: vi.fn(),
  removeMember: vi.fn(),
  leaveAccount: vi.fn(),
}));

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

vi.mock("@027apps/finanzas/service.js", () => service);

function request(path: string, method = "GET", body?: unknown): Request {
  return new Request(`http://localhost/api/v1/finances${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function params<T extends Record<string, string>>(value: T): { params: Promise<T> } {
  return { params: Promise.resolve(value) };
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["finanzas:read", "finanzas:read_write"];
  service.listMembers.mockResolvedValue([]);
  service.inviteMember.mockResolvedValue({
    message: "If that person has an account, they are now a member.",
  });
  service.changeMemberRole.mockResolvedValue({ id: MEMBER, role: "owner" });
});

describe("Finances member routes", () => {
  it("answers 401 to an anonymous caller and 403 without the module scopes", async () => {
    infra.caller = { kind: "anon" };
    expect((await listMembers(request(`/accounts/${ACCOUNT}/members`), params({ id: ACCOUNT }))).status).toBe(401);
    infra.caller = session;
    infra.scopes = null;
    expect((await listMembers(request(`/accounts/${ACCOUNT}/members`), params({ id: ACCOUNT }))).status).toBe(403);
    infra.scopes = ["finanzas:read"];
    expect(
      (await inviteMember(request(`/accounts/${ACCOUNT}/members`, "POST", { email: "a@b.c" }), params({ id: ACCOUNT }))).status,
    ).toBe(403);
    expect(service.inviteMember).not.toHaveBeenCalled();
  });

  it("lists members with finanzas:read", async () => {
    const response = await listMembers(
      request(`/accounts/${ACCOUNT}/members`),
      params({ id: ACCOUNT }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ members: [] });
    expect(service.listMembers).toHaveBeenCalledWith(expect.anything(), session.userId, ACCOUNT);
  });

  it("invites by email with read_write and returns the generic message", async () => {
    const response = await inviteMember(
      request(`/accounts/${ACCOUNT}/members`, "POST", { email: "Ana@Test.local", role: "viewer" }),
      params({ id: ACCOUNT }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      message: "If that person has an account, they are now a member.",
    });
    expect(service.inviteMember).toHaveBeenCalledWith(expect.anything(), session.userId, ACCOUNT, {
      email: "Ana@Test.local",
      role: "viewer",
    });
  });

  it("rejects a malformed email or role before calling the module", async () => {
    const badEmail = await inviteMember(
      request(`/accounts/${ACCOUNT}/members`, "POST", { email: "not-an-email" }),
      params({ id: ACCOUNT }),
    );
    expect(badEmail.status).toBe(400);
    await expect(badEmail.json()).resolves.toMatchObject({
      error: { code: "validation_failed", details: { fieldErrors: { email: expect.any(Array) } } },
    });
    const badRole = await inviteMember(
      request(`/accounts/${ACCOUNT}/members`, "POST", { email: "a@b.c", role: "admin" }),
      params({ id: ACCOUNT }),
    );
    expect(badRole.status).toBe(400);
    await expect(badRole.json()).resolves.toMatchObject({
      error: { code: "validation_failed", details: { fieldErrors: { role: expect.any(Array) } } },
    });
    expect(service.inviteMember).not.toHaveBeenCalled();
  });

  it("requires finanzas:read_write for role changes, removals and leave", async () => {
    infra.scopes = ["finanzas:read"];
    expect(
      (
        await changeRole(
          request(`/accounts/${ACCOUNT}/members/${MEMBER}`, "PATCH", { role: "owner" }),
          params({ id: ACCOUNT, memberId: MEMBER }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await removeMember(
          request(`/accounts/${ACCOUNT}/members/${MEMBER}`, "DELETE"),
          params({ id: ACCOUNT, memberId: MEMBER }),
        )
      ).status,
    ).toBe(403);
    expect(
      (await leaveAccount(request(`/accounts/${ACCOUNT}/leave`, "POST"), params({ id: ACCOUNT })))
        .status,
    ).toBe(403);
    expect(service.changeMemberRole).not.toHaveBeenCalled();
    expect(service.removeMember).not.toHaveBeenCalled();
    expect(service.leaveAccount).not.toHaveBeenCalled();

    infra.scopes = ["finanzas:read", "finanzas:read_write"];
    const malformed = await changeRole(
      request(`/accounts/${ACCOUNT}/members/${MEMBER}`, "PATCH", { role: "admin" }),
      params({ id: ACCOUNT, memberId: MEMBER }),
    );
    expect(malformed.status).toBe(400);
    await expect(malformed.json()).resolves.toMatchObject({
      error: { code: "validation_failed", details: { fieldErrors: { role: expect.any(Array) } } },
    });
  });

  it("changes role, removes and leaves under read_write", async () => {
    const patched = await changeRole(
      request(`/accounts/${ACCOUNT}/members/${MEMBER}`, "PATCH", { role: "owner" }),
      params({ id: ACCOUNT, memberId: MEMBER }),
    );
    expect(patched.status).toBe(200);
    expect(service.changeMemberRole).toHaveBeenCalledWith(
      expect.anything(),
      session.userId,
      ACCOUNT,
      MEMBER,
      "owner",
    );

    const removed = await removeMember(
      request(`/accounts/${ACCOUNT}/members/${MEMBER}`, "DELETE"),
      params({ id: ACCOUNT, memberId: MEMBER }),
    );
    expect(removed.status).toBe(204);
    expect(service.removeMember).toHaveBeenCalledWith(
      expect.anything(),
      session.userId,
      ACCOUNT,
      MEMBER,
    );

    const left = await leaveAccount(
      request(`/accounts/${ACCOUNT}/leave`, "POST"),
      params({ id: ACCOUNT }),
    );
    expect(left.status).toBe(204);
    expect(service.leaveAccount).toHaveBeenCalledWith(expect.anything(), session.userId, ACCOUNT);
  });
});
