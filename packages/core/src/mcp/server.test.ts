import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { Caller } from "../api/types";
import type { RateLimitStorage } from "../api/rate-limit-storage";
import type { IdempotencyClaim, IdempotencyScope, IdempotencyStore } from "../api/idempotency";
import { resolveCaller, type ApiKeyTokenPort, type CallerResolverDeps } from "../auth/caller";
import { DomainError } from "../errors";
import { mcpCaller } from "./auth";
import {
  MCP_MAX_BATCH_MESSAGES,
  MCP_MAX_BODY_BYTES,
  MCP_RATE_LIMIT_PER_MINUTE,
  handleMcpRequest,
  type McpServerIcon,
} from "./server";
import type { McpModule, McpTool, McpToolDefinition } from "./types";

/**
 * The MCP contract over the real HTTP transport: a `027_svc_` fixture key goes
 * through `resolveCaller`, the request reaches `handleMcpRequest`, and the
 * assertions read the JSON-RPC body a client would see.
 */

const SERVICE_KEY = "027_svc_fixture";
const REVOKED_KEY = "027_svc_revoked";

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
  audience: "user",
  exposure: "default",
};
const createDefinition: McpToolDefinition = {
  name: "create",
  kind: "write",
  description: "Create a group",
  scopes: ["groups:write"],
  audience: "user",
  exposure: "default",
};
const powerDefinition: McpToolDefinition = {
  name: "power",
  kind: "read",
  description: "Read the power settings",
  scopes: ["power:read"],
  audience: "user",
  exposure: "default",
};
const forbiddenDefinition: McpToolDefinition = {
  name: "forbidden",
  kind: "read",
  description: "A domain action the caller may not run",
  scopes: ["groups:read"],
  audience: "user",
  exposure: "default",
};
const optionalDefinition: McpToolDefinition = {
  name: "discover",
  kind: "read",
  description: "A tool discovered on demand",
  scopes: ["groups:read"],
  audience: "user",
  exposure: "optional",
};
const adminDefinition: McpToolDefinition = {
  name: "admin_only",
  kind: "read",
  description: "An administration tool",
  scopes: ["groups:read"],
  audience: "admin",
  exposure: "default",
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
const discoverTool: McpTool = {
  schema: z.object({}),
  async run() {
    return { discovered: true };
  },
};
const adminTool: McpTool = {
  schema: z.object({}),
  async run() {
    return { admin: true };
  },
};

function fixtureModule(overrides: Partial<McpModule> = {}): McpModule {
  return {
    key: "todo",
    slug: "notnow",
    name: "NotNow",
    description: "Shared task lists",
    questions: ["Which tasks are still free?"],
    exposure: "read_write",
    scopes: ["groups:read", "groups:write", "power:read"],
    optionalToolsEnabled: [],
    tools: [
      echoDefinition,
      createDefinition,
      powerDefinition,
      forbiddenDefinition,
      optionalDefinition,
      adminDefinition,
    ],
    registry: {
      echo: echoTool,
      create: createTool,
      power: powerTool,
      forbidden: forbiddenTool,
      discover: discoverTool,
      admin_only: adminTool,
    },
    ...overrides,
  };
}

function memoryStorage(): RateLimitStorage & { keys: string[]; spent(key: string): number } {
  const counts = new Map<string, number>();
  const keys: string[] = [];
  return {
    keys,
    spent(key) {
      return counts.get(key) ?? 0;
    },
    async increment(key, _windowStart, _expiresAt, amount = 1) {
      keys.push(key);
      const count = (counts.get(key) ?? 0) + amount;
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

/** A JSON-RPC batch of `count` `tools/call` messages with distinct ids. */
function batchOf(count: number, name = "echo") {
  return Array.from({ length: count }, (_, index) =>
    toolCallWithId(index + 10, name, name === "echo" ? { message: `m-${index}` } : { name: `n-${index}` }),
  );
}

function toolCallWithId(id: number, name: string, args: unknown) {
  return { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } };
}

type Json = Record<string, unknown>;
const json = (value: unknown) => value as Json;
const toolsOf = (body: Json) => (json(body.result).tools as { name: string }[]).map((tool) => tool.name).sort();
const resultOf = (body: Json) => json(body.result);
const errorOf = (result: Json) => json(json(result.structuredContent).error);

async function send(
  body: unknown,
  options: {
    modules?: McpModule[];
    plane?: "platform" | "module" | "admin";
    access?: (caller: Caller, key: string) => Promise<{
      mcp_exposed: "none" | "read" | "read_write";
      scopes: readonly string[];
      mcp_tools_optional_enabled: readonly string[];
    } | null>;
    storage?: RateLimitStorage;
    headers?: Record<string, string>;
    caller?: Caller;
    maintenanceMode?: () => Promise<boolean>;
    afterWrite?: () => Promise<void> | void;
    idempotency?: IdempotencyStore;
    rateLimitPerMinute?: () => Promise<number>;
    icons?: () => readonly McpServerIcon[];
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
      endpoint: options.plane === "platform" ? "mcp" : options.plane === "admin" ? "mcp/admin" : "mcp/notnow",
      plane: options.plane ?? "module",
    },
    {
      rateLimitStorage: options.storage ?? memoryStorage(),
      moduleAccess:
        options.access ??
        (async () => ({
          mcp_exposed: "read_write",
          scopes: ["groups:read", "groups:write", "power:read"],
          mcp_tools_optional_enabled: [],
        })),
      logger: () => undefined,
      ...(options.maintenanceMode ? { maintenanceMode: options.maintenanceMode } : {}),
      ...(options.afterWrite ? { afterWrite: options.afterWrite } : {}),
      ...(options.idempotency ? { idempotency: options.idempotency } : {}),
      ...(options.rateLimitPerMinute ? { rateLimitPerMinute: options.rateLimitPerMinute } : {}),
      ...(options.icons ? { icons: options.icons } : {}),
    },
  );
}

/** In-memory port: the atomic claim, replay and conflict rules without Postgres. */
function memoryIdempotency(): IdempotencyStore {
  const rows = new Map<string, { endpoint: string; fingerprint: string; response?: unknown; done: boolean }>();
  return {
    async claim(scope: IdempotencyScope, fingerprint: string): Promise<IdempotencyClaim> {
      const id = `${scope.callerKind}:${scope.callerId}:${scope.key}`;
      const row = rows.get(id);
      if (!row) {
        rows.set(id, { endpoint: scope.endpoint, fingerprint, done: false });
        return { status: "claimed" };
      }
      if (row.endpoint !== scope.endpoint) return { status: "conflict", reason: "endpoint_mismatch" };
      if (row.fingerprint !== fingerprint) return { status: "conflict", reason: "payload_mismatch" };
      if (row.done) return { status: "replay", response: row.response };
      return { status: "conflict", reason: "in_flight" };
    },
    async complete(scope: IdempotencyScope, fingerprint: string, response: unknown) {
      const row = rows.get(`${scope.callerKind}:${scope.callerId}:${scope.key}`);
      if (row && row.fingerprint === fingerprint) {
        row.done = true;
        row.response = response;
      }
    },
    async release(scope: IdempotencyScope, fingerprint: string) {
      const id = `${scope.callerKind}:${scope.callerId}:${scope.key}`;
      const row = rows.get(id);
      if (row && row.fingerprint === fingerprint && !row.done) rows.delete(id);
    },
  };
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

  it("refuses a browser session: MCP is a key or an OAuth token", async () => {
    const sessionAuth = async (): Promise<Caller> => ({ kind: "session", userId: "u-1", role: "admin" });
    const resolved = await mcpCaller(rpc(initialize), sessionAuth, "req-3");

    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.response.status).toBe(403);
  });

  it("names the resource metadata in the 401 challenge when the endpoint can", async () => {
    const resolved = await mcpCaller(rpc(initialize, { authorization: "" }), auth, "req-4", {
      resourceMetadata: "https://instance.test/.well-known/oauth-protected-resource/mcp",
    });

    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.response.status).toBe(401);
    expect(resolved.response.headers.get("www-authenticate")).toBe(
      'Bearer resource_metadata="https://instance.test/.well-known/oauth-protected-resource/mcp"',
    );
  });

  it("accepts an OAuth token without asking the key resolver", async () => {
    const authSpy = vi.fn(auth);
    const oauth = {
      async verify() {
        return {
          ok: true as const,
          caller: { kind: "oauth" as const, userId: "u-1", clientId: "client-1", scopes: ["todo:read"] },
        };
      },
    };
    const resolved = await mcpCaller(rpc(initialize, { authorization: "Bearer header.payload.signature" }), authSpy, "req-5", {
      oauth,
    });

    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.caller).toMatchObject({ kind: "oauth", userId: "u-1", clientId: "client-1" });
    expect(authSpy).not.toHaveBeenCalled();
  });

  it("answers 401 with the challenge when the OAuth token is refused", async () => {
    const oauth = { async verify() { return { ok: false as const, reason: "invalid" as const }; } };
    const resolved = await mcpCaller(rpc(initialize, { authorization: "Bearer nope" }), auth, "req-6", {
      oauth,
      resourceMetadata: "https://instance.test/.well-known/oauth-protected-resource/mcp",
    });

    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.response.status).toBe(401);
    expect(resolved.response.headers.get("www-authenticate")).toBe(
      'Bearer resource_metadata="https://instance.test/.well-known/oauth-protected-resource/mcp"',
    );
  });

  it("answers 500, never 401, when the OAuth key set cannot be read", async () => {
    const oauth = { async verify() { return { ok: false as const, reason: "unavailable" as const }; } };
    const resolved = await mcpCaller(rpc(initialize, { authorization: "Bearer whatever" }), auth, "req-7", { oauth });

    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.response.status).toBe(500);
  });

  it("initializes and lists the tools of an exposed module", async () => {
    const init = await send(initialize);
    expect(init.status).toBe(200);
    expect(resultOf(json(await init.json())).serverInfo).toMatchObject({ name: "027apps" });

    const listed = await send(listTools);
    expect(listed.status).toBe(200);
    expect(toolsOf(json(await listed.json()))).toEqual(["create", "echo", "forbidden", "notnow_list_tools", "power"]);
  });

  it("advertises the instance's own icons in serverInfo", async () => {
    const icons: McpServerIcon[] = [
      { src: "https://instance.test/icon.png", mimeType: "image/png", sizes: ["512x512"] },
      { src: "https://instance.test/icon.svg", mimeType: "image/svg+xml", sizes: ["any"] },
    ];
    const withIcons = json(await (await send(initialize, { icons: () => icons })).json());
    expect(resultOf(withIcons).serverInfo).toMatchObject({ name: "027apps", icons });

    // A host that passes no icons keeps the field out of the answer entirely:
    // an empty array is not the same thing as "no icon to show".
    const without = json(await (await send(initialize)).json());
    expect(resultOf(without).serverInfo).not.toHaveProperty("icons");
  });

  it("still advertises tools and offers discovery when no module declares any", async () => {
    const empty = fixtureModule({ tools: [], registry: {} });
    const init = json(await (await send(initialize, { modules: [empty] })).json());
    expect(json(resultOf(init).capabilities)).toHaveProperty("tools");

    const listed = json(await (await send(listTools, { modules: [empty] })).json());
    // The module endpoint always adds `<slug>_list_tools`, so a module without
    // tools still answers an honest (empty) catalogue instead of a broken one.
    expect(toolsOf(listed)).toEqual(["notnow_list_tools"]);
    expect(json(listed.result)).toBeDefined();
  });
});

