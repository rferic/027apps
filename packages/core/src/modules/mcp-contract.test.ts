import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isWriteScope } from "../mcp/catalog";
import {
  CATALOGUE_PATH,
  catalogueDrift,
  catalogueSnapshot,
  readPackagedManifests,
  serializeCatalogue,
  type CatalogueSnapshot,
} from "./catalogue";
import {
  MCP_TOOL_AUDIENCES,
  MCP_TOOL_EXPOSURES,
  WRITE_SCOPED_READ_EXCEPTIONS,
  validateManifest,
  type ModuleManifest,
} from "./manifest";

/**
 * The MCP contract every packaged module signs, in one place a module author can
 * read without opening the server: the manifest is the declaration, the
 * package's `docs/mcp.md` is what integrators read, and
 * `docs/mcp/catalogue.snapshot.json` is the memory that makes renaming a
 * published tool a deliberate act. `mcp-tools.test.ts` pins the two modules
 * that ship today; this file walks every packaged manifest, so a new module is
 * covered the day it lands and cannot forget the MCP.
 */
const PACKAGES = fileURLToPath(new URL("../../../../packages", import.meta.url));

function packaged(): ModuleManifest[] {
  return readPackagedManifests();
}

function withTools(manifests: readonly ModuleManifest[]): ModuleManifest[] {
  return manifests.filter((manifest) => manifest.mcp_tools.length > 0);
}

function docPath(manifest: ModuleManifest): string {
  if (!manifest.docs.mcp) throw new Error(`${manifest.key} declares MCP tools without docs.mcp`);
  return join(PACKAGES, manifest.key, manifest.docs.mcp);
}

/** A tool is documented by its own section, not by a passing mention in prose. */
function isDocumented(doc: string, name: string): boolean {
  return new RegExp(`^### \`${name}\``, "m").test(doc);
}

function undocumentedTools(manifests: readonly ModuleManifest[]): string[] {
  return withTools(manifests).flatMap((manifest) => {
    const doc = readFileSync(docPath(manifest), "utf8");
    return manifest.mcp_tools
      .filter((tool) => !isDocumented(doc, tool.name))
      .map((tool) => `${manifest.key}/${tool.name}`);
  });
}

function writeScopedReads(manifests: readonly ModuleManifest[]): string[] {
  return manifests
    .flatMap((manifest) =>
      manifest.mcp_tools
        .filter((tool) => tool.kind === "read" && tool.scopes.some(isWriteScope))
        .map((tool) => `${manifest.key}/${tool.name}`),
    )
    .sort();
}

/**
 * The aggregate endpoint names tools `<module>__<tool>`, so a repeated base
 * name still reaches the client, the docs and the audit log as the same tool.
 * Each name belongs to one module.
 */
function duplicatedToolNames(manifests: readonly ModuleManifest[]): string[] {
  const owners = new Map<string, Set<string>>();
  for (const manifest of manifests) {
    for (const tool of manifest.mcp_tools) {
      const modules = owners.get(tool.name) ?? new Set<string>();
      modules.add(manifest.key);
      owners.set(tool.name, modules);
    }
  }
  return [...owners]
    .filter(([, modules]) => modules.size > 1)
    .map(([name]) => name)
    .sort();
}

describe("MCP contract of packaged modules", () => {
  it("keeps docs/mcp/catalogue.snapshot.json generated from the manifests", () => {
    const generated = catalogueSnapshot(packaged());
    const committed = JSON.parse(readFileSync(CATALOGUE_PATH, "utf8")) as CatalogueSnapshot;
    expect(
      catalogueDrift(committed, generated),
      "run `pnpm mcp:catalogue` and commit the snapshot in the same PR",
    ).toEqual({ removed: [], added: [] });
    expect(serializeCatalogue(committed)).toBe(serializeCatalogue(generated));
  });

  it("stops a renamed tool until the snapshot is regenerated", () => {
    const [module] = withTools(packaged());
    if (!module) throw new Error("no packaged module declares MCP tools");
    const original = module.mcp_tools[0];
    const renamed = `${original.name}_v2`;
    const committed = catalogueSnapshot(packaged());
    const generated = catalogueSnapshot([
      { ...module, mcp_tools: [{ ...original, name: renamed }, ...module.mcp_tools.slice(1)] },
      ...packaged().filter((manifest) => manifest.key !== module.key),
    ]);

    expect(catalogueDrift(committed, generated)).toEqual({
      removed: [`${module.key}/${original.name}`],
      added: [`${module.key}/${renamed}`],
    });
  });

  it("documents every declared tool in the package's docs/mcp.md", () => {
    expect(undocumentedTools(packaged())).toEqual([]);
  });

  it("keeps read tools off write scopes unless the exception is audited", () => {
    expect(writeScopedReads(packaged())).toEqual(Object.keys(WRITE_SCOPED_READ_EXCEPTIONS).sort());
  });

  it("declares each tool name once across modules", () => {
    expect(duplicatedToolNames(packaged())).toEqual([]);
  });

  it("flags a tool name two modules both declare", () => {
    const [first, second] = withTools(packaged());
    expect(duplicatedToolNames([first, second])).toEqual([]);
    const shared = { ...first.mcp_tools[0], name: "shared_list" };
    expect(
      duplicatedToolNames([
        { ...first, mcp_tools: [shared] },
        { ...second, mcp_tools: [{ ...second.mcp_tools[0], name: "shared_list" }] },
      ]),
    ).toEqual(["shared_list"]);
  });
});

