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
  audience: "user" | "admin";
  exposure: "default" | "optional";
}

/**
 * The reads that still demand a write scope, and why they are allowed to.
 *
 * Every other `read` may only name read scopes: a reader must see every read a
 * reader can run. These three are import-flow listings: their only product
 * surface is importing (behind `expenses:read_write`), the REST routes behind
 * them demand that same scope, and they expose nothing `expenses:read` does not
 * already hand out (the caller's own CSV, the group's member names, the
 * movements it can list). Lowering their scope would open the REST route
 * instead, so they stay `read` and are listed here with their reason. A new
 * offender fails the coherence test below.
 */
const WRITE_SCOPED_READS: Record<string, string> = {
  oweno_preview_import: "import flow: only a writer can import; returns the caller's own CSV, parsed",
  oweno_list_imports: "import flow: history of the imports a writer made",
  oweno_list_import_mapping: "import flow: the member mapping a writer uses to commit",
};

const isWriteScope = (scope: string) => scope.endsWith(":write") || scope.endsWith(":read_write");

function declaredManifest(name: string) {
  return JSON.parse(readFileSync(manifestPath(name), "utf8")) as {
    name: string;
    branding: { description: string };
    mcp?: { description: string; questions: string[] };
    mcp_tools: DeclaredTool[];
  };
}

const notnowManifest = declaredManifest("todo");
const oweNoManifest = declaredManifest("owe-no");
const financesManifest = declaredManifest("finances");
const datesManifest = declaredManifest("dates");
const papersManifest = declaredManifest("papers");
const routinesManifest = declaredManifest("routines");
const notnowTools = notnowManifest.mcp_tools;
const oweNoTools = oweNoManifest.mcp_tools;
const financesTools = financesManifest.mcp_tools;
const datesTools = datesManifest.mcp_tools;
const papersTools = papersManifest.mcp_tools;
const routinesTools = routinesManifest.mcp_tools;

/** The manifest fields `list_modules` publishes, with the branding fallback. */
const meta: Record<string, { name: string; description: string; questions: string[] }> = {
  todo: {
    name: notnowManifest.name,
    description: notnowManifest.mcp?.description ?? notnowManifest.branding.description,
    questions: notnowManifest.mcp?.questions ?? [],
  },
  "owe-no": {
    name: oweNoManifest.name,
    description: oweNoManifest.mcp?.description ?? oweNoManifest.branding.description,
    questions: oweNoManifest.mcp?.questions ?? [],
  },
  finances: {
    name: financesManifest.name,
    description: financesManifest.mcp?.description ?? financesManifest.branding.description,
    questions: financesManifest.mcp?.questions ?? [],
  },
  dates: {
    name: datesManifest.name,
    description: datesManifest.mcp?.description ?? datesManifest.branding.description,
    questions: datesManifest.mcp?.questions ?? [],
  },
  papers: {
    name: papersManifest.name,
    description: papersManifest.mcp?.description ?? papersManifest.branding.description,
    questions: papersManifest.mcp?.questions ?? [],
  },
  routines: {
    name: routinesManifest.name,
    description: routinesManifest.mcp?.description ?? routinesManifest.branding.description,
    questions: routinesManifest.mcp?.questions ?? [],
  },
};

const scopesByKey: Record<string, string[]> = {
  todo: ["groups:read", "groups:write", "tasks:read", "tasks:write", "power:read"],
  "owe-no": ["expenses:read", "expenses:read_write", "balances:read"],
  finances: ["finances:read", "finances:read_write"],
  dates: ["dates:read", "dates:read_write"],
  papers: ["papers:read", "papers:read_write"],
  routines: ["routines:read", "routines:read_write"],
};

const toolsByKey: Record<string, DeclaredTool[]> = {
  todo: notnowTools,
  "owe-no": oweNoTools,
  finances: financesTools,
  dates: datesTools,
  papers: papersTools,
  routines: routinesTools,
};

const delegated: Extract<Caller, { kind: "delegated" }> = {
  kind: "delegated",
  keyId: "key-1",
  scopes: ["todo:read_write", "owe-no:read_write", "finances:read", "dates:read_write", "papers:read_write", "routines:read_write"],
  roleCap: "user",
  userId: "11111111-1111-4111-8111-111111111111",
};

