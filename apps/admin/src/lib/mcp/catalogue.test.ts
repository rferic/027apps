import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import type { IdempotencyClaim } from "@027apps/core/api/idempotency.js";
import type { RateLimitStorage } from "@027apps/core/api/rate-limit-storage.js";
import {
  handleMcpRequest,
  type McpHandlerDeps,
  type McpRequestContext,
} from "@027apps/core/mcp/server.js";
import type { McpExposure, McpModule } from "@027apps/core/mcp/types.js";
import { MCP_MODULES } from "./modules";

/**
 * The catalogue the real instance serves, with the real manifests and the real
 * registries: 29 NotNow tools, 28 OweNo tools, and the gate that hides the
 * writes when the instance exposes a module as `read`.
 *
 * It runs here — no dev server, no database — because everything it needs is
 * static: the manifest each package ships and the registry file beside it. What
 * it cannot prove without a server (a real `initialize`, a real write, an
 * idempotent replay) is `scripts/mcp-smoke.mjs`, documented in `docs/mcp.md`.
 */

const manifestPath = (name: string) =>
  fileURLToPath(new URL(`../../../../../packages/${name}/manifest.json`, import.meta.url));

interface DeclaredTool {
  name: string;
  kind: "read" | "write";
  description: string;
  scopes: string[];
}

/** A tool a `read` grant can run: its kind and every scope it names are reads. */
const readableWith = (tool: DeclaredTool) =>
  tool.kind === "read" && tool.scopes.every((scope) => scope.endsWith(":read"));

function declaredTools(name: string): DeclaredTool[] {
  const manifest = JSON.parse(readFileSync(manifestPath(name), "utf8")) as { mcp_tools: DeclaredTool[] };
  return manifest.mcp_tools;
}

const notnowTools = declaredTools("todo");
const oweNoTools = declaredTools("owe-no");

const delegated: Extract<Caller, { kind: "delegated" }> = {
  kind: "delegated",
  keyId: "key-1",
  scopes: ["todo:read_write", "owe-no:read_write"],
  roleCap: "user",
  userId: "11111111-1111-4111-8111-111111111111",
};

/** The instance ceiling the tests move around; `none` is never served here. */
let exposure: McpExposure = "read";

function modules(): McpModule[] {
  return MCP_MODULES.map((definition) => ({
    key: definition.key,
    slug: definition.slug,
    exposure,
    scopes:
      definition.key === "todo"
        ? ["groups:read", "groups:write", "tasks:read", "tasks:write", "power:read"]
        : ["expenses:read", "expenses:read_write", "balances:read"],
    tools: definition.key === "todo" ? notnowTools : oweNoTools,
    registry: definition.registry,
  }));
}

const rateLimitStorage: RateLimitStorage = {
  async increment() {
    return { count: 1, resetAt: new Date(Date.now() + 60_000) };
  },
};

const idempotency = {
  async claim(): Promise<IdempotencyClaim> {
    return { status: "claimed" };
  },
  async complete() {},
  async release() {},
};

function deps(): McpHandlerDeps {
  return {
    rateLimitStorage,
    async moduleAccess(_caller: Caller, key: string) {
      const entry = modules().find((candidate) => candidate.key === key);
      if (!entry) return null;
      return { mcp_exposed: exposure, scopes: entry.scopes };
    },
    idempotency,
  };
}

function context(slug?: string): McpRequestContext {
  const defined = modules();
  const selected = slug === undefined ? defined : defined.filter((module) => module.slug === slug);
  return {
    requestId: "req-1",
    caller: delegated,
    modules: selected,
    endpoint: slug === undefined ? "mcp" : `mcp/${slug}`,
    aggregate: slug === undefined,
  };
}

function request(body: unknown): Request {
  return new Request("http://localhost/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify(body),
  });
}

async function listTools(slug?: string): Promise<string[]> {
  const response = await handleMcpRequest(
    request({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    context(slug),
    deps(),
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as { result: { tools: { name: string }[] } };
  return body.result.tools.map((tool) => tool.name).sort();
}

describe("the catalogue the instance serves", () => {
  it("declares exactly the tools the modules ship: 29 and 28", () => {
    expect(notnowTools).toHaveLength(29);
    expect(oweNoTools).toHaveLength(28);
    for (const definition of MCP_MODULES) {
      const tools = definition.key === "todo" ? notnowTools : oweNoTools;
      expect(Object.keys(definition.registry).sort()).toEqual(tools.map((tool) => tool.name).sort());
    }
  });

  it("lists every NotNow tool when the module is exposed as read_write", async () => {
    exposure = "read_write";
    const names = await listTools("notnow");
    expect(names).toEqual(notnowTools.map((tool) => tool.name).sort());
  });

  it("lists every OweNo tool when the module is exposed as read_write", async () => {
    exposure = "read_write";
    const names = await listTools("owe-no");
    expect(names).toEqual(oweNoTools.map((tool) => tool.name).sort());
  });

  it("namespaces the aggregate tools per module with the server's prefix", async () => {
    exposure = "read_write";
    const names = await listTools();
    expect(names).toHaveLength(57);
    expect(names.filter((name) => name.startsWith("notnow__"))).toHaveLength(29);
    expect(names.filter((name) => name.startsWith("owe-no__"))).toHaveLength(28);
    expect(names).toContain("notnow__notnow_list_groups");
    expect(names).toContain("owe-no__owe_no_list_groups");
  });
});

describe("the instance ceiling hides the write tools", () => {
  it("hides every write tool of a module exposed as read", async () => {
    exposure = "read";
    const notnow = await listTools("notnow");
    expect(notnow).toEqual(
      notnowTools.filter((tool) => tool.kind === "read").map((tool) => tool.name).sort(),
    );
    expect(notnow).toHaveLength(11);
    expect(notnow).not.toContain("notnow_create_task");

    const oweNo = await listTools("owe-no");
    expect(oweNo).toEqual(
      oweNoTools.filter((tool) => tool.kind === "read").map((tool) => tool.name).sort(),
    );
    expect(oweNo).toHaveLength(11);
  });

  it("refuses a write call under read exactly like an unknown tool", async () => {
    exposure = "read";
    const response = await handleMcpRequest(
      request({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "notnow_create_task", arguments: { group_id: "x", title: "x", idempotency_key: "k" } },
      }),
      context("notnow"),
      deps(),
    );
    const body = (await response.json()) as {
      result: { isError: boolean; content: { text: string }[] };
    };
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0]!.text).toContain("not found");
  });
});

describe("a delegated key narrows the catalogue", () => {
  it("gives a todo:read key the reads only, even when the instance allows writes", async () => {
    exposure = "read_write";
    const response = await handleMcpRequest(
      request({ jsonrpc: "2.0", id: 3, method: "tools/list" }),
      { ...context("notnow"), caller: { ...delegated, scopes: ["todo:read"] } },
      deps(),
    );
    const body = (await response.json()) as { result: { tools: { name: string }[] } };
    const names = body.result.tools.map((tool) => tool.name);
    // A read tool that names a write scope (`notnow_find_member_candidates`
    // needs `groups:write`) stays hidden: the grant is the ceiling.
    expect(names.sort()).toEqual(
      notnowTools.filter(readableWith).map((tool) => tool.name).sort(),
    );
    expect(names).not.toContain("notnow_create_task");
  });
});