describe("MCP tool declaration rules", () => {
  /**
   * Probes start from the raw manifest so a patch reflects what a module author
   * writes, not the defaults parsing already applied. Revalidating the parsed
   * output is covered by the idempotency test below.
   */
  function rawDeclaration(): { manifest: Record<string, unknown>; tool: Record<string, unknown> } {
    const [module] = withTools(packaged());
    if (!module) throw new Error("no packaged module declares MCP tools");
    const manifest = JSON.parse(
      readFileSync(join(PACKAGES, module.key, "manifest.json"), "utf8"),
    ) as Record<string, unknown>;
    const tools = manifest.mcp_tools as Record<string, unknown>[];
    return { manifest, tool: tools[0] };
  }

  it("accepts only the declared audiences and exposures, and no empty examples", () => {
    const { manifest, tool } = rawDeclaration();

    for (const audience of MCP_TOOL_AUDIENCES) {
      const parsed = validateManifest({ ...manifest, mcp_tools: [{ ...tool, audience }] });
      expect(parsed.mcp_tools[0].audience).toBe(audience);
    }
    for (const exposure of MCP_TOOL_EXPOSURES) {
      const parsed = validateManifest({ ...manifest, mcp_tools: [{ ...tool, exposure }] });
      expect(parsed.mcp_tools[0].exposure).toBe(exposure);
    }

    expect(() =>
      validateManifest({ ...manifest, mcp_tools: [{ ...tool, audience: "public" }] }),
    ).toThrow();
    expect(() =>
      validateManifest({ ...manifest, mcp_tools: [{ ...tool, exposure: "always" }] }),
    ).toThrow();
    expect(
      validateManifest({ ...manifest, mcp_tools: [{ ...tool, examples: [] }] }).mcp_tools[0]
        .examples,
      "an empty list means no examples declared and stays valid",
    ).toEqual([]);
    expect(() =>
      validateManifest({ ...manifest, mcp_tools: [{ ...tool, examples: ["  "] }] }),
    ).toThrow();
    expect(() =>
      validateManifest({ ...manifest, mcp_tools: [{ ...tool, examples: [""] }] }),
    ).toThrow();
  });

  it("validates again a manifest it already validated", () => {
    for (const manifest of packaged()) {
      const once = validateManifest(manifest);
      expect(validateManifest(once), manifest.key).toEqual(once);
    }

    const { manifest, tool } = rawDeclaration();
    const declared = validateManifest({
      ...manifest,
      mcp_tools: [{ ...tool, examples: ["Which recipes use chickpeas?"] }],
    });
    const again = validateManifest(declared);
    expect(again.mcp_tools[0].examples).toEqual(["Which recipes use chickpeas?"]);
    expect(again).toEqual(declared);
  });

  it("declares every packaged tool inside the accepted contract", () => {
    for (const manifest of withTools(packaged())) {
      for (const tool of manifest.mcp_tools) {
        expect(MCP_TOOL_AUDIENCES, `${manifest.key}/${tool.name}`).toContain(tool.audience);
        expect(MCP_TOOL_EXPOSURES, `${manifest.key}/${tool.name}`).toContain(tool.exposure);
        expect(tool.description.trim().length, `${manifest.key}/${tool.name}`).toBeGreaterThan(0);
        expect(tool.scopes.length, `${manifest.key}/${tool.name}`).toBeGreaterThan(0);
      }
    }
  });
});
