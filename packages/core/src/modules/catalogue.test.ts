import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CATALOGUE_PATH,
  catalogueSnapshot,
  readPackagedManifests,
  serializeCatalogue,
} from "./catalogue";

/**
 * The catalogue snapshot is the contract's memory: a module can add, rename or
 * drop a published tool only on purpose, with the snapshot regenerated in the
 * same PR. It is generated from the packaged manifests, so it can never drift
 * from what an instance installs.
 */
describe("MCP catalogue snapshot (docs/mcp/catalogue.snapshot.json)", () => {
  it("matches the packaged manifests", () => {
    const generated = serializeCatalogue(catalogueSnapshot(readPackagedManifests()));
    const committed = readFileSync(CATALOGUE_PATH, "utf8");
    expect(
      committed,
      "docs/mcp/catalogue.snapshot.json is stale: run `pnpm mcp:catalogue` and commit the result.",
    ).toBe(generated);
  });

  it("lists every tool of the modules that declare MCP, in a stable order", () => {
    const snapshot = catalogueSnapshot(readPackagedManifests());
    expect(snapshot.version).toBe(1);
    expect(snapshot.modules.map((module) => module.key)).toEqual([
      "dates",
      "finances",
      "owe-no",
      "papers",
      "routines",
      "todo",
    ]);
    for (const module of snapshot.modules) {
      const names = module.tools.map((tool) => tool.name);
      expect(names, module.key).toEqual([...names].sort());
      expect(names.length, module.key).toBeGreaterThan(0);
    }
  });

  it("drops the test-only fixture, which declares no tools", () => {
    const snapshot = catalogueSnapshot(readPackagedManifests());
    expect(snapshot.modules.map((module) => module.key)).not.toContain("fixture");
  });
});
