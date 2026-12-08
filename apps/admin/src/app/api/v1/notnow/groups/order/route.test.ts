import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { PATCH } from "./route";

/** The caller's own group order: strict body, every group once, no repeats. */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const reorderGroupsMock = vi.fn();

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
  reorderGroups: (...args: unknown[]) => reorderGroupsMock(...args),
}));

const ONE = "11111111-1111-4111-8111-111111111111";
const TWO = "22222222-2222-4222-8222-222222222222";

function patch(body: unknown): Promise<Response> {
  return PATCH(
    new Request("http://localhost/api/v1/notnow/groups/order", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["groups:write"];
  reorderGroupsMock.mockResolvedValue([{ id: TWO }, { id: ONE }]);
});

describe("PATCH /api/v1/notnow/groups/order", () => {
  it("answers 403 without groups:write", async () => {
    infra.scopes = ["groups:read"];
    const response = await patch({ group_ids: [ONE] });
    expect(response.status).toBe(403);
    expect(reorderGroupsMock).not.toHaveBeenCalled();
  });

  it("answers 400 for an empty list", async () => {
    const response = await patch({ group_ids: [] });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(reorderGroupsMock).not.toHaveBeenCalled();
  });

  it("answers 400 when a group repeats, before touching the domain", async () => {
    const response = await patch({ group_ids: [ONE, ONE] });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(reorderGroupsMock).not.toHaveBeenCalled();
  });

  it("passes the ids in the requested order", async () => {
    const response = await patch({ group_ids: [TWO, ONE] });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ groups: [{ id: TWO }, { id: ONE }] });
    expect(reorderGroupsMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), [TWO, ONE]);
  });
});
