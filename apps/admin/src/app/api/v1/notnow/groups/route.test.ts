import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { GET, POST } from "./route";

/**
 * The group list and creation at the door: read needs `groups:read`, creation
 * needs `groups:write`, the body is strict, and the caller's profile timezone
 * seeds a group only when the body does not name one.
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

const listGroupsMock = vi.fn();
const createGroupMock = vi.fn();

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
  createGroup: (...args: unknown[]) => createGroupMock(...args),
  listGroups: (...args: unknown[]) => listGroupsMock(...args),
}));

const GROUP = "11111111-1111-4111-8111-111111111111";

function request(url: string, init?: RequestInit): Request {
  return new Request(`http://localhost${url}`, init);
}

function post(body: unknown): Promise<Response> {
  return POST(
    request("/api/v1/notnow/groups", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["groups:read", "groups:write"];
  listGroupsMock.mockResolvedValue([{ id: GROUP }]);
  createGroupMock.mockResolvedValue({ id: GROUP });
});

describe("GET /api/v1/notnow/groups", () => {
  it("answers 401 to an anonymous caller", async () => {
    infra.caller = { kind: "anon" };
    const response = await GET(request("/api/v1/notnow/groups"));
    expect(response.status).toBe(401);
    expect(listGroupsMock).not.toHaveBeenCalled();
  });

  it("answers 403 without groups:read", async () => {
    infra.scopes = ["groups:write"];
    const response = await GET(request("/api/v1/notnow/groups"));
    expect(response.status).toBe(403);
    expect(listGroupsMock).not.toHaveBeenCalled();
  });

  it("lists the caller's groups", async () => {
    const response = await GET(request("/api/v1/notnow/groups"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ groups: [{ id: GROUP }] });
    expect(listGroupsMock).toHaveBeenCalledWith(expect.anything(), {
      userId: session.userId,
      role: "user",
    });
  });
});

describe("POST /api/v1/notnow/groups", () => {
  it("answers 403 without groups:write", async () => {
    infra.scopes = ["groups:read"];
    const response = await post({ name: "Casa" });
    expect(response.status).toBe(403);
    expect(createGroupMock).not.toHaveBeenCalled();
  });

  it("answers 400 for a missing name, before touching the domain", async () => {
    const response = await post({});
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(createGroupMock).not.toHaveBeenCalled();
  });

  it("refuses an unknown field", async () => {
    const response = await post({ name: "Casa", category_id: GROUP });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(createGroupMock).not.toHaveBeenCalled();
  });

  it("seeds the group with the caller's profile timezone when the body omits one", async () => {
    const response = await post({ name: "Casa" });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ group: { id: GROUP } });
    expect(createGroupMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      name: "Casa",
      timezone: "Europe/Madrid",
      powerEnabled: undefined,
      powerPeriod: undefined,
    });
  });

  it("keeps an explicit timezone and the power settings", async () => {
    const response = await post({
      name: "Casa",
      timezone: "America/Bogota",
      power_enabled: true,
      power_period: "weekly",
    });
    expect(response.status).toBe(200);
    expect(createGroupMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      name: "Casa",
      timezone: "America/Bogota",
      powerEnabled: true,
      powerPeriod: "weekly",
    });
  });
});
