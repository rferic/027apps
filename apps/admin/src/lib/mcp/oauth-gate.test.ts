import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SignJWT } from "jose";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getInfra: vi.fn(),
  moduleMcpAccessForCaller: vi.fn(),
  loadModuleManifest: vi.fn(),
  /** The active oauth_grants row the fake pool answers, or null for no grant. */
  grantScopes: { value: null as string[] | null },
}));

vi.mock("@/lib/api/door", () => ({ getInfra: mocks.getInfra }));
vi.mock("@027apps/core/modules/service.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@027apps/core/modules/service.js")>();
  return { ...actual, moduleMcpAccessForCaller: mocks.moduleMcpAccessForCaller };
});
vi.mock("@/lib/modules", () => ({ loadModuleManifest: mocks.loadModuleManifest }));

import { handleMcpRoute } from "./handler";

/**
 * MCP as an OAuth Resource Server, end to end through the route: a real verifier
 * with a fixture HS256 secret, the real NotNow manifest and the same gate every
 * API key goes through. Supabase issues the tokens; this proves what the server
 * does with one.
 */

const ISSUER = "https://project.supabase.co/auth/v1";
const AUDIENCE = "authenticated";
const SECRET = "fixture-jwt-secret-with-enough-entropy";

const manifests: Record<string, unknown> = {
  todo: JSON.parse(
    readFileSync(
      fileURLToPath(new URL("../../../../../packages/todo/manifest.json", import.meta.url)),
      "utf8",
    ),
  ),
  "owe-no": JSON.parse(
    readFileSync(
      fileURLToPath(new URL("../../../../../packages/owe-no/manifest.json", import.meta.url)),
      "utf8",
    ),
  ),
  finances: JSON.parse(
    readFileSync(
      fileURLToPath(new URL("../../../../../packages/finances/manifest.json", import.meta.url)),
      "utf8",
    ),
  ),
  dates: JSON.parse(
    readFileSync(
      fileURLToPath(new URL("../../../../../packages/dates/manifest.json", import.meta.url)),
      "utf8",
    ),
  ),
  papers: JSON.parse(
    readFileSync(
      fileURLToPath(new URL("../../../../../packages/papers/manifest.json", import.meta.url)),
      "utf8",
    ),
  ),
  routines: JSON.parse(
    readFileSync(
      fileURLToPath(new URL("../../../../../packages/routines/manifest.json", import.meta.url)),
      "utf8",
    ),
  ),
};

const notnowManifest = manifests.todo as {
  scopes: string[];
  mcp_tools: { name: string; kind: "read" | "write"; exposure: "default" | "optional" }[];
};

const readTools = notnowManifest.mcp_tools.filter((tool) => tool.kind === "read").map((tool) => tool.name);
const writeTools = notnowManifest.mcp_tools.filter((tool) => tool.kind === "write").map((tool) => tool.name);
const curatedReads = notnowManifest.mcp_tools
  .filter((tool) => tool.kind === "read" && tool.exposure === "default")
  .map((tool) => tool.name);

const initialize = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "vitest", version: "1" } },
};
const listTools = { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} };

beforeEach(() => {
  mocks.grantScopes.value = null;
  process.env.MCP_OAUTH_ISSUER = ISSUER;
  process.env.MCP_OAUTH_JWT_SECRET = SECRET;
  delete process.env.MCP_OAUTH_AUDIENCE;
  delete process.env.MCP_PUBLIC_URL;

  mocks.getInfra.mockReset();
  mocks.moduleMcpAccessForCaller.mockReset();
  mocks.loadModuleManifest.mockReset();
  mocks.loadModuleManifest.mockImplementation(async (key: string) => manifests[key] ?? null);

  const infra = {
    pool: {
      query: vi.fn(async (sql: string) => {
        if (!sql.includes("oauth_grants")) return { rows: [] };
        return {
          rows: mocks.grantScopes.value === null ? [] : [{ scopes: mocks.grantScopes.value }],
        };
      }),
    },
    // The OAuth path must never delegate to the key/session resolver.
    auth: vi.fn(async () => {
      throw new Error("the auth resolver must not run for an OAuth token");
    }),
    deps: {
      rateLimitStorage: { increment: vi.fn(async () => ({ count: 1 })) },
      logger: vi.fn(),
      maintenanceMode: vi.fn(async () => false),
      afterWrite: vi.fn(async () => undefined),
    },
  };
  mocks.getInfra.mockResolvedValue(infra);
});

afterAll(() => {
  delete process.env.MCP_OAUTH_ISSUER;
  delete process.env.MCP_OAUTH_JWT_SECRET;
});

interface SignOptions {
  issuer?: string;
  audience?: string;
  expiresIn?: string;
}

/** Signs any claim set with the fixture secret; the tests decide the payload. */
async function sign(payload: Record<string, unknown>, options: SignOptions = {}): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(options.issuer ?? ISSUER)
    .setAudience(options.audience ?? AUDIENCE)
    .setExpirationTime(options.expiresIn ?? "5m")
    .setSubject((payload.sub as string | undefined) ?? "user-1")
    .sign(new TextEncoder().encode(SECRET));
}

