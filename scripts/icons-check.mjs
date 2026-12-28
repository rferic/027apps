#!/usr/bin/env node
/**
 * CI gate for the shared icon palette:
 * - registry.json has unique kebab-case names in sorted order and valid SVG geometry;
 * - both generated artefacts exist and match the registry byte for byte;
 * - no packaged module references a category icon outside the registry;
 * - no module keeps its own icon path map.
 */
import { existsSync, readFileSync } from "node:fs";
import {
  GENERATED_KOTLIN_PATH,
  GENERATED_TS_PATH,
  REGISTRY_PATH,
  buildGeneratedKotlin,
  buildGeneratedTs,
  collectModuleCategoryIcons,
  findDuplicatedIconMaps,
  readRegistry,
  validateRegistry,
} from "./icons-registry.mjs";

const failures = [];
const entries = readRegistry();
failures.push(...validateRegistry(entries));

if (failures.length === 0) {
  const names = new Set(entries.map((entry) => entry.name));
  for (const { icon, file } of collectModuleCategoryIcons()) {
    if (!names.has(icon)) failures.push(`${file} uses category icon "${icon}" outside the registry`);
  }
  for (const file of findDuplicatedIconMaps()) {
    failures.push(`${file} still defines a module-local icon map; reference the registry instead`);
  }
  const artefacts = [
    [GENERATED_TS_PATH, buildGeneratedTs(entries)],
    [GENERATED_KOTLIN_PATH, buildGeneratedKotlin(entries)],
  ];
  for (const [path, expected] of artefacts) {
    if (!existsSync(path)) {
      failures.push(`${path} is missing; run pnpm icons:generate`);
      continue;
    }
    if (readFileSync(path, "utf8") !== expected) {
      failures.push(`${path} is out of date; run pnpm icons:generate`);
    }
  }
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`icons:check: ${failure}`);
  console.error(`${failures.length} icon registry problem(s) found.`);
  process.exit(1);
}

console.log(
  `icons:check OK — ${entries.length} icons, registry ${REGISTRY_PATH.endsWith("registry.json") ? "valid" : ""}, artefacts in sync`,
);
