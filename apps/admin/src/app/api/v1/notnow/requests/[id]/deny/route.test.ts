import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import { POST } from "./route";

/** Denying a request leaves the task with its holder. */

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const denyRequestMock = vi.fn();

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
  denyRequest: (...args: unknown[]) => denyRequestMock(...args),
}));

const REQUEST = "55555555-5555-4555-8555-555555555555";

function params(id = REQUEST): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function request(id = REQUEST): Request {
  return new Request(`http://localhost/api/v1/notnow/requests/${id}/deny`, { method: "POST" });
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["tasks:write"];
  denyRequestMock.mockResolvedValue({ id: REQUEST, state: "denied" });
});

describe("POST /api/v1/notnow/requests/{id}/deny", () => {
  it("answers 404 for a request id that is not a uuid", async () => {
    const response = await POST(request("not-a-uuid"), params("not-a-uuid"));
    expect(response.status).toBe(404);
    expect(denyRequestMock).not.toHaveBeenCalled();
  });

  it("answers 403 when the caller is not the holder", async () => {
    denyRequestMock.mockRejectedValue(
      new TodoDomainError("not_assignee", "only the holder answers a request"),
    );
    const response = await POST(request(), params());
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "insufficient_scope", details: { code: "not_assignee" } },
    });
  });

  it("denies the request and returns it", async () => {
    const response = await POST(request(), params());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      request: { id: REQUEST, state: "denied" },
    });
    expect(denyRequestMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), REQUEST);
  });
});
