import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { isWriteScope } from "../mcp/catalog";
import { WRITE_SCOPED_READ_EXCEPTIONS, validateManifest, type ModuleManifest } from "./manifest";

/**
 * The MCP declaration of the two modules that expose tools today. The manifest
 * is the contract the server reads, so it must validate, every declared tool
 * must be documented in `docs.mcp`, every scope must already belong to the
 * module, and no name may repeat. A declaration that skips one of those is a
 * shipped tool the server cannot grant, document or audit correctly.
 */
const PACKAGES = fileURLToPath(new URL("../../../../packages", import.meta.url));

const MODULES = [
  { key: "todo", prefix: "notnow_" },
  { key: "owe-no", prefix: "oweno_" },
  { key: "finances", prefix: "finances_" },
  { key: "dates", prefix: "dates_" },
  { key: "papers", prefix: "papers_" },
  { key: "routines", prefix: "routines_" },
] as const;

/**
 * The curated catalogue the owner approved (sprint 24, F1): the tools each
 * module endpoint advertises by default. Every other declared tool stays
 * `optional` and is discovered with its schema instead of sitting in the
 * model's context. A count or a name change here is a product decision.
 */
const CURATED: Record<string, readonly string[]> = {
  todo: [
    "notnow_list_groups",
    "notnow_create_group",
    "notnow_list_tasks",
    "notnow_list_my_tasks",
    "notnow_get_task",
    "notnow_create_task",
    "notnow_update_task",
    "notnow_claim_task",
    "notnow_complete_task",
    "notnow_list_requests",
    "notnow_request_task",
    "notnow_accept_request",
    "notnow_deny_request",
    "notnow_add_member",
  ],
  "owe-no": [
    "oweno_list_groups",
    "oweno_create_group",
    "oweno_get_group",
    "oweno_list_members",
    "oweno_list_movements",
    "oweno_create_movement",
    "oweno_update_movement",
    "oweno_delete_movement",
    "oweno_get_balances",
    "oweno_get_summary",
    "oweno_add_member",
  ],
  finances: ["finances_list_accounts", "finances_list_movements", "finances_report"],
  dates: ["dates_list_upcoming", "dates_create", "dates_update"],
  papers: ["papers_list", "papers_get", "papers_create", "papers_update"],
  routines: [
    "routines_list",
    "routines_today",
    "routines_create",
    "routines_update",
    "routines_mark",
    "routines_correct",
  ],
};

function load(key: string): { manifest: ModuleManifest; doc: string } {
  const dir = join(PACKAGES, key);
  const manifest = validateManifest(JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")));
  if (!manifest.docs.mcp) throw new Error(`${key} declares MCP tools without docs.mcp`);
  return { manifest, doc: readFileSync(join(dir, manifest.docs.mcp), "utf8") };
}

function undocumentedTools(manifest: ModuleManifest, doc: string): string[] {
  return manifest.mcp_tools.filter((tool) => !doc.includes(tool.name)).map((tool) => tool.name);
}

function inventedScopes(manifest: ModuleManifest): string[] {
  const declared = new Set(manifest.scopes);
  return manifest.mcp_tools.flatMap((tool) =>
    tool.scopes
      .filter((scope) => !declared.has(scope))
      .map((scope) => `${tool.name}:${scope}`),
  );
}

function repeatedNames(manifest: ModuleManifest): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const tool of manifest.mcp_tools) {
    if (seen.has(tool.name)) repeated.add(tool.name);
    seen.add(tool.name);
  }
  return [...repeated];
}

describe.each(MODULES)("$key MCP tools", ({ key, prefix }) => {
  let manifest: ModuleManifest;
  let doc: string;

  beforeAll(() => {
    ({ manifest, doc } = load(key));
  });

  it("validates against the Core manifest contract", () => {
    expect(manifest.key).toBe(key);
    expect(manifest.mcp_tools.length).toBeGreaterThan(0);
    expect(manifest.docs.mcp).toBe("docs/mcp.md");
  });

  it("documents every tool in its docs/mcp.md", () => {
    expect(undocumentedTools(manifest, doc)).toEqual([]);
  });

  it("uses only scopes the module already declares", () => {
    expect(inventedScopes(manifest)).toEqual([]);
  });

  it("keeps every tool name unique", () => {
    expect(repeatedNames(manifest)).toEqual([]);
  });

  it("names tools <module>_<verb>_<object> in snake_case", () => {
    for (const tool of manifest.mcp_tools) {
      expect(tool.name, tool.name).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(tool.name.startsWith(prefix), tool.name).toBe(true);
    }
  });
});