describe("MCP module gate", () => {
  it("hides write tools when the instance exposes the module as read", async () => {
    const restricted = fixtureModule({ exposure: "read" });
    const listed = json(await (await send(listTools, { modules: [restricted] })).json());
    expect(toolsOf(listed)).toEqual(["echo", "forbidden", "notnow_list_tools", "power"]);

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
    const access = async () => ({
      mcp_exposed: exposure,
      scopes: ["groups:read", "groups:write", "power:read"],
      mcp_tools_optional_enabled: [],
    });

    const listed = json(await (await send(listTools, { access })).json());
    expect(toolsOf(listed)).toEqual(["create", "echo", "forbidden", "notnow_list_tools", "power"]);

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
    const access = async () => ({ mcp_exposed: "read_write" as const, scopes, mcp_tools_optional_enabled: [] });

    const listed = json(await (await send(listTools, { access })).json());
    expect(toolsOf(listed)).toEqual(["create", "echo", "forbidden", "notnow_list_tools", "power"]);

    scopes = ["groups:read", "groups:write"];
    const called = json(await (await send(toolCall("power", {}), { access })).json());
    expect(JSON.stringify(resultOf(called).content)).toContain("Tool power not found");
  });

  it("serves the curated catalogue on the module endpoint, not the discovered tools", async () => {
    const listed = json(await (await send(listTools)).json());

    // `discover` is `optional` and `admin_only` is `admin`: neither fills the
    // module's tools/list. Both are reachable through the platform plane only.
    expect(toolsOf(listed)).not.toContain("discover");
    expect(toolsOf(listed)).not.toContain("admin_only");
  });
});

