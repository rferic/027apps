import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Caller } from "../api/types";
import type { RateLimitStorage } from "../api/rate-limit-storage";
import { resolveCaller, type ApiKeyTokenPort, type CallerResolverDeps } from "../auth/caller";
import { DomainError } from "../errors";
import { mcpCaller } from "./auth";
import { MCP_RATE_LIMIT_PER_MINUTE, handleMcpRequest } from "./server";
import type { McpModule, McpTool, McpToolDefinition } from "./types";

/**
 * The MCP contract over the real HTTP transport: a `027_svc_` fixture key goes
 * through `resolveCaller`, the request reaches `handleMcpRequest`, and the
 * assertions read the JSON-RPC body a client would see.
 */

const SERVICE_KEY = "027_svc_fixture0123456789abcdef";
const REVOKED_KEY = "027_svc_revoked0123456789abcdef";

const apiKeys: ApiKeyTokenPort = {
  async resolve(token) {
    if (token !== SERVICE_KEY) return null;
    return { id: "key-1", kind: "service", scopes: ["modules:read"], roleCap: "admin", userId: null };
  },
};

const resolverDeps: CallerResolverDeps = {
  supabase: {
    async getUser() {
      return { data: { user: null }, error: { message: "no session in MCP tests", status: 401 } };
    },
  },
  profiles: {
    async getRole() {
      return null;
    },
    async isActive() {
      return false;
    },
  },
  apiKeys,
};

const auth = (req: Request) => resolveCaller(req, resolverDeps);

const echoDefinition: McpToolDefinition = {
  name: "echo",
  kind: "read",
  description: "Echo a message",
  scopes: ["groups:read"],
};
const createDefinition: McpToolDefinition = {
  name: "create",
  kind: "write",
  description: "Create a group",
  scopes: ["groups:write"],
};
const powerDefinition: McpToolDefinition = {
  name: "power",
  kind: "read",
  description: "Read the power settings",
  scopes: ["power:read"],
};
const forbiddenDefinition: McpToolDefinition = {
  name: "forbidden",
  kind: "read",
  description: "A domain action the caller may not run",
  scopes: ["groups:read"],
};

const echoTool: McpTool = {
  schema: z.object({ message: z.string() }),
  async run(args) {
    return { echoed: (args as { message: string }).message };
  },
};
const createTool: McpTool = {
  schema: z.object({ name: z.string().min(1) }),
  async run(args) {
    return { created: (args as { name: string }).name };
  },
};
const powerTool: McpTool = {
  schema: z.object({}),
  async run() {
    throw new DomainError("conflict", "The season is closed");
  },
};
const forbiddenTool: McpTool = {
  schema: z.object({}),
  async run() {
    throw new DomainError("insufficient_scope");
  },
};

function fixtureModule(overrides: Partial<McpModule> = {}): McpModule {
  return {
    key: "todo",
    slug: "notnow",
    exposure: "read_write",
    scopes: ["groups:read", "groups:write", "power:read"],
    tools: [echoDefinition, createDefinition, powerDefinition, forbiddenDefinition],
    registry: { echo: echoTool, create: createTool, power: powerTool, forbidden: forbiddenTool },
    ...overrides,
  };
}

function memoryStorage(): RateLimitStorage & { keys: string[] } {
  const counts = new Map<string, number>();
  const keys: string[] = [];
  return {
    keys,
    async increment(key) {
      keys.push(key);
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { count };
    },
  };
}