/** The instance ceiling the tests move around; `none` is never served here. */
let exposure: McpExposure = "read";
/** The optional tools the instance switches on; empty keeps the curated set. */
let optionalEnabled: string[] = [];

function modules(): McpModule[] {
  return MCP_MODULES.map((definition) => ({
    key: definition.key,
    slug: definition.slug,
    ...meta[definition.key]!,
    exposure,
    scopes: scopesByKey[definition.key]!,
    optionalToolsEnabled: optionalEnabled,
    tools: toolsByKey[definition.key]!,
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
      return {
        mcp_exposed: exposure,
        scopes: entry.scopes,
        mcp_tools_optional_enabled: optionalEnabled,
      };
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
    plane: slug === undefined ? "platform" : "module",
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

async function callPlatform(name: string, args: unknown) {
  const response = await handleMcpRequest(
    request({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } }),
    context(),
    deps(),
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    result: { isError?: boolean; structuredContent?: Record<string, unknown> };
  };
  return body.result;
}

describe("the catalogue the instance serves", () => {
  it("declares exactly the tools the modules ship: 29 NotNow, 28 OweNo, 3 Finances, 4 Dates, 5 Papers and 8 Routines", () => {
    expect(notnowTools).toHaveLength(29);
    expect(oweNoTools).toHaveLength(28);
    expect(financesTools).toHaveLength(3);
    expect(datesTools).toHaveLength(4);
    expect(papersTools).toHaveLength(5);
    expect(routinesTools).toHaveLength(8);
    for (const definition of MCP_MODULES) {
      const tools = toolsByKey[definition.key]!;
      expect(Object.keys(definition.registry).sort()).toEqual(tools.map((tool) => tool.name).sort());
    }
  });

  const curated = (tools: DeclaredTool[]) =>
    tools.filter((tool) => tool.exposure === "default").map((tool) => tool.name);

  it("serves the curated NotNow catalogue plus its discovery tool", async () => {
    exposure = "read_write";
    const names = await listTools("notnow");
    expect(names).toEqual([...curated(notnowTools), "notnow_list_tools"].sort());
    // The long tail is discovered through `module_tools`, not advertised here.
    expect(names).not.toContain("notnow_update_group");
  });

  it("serves the curated OweNo catalogue plus its discovery tool", async () => {
    exposure = "read_write";
    const names = await listTools("oweno");
    expect(names).toEqual([...curated(oweNoTools), "oweno_list_tools"].sort());
    expect(names).not.toContain("oweno_preview_import");
  });

  it("serves the three read-only Finances tools plus its discovery tool", async () => {
    exposure = "read_write";
    const names = await listTools("finances");
    expect(names).toEqual([...curated(financesTools), "finances_list_tools"].sort());
    expect(financesTools.every((tool) => tool.kind === "read")).toBe(true);
    expect(names).toHaveLength(4);
  });

  it("serves the curated Dates catalogue plus its discovery tool", async () => {
    exposure = "read_write";
    optionalEnabled = [];
    const names = await listTools("dates");
    expect(names).toEqual([...curated(datesTools), "dates_list_tools"].sort());
    expect(names).toContain("dates_list_upcoming");
    expect(names).toContain("dates_create");
    expect(names).toContain("dates_update");
    // The delete tool stays optional: discovered with its schema, not curated.
    expect(names).not.toContain("dates_delete");
    expect(datesTools.filter((tool) => tool.kind === "read")).toHaveLength(1);
    expect(datesTools.filter((tool) => tool.kind === "write")).toHaveLength(3);
  });

  it("serves the curated Papers catalogue plus its discovery tool", async () => {
    exposure = "read_write";
    const names = await listTools("papers");
    expect(names).toEqual([...curated(papersTools), "papers_list_tools"].sort());
    expect(names).toEqual(
      [
        "papers_list",
        "papers_get",
        "papers_create",
        "papers_update",
        "papers_list_tools",
      ].sort(),
    );
    expect(names).not.toContain("papers_delete");
  });

  it("serves the Routines catalogue plus its discovery tool", async () => {
    exposure = "read_write";
    optionalEnabled = [];
    const names = await listTools("routines");
    expect(names).toEqual([...curated(routinesTools), "routines_list_tools"].sort());
    expect(names).toEqual(
      [
        "routines_list",
        "routines_today",
        "routines_create",
        "routines_update",
        "routines_mark",
        "routines_correct",
        "routines_list_tools",
      ].sort(),
    );
    // History and delete stay optional: discovered with their schema.
    expect(names).not.toContain("routines_history");
    expect(names).not.toContain("routines_delete");
  });

  it("answers the four platform tools on /mcp, whatever the catalogue", async () => {
    exposure = "read_write";
    const names = await listTools();
    expect(names).toEqual(["list_modules", "me", "module_call", "module_tools"]);
  });

  it("discovers every declared tool with its argument schema through module_tools", async () => {
    exposure = "read_write";
    for (const [slug, tools] of [
      ["notnow", notnowTools],
      ["oweno", oweNoTools],
      ["finances", financesTools],
      ["dates", datesTools],
      ["papers", papersTools],
      ["routines", routinesTools],
    ] as const) {
      const result = await callPlatform("module_tools", { module: slug });
      expect(result.isError).toBeUndefined();
      const discovered = (result.structuredContent?.tools ?? []) as {
        name: string;
        inputSchema: { type?: string };
      }[];
      expect(discovered.map((tool) => tool.name).sort()).toEqual(tools.map((tool) => tool.name).sort());
      for (const tool of discovered) {
        expect({ tool: tool.name, type: tool.inputSchema.type }).toEqual({
          tool: tool.name,
          type: "object",
        });
      }
    }
  });
});

describe("the instance ceiling hides the write tools", () => {
  it("hides every write tool of a module exposed as read", async () => {
    exposure = "read";
    const notnow = await listTools("notnow");
    expect(notnow).toEqual(
      [...notnowTools.filter((tool) => tool.kind === "read" && tool.exposure === "default").map((tool) => tool.name), "notnow_list_tools"].sort(),
    );
    expect(notnow).not.toContain("notnow_create_task");

    const oweNo = await listTools("oweno");
    expect(oweNo).toEqual(
      [...oweNoTools.filter((tool) => tool.kind === "read" && tool.exposure === "default").map((tool) => tool.name), "oweno_list_tools"].sort(),
    );
    expect(oweNo).toHaveLength(7);

    const dates = await listTools("dates");
    expect(dates).toEqual(
      [
        ...datesTools
          .filter((tool) => tool.kind === "read" && tool.exposure === "default")
          .map((tool) => tool.name),
        "dates_list_tools",
      ].sort(),
    );
    expect(dates).toContain("dates_list_upcoming");
    expect(dates).not.toContain("dates_create");
    expect(dates).not.toContain("dates_update");
    expect(dates).not.toContain("dates_delete");

    const papers = await listTools("papers");
    expect(papers).toEqual(
      [...papersTools.filter((tool) => tool.kind === "read" && tool.exposure === "default").map((tool) => tool.name), "papers_list_tools"].sort(),
    );
    expect(papers).toEqual(["papers_get", "papers_list", "papers_list_tools"]);

    const routines = await listTools("routines");
    expect(routines).toEqual(
      [
        ...routinesTools
          .filter((tool) => tool.kind === "read" && tool.exposure === "default")
          .map((tool) => tool.name),
        "routines_list_tools",
      ].sort(),
    );
    expect(routines).toContain("routines_list");
    expect(routines).toContain("routines_today");
    expect(routines).not.toContain("routines_create");
    expect(routines).not.toContain("routines_history");
    expect(routines).not.toContain("routines_delete");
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

    for (const name of ["dates_create", "dates_update", "dates_delete"]) {
      const datesResponse = await handleMcpRequest(
        request({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name, arguments: { event_id: "x", title: "x", startsAt: "2027-04-12T09:00:00Z" } },
        }),
        context("dates"),
        deps(),
      );
      const datesBody = (await datesResponse.json()) as {
        result: { isError: boolean; content: { text: string }[] };
      };
      expect(datesBody.result.isError, name).toBe(true);
      expect(datesBody.result.content[0]!.text, name).toContain("not found");
    }
  });
});

describe("the instance switch enables optional tools", () => {
  /** `module_tools` entries for one module, as the platform plane answers them. */
  async function discovered(slug: string) {
    const result = await callPlatform("module_tools", { module: slug });
    expect(result.isError).toBeUndefined();
    return (result.structuredContent?.tools ?? []) as { name: string; enabled: boolean }[];
  }

  /**
   * The long-tail tool a probe relies on. #318 curated `notnow_create_group`, so
   * the probe moved to one that stayed `optional`. This assertion makes the next
   * curation change fail here with a clear message instead of a puzzling
   * `enabled: true`.
   */
  function optionalProbe(name: string): DeclaredTool {
    const tool = notnowTools.find((candidate) => candidate.name === name);
    expect(tool, `${name} must exist in the NotNow manifest`).toBeDefined();
    expect(
      tool!.exposure,
      `${name} is a long-tail probe: pick another optional tool if it becomes default`,
    ).toBe("optional");
    return tool!;
  }

  it("keeps an unswitched optional tool out of the endpoint but discoverable with enabled: false", async () => {
    exposure = "read_write";
    optionalEnabled = [];
    const probe = optionalProbe("notnow_get_group");

    const names = await listTools("notnow");
    // A tool still `optional` in the manifest is not part of the curated list.
    expect(names).not.toContain(probe.name);
    expect(names).toContain("notnow_create_task");

    const entry = (await discovered("notnow")).find((tool) => tool.name === probe.name);
    expect(entry).toMatchObject({ enabled: false });
  });

  it("serves an optional tool the instance enabled and flags it enabled", async () => {
    exposure = "read_write";
    optionalEnabled = ["notnow_get_group"];
    const enabled = optionalProbe("notnow_get_group");
    const off = optionalProbe("notnow_update_group");

    const names = await listTools("notnow");
    expect(names).toContain(enabled.name);

    const tools = await discovered("notnow");
    expect(tools.find((tool) => tool.name === enabled.name)).toMatchObject({ enabled: true });
    // A tool not on the list stays served-only discovery, switched off.
    expect(tools.find((tool) => tool.name === off.name)).toMatchObject({ enabled: false });
  });

  it("keeps the ceiling above the switch: an enabled optional write stays hidden under read", async () => {
    exposure = "read";
    const probe = optionalProbe("notnow_update_group");
    optionalEnabled = [probe.name];

    const names = await listTools("notnow");
    expect(names).not.toContain(probe.name);

    const tools = await discovered("notnow");
    expect(tools.map((tool) => tool.name)).not.toContain(probe.name);
  });

  it("ignores a stale name the manifest no longer declares", async () => {
    exposure = "read_write";
    optionalEnabled = ["notnow_removed_tool"];

    const names = await listTools("notnow");
    expect(names).toEqual(
      [...notnowTools.filter((tool) => tool.exposure === "default").map((tool) => tool.name), "notnow_list_tools"].sort(),
    );
    expect((await discovered("notnow")).map((tool) => tool.name)).not.toContain("notnow_removed_tool");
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
    // Every NotNow read is visible: none of them asks for a write scope any
    // more (the member picker left that set, see the coherence test).
    expect(names.sort()).toEqual(
      [...notnowTools.filter((tool) => tool.kind === "read" && tool.exposure === "default").map((tool) => tool.name), "notnow_list_tools"].sort(),
    );
    expect(names).not.toContain("notnow_create_task");
    expect(names).not.toContain("notnow_find_member_candidates");
  });
});

describe("kind and scope stay coherent", () => {
  const all = [
    ...notnowTools.map((tool) => ({ module: "todo", tool })),
    ...oweNoTools.map((tool) => ({ module: "owe-no", tool })),
    ...financesTools.map((tool) => ({ module: "finances", tool })),
    ...datesTools.map((tool) => ({ module: "dates", tool })),
    ...papersTools.map((tool) => ({ module: "papers", tool })),
    ...routinesTools.map((tool) => ({ module: "routines", tool })),
  ];

  it("keeps every read on read scopes, except the documented OweNo import listings", () => {
    const offenders = all
      .filter(({ tool }) => tool.kind === "read" && tool.scopes.some(isWriteScope))
      .map(({ tool }) => tool.name)
      .sort();
    expect(offenders).toEqual(Object.keys(WRITE_SCOPED_READS).sort());
  });

  it("names a write scope on every write, so a read key can never reach one", () => {
    for (const { tool } of all.filter(({ tool }) => tool.kind === "write")) {
      expect({ tool: tool.name, hasWriteScope: tool.scopes.some(isWriteScope) }).toEqual({
        tool: tool.name,
        hasWriteScope: true,
      });
    }
  });
});