describe("optional tools honour the instance switch", () => {
  /** `module_tools` entries as the platform plane returns them. */
  async function discovered(module: McpModule): Promise<Record<string, unknown>[]> {
    const called = json(
      await (
        await send(toolCall("module_tools", { module: module.slug }), { plane: "platform", modules: [module] })
      ).json(),
    );
    return json(resultOf(called).structuredContent).tools as Record<string, unknown>[];
  }

  it("keeps an optional tool off the module endpoint but discoverable and callable", async () => {
    // `fixtureModule` ships `discover` as `optional`, with the switch empty.
    const listed = json(await (await send(listTools)).json());
    expect(toolsOf(listed)).not.toContain("discover");

    const entry = (await discovered(fixtureModule())).find((tool) => tool.name === "discover");
    expect(entry).toMatchObject({ exposure: "optional", enabled: false });

    // `module_call` may run any tool the gate allows, switched on or not.
    const called = json(
      await (
        await send(toolCall("module_call", { module: "notnow", tool: "discover", arguments: {} }), {
          plane: "platform",
        })
      ).json(),
    );
    expect(resultOf(called).isError).toBeUndefined();
    expect(json(resultOf(called).structuredContent)).toEqual({ discovered: true });
  });

  it("serves an optional tool the instance enabled and flags it enabled", async () => {
    const module = fixtureModule({ optionalToolsEnabled: ["discover"] });

    const listed = json(await (await send(listTools, { modules: [module] })).json());
    expect(toolsOf(listed)).toContain("discover");

    const entry = (await discovered(module)).find((tool) => tool.name === "discover");
    expect(entry).toMatchObject({ exposure: "optional", enabled: true });
  });

  it("keeps the ceiling above the switch: an enabled optional write stays hidden under read", async () => {
    const optionalWrite: McpToolDefinition = {
      name: "optional_write",
      kind: "write",
      description: "An optional write",
      scopes: ["groups:write"],
      audience: "user",
      exposure: "optional",
    };
    const module = fixtureModule({
      exposure: "read",
      optionalToolsEnabled: ["optional_write"],
      tools: [optionalWrite],
      registry: {
        optional_write: { schema: z.object({}), async run() { return { wrote: true }; } },
      },
    });

    const listed = json(await (await send(listTools, { modules: [module] })).json());
    expect(toolsOf(listed)).not.toContain("optional_write");
    // The ceiling hides it from discovery too: a write is not even visible.
    expect((await discovered(module)).map((tool) => tool.name)).not.toContain("optional_write");
  });

  it("ignores a stale enabled name the manifest no longer declares", async () => {
    const module = fixtureModule({ optionalToolsEnabled: ["ghost_tool"] });

    const listed = json(await (await send(listTools, { modules: [module] })).json());
    expect(toolsOf(listed)).toEqual(["create", "echo", "forbidden", "notnow_list_tools", "power"]);
    expect((await discovered(module)).map((tool) => tool.name)).not.toContain("ghost_tool");
  });
});

