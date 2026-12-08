import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { GET } from "./route";

/** The request inbox: `direction` defaults to incoming and is strict. */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const listRequestsMock = vi.fn();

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

vi.mock("@027apps/todo/domain/requests.js", () => ({
  listRequests: (...args: unknown[]) => listRequestsMock(...args),
}));

function request(query = ""): Request {
  return new Request(`http://localhost/api/v1/notnow/requests${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["tasks:read"];
  listRequestsMock.mockResolvedValue([{ id: "req-1" }]);
});

describe("GET /api/v1/notnow/requests", () => {
  it("answers 401 to an anonymous caller", async () => {
    infra.caller = { kind: "anon" };
    const response = await GET(request());
    expect(response.status).toBe(401);
    expect(listRequestsMock).not.toHaveBeenCalled();
  });

  it("answers 403 without tasks:read", async () => {
    infra.scopes = ["groups:read"];
    const response = await GET(request());
    expect(response.status).toBe(403);
    expect(listRequestsMock).not.toHaveBeenCalled();
  });

  it("defaults to incoming", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ requests: [{ id: "req-1" }] });
    expect(listRequestsMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), "incoming");
  });

  it("passes outgoing through", async () => {
    const response = await GET(request("?direction=outgoing"));
    expect(response.status).toBe(200);
    expect(listRequestsMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), "outgoing");
  });

  it("answers 400 for a direction it does not know", async () => {
    const response = await GET(request("?direction=sideways"));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    expect(listRequestsMock).not.toHaveBeenCalled();
  });
});