/**
 * A token Supabase granted to a client for a user. `scope` only exists to prove
 * the claim is ignored: permission comes from `grant()`.
 */
function token(scope = "todo:read"): Promise<string> {
  return sign({ sub: "user-1", client_id: "client-1", scope });
}

/** The active instance grant for this user and client; null means none/revoked. */
function grant(scopes: string[] | null): void {
  mocks.grantScopes.value = scopes;
}

function post(path: string, bearer: string, body: unknown): Request {
  return new Request(`https://family.example.com${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify(body),
  });
}

/** The module as an instance exposes it: read_write, with the manifest scopes. */
function accessible(): void {
  mocks.moduleMcpAccessForCaller.mockResolvedValue({
    mcp_exposed: "read_write",
    scopes: notnowManifest.scopes,
    mcp_tools_optional_enabled: [],
  });
}

/** No grant for this user: the module does not exist as far as the request knows. */
function notGranted(): void {
  mocks.moduleMcpAccessForCaller.mockResolvedValue(null);
}

function toolNames(body: unknown): string[] {
  return ((body as { result?: { tools?: { name: string }[] } }).result?.tools ?? []).map((tool) => tool.name);
}

describe("MCP OAuth: module endpoint", () => {
  it("publishes only the read catalogue to a todo:read grant", async () => {
    accessible();
    grant(["todo:read"]);

    const response = await handleMcpRoute(post("/mcp/notnow", await token(), listTools), "notnow");

    expect(response.status).toBe(200);
    const names = toolNames(await response.json());
    for (const name of curatedReads) expect(names).toContain(name);
    for (const name of writeTools) expect(names).not.toContain(name);
    // The curated reads plus the module's own discovery tool; never a write.
    expect(names).toHaveLength(curatedReads.length + 1);
  });

  it("answers an unknown tool, not a refusal, when a write is called anyway", async () => {
    accessible();
    grant(["todo:read"]);

    const response = await handleMcpRoute(
      post("/mcp/notnow", await token(), {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: writeTools[0], arguments: {} },
      }),
      "notnow",
    );

    const body = (await response.json()) as { result: { isError: boolean; content: { text: string }[] } };
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0]!.text).toContain(`Tool ${writeTools[0]} not found`);
  });
});

describe("MCP OAuth: platform endpoint", () => {
  it("discovers every read tool and no write tool with a todo:read grant", async () => {
    accessible();
    grant(["todo:read"]);

    const response = await handleMcpRoute(
      post("/mcp", await token(), {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "module_tools", arguments: { module: "notnow" } },
      }),
    );

    const body = (await response.json()) as {
      result: { structuredContent: { tools: { name: string; kind: string }[] } };
    };
    const tools = body.result.structuredContent.tools;
    expect(tools.map((tool) => tool.name).sort()).toEqual([...readTools].sort());
    expect(tools.every((tool) => tool.kind === "read")).toBe(true);
    // The ten user reads NotNow declares, optional included; discovery, not data.
    expect(tools).toHaveLength(10);
  });

  it("adds the write tools when the grant carries todo:read_write", async () => {
    accessible();
    grant(["todo:read_write"]);

    const response = await handleMcpRoute(
      post("/mcp", await token("todo:read_write"), {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "module_tools", arguments: { module: "notnow" } },
      }),
    );

    const body = (await response.json()) as {
      result: { structuredContent: { tools: { name: string }[] } };
    };
    const names = body.result.structuredContent.tools.map((tool) => tool.name);
    for (const name of writeTools) expect(names).toContain(name);
  });

  it("shows no tools when the grant is for another module", async () => {
    accessible();
    grant(["owe-no:read"]);

    const response = await handleMcpRoute(
      post("/mcp", await token("owe-no:read"), {
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: { name: "module_tools", arguments: { module: "notnow" } },
      }),
    );

    const body = (await response.json()) as {
      result: { structuredContent: { tools: unknown[] } };
    };
    expect(body.result.structuredContent.tools).toEqual([]);
  });

  it("keeps the platform plane with no grant, and no module tool", async () => {
    accessible();
    grant(null);

    const response = await handleMcpRoute(
      post("/mcp", await token(), {
        jsonrpc: "2.0",
        id: 9,
        method: "tools/call",
        params: { name: "module_tools", arguments: { module: "notnow" } },
      }),
    );

    const body = (await response.json()) as {
      result: { structuredContent: { tools: unknown[] } };
    };
    expect(body.result.structuredContent.tools).toEqual([]);
    // And the four platform tools are still advertised: the token identifies a caller.
    const list = await handleMcpRoute(post("/mcp", await token(), listTools));
    expect(toolNames(await list.json()).sort()).toEqual([
      "list_modules",
      "me",
      "module_call",
      "module_tools",
    ]);
  });

  it("ignores a todo:read_write claim when the grant is todo:read", async () => {
    accessible();
    grant(["todo:read"]);

    const response = await handleMcpRoute(
      post("/mcp", await token("todo:read_write"), {
        jsonrpc: "2.0",
        id: 10,
        method: "tools/call",
        params: { name: "module_tools", arguments: { module: "notnow" } },
      }),
    );

    const body = (await response.json()) as {
      result: { structuredContent: { tools: { name: string; kind: string }[] } };
    };
    const tools = body.result.structuredContent.tools;
    expect(tools).toHaveLength(10);
    expect(tools.every((tool) => tool.kind === "read")).toBe(true);
    for (const name of writeTools) expect(tools.map((tool) => tool.name)).not.toContain(name);
  });

  it("closes module access as soon as the grant is revoked, without a new token", async () => {
    accessible();
    grant(["todo:read"]);
    const bearer = await token();

    const before = await handleMcpRoute(
      post("/mcp", bearer, {
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: { name: "module_tools", arguments: { module: "notnow" } },
      }),
    );
    const beforeBody = (await before.json()) as {
      result: { structuredContent: { tools: unknown[] } };
    };
    expect(beforeBody.result.structuredContent.tools).toHaveLength(10);

    grant(null); // the Connections screen set revoked_at

    const after = await handleMcpRoute(
      post("/mcp", bearer, {
        jsonrpc: "2.0",
        id: 12,
        method: "tools/call",
        params: { name: "module_tools", arguments: { module: "notnow" } },
      }),
    );
    const afterBody = (await after.json()) as {
      result: { structuredContent: { tools: unknown[] } };
    };
    expect(afterBody.result.structuredContent.tools).toEqual([]);
  });

  it("publishes only the module's discovery tool with no grant", async () => {
    accessible();
    grant(null);

    const response = await handleMcpRoute(post("/mcp/notnow", await token(), listTools), "notnow");

    expect(response.status).toBe(200);
    expect(toolNames(await response.json())).toEqual(["notnow_list_tools"]);
  });

  it("identifies an OAuth caller as the user behind the token", async () => {
    accessible();
    grant([]);

    const response = await handleMcpRoute(
      post("/mcp", await token(), {
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: { name: "me", arguments: {} },
      }),
    );

    const body = (await response.json()) as {
      result: { structuredContent: { caller: Record<string, unknown> } };
    };
    expect(body.result.structuredContent.caller).toMatchObject({
      type: "oauth",
      id: "user-1",
      clientId: "client-1",
      roles: ["user"],
    });
  });
});

describe("MCP OAuth: a user without access to the module", () => {
  it("answers the uniform 404 on the module endpoint", async () => {
    notGranted();

    const response = await handleMcpRoute(post("/mcp/notnow", await token(), initialize), "notnow");

    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: { code: number; message: string } };
    expect(body.error).toMatchObject({ code: -32601, message: "Not found" });
  });

  it("lists no modules on the platform endpoint", async () => {
    notGranted();

    const response = await handleMcpRoute(
      post("/mcp", await token(), {
        jsonrpc: "2.0",
        id: 8,
        method: "tools/call",
        params: { name: "list_modules", arguments: {} },
      }),
    );

    const body = (await response.json()) as {
      result: { structuredContent: { modules: unknown[] } };
    };
    expect(body.result.structuredContent.modules).toEqual([]);
  });
});

describe("MCP OAuth: refusals", () => {
  function expectUnauthorized(response: Response): void {
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(
      'Bearer resource_metadata="https://family.example.com/.well-known/oauth-protected-resource/mcp/notnow"',
    );
  }

  it("refuses a regular session token: no client_id", async () => {
    accessible();

    expectUnauthorized(await handleMcpRoute(post("/mcp/notnow", await sign({ sub: "user-1", scope: "todo:read" }), initialize), "notnow"));
  });

  it("refuses a token that is not a JWT at all", async () => {
    accessible();

    expectUnauthorized(
      await handleMcpRoute(post("/mcp/notnow", "header.payload.signature", initialize), "notnow"),
    );
  });

  it("refuses an expired token", async () => {
    accessible();

    expectUnauthorized(
      await handleMcpRoute(post("/mcp/notnow", await sign({ sub: "user-1", client_id: "client-1", scope: "todo:read" }, { expiresIn: "-1m" }), initialize), "notnow"),
    );
  });

  it("refuses a token for another issuer", async () => {
    accessible();

    expectUnauthorized(
      await handleMcpRoute(
        post("/mcp/notnow", await sign(
          { sub: "user-1", client_id: "client-1", scope: "todo:read" },
          { issuer: "https://other.supabase.co/auth/v1" },
        ), initialize),
        "notnow",
      ),
    );
  });

  it("refuses a token for another audience", async () => {
    accessible();

    expectUnauthorized(
      await handleMcpRoute(post("/mcp/notnow", await sign({ sub: "user-1", client_id: "client-1", scope: "todo:read" }, { audience: "another-project" }), initialize), "notnow"),
    );
  });

  it("never lets an OAuth token reach the administration plane", async () => {
    accessible();

    const response = await handleMcpRoute(post("/mcp/admin", await token("todo:read_write"), initialize), "admin");

    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: { code: number } };
    expect(body.error.code).toBe(-32601);
  });
});
