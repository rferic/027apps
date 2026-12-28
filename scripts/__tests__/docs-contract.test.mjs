import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, accessSync, constants } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (relative) => readFileSync(path.join(repoRoot, relative), "utf8");

test("the task template and client-parity convention declare the three surfaces", () => {
  const template = read("docs/tasks/_template.md");
  assert.match(template, /## Superficies/);
  assert.match(template, /Panel/);
  assert.match(template, /Android/);
  assert.match(template, /PWA/);
  assert.match(template, /Supuestos y decisiones/);

  const parity = read("docs/conventions/client-parity.md");
  assert.match(parity, /panel/);
  assert.match(parity, /Android/);
  assert.match(parity, /PWA/);
});

test("CI runs every workspace test, the guards and verify-local in the supabase job", () => {
  const ci = read(".github/workflows/ci.yml");
  assert.match(ci, /bash scripts\/check-secrets\.sh/);
  assert.match(ci, /- run: pnpm test\n/);
  assert.match(ci, /pnpm --filter db-tests test/);
  assert.match(ci, /pnpm check:traceability/);
  assert.match(ci, /pnpm check:docs-links/);
  assert.match(ci, /node scripts\/check-traceability\.mjs/);
  assert.match(ci, /node scripts\/check-docs-links\.mjs/);
  assert.match(ci, /node --test scripts\/__tests__\/\*\.test\.mjs/);
  assert.match(ci, /bash scripts\/verify-local\.sh http:\/\/127\.0\.0\.1:3003/);
});

test("the local hooks exist, are executable and are installed by the setup script", () => {
  for (const hook of [".githooks/pre-commit", ".githooks/pre-push", "scripts/install-git-hooks.sh"]) {
    const absolute = path.join(repoRoot, hook);
    assert.ok(existsSync(absolute), `${hook} missing`);
    accessSync(absolute, constants.X_OK);
  }
  const install = read("scripts/install-git-hooks.sh");
  assert.match(install, /core\.hooksPath \.githooks/);
  assert.match(read(".githooks/pre-commit"), /--tier commit/);
  assert.match(read(".githooks/pre-push"), /--tier push/);
});

test("owner gates are limited to product ambiguity and irreversible actions", () => {
  const agents = read("docs/flows/agents.md");
  const section = agents.split("## Puertas del usuario")[1];
  assert.ok(section, "missing Puertas del usuario section");
  const body = section.split(/\n## /)[0];
  const rows = body
    .split("\n")
    .filter((line) => line.trim().startsWith("|"))
    .slice(2);
  assert.equal(rows.length, 2, `expected exactly two owner gates, got ${rows.length}`);
  assert.match(rows[0], /Intención de producto o ambigüedad/);
  assert.match(rows[1], /Irreversible/);

  assert.match(read("AGENTS.md"), /docs\/specs\/README\.md/);
  assert.match(read("AGENTS.md"), /docs\/tasks\/changes\//);

  const flows = [
    "docs/flows/feature.md",
    "docs/flows/bugfix.md",
    "docs/flows/git.md",
    "docs/flows/new-module.md",
    "docs/flows/hotfix.md",
    "docs/flows/release.md",
  ];
  for (const flow of flows) {
    const text = read(flow);
    assert.doesNotMatch(text, /Puerta: aprueba la spec/);
    assert.doesNotMatch(text, /Puerta: aprueba el plan/);
    assert.doesNotMatch(text, /Puerta: orden explícita de merge/);
  }
});

test("the historical archive is labelled as history, not as the current source", () => {
  const archive = read("docs/superpowers/README.md");
  assert.match(archive, /archivo histórico/i);
  assert.match(archive, /ya no/i);
  assert.match(read("docs/tasks/README.md"), /registro canónico/i);
  assert.match(read("odd/README.md"), /docs\/tasks\/changes\//);
});
