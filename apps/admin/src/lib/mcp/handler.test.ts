import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getInfra: vi.fn(),
  handleMcpRequest: vi.fn(),
}));

vi.mock("@/lib/api/door", () => ({ getInfra: mocks.getInfra }));
// Passthrough spy: the real pipeline answers, and the wiring it receives is
// inspectable. A route that forgot a dep would still answer 200/404 here.
vi.mock("@027apps/core/mcp/server.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@027apps/core/mcp/server.js")>();
  mocks.handleMcpRequest.mockImplementation(actual.handleMcpRequest);
  return { ...actual, handleMcpRequest: mocks.handleMcpRequest };
});

import { handleMcpRoute } from "./handler";

const initialize = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "vitest", version: "1" } },
};

function infra(authResult: unknown) {
  return {
    pool: { query: vi.fn(async () => ({ rows: [] })) },
    auth: vi.fn(async () => authResult),
    deps: {
      rateLimitStorage: { increment: vi.fn(async () => ({ count: 1 })) },
      logger: vi.fn(),
      maintenanceMode: vi.fn(async () => false),
      afterWrite: vi.fn(async () => undefined),
    },
  };
}

function request(method: string, path: string): Request {
  return new Request(`http://localhost${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: "Bearer 027_svc_fixture",
    },
    ...(method === "POST" ? { body: JSON.stringify(initialize) } : {}),
  });
}

beforeEach(() => {
  mocks.getInfra.mockReset();
  mocks.handleMcpRequest.mockClear();
});

describe("admin MCP route", () => {
  it("answers an MCP 401, not a login redirect, when no key resolves", async () => {
    mocks.getInfra.mockResolvedValue(infra({ kind: "anon" }));

    const response = await handleMcpRoute(request("POST", "/mcp"));

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
    expect(response.headers.get("location")).toBeNull();
    const body = await response.json();
    expect(body.jsonrpc).toBe("2.0");
    expect(body.error.data.request_id).toEqual(expect.any(String));
  });

  it("answers the same 404 for a module that is not exposed or not granted", async () => {
    mocks.getInfra.mockResolvedValue(
      infra({ kind: "service", keyId: "key-1", scopes: ["modules:read"], roleCap: "admin" }),
    );

    const hidden = await handleMcpRoute(request("POST", "/mcp/notnow"), "notnow");
    const unknown = await handleMcpRoute(request("POST", "/mcp/nope"), "nope");

    expect(hidden.status).toBe(404);
    expect(unknown.status).toBe(404);
    const hiddenBody = await hidden.json();
    const unknownBody = await unknown.json();
    // One shape for every cause; only the correlation id differs per request.
    expect(hiddenBody.error).toMatchObject({ code: unknownBody.error.code, message: unknownBody.error.message });
  });

  it("rejects GET before touching infrastructure", async () => {
    const response = await handleMcpRoute(request("GET", "/mcp"));

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
    expect(mocks.getInfra).not.toHaveBeenCalled();
  });
});

describe("admin MCP administration plane", () => {
  const listTools = {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
    params: {},
  };

  function listToolsRequest(path: string): Request {
    return new Request(`http://localhost${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: "Bearer 027_svc_fixture",
      },
      body: JSON.stringify(listTools),
    });
  }

  it("serves /mcp/admin to an instance key with an admin role and publishes no tools yet", async () => {
    mocks.getInfra.mockResolvedValue(
      infra({ kind: "service", keyId: "key-1", scopes: ["modules:read"], roleCap: "admin" }),
    );

    const response = await handleMcpRoute(listToolsRequest("/mcp/admin"), "admin");

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.result.tools).toEqual([]);
  });

  it("answers the uniform 404 to a delegated key, even one carrying an admin role", async () => {
    mocks.getInfra.mockResolvedValue(
      infra({
        kind: "delegated",
        keyId: "key-2",
        scopes: ["modules:read"],
        roleCap: "admin",
        userId: "u-1",
      }),
    );

    const response = await handleMcpRoute(listToolsRequest("/mcp/admin"), "admin");

    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body.error).toMatchObject({ code: -32601, message: "Not found" });
  });
});

describe("admin MCP write parity with the REST door", () => {
  it("answers the door's 503 while the instance is in maintenance", async () => {
    const wired = infra({ kind: "service", keyId: "key-1", scopes: ["modules:read"], roleCap: "admin" });
    wired.deps.maintenanceMode.mockResolvedValue(true);
    mocks.getInfra.mockResolvedValue(wired);

    const response = await handleMcpRoute(request("POST", "/mcp"));

    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error).toMatchObject({ message: "Service under maintenance", data: { code: "maintenance" } });
    expect(wired.deps.rateLimitStorage.increment).toHaveBeenCalledTimes(1);
  });

  it("hands the server the door's maintenance, outbox, key budget and store", async () => {
    const wired = infra({ kind: "service", keyId: "key-1", scopes: ["modules:read"], roleCap: "admin" });
    mocks.getInfra.mockResolvedValue(wired);

    await handleMcpRoute(request("POST", "/mcp"));

    const wiring = mocks.handleMcpRequest.mock.calls.at(-1)?.[2];
    expect(wiring.maintenanceMode).toBe(wired.deps.maintenanceMode);
    expect(wiring.afterWrite).toBe(wired.deps.afterWrite);
    expect(wiring.rateLimitStorage).toBe(wired.deps.rateLimitStorage);
    expect(wiring.rateLimitPerMinute).toBeTypeOf("function");
    expect(wiring.idempotency).toBeTypeOf("object");
    // No settings row: the catalog default (30) is the API-key budget.
    await expect(wiring.rateLimitPerMinute()).resolves.toBe(30);
  });
});