describe("curated MCP catalogue", () => {
  it("pins the curated counts the owner approved", () => {
    expect(CURATED.todo).toHaveLength(14);
    expect(CURATED["owe-no"]).toHaveLength(11);
    expect(CURATED.finances).toHaveLength(3);
    expect(CURATED.dates).toHaveLength(3);
    expect(CURATED.papers).toHaveLength(4);
    expect(CURATED.routines).toHaveLength(6);
  });

  it("keeps Papers at two reads and three writes, with delete optional and scopes matching kind", () => {
    const { manifest } = load("papers");
    expect(manifest.mcp_tools.map((tool) => tool.name).sort()).toEqual([
      "papers_create",
      "papers_delete",
      "papers_get",
      "papers_list",
      "papers_update",
    ]);
    for (const tool of manifest.mcp_tools) {
      expect(tool.name.startsWith("papers_"), tool.name).toBe(true);
      expect(tool.audience, tool.name).toBe("user");
      expect(tool.kind, tool.name).toBe(
        tool.name === "papers_list" || tool.name === "papers_get" ? "read" : "write",
      );
      expect(tool.scopes, tool.name).toEqual([
        tool.kind === "read" ? "papers:read" : "papers:read_write",
      ]);
      expect(tool.exposure, tool.name).toBe(
        tool.name === "papers_delete" ? "optional" : "default",
      );
    }
  });

  it("keeps Dates at one read and three writes with dates:read and dates:read_write", () => {
    const { manifest } = load("dates");
    expect(manifest.mcp_tools.map((tool) => tool.name).sort()).toEqual([
      "dates_create",
      "dates_delete",
      "dates_list_upcoming",
      "dates_update",
    ]);
    expect(manifest.mcp_tools.filter((tool) => tool.kind === "read").map((tool) => tool.name)).toEqual([
      "dates_list_upcoming",
    ]);
    for (const tool of manifest.mcp_tools) {
      expect(tool.name.startsWith("dates_"), tool.name).toBe(true);
      expect(tool.audience, tool.name).toBe("user");
      expect(tool.scopes, tool.name).toEqual([
        tool.kind === "read" ? "dates:read" : "dates:read_write",
      ]);
      expect(tool.exposure, tool.name).toBe(tool.name === "dates_delete" ? "optional" : "default");
    }
  });

  it("keeps Routines at three reads and five writes with its own scopes", () => {
    const { manifest } = load("routines");
    expect(manifest.mcp_tools.map((tool) => tool.name).sort()).toEqual([
      "routines_correct",
      "routines_create",
      "routines_delete",
      "routines_history",
      "routines_list",
      "routines_mark",
      "routines_today",
      "routines_update",
    ]);
    for (const tool of manifest.mcp_tools) {
      expect(tool.name.startsWith("routines_"), tool.name).toBe(true);
      expect(tool.audience, tool.name).toBe("user");
      expect(tool.scopes, tool.name).toEqual([
        tool.kind === "read" ? "routines:read" : "routines:read_write",
      ]);
      expect(tool.exposure, tool.name).toBe(
        tool.name === "routines_history" || tool.name === "routines_delete"
          ? "optional"
          : "default",
      );
    }
    expect(manifest.mcp_tools.filter((tool) => tool.kind === "read")).toHaveLength(3);
    expect(manifest.mcp_tools.filter((tool) => tool.kind === "write")).toHaveLength(5);
  });

  it("keeps Finances read-only with finances:read on every declared tool", () => {
    const { manifest } = load("finances");
    for (const tool of manifest.mcp_tools) {
      expect(tool.name.startsWith("finances_"), tool.name).toBe(true);
      expect(tool.kind, tool.name).toBe("read");
      expect(tool.scopes, tool.name).toEqual(["finances:read"]);
    }
  });

  for (const { key } of MODULES) {
    it(`${key} advertises exactly the curated tools by default`, () => {
      const { manifest } = load(key);
      const curated = manifest.mcp_tools
        .filter((tool) => tool.exposure === "default")
        .map((tool) => tool.name)
        .sort();
      expect(curated).toEqual([...CURATED[key]].sort());
    });

    it(`${key} leaves the rest optional, all for the user audience`, () => {
      const { manifest } = load(key);
      for (const tool of manifest.mcp_tools) {
        expect(tool.audience, tool.name).toBe("user");
        expect(tool.exposure, tool.name).toBe(
          CURATED[key].includes(tool.name) ? "default" : "optional",
        );
      }
    });

    it(`${key} describes itself and the questions its MCP answers`, () => {
      const { manifest } = load(key);
      expect(manifest.mcp?.description.trim().length ?? 0, key).toBeGreaterThan(0);
      expect(manifest.mcp?.questions.length ?? 0, key).toBeGreaterThan(0);
    });
  }

  it("keeps write-scoped reads to the documented exceptions, no more", () => {
    const offenders = MODULES.flatMap(({ key }) => {
      const { manifest } = load(key);
      return manifest.mcp_tools
        .filter((tool) => tool.kind === "read" && tool.scopes.some(isWriteScope))
        .map((tool) => `${manifest.key}/${tool.name}`);
    }).sort();
    expect(offenders).toEqual(Object.keys(WRITE_SCOPED_READ_EXCEPTIONS).sort());
  });
});

describe("MCP tool declaration guards", () => {
  it("flags a declared tool that its docs do not mention", () => {
    const { manifest, doc } = load("todo");
    const broken: ModuleManifest = {
      ...manifest,
      mcp_tools: [
        ...manifest.mcp_tools,
        {
          name: "notnow_undocumented_probe",
          kind: "read",
          description: "Probe tool added without documentation.",
          scopes: ["groups:read"],
          audience: "user",
          exposure: "default",
          examples: [],
        },
      ],
    };
    expect(undocumentedTools(broken, doc)).toEqual(["notnow_undocumented_probe"]);
  });

  it("rejects a tool whose scope the manifest does not declare", () => {
    const { manifest } = load("owe-no");
    const broken: ModuleManifest = {
      ...manifest,
      mcp_tools: [
        {
          name: "oweno_list_groups",
          kind: "read",
          description: "Probe tool with an invented scope.",
          scopes: ["expenses:read", "billing:write"],
          audience: "user",
          exposure: "default",
          examples: [],
        },
      ],
    };
    expect(() => validateManifest(broken)).toThrow();
  });

  it("rejects duplicate tool names", () => {
    const { manifest } = load("todo");
    const tool = manifest.mcp_tools[0];
    const broken: ModuleManifest = { ...manifest, mcp_tools: [tool, tool] };
    expect(() => validateManifest(broken)).toThrow();
  });
});