function rpc(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${SERVICE_KEY}`,
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

const initialize = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "vitest", version: "1" },
  },
};

function toolCall(name: string, args: unknown) {
  return { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } };
}

const listTools = { jsonrpc: "2.0", id: 3, method: "tools/list", params: {} };

type Json = Record<string, unknown>;
const json = (value: unknown) => value as Json;
const toolsOf = (body: Json) => (json(body.result).tools as { name: string }[]).map((tool) => tool.name).sort();
const resultOf = (body: Json) => json(body.result);
const errorOf = (result: Json) => json(json(result.structuredContent).error);

async function send(
  body: unknown,
  options: {
    modules?: McpModule[];
    aggregate?: boolean;
    access?: (caller: Caller, key: string) => Promise<{
      mcp_exposed: "none" | "read" | "read_write";
      scopes: readonly string[];
    } | null>;
    storage?: RateLimitStorage;
    headers?: Record<string, string>;
    caller?: Caller;
  } = {},
): Promise<Response> {
  const requestId = "req-fixture";
  const request = rpc(body, options.headers);
  let caller = options.caller;
  if (!caller) {
    const resolved = await mcpCaller(request, auth, requestId);
    if (!resolved.ok) return resolved.response;
    caller = resolved.caller;
  }

  return handleMcpRequest(
    request,
    {
      requestId,
      caller: caller as Extract<Caller, { kind: "service" | "delegated" }>,
      modules: options.modules ?? [fixtureModule()],
      endpoint: options.aggregate ? "mcp" : "mcp/notnow",
      aggregate: options.aggregate ?? false,
    },
    {
      rateLimitStorage: options.storage ?? memoryStorage(),
      moduleAccess:
        options.access ??
        (async () => ({ mcp_exposed: "read_write", scopes: ["groups:read", "groups:write", "power:read"] })),
      logger: () => undefined,
    },
  );
}

describe("MCP authentication", () => {
  it("answers 401 with a WWW-Authenticate challenge when no key is sent", async () => {
    const resolved = await mcpCaller(rpc(initialize, { authorization: "" }), auth, "req-1");

    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.response.status).toBe(401);
    expect(resolved.response.headers.get("www-authenticate")).toBe("Bearer");
    const body = json(await resolved.response.json());
    expect(json(body.error).data).toEqual({ request_id: "req-1" });
  });

  it("answers 401 for a revoked key: revocation is read on every request", async () => {
    const resolved = await mcpCaller(rpc(initialize, { authorization: `Bearer ${REVOKED_KEY}` }), auth, "req-2");

    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.response.status).toBe(401);
  });

  it("refuses a browser session: MCP is key-only", async () => {
    const sessionAuth = async (): Promise<Caller> => ({ kind: "session", userId: "u-1", role: "admin" });
    const resolved = await mcpCaller(rpc(initialize), sessionAuth, "req-3");

    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.response.status).toBe(403);
  });

  it("initializes and lists the tools of an exposed module", async () => {
    const init = await send(initialize);
    expect(init.status).toBe(200);
    expect(resultOf(json(await init.json())).serverInfo).toMatchObject({ name: "027apps" });

    const listed = await send(listTools);
    expect(listed.status).toBe(200);
    expect(toolsOf(json(await listed.json()))).toEqual(["create", "echo", "forbidden", "power"]);
  });

  it("still advertises tools and answers an empty list when no module declares any", async () => {
    const empty = fixtureModule({ tools: [], registry: {} });
    const init = json(await (await send(initialize, { modules: [empty] })).json());
    expect(json(resultOf(init).capabilities)).toHaveProperty("tools");

    const listed = json(await (await send(listTools, { modules: [empty] })).json());
    expect(toolsOf(listed)).toEqual([]);
  });
});

describe("MCP module gate", () => {
  it("hides write tools when the instance exposes the module as read", async () => {
    const restricted = fixtureModule({ exposure: "read" });
    const listed = json(await (await send(listTools, { modules: [restricted] })).json());
    expect(toolsOf(listed)).toEqual(["echo", "forbidden", "power"]);

    const called = json(await (await send(toolCall("create", { name: "x" }), { modules: [restricted] })).json());
    const result = resultOf(called);
    expect(result.isError).toBe(true);
    // Not registered, so the SDK answers the standard unknown-tool error: a
    // hidden write is never a 403-style confirmation that it exists.
    expect(JSON.stringify(result.content)).toContain("Tool create not found");
  });

  it("answers one uniform 404 when the module is not available", async () => {
    const first = await send(initialize, { modules: [] });
    const second = await send(initialize, { modules: [] });

    expect(first.status).toBe(404);
    expect(second.status).toBe(404);
    expect(await first.text()).toBe(await second.text());
  });

  it("re-evaluates access on every call instead of trusting the list", async () => {
    let exposure: "none" | "read" | "read_write" = "read_write";
    const access = async () => ({ mcp_exposed: exposure, scopes: ["groups:read", "groups:write", "power:read"] });

    const listed = json(await (await send(listTools, { access })).json());
    expect(toolsOf(listed)).toEqual(["create", "echo", "forbidden", "power"]);

    exposure = "none";
    const called = json(await (await send(toolCall("echo", { message: "hi" }), { access })).json());
    const result = resultOf(called);
    expect(result.isError).toBe(true);
    // The tool was listed by the previous request; after the module is hidden
    // it answers exactly like an unknown one, without confirming it existed.
    expect(JSON.stringify(result.content)).toContain("Tool echo not found");
  });

  it("answers unknown for a tool whose scope the key lost between requests", async () => {
    let scopes = ["groups:read", "groups:write", "power:read"];
    const access = async () => ({ mcp_exposed: "read_write" as const, scopes });

    const listed = json(await (await send(listTools, { access })).json());
    expect(toolsOf(listed)).toEqual(["create", "echo", "forbidden", "power"]);

    scopes = ["groups:read", "groups:write"];
    const called = json(await (await send(toolCall("power", {}), { access })).json());
    expect(JSON.stringify(resultOf(called).content)).toContain("Tool power not found");
  });

  it("namespaces aggregate tool names per module without collisions", async () => {
    const other = fixtureModule({
      key: "owe-no",
      slug: "owe-no",
      exposure: "read",
      scopes: ["expenses:read"],
      tools: [{ ...echoDefinition, scopes: ["expenses:read"] }],
      registry: { echo: echoTool },
    });
    const listed = json(await (await send(listTools, { modules: [fixtureModule(), other], aggregate: true })).json());

    expect(toolsOf(listed)).toEqual([
      "notnow__create",
      "notnow__echo",
      "notnow__forbidden",
      "notnow__power",
      "owe-no__echo",
    ]);

    const called = json(
      await (
        await send(toolCall("notnow__echo", { message: "hola" }), { modules: [fixtureModule(), other], aggregate: true })
      ).json(),
    );
    expect(json(resultOf(called).structuredContent)).toEqual({ echoed: "hola" });
  });
});

describe("MCP tool execution", () => {
  it("runs the domain function with the validated arguments", async () => {
    const called = json(await (await send(toolCall("echo", { message: "hola" }))).json());
    const result = resultOf(called);

    expect(result.isError).toBeUndefined();
    expect(json(result.structuredContent)).toEqual({ echoed: "hola" });
    expect(JSON.stringify(result.content)).toContain("hola");
  });

  it("rejects malformed arguments with an isError result and no internals", async () => {
    const called = json(await (await send(toolCall("echo", { message: 42 }))).json());
    const result = resultOf(called);

    expect(result.isError).toBe(true);
    expect(errorOf(result)).toMatchObject({ code: "validation_failed", request_id: "req-fixture" });
    expect(JSON.stringify(result.content)).toContain("message");
    expect(JSON.stringify(result)).not.toContain("stack");
    expect(JSON.stringify(result)).not.toContain("SELECT");
  });

  it("maps a domain error to isError with the stable code and the request id", async () => {
    const called = json(await (await send(toolCall("power", {}))).json());
    const result = resultOf(called);

    expect(result.isError).toBe(true);
    expect(errorOf(result)).toMatchObject({ code: "conflict", request_id: "req-fixture" });
    expect(JSON.stringify(result)).not.toContain("at ");
  });

  it("maps a domain scope denial to insufficient_scope without internals", async () => {
    const called = json(await (await send(toolCall("forbidden", {}))).json());
    const result = resultOf(called);

    expect(result.isError).toBe(true);
    expect(errorOf(result)).toMatchObject({ code: "insufficient_scope", request_id: "req-fixture" });
  });

  it("hides a tool whose scope a delegated read key does not hold", async () => {
    const caller: Caller = {
      kind: "delegated",
      keyId: "key-2",
      scopes: ["todo:read"],
      roleCap: "user",
      userId: "u-1",
    };
    const listed = json(await (await send(listTools, { caller })).json());

    // groups:write needs `todo:read_write`; a delegated read key never sees it.
    expect(toolsOf(listed)).toEqual(["echo", "forbidden", "power"]);
  });
});

describe("MCP rate limit", () => {
  it("shares one budget per key and endpoint, never per tool", async () => {
    const storage = memoryStorage();

    await send(toolCall("echo", { message: "a" }), { storage });
    await send(toolCall("create", { name: "b" }), { storage });
    await send(listTools, { storage });

    expect(storage.keys).toHaveLength(3);
    expect(new Set(storage.keys)).toEqual(new Set(["mcp:mcp/notnow:key-1"]));
  });

  it("answers 429 with Retry-After once the endpoint budget is spent", async () => {
    let count = 0;
    const storage: RateLimitStorage = {
      async increment() {
        count += 1;
        return { count };
      },
    };
    for (let index = 0; index < MCP_RATE_LIMIT_PER_MINUTE; index += 1) {
      await send(listTools, { storage });
    }

    const over = await send(listTools, { storage });
    expect(over.status).toBe(429);
    const retryAfter = Number(over.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(60);
  });

  it("rejects a cross-origin browser request before any tool runs", async () => {
    const call = await send(toolCall("echo", { message: "hi" }), {
      headers: { origin: "https://evil.example" },
    });

    expect(call.status).toBe(403);
  });
});

describe("MCP methods", () => {
  it("answers GET with 405 and Allow: POST (stateless has no SSE stream)", async () => {
    const request = new Request("http://localhost/mcp", {
      method: "GET",
      headers: { authorization: `Bearer ${SERVICE_KEY}` },
    });
    const response = await handleMcpRequest(
      request,
      {
        requestId: "req-get",
        caller: { kind: "service", keyId: "key-1", scopes: ["modules:read"], roleCap: "admin" },
        modules: [fixtureModule()],
        endpoint: "mcp",
        aggregate: true,
      },
      {
        rateLimitStorage: memoryStorage(),
        moduleAccess: async () => ({ mcp_exposed: "read_write", scopes: [] }),
      },
    );

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });
});
