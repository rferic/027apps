#!/usr/bin/env node
/**
 * Regenerates the two derived artefacts of the shared icon palette:
 * - packages/core/src/icons/registry.generated.ts (panel, PWA and tests)
 * - apps/android/app/src/main/java/com/rferic/zero27apps/ui/icons/AppIcons.kt
 *
 * The source of truth is packages/core/src/icons/registry.json. Run it with
 * `pnpm icons:generate`; `pnpm icons:check` fails in CI when an artefact is stale.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  GENERATED_KOTLIN_PATH,
  GENERATED_TS_PATH,
  REGISTRY_PATH,
  buildGeneratedKotlin,
  buildGeneratedTs,
  readRegistry,
  validateRegistry,
} from "./icons-registry.mjs";

const entries = readRegistry();
const errors = validateRegistry(entries);
if (errors.length > 0) {
  for (const error of errors) console.error(`icons: ${error}`);
  process.exit(1);
}

writeFileSync(GENERATED_TS_PATH, buildGeneratedTs(entries));
mkdirSync(dirname(GENERATED_KOTLIN_PATH), { recursive: true });
writeFileSync(GENERATED_KOTLIN_PATH, buildGeneratedKotlin(entries));

process.stdout.write(
  `icons: ${entries.length} icons generated from ${REGISTRY_PATH.replace(`${process.cwd()}/`, "")}\n`,
);