describe("MCP platform plane", () => {
  it("registers the four platform tools even when no module is available", async () => {
    const listed = json(await (await send(listTools, { modules: [], plane: "platform" })).json());

    expect(toolsOf(listed)).toEqual(["list_modules", "me", "module_call", "module_tools"]);
  });

  it("describes the discovery flow and the OweNo expense flow in initialize", async () => {
    const init = json(await (await send(initialize, { plane: "platform" })).json());
    const instructions = String(json(resultOf(init)).instructions);

    expect(instructions).toContain("me");
    expect(instructions).toContain("module_tools");
    expect(instructions).toContain("module_call");
    expect(instructions).toContain("oweno_list_groups");
    expect(instructions).toContain("oweno_list_members");
  });

  it("answers `me` with the caller identity and the module metadata", async () => {
    const called = json(await (await send(toolCall("me", {}), { plane: "platform" })).json());

    expect(json(resultOf(called).structuredContent)).toEqual({
      caller: { type: "service", id: "key-1", roles: ["admin"] },
      modules: [
        {
          slug: "notnow",
          name: "NotNow",
          description: "Shared task lists",
          questions: ["Which tasks are still free?"],
        },
      ],
    });
  });

  it("answers `list_modules` with the catalogue and no caller identity", async () => {
    const called = json(await (await send(toolCall("list_modules", {}), { plane: "platform" })).json());
    const structured = json(resultOf(called).structuredContent);

    expect(structured).not.toHaveProperty("caller");
    expect(json(structured.modules)).toEqual([
      {
        slug: "notnow",
        name: "NotNow",
        description: "Shared task lists",
        questions: ["Which tasks are still free?"],
      },
    ]);
  });

  it("lists curated and discovered tools with their schemas and never an admin tool", async () => {
    const called = json(
      await (await send(toolCall("module_tools", { module: "notnow" }), { plane: "platform" })).json(),
    );
    const tools = json(resultOf(called).structuredContent).tools as Record<string, unknown>[];

    expect(tools.map((tool) => tool.name)).toEqual([
      "create",
      "discover",
      "echo",
      "forbidden",
      "power",
    ]);
    expect(tools.find((tool) => tool.name === "echo")).toMatchObject({
      kind: "read",
      audience: "user",
      exposure: "default",
      scopes: ["groups:read"],
    });
    expect(json(tools.find((tool) => tool.name === "echo")!.inputSchema)).toMatchObject({
      type: "object",
      properties: { message: { type: "string" } },
    });
    expect(tools.map((tool) => tool.name)).not.toContain("admin_only");
  });

  it("hides write tools from `module_tools` when the instance exposes the module as read", async () => {
    const called = json(
      await (
        await send(toolCall("module_tools", { module: "notnow" }), {
          plane: "platform",
          modules: [fixtureModule({ exposure: "read" })],
        })
      ).json(),
    );
    const names = (json(resultOf(called).structuredContent).tools as { name: string }[]).map(
      (tool) => tool.name,
    );

    expect(names).not.toContain("create");
    expect(names).toContain("echo");
  });

  it("runs a tool through `module_call` with the domain function and the door's outbox", async () => {
    const afterWrite = vi.fn(async () => undefined);

    const called = json(
      await (
        await send(toolCall("module_call", { module: "notnow", tool: "create", arguments: { name: "x" } }), {
          plane: "platform",
          afterWrite,
        })
      ).json(),
    );

    expect(resultOf(called).isError).toBeUndefined();
    expect(json(resultOf(called).structuredContent)).toEqual({ created: "x" });
    expect(afterWrite).toHaveBeenCalledTimes(1);
  });

  it("answers validation_failed with the request id and the expected schema", async () => {
    const called = json(
      await (
        await send(toolCall("module_call", { module: "notnow", tool: "echo", arguments: { message: 42 } }), {
          plane: "platform",
        })
      ).json(),
    );
    const error = errorOf(resultOf(called));

    expect(resultOf(called).isError).toBe(true);
    expect(error).toMatchObject({ code: "validation_failed", request_id: "req-fixture" });
    expect(json(error.details).schema).toMatchObject({
      type: "object",
      properties: { message: { type: "string" } },
    });
    expect(JSON.stringify(error)).toContain("message");
  });

  it("answers the standard unknown-tool error for a tool the caller cannot see", async () => {
    const write = json(
      await (
        await send(toolCall("module_call", { module: "notnow", tool: "create", arguments: { name: "x" } }), {
          plane: "platform",
          modules: [fixtureModule({ exposure: "read" })],
          access: async () => ({
            mcp_exposed: "read",
            scopes: ["groups:read", "groups:write", "power:read"],
            mcp_tools_optional_enabled: [],
          }),
        })
      ).json(),
    );
    const admin = json(
      await (
        await send(toolCall("module_call", { module: "notnow", tool: "admin_only", arguments: {} }), {
          plane: "platform",
        })
      ).json(),
    );

    expect(JSON.stringify(resultOf(write).content)).toContain("Tool create not found");
    expect(JSON.stringify(resultOf(admin).content)).toContain("Tool admin_only not found");
  });

  it("answers not_found for a module the caller cannot use, without naming a cause", async () => {
    const called = json(
      await (await send(toolCall("module_call", { module: "nope", tool: "echo" }), { plane: "platform" })).json(),
    );

    expect(errorOf(resultOf(called))).toMatchObject({ code: "not_found", request_id: "req-fixture" });
  });

  it("charges one rate-limit unit for a module_call, like one tools/call", async () => {
    const storage = memoryStorage();

    await send(toolCall("module_call", { module: "notnow", tool: "echo", arguments: { message: "hi" } }), {
      plane: "platform",
      storage,
    });

    expect(storage.spent("mcp:key:key-1")).toBe(1);
  });

  it("replays an idempotent module_call write exactly like a direct call", async () => {
    const idempotency = memoryIdempotency();
    const run = vi.fn(async (args: unknown) => ({ created: (args as { name: string }).name }));
    const module = fixtureModule({
      registry: { ...fixtureModule().registry, create: { ...createTool, run } },
    });
    const headers = { "idempotency-key": "platform-key-0001" };
    const call = toolCall("module_call", { module: "notnow", tool: "create", arguments: { name: "Uno" } });

    await send(call, { plane: "platform", modules: [module], idempotency, headers });
    await send(call, { plane: "platform", modules: [module], idempotency, headers });

    expect(run).toHaveBeenCalledTimes(1);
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
    expect(toolsOf(listed)).toEqual(["echo", "forbidden", "notnow_list_tools", "power"]);
  });
});

