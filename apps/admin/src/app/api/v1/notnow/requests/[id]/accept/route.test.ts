import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import { POST } from "./route";

/** Accepting a request hands the task over; only the holder can answer. */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const acceptRequestMock = vi.fn();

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
  acceptRequest: (...args: unknown[]) => acceptRequestMock(...args),
}));

const REQUEST = "55555555-5555-4555-8555-555555555555";

function params(id = REQUEST): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function request(id = REQUEST): Request {
  return new Request(`http://localhost/api/v1/notnow/requests/${id}/accept`, { method: "POST" });
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["tasks:write"];
  acceptRequestMock.mockResolvedValue({ id: REQUEST, state: "accepted" });
});

describe("POST /api/v1/notnow/requests/{id}/accept", () => {
  it("answers 403 without tasks:write", async () => {
    infra.scopes = ["tasks:read"];
    const response = await POST(request(), params());
    expect(response.status).toBe(403);
    expect(acceptRequestMock).not.toHaveBeenCalled();
  });

  it("answers 404 for a request id that is not a uuid", async () => {
    const response = await POST(request("not-a-uuid"), params("not-a-uuid"));
    expect(response.status).toBe(404);
    expect(acceptRequestMock).not.toHaveBeenCalled();
  });

  it("answers 409 with the domain code when the request expired", async () => {
    acceptRequestMock.mockRejectedValue(
      new TodoDomainError("request_expired", "the request expired"),
    );
    const response = await POST(request(), params());
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "conflict", details: { code: "request_expired" } },
    });
  });

  it("accepts the request and returns it", async () => {
    const response = await POST(request(), params());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      request: { id: REQUEST, state: "accepted" },
    });
    expect(acceptRequestMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), REQUEST);
  });
});
