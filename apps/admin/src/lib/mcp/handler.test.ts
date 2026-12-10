import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getInfra: vi.fn(),
  handleMcpRequest: vi.fn(),
  moduleMcpAccessForCaller: vi.fn(),
  loadModuleManifest: vi.fn(),
  adminMcpDeps: vi.fn(),
}));

vi.mock("@/lib/api/door", () => ({ getInfra: mocks.getInfra }));
// Passthrough spy: the real pipeline answers, and the wiring it receives is
// inspectable. A route that forgot a dep would still answer 200/404 here.
vi.mock("@027apps/core/mcp/server.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@027apps/core/mcp/server.js")>();
  mocks.handleMcpRequest.mockImplementation(actual.handleMcpRequest);
  return { ...actual, handleMcpRequest: mocks.handleMcpRequest };
});
// The catalogue is static (the manifest each package ships); access is the one
// piece that needs a database, so each test decides it explicitly.
vi.mock("@027apps/core/modules/service.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@027apps/core/modules/service.js")>();
  return { ...actual, moduleMcpAccessForCaller: mocks.moduleMcpAccessForCaller };
});
vi.mock("@/lib/modules", () => ({ loadModuleManifest: mocks.loadModuleManifest }));
// The admin plane's ports need the real settings pool, mailer and manifest
// loader; the route's wiring is what these tests inspect, not those adapters.
vi.mock("@/lib/mcp/admin-deps", () => ({ adminMcpDeps: mocks.adminMcpDeps }));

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
  mocks.moduleMcpAccessForCaller.mockReset();
  mocks.moduleMcpAccessForCaller.mockResolvedValue(null);
  mocks.loadModuleManifest.mockReset();
  mocks.adminMcpDeps.mockReset();
  mocks.adminMcpDeps.mockResolvedValue({ actions: { claim: vi.fn(), complete: vi.fn() } });
});

describe("admin MCP route", () => {
  it("answers an MCP 401, not a login redirect, when no key resolves", async () => {
    mocks.getInfra.mockResolvedValue(infra({ kind: "anon" }));

    const response = await handleMcpRoute(request("POST", "/mcp"));

    expect(response.status).toBe(401);
    // The challenge names where to authorize: that is how an MCP client
    // discovers the resource metadata before it retries.
    expect(response.headers.get("www-authenticate")).toBe(
      'Bearer resource_metadata="http://localhost/.well-known/oauth-protected-resource/mcp"',
    );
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

  it("serves /mcp/admin to an instance key with an admin role and publishes the catalogue", async () => {
    mocks.getInfra.mockResolvedValue(
      infra({
        kind: "service",
        keyId: "key-1",
        scopes: ["modules:read", "modules:manage", "users:read"],
        roleCap: "admin",
      }),
    );

    const response = await handleMcpRoute(listToolsRequest("/mcp/admin"), "admin");

    expect(response.status).toBe(200);
    const body = await response.json();
    const names = (body.result.tools as { name: string }[]).map((tool) => tool.name);
    // Role and scopes decide the listing: an admin key sees reads and writes it
    // may run, never the super-admin tools.
    expect(names).toEqual(
      expect.arrayContaining(["admin_list_users", "admin_list_modules", "admin_update_module"]),
    );
    expect(names).not.toContain("admin_maintenance_status");
    // Only the admin plane asks for the use cases and the audit trail.
    expect(mocks.adminMcpDeps).toHaveBeenCalledTimes(1);
  });

  it("wires the audit store the administration plane claims its rows in", async () => {
    mocks.getInfra.mockResolvedValue(
      infra({ kind: "service", keyId: "key-1", scopes: ["users:read"], roleCap: "admin" }),
    );

    await handleMcpRoute(listToolsRequest("/mcp/admin"), "admin");

    const wiring = mocks.handleMcpRequest.mock.calls.at(-1)?.[2];
    expect(wiring.admin).toBe(await mocks.adminMcpDeps.mock.results[0]?.value);
    expect(wiring.admin.actions).toBeTypeOf("object");
  });

  it("keeps the other planes free of the administration wiring", async () => {
    mocks.getInfra.mockResolvedValue(
      infra({ kind: "service", keyId: "key-1", scopes: ["modules:read"], roleCap: "admin" }),
    );

    await handleMcpRoute(listToolsRequest("/mcp"), undefined);

    expect(mocks.adminMcpDeps).not.toHaveBeenCalled();
    expect(mocks.handleMcpRequest.mock.calls.at(-1)?.[2].admin).toBeUndefined();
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

describe("admin MCP module slugs", () => {
  /** The manifest the package ships, so the served module is the real one. */
  const oweNoManifest = JSON.parse(
    readFileSync(
      fileURLToPath(new URL("../../../../../packages/owe-no/manifest.json", import.meta.url)),
      "utf8",
    ),
  ) as unknown;

  function accessible(): void {
    mocks.getInfra.mockResolvedValue(
      infra({ kind: "service", keyId: "key-1", scopes: ["owe-no:read"], roleCap: "user" }),
    );
    // A valid key whose module the instance exposes: everything a caller needs
    // to reach the catalogue, so only the slug decides the answer.
    mocks.moduleMcpAccessForCaller.mockResolvedValue({
      mcp_exposed: "read",
      scopes: ["owe-no:read"],
      mcp_tools_optional_enabled: [],
    });
    mocks.loadModuleManifest.mockResolvedValue(oweNoManifest);
  }

  it("serves the renamed module at its public slug", async () => {
    accessible();

    const response = await handleMcpRoute(request("POST", "/mcp/oweno"), "oweno");

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.result.serverInfo.name).toBe("027apps");
    expect(body.result.protocolVersion).toEqual(expect.any(String));
    // The icon URLs name the origin that answered, so a self-hosted copy
    // advertises its own files instead of the public site's.
    expect(body.result.serverInfo.icons).toEqual([
      { src: "http://localhost/icon.png", mimeType: "image/png", sizes: ["512x512"] },
      { src: "http://localhost/icon.svg", mimeType: "image/svg+xml", sizes: ["any"] },
    ]);
  });

  it("answers the uniform 404 to a renamed module's old URL, never an empty catalogue", async () => {
    accessible();

    const old = await handleMcpRoute(request("POST", "/mcp/owe-no"), "owe-no");
    const unknown = await handleMcpRoute(request("POST", "/mcp/no-existe"), "no-existe");

    expect(old.status).toBe(404);
    expect(unknown.status).toBe(404);
    const oldBody = await old.json();
    const unknownBody = await unknown.json();
    // Byte-for-byte the same shape as /mcp/admin without a role: code, message
    // and correlation id, so no client can tell the two causes apart.
    expect(oldBody.error.code).toBe(-32601);
    expect(oldBody.error.message).toBe("Not found");
    expect(oldBody.error.data.request_id).toEqual(expect.any(String));
    expect(oldBody.error).toMatchObject({
      code: unknownBody.error.code,
      message: unknownBody.error.message,
    });
    // The empty-catalogue path is what this test rules out.
    expect(mocks.handleMcpRequest).not.toHaveBeenCalled();
  });
});