describe("MCP rate limit", () => {
  it("shares one budget per key across endpoints and tools, never per route", async () => {
    const storage = memoryStorage();

    await send(toolCall("echo", { message: "a" }), { storage });
    await send(toolCall("create", { name: "b" }), { storage });
    await send(listTools, { storage, plane: "platform" });

    expect(storage.keys).toHaveLength(3);
    expect(new Set(storage.keys)).toEqual(new Set(["mcp:key:key-1"]));
    expect(storage.spent("mcp:key:key-1")).toBe(3);
  });

  it("spends one budget when a key alternates /mcp and /mcp/notnow", async () => {
    const storage = memoryStorage();
    const rateLimitPerMinute = async () => 2;

    const platform = await send(listTools, { storage, plane: "platform", rateLimitPerMinute });
    const single = await send(listTools, { storage, rateLimitPerMinute });
    const over = await send(listTools, { storage, plane: "platform", rateLimitPerMinute });

    expect(platform.status).toBe(200);
    expect(single.status).toBe(200);
    // Three requests, one budget: keying by endpoint would have allowed all three.
    expect(over.status).toBe(429);
  });

  it("answers 429 with Retry-After once the key budget is spent", async () => {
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

  it("charges one unit per tools/call in a JSON-RPC batch", async () => {
    const storage = memoryStorage();

    const response = await send(batchOf(5), { storage });

    expect(response.status).toBe(200);
    expect(storage.spent("mcp:key:key-1")).toBe(5);
  });

  it("counts a batch without calls as one unit", async () => {
    const storage = memoryStorage();

    const response = await send([listTools, { ...listTools, id: 4 }], { storage });

    expect(response.status).toBe(200);
    expect(storage.spent("mcp:key:key-1")).toBe(1);
  });

  it("refuses the batch with 429 and runs no tool once the budget is spent", async () => {
    const storage = memoryStorage();
    const run = vi.fn(async (args: unknown) => ({ echoed: (args as { message: string }).message }));
    const module = fixtureModule({ registry: { ...fixtureModule().registry, echo: { ...echoTool, run } } });
    const rateLimitPerMinute = async () => 5;

    const accepted = await send(batchOf(5), { storage, modules: [module], rateLimitPerMinute });
    expect(accepted.status).toBe(200);
    expect(run).toHaveBeenCalledTimes(5);

    const refused = await send(batchOf(1), { storage, modules: [module], rateLimitPerMinute });
    expect(refused.status).toBe(429);
    // The refused request spent its unit but executed nothing.
    expect(run).toHaveBeenCalledTimes(5);
    expect(storage.spent("mcp:key:key-1")).toBe(6);
  });

  it("keeps the SDK's 100-message batch ceiling and runs nothing past it", async () => {
    const storage = memoryStorage();

    const response = await send(batchOf(MCP_MAX_BATCH_MESSAGES + 1), { storage });

    expect(response.status).toBe(400);
  });

  it("rejects a cross-origin browser request before any tool runs", async () => {
    const call = await send(toolCall("echo", { message: "hi" }), {
      headers: { origin: "https://evil.example" },
    });

    expect(call.status).toBe(403);
  });
});

describe("MCP body limit", () => {
  it("refuses a declared body over 1 MiB with 413 and charges nothing", async () => {
    const storage = memoryStorage();

    const response = await send(listTools, {
      storage,
      headers: { "content-length": String(MCP_MAX_BODY_BYTES + 1) },
    });

    expect(response.status).toBe(413);
    const body = json(await response.json());
    expect(json(body.error)).toMatchObject({
      message: `Payload Too Large: Request body must not exceed ${MCP_MAX_BODY_BYTES} bytes`,
      data: { code: "payload_too_large", request_id: "req-fixture" },
    });
    expect(storage.keys).toHaveLength(0);
  });

  it("refuses a streamed body over 1 MiB even with no content-length header", async () => {
    const storage = memoryStorage();
    const oversized = toolCall("echo", { message: "x".repeat(MCP_MAX_BODY_BYTES) });

    const response = await send(oversized, { storage });

    expect(response.status).toBe(413);
    expect(storage.keys).toHaveLength(0);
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
        plane: "platform",
      },
      {
        rateLimitStorage: memoryStorage(),
        moduleAccess: async () => ({ mcp_exposed: "read_write", scopes: [], mcp_tools_optional_enabled: [] }),
      },
    );

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });
});

