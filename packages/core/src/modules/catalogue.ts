import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  validateManifest,
  type McpToolAudience,
  type McpToolExposure,
  type ModuleManifest,
} from "./manifest";

/**
 * The MCP catalogue snapshot (sprint 24, F1).
 *
 * A deterministic copy of every tool the packaged modules expose, generated
 * from the manifests and compared in CI (`catalogue.test.ts`). Adding,
 * renaming or dropping a published tool therefore fails until the snapshot is
 * regenerated in the same PR: the catalogue cannot change by accident. It is
 * review material, not a second source of truth — the manifest stays canonical.
 *
 * Regenerate it with `pnpm mcp:catalogue` (root) after an intentional change.
 */
export interface CatalogueTool {
  name: string;
  kind: "read" | "write";
  audience: McpToolAudience;
  exposure: McpToolExposure;
  scopes: string[];
}

export interface CatalogueModule {
  key: string;
  name: string;
  tools: CatalogueTool[];
}

export interface CatalogueSnapshot {
  version: 1;
  modules: CatalogueModule[];
}

const PACKAGES_ROOT = new URL("../../../../packages/", import.meta.url);

export const CATALOGUE_PATH = fileURLToPath(
  new URL("../../../../docs/mcp/catalogue.snapshot.json", import.meta.url),
);

/** Byte-order comparison: stable across platforms and locales. */
const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Reads and validates every packaged manifest (`packages/<key>/manifest.json`).
 * A module that does not validate never reaches the snapshot: the installer
 * would reject it too.
 */
export function readPackagedManifests(root: URL | string = PACKAGES_ROOT): ModuleManifest[] {
  const dir = typeof root === "string" ? root : fileURLToPath(root);
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(dir, entry.name, "manifest.json"))
    .filter((path) => existsSync(path))
    .map((path) => validateManifest(JSON.parse(readFileSync(path, "utf8"))))
    .sort((a, b) => byName(a.key, b.key));
}

/**
 * The catalogue of the modules that declare MCP tools, with modules and tools
 * sorted. A packaged module without tools (the test fixture) is not a
 * catalogue entry: it exposes nothing.
 */
export function catalogueSnapshot(manifests: readonly ModuleManifest[]): CatalogueSnapshot {
  const modules = manifests
    .filter((manifest) => manifest.mcp_tools.length > 0)
    .map((manifest) => ({
      key: manifest.key,
      name: manifest.name,
      tools: [...manifest.mcp_tools]
        .sort((a, b) => byName(a.name, b.name))
        .map((tool) => ({
          name: tool.name,
          kind: tool.kind,
          audience: tool.audience,
          exposure: tool.exposure,
          scopes: [...tool.scopes].sort(byName),
        })),
    }))
    .sort((a, b) => byName(a.key, b.key));
  return { version: 1, modules };
}

/** Canonical serialization: fixed key order, 2 spaces and a final newline. */
export function serializeCatalogue(snapshot: CatalogueSnapshot): string {
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

/** Tools present on one side of the comparison only, as `<module>/<tool>`. */
export interface CatalogueDrift {
  removed: string[];
  added: string[];
}

function toolIds(snapshot: CatalogueSnapshot): string[] {
  return snapshot.modules.flatMap((module) =>
    module.tools.map((tool) => `${module.key}/${tool.name}`),
  );
}

/**
 * Names the tools that differ between the committed snapshot and the one
 * generated from the manifests. A rename shows up once in each list, which is
 * the signal CI must stop on until the snapshot is regenerated in the same PR;
 * `catalogue.test.ts` still compares the canonical bytes, so a change of
 * `kind`, `audience`, `exposure` or `scopes` is caught too.
 */
export function catalogueDrift(
  committed: CatalogueSnapshot,
  generated: CatalogueSnapshot,
): CatalogueDrift {
  const before = new Set(toolIds(committed));
  const after = new Set(toolIds(generated));
  return {
    removed: toolIds(committed)
      .filter((id) => !after.has(id))
      .sort(byName),
    added: toolIds(generated)
      .filter((id) => !before.has(id))
      .sort(byName),
  };
}

function parseSnapshot(text: string): CatalogueSnapshot | null {
  try {
    return JSON.parse(text) as CatalogueSnapshot;
  } catch {
    return null;
  }
}

function main(): void {
  const check = process.argv.includes("--check");
  const generated = serializeCatalogue(catalogueSnapshot(readPackagedManifests()));

  if (check) {
    const current = existsSync(CATALOGUE_PATH) ? readFileSync(CATALOGUE_PATH, "utf8") : null;
    if (current !== generated) {
      const committed = current === null ? null : parseSnapshot(current);
      const drift =
        committed === null
          ? null
          : catalogueDrift(committed, catalogueSnapshot(readPackagedManifests()));
      const drifted = drift ? [...drift.removed, ...drift.added] : [];
      const detail = drifted.length > 0 ? ` Drifted tools: ${drifted.join(", ")}.` : "";
      process.stderr.write(
        `mcp:catalogue docs/mcp/catalogue.snapshot.json is out of date.${detail} Run \`pnpm mcp:catalogue\`.\n`,
      );
      process.exitCode = 1;
      return;
    }
    process.stdout.write("mcp:catalogue docs/mcp/catalogue.snapshot.json is up to date\n");
    return;
  }

  mkdirSync(dirname(CATALOGUE_PATH), { recursive: true });
  writeFileSync(CATALOGUE_PATH, generated, "utf8");
  process.stdout.write("mcp:catalogue wrote docs/mcp/catalogue.snapshot.json\n");
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) main();
