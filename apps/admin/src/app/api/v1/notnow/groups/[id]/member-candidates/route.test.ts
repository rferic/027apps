import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { GET } from "./route";

/**
 * The owner's picker feeds the add-member form, so it needs the same scope as
 * adding a member (`groups:write`), not the read every member already has (L4).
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

const memberCandidatesMock = vi.fn();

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
  memberCandidates: (...args: unknown[]) => memberCandidatesMock(...args),
}));

const GROUP = "11111111-1111-4111-8111-111111111111";

function params(id = GROUP): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function request(id = GROUP, q = "ana"): Request {
  return new Request(`http://localhost/api/v1/notnow/groups/${id}/member-candidates?q=${q}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["groups:write"];
  memberCandidatesMock.mockResolvedValue([]);
});

describe("GET /api/v1/notnow/groups/{id}/member-candidates", () => {
  it("answers 404 for a group id that is not a uuid", async () => {
    const response = await GET(request("not-a-uuid"), params("not-a-uuid"));
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
    expect(memberCandidatesMock).not.toHaveBeenCalled();
  });

  it("answers 403 with only groups:read, the scope every member has", async () => {
    infra.scopes = ["groups:read"];
    const response = await GET(request(), params());
    expect(response.status).toBe(403);
    expect(memberCandidatesMock).not.toHaveBeenCalled();
  });

  it("lists candidates for the owner with groups:write", async () => {
    memberCandidatesMock.mockResolvedValue([{ id: "luis", name: "Luis" }]);
    const response = await GET(request(), params());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ candidates: [{ id: "luis", name: "Luis" }] });
    expect(memberCandidatesMock).toHaveBeenCalledWith(
      expect.anything(),
      { userId: session.userId, role: "user" },
      GROUP,
      "ana",
    );
  });
});