describe("MCP maintenance mode", () => {
  it("refuses a write tool with the door's 503 and never runs it", async () => {
    const run = vi.fn(async () => ({ created: "x" }));
    const module = fixtureModule({ registry: { ...fixtureModule().registry, create: { ...createTool, run } } });

    const called = await send(toolCall("create", { name: "x" }), {
      modules: [module],
      maintenanceMode: async () => true,
    });

    expect(called.status).toBe(503);
    const body = json(await called.json());
    expect(json(body.error)).toMatchObject({
      message: "Service under maintenance",
      data: { code: "maintenance", request_id: "req-fixture" },
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses a read tool too: every MCP request is a POST, like an unsafe REST method", async () => {
    const called = await send(toolCall("echo", { message: "hi" }), {
      maintenanceMode: async () => true,
    });

    expect(called.status).toBe(503);
  });

  it("keeps serving when the flag is off", async () => {
    const called = await send(toolCall("echo", { message: "hi" }), {
      maintenanceMode: async () => false,
    });

    expect(called.status).toBe(200);
    expect(json(resultOf(json(await called.json())).structuredContent)).toEqual({ echoed: "hi" });
  });
});

describe("MCP outbox publication", () => {
  it("publishes after a successful write, exactly like the REST door", async () => {
    const afterWrite = vi.fn(async () => undefined);

    const called = await send(toolCall("create", { name: "Su viaje" }), { afterWrite });

    expect(resultOf(json(await called.json())).isError).toBeUndefined();
    expect(afterWrite).toHaveBeenCalledTimes(1);
  });

  it("never publishes for a read", async () => {
    const afterWrite = vi.fn(async () => undefined);

    await send(toolCall("echo", { message: "hi" }), { afterWrite });

    expect(afterWrite).not.toHaveBeenCalled();
  });

  it("never publishes when the write failed", async () => {
    const afterWrite = vi.fn(async () => undefined);
    const run = vi.fn(async () => {
      throw new DomainError("conflict", "The season is closed");
    });
    const module = fixtureModule({ registry: { ...fixtureModule().registry, create: { ...createTool, run } } });

    const called = await send(toolCall("create", { name: "x" }), { modules: [module], afterWrite });

    expect(errorOf(resultOf(json(await called.json())))).toMatchObject({ code: "conflict" });
    expect(afterWrite).not.toHaveBeenCalled();
  });
});

describe("MCP idempotency", () => {
  it("replays the first answer and writes once for a repeated key", async () => {
    const idempotency = memoryIdempotency();
    const afterWrite = vi.fn(async () => undefined);
    const run = vi.fn(async (args: unknown) => ({ created: (args as { name: string }).name }));
    const module = fixtureModule({ registry: { ...fixtureModule().registry, create: { ...createTool, run } } });
    const headers = { "idempotency-key": "retry-key-0001" };

    const first = json(await (await send(toolCall("create", { name: "Su viaje" }), { modules: [module], idempotency, headers, afterWrite })).json());
    const second = json(await (await send(toolCall("create", { name: "Su viaje" }), { modules: [module], idempotency, headers, afterWrite })).json());

    expect(json(resultOf(first).structuredContent)).toEqual({ created: "Su viaje" });
    expect(json(resultOf(second).structuredContent)).toEqual({ created: "Su viaje" });
    expect(run).toHaveBeenCalledTimes(1);
    // A replay writes nothing, so it publishes nothing either.
    expect(afterWrite).toHaveBeenCalledTimes(1);
  });

  it("answers conflict for the same key with another payload and still writes once", async () => {
    const idempotency = memoryIdempotency();
    const run = vi.fn(async (args: unknown) => ({ created: (args as { name: string }).name }));
    const module = fixtureModule({ registry: { ...fixtureModule().registry, create: { ...createTool, run } } });
    const headers = { "idempotency-key": "retry-key-0002" };

    await send(toolCall("create", { name: "Uno" }), { modules: [module], idempotency, headers });
    const reused = json(await (await send(toolCall("create", { name: "Dos" }), { modules: [module], idempotency, headers })).json());

    expect(errorOf(resultOf(reused))).toMatchObject({
      code: "conflict",
      details: { idempotency: "payload_mismatch" },
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("accepts the key from params._meta when no header is present", async () => {
    const idempotency = memoryIdempotency();
    const run = vi.fn(async (args: unknown) => ({ created: (args as { name: string }).name }));
    const module = fixtureModule({ registry: { ...fixtureModule().registry, create: { ...createTool, run } } });
    const call = {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "create", arguments: { name: "Uno" }, _meta: { idempotency_key: "meta-key-0003" } },
    };

    await send(call, { modules: [module], idempotency });
    await send(call, { modules: [module], idempotency });

    expect(run).toHaveBeenCalledTimes(1);
  });

  it("runs twice without a key: retries stay unsafe unless the client opts in", async () => {
    const run = vi.fn(async (args: unknown) => ({ created: (args as { name: string }).name }));
    const module = fixtureModule({ registry: { ...fixtureModule().registry, create: { ...createTool, run } } });

    await send(toolCall("create", { name: "Uno" }), { modules: [module], idempotency: memoryIdempotency() });
    await send(toolCall("create", { name: "Uno" }), { modules: [module], idempotency: memoryIdempotency() });

    expect(run).toHaveBeenCalledTimes(2);
  });

  it("never consults the store for a read", async () => {
    const idempotency = memoryIdempotency();
    const claim = vi.spyOn(idempotency, "claim");

    await send(toolCall("echo", { message: "hi" }), {
      idempotency,
      headers: { "idempotency-key": "read-key-0004" },
    });

    expect(claim).not.toHaveBeenCalled();
  });

  it("rejects an oversized key as a tool validation error", async () => {
    const called = json(
      await (
        await send(toolCall("create", { name: "x" }), {
          idempotency: memoryIdempotency(),
          headers: { "idempotency-key": "k".repeat(201) },
        })
      ).json(),
    );

    expect(errorOf(resultOf(called))).toMatchObject({ code: "validation_failed" });
  });
});

describe("MCP catalogue guard", () => {
  it("fails loudly when a declared tool has no implementation", async () => {
    const broken = fixtureModule({ registry: { echo: echoTool } });

    const listed = await send(listTools, { modules: [broken] });

    // Not a shorter tool list: a deploy that cannot run what the manifest
    // declares is a 500, so no agent silently loses a tool.
    expect(listed.status).toBe(500);
    const body = json(await listed.json());
    expect(json(body.error).code).toBe(-32603);
  });

  it("serves normally when the registry covers the manifest", async () => {
    const listed = await send(listTools);

    expect(listed.status).toBe(200);
    expect(toolsOf(json(await listed.json()))).toEqual(["create", "echo", "forbidden", "notnow_list_tools", "power"]);
  });
});

describe("MCP budget from settings", () => {
  it("takes the per-minute limit from the instance, not the constant", async () => {
    let count = 0;
    const storage: RateLimitStorage = {
      async increment() {
        count += 1;
        return { count };
      },
    };

    await send(listTools, { storage, rateLimitPerMinute: async () => 2 });
    await send(listTools, { storage, rateLimitPerMinute: async () => 2 });
    const over = await send(listTools, { storage, rateLimitPerMinute: async () => 2 });

    expect(over.status).toBe(429);
  });
});
