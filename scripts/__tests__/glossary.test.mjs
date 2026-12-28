import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const NOMINAL_CADUCIDAD = /\bcaducidad\b/i;

function collectSpanishLocales(dir) {
  const files = [];
  if (!statSync(dir, { throwIfNoEntry: false })) return files;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectSpanishLocales(full));
    else if (entry.name === "es.json") files.push(full);
  }
  return files;
}

test("Spanish user copy uses vencimiento instead of caducidad", () => {
  const offending = [];

  for (const file of collectSpanishLocales(path.join(repoRoot, "packages"))) {
    const map = JSON.parse(readFileSync(file, "utf8"));
    for (const [key, value] of Object.entries(map)) {
      if (typeof value === "string" && NOMINAL_CADUCIDAD.test(value)) {
        offending.push(`${path.relative(repoRoot, file)}: "${key}" -> "${value}"`);
      }
    }
  }

  const stringsPath = path.join(
    repoRoot,
    "apps/android/app/src/main/java/com/rferic/zero27apps/ui/i18n/Strings.kt",
  );
  const strings = readFileSync(stringsPath, "utf8").split("\n");
  strings.forEach((line, index) => {
    if (NOMINAL_CADUCIDAD.test(line)) {
      offending.push(`Strings.kt:${index + 1}: ${line.trim()}`);
    }
  });

  assert.deepEqual(offending, [], `Spanish copy still says "caducidad":\n${offending.join("\n")}`);
});

test("the technical field expires_on is not renamed", () => {
  const sql = readFileSync(path.join(repoRoot, "packages/papers/sql/001-init.sql"), "utf8");
  assert.match(sql, /\bexpires_on\b/);
  assert.doesNotMatch(sql, /\bvencimiento(_on)?\b/);
});
