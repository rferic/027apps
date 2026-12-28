#!/usr/bin/env node
/**
 * Validation planner: maps the files touched by a change to the checks that
 * must pass before it can be considered done.
 *
 * Usage:
 *   node scripts/validation-plan.mjs [--base origin/staging] [--json]
 *   node scripts/validation-plan.mjs --files a.ts,b.ts [--json]
 *   node scripts/validation-plan.mjs --staged --tier commit --run
 *   node scripts/validation-plan.mjs --tier push --run
 *   node scripts/validation-plan.mjs --verify evidence.json
 *
 * --tier commit|push selects the subset the local hooks run (cheap checks);
 * without --tier the full plan (including CI-only checks such as the Android
 * build and db-tests) is printed.
 *
 * --run executes every selected check and exits non-zero if any fails.
 * --evidence <file> with --run writes { checks: { id: { status, command } } }.
 * --verify <file> fails unless the evidence file proves every required check
 * passed (used to gate the merge to staging and to an agent's delivery).
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const options = {
    base: "origin/staging",
    json: false,
    files: null,
    staged: false,
    tier: null,
    run: false,
    evidence: null,
    verify: null,
    root: path.resolve(scriptDir, ".."),
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`missing value for ${arg}`);
      return argv[i];
    };
    if (arg === "--base") options.base = next();
    else if (arg === "--files") options.files = next().split(",").map((f) => f.trim()).filter(Boolean);
    else if (arg === "--staged") options.staged = true;
    else if (arg === "--tier") options.tier = next();
    else if (arg === "--run") options.run = true;
    else if (arg === "--evidence") options.evidence = next();
    else if (arg === "--verify") options.verify = next();
    else if (arg === "--root") options.root = path.resolve(next());
    else if (arg === "--json") options.json = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return options;
}

function readPackageNames(root) {
  const packagesDir = path.join(root, "packages");
  const names = new Map();
  if (!fs.existsSync(packagesDir)) return names;
  for (const entry of fs.readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifest = path.join(packagesDir, entry.name, "package.json");
    if (!fs.existsSync(manifest)) continue;
    try {
      const pkg = JSON.parse(fs.readFileSync(manifest, "utf8"));
      names.set(entry.name, { name: pkg.name ?? entry.name, scripts: pkg.scripts ?? {} });
    } catch {
      // Ignore malformed package manifests; other checks report them.
    }
  }
  return names;
}

function globToRegExp(glob) {
  let out = "";
  for (let i = 0; i < glob.length; i += 1) {
    const char = glob[i];
    if (char === "*") {
      if (glob[i + 1] === "*") {
        i += 1;
        if (glob[i + 1] === "/") {
          i += 1;
          out += "(?:.*/)?";
        } else {
          out += ".*";
        }
      } else {
        out += "[^/]*";
      }
    } else if ("\\^$+?.()|{}[]".includes(char)) {
      out += `\\${char}`;
    } else {
      out += char;
    }
  }
  return new RegExp(`^${out}$`);
}

function matches(file, patterns) {
  return patterns.some((pattern) => {
    if (pattern instanceof RegExp) return pattern.test(file);
    return globToRegExp(pattern).test(file);
  });
}

const UI_SOURCE = [
  "apps/admin/src/**/*.tsx",
  "apps/admin/src/**/*.ts",
  "packages/*/src/**/*.tsx",
  "packages/*/src/**/*.ts",
];
const DOCS_PATTERNS = ["docs/**", "AGENTS.md", "CLAUDE.md", "README.md", "SECURITY.md", "apps/admin/AGENTS.md"];
const TEST_FILE = /(\.test\.[cm]?[jt]sx?$|Test\.kt$)/;

export function buildPlan(root, files) {
  const packages = readPackageNames(root);
  const checks = new Map();
  const add = (id, command, reason, levels) => {
    const existing = checks.get(id);
    if (existing) {
      if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
      return;
    }
    checks.set(id, { id, command, reasons: [reason], levels });
  };
  const addWhen = (id, command, patterns, levels) => {
    const hit = files.find((file) => matches(file, patterns));
    if (hit) add(id, command, hit, levels);
  };

  // Always-on cheap guards (run on every commit).
  add("guard:secrets", "pnpm check:secrets", "always", ["commit", "push", "ci"]);
  add("guard:destructive-db", "pnpm check:destructive-db", "always", ["commit", "push", "ci"]);

  // Documentation and living spec.
  addWhen("docs:links", "pnpm check:docs-links", DOCS_PATTERNS, ["commit", "push", "ci"]);
  addWhen(
    "spec:traceability",
    "pnpm check:traceability",
    ["docs/specs/**", "docs/specs/traceability.json", TEST_FILE],
    ["commit", "push", "ci"],
  );
  addWhen(
    "ai:docs",
    "pnpm check:ai-docs",
    ["docs/ai/**", "AGENTS.md", "CLAUDE.md", ".opencode/**", ".claude/**", ".agents/**", "docs/flows/new-module.md"],
    ["commit", "push", "ci"],
  );
  addWhen(
    "guard:scripts",
    "pnpm test:guardrails",
    ["scripts/**", ".github/workflows/**", ".githooks/**", "tests/**", "package.json"],
    ["push", "ci"],
  );

  // Panel (apps/admin).
  addWhen("admin:lint", "pnpm --filter admin lint", ["apps/admin/**"], ["push", "ci"]);
  addWhen("admin:tsc", "pnpm --filter admin tsc", ["apps/admin/**"], ["push", "ci"]);
  addWhen("admin:test", "pnpm --filter admin test", ["apps/admin/**"], ["push", "ci"]);
  addWhen("admin:build", "pnpm --filter admin build", ["apps/admin/**"], ["ci"]);

  // Shared packages. db-tests is covered separately below (needs the local stack
  // and runs only in CI), so it is not mapped as a generic package test.
  for (const [folder, pkg] of packages) {
    const base = `packages/${folder}/**`;
    if (folder !== "db-tests" && pkg.scripts.test) {
      addWhen(`pkg:${folder}:test`, `pnpm --filter ${pkg.name} test`, [base], ["push", "ci"]);
    }
    if (pkg.scripts.tsc) {
      addWhen(`pkg:${folder}:tsc`, `pnpm --filter ${pkg.name} tsc`, [base], ["push", "ci"]);
    }
  }

  // Texts, landing and API contract.
  addWhen(
    "i18n:check",
    "pnpm i18n:check",
    ["packages/i18n/**", "packages/*/locales/**", ...UI_SOURCE, "apps/android/app/src/main/java/com/rferic/zero27apps/ui/i18n/**"],
    ["push", "ci"],
  );
  addWhen(
    "landing:check",
    "pnpm check:landing",
    [
      "apps/admin/src/lib/landing-content.ts",
      "apps/admin/src/components/landing/**",
      "apps/admin/public/showcase/**",
      "docs/ai/landing.md",
      "apps/admin/src/app/page.tsx",
      "apps/admin/src/app/self-host/**",
    ],
    ["push", "ci"],
  );
  addWhen(
    "openapi:check",
    "pnpm check:openapi",
    ["apps/admin/src/app/api/v1/**", "packages/core/src/openapi/**", "docs/api/**", "packages/*/src/api.ts"],
    ["push", "ci"],
  );

  // Database and migrations.
  addWhen(
    "db:destructive-migrations",
    "pnpm check:destructive-db",
    ["supabase/migrations/**", "packages/*/sql/**", "packages/*/manifest.json"],
    ["commit", "push", "ci"],
  );
  addWhen(
    "db:tests",
    "pnpm --filter db-tests test",
    ["supabase/migrations/**", "packages/*/sql/**", "packages/*/manifest.json", "packages/db-tests/**", "packages/core/sql/**"],
    ["ci"],
  );

  // Android.
  addWhen(
    "android:test",
    "cd apps/android && ./gradlew :app:testDebugUnitTest :app:assembleDebug",
    ["apps/android/**"],
    ["ci"],
  );
  addWhen(
    "android:changelog",
    "node scripts/check-android-changelog.mjs",
    ["apps/android/**"],
    ["push", "ci"],
  );

  const order = [
    "guard:secrets",
    "guard:destructive-db",
    "docs:links",
    "spec:traceability",
    "ai:docs",
    "guard:scripts",
    "admin:lint",
    "admin:tsc",
    "admin:test",
    "admin:build",
    "i18n:check",
    "landing:check",
    "openapi:check",
    "db:destructive-migrations",
    "db:tests",
    "android:test",
    "android:changelog",
  ];
  const rank = (id) => {
    const index = order.indexOf(id);
    if (index >= 0) return index;
    if (id.startsWith("pkg:")) return 100 + order.length;
    return 500;
  };

  return [...checks.values()].sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
}

function filterByTier(checks, tier) {
  if (!tier) return checks;
  return checks.filter((check) => check.levels.includes(tier));
}

function git(root, args) {
  const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
  if (result.status !== 0) return null;
  return result.stdout.trim();
}

function changedFiles(root, options) {
  if (options.files) return options.files;
  if (options.staged) {
    const out = git(root, ["diff", "--cached", "--name-only", "--diff-filter=ACMRD"]);
    return out ? out.split("\n").filter(Boolean) : [];
  }
  for (const base of [options.base, "origin/main", "HEAD"]) {
    if (!base) continue;
    if (git(root, ["rev-parse", "--verify", `${base}^{commit}`]) === null) continue;
    const mergeBase = git(root, ["merge-base", base, "HEAD"]);
    const diffBase = mergeBase ?? base;
    const out = git(root, ["diff", "--name-only", "--diff-filter=ACMRD", diffBase]);
    if (out !== null) {
      const files = new Set(out.split("\n").filter(Boolean));
      // Include new untracked files too, so the plan reflects work not staged yet.
      const untracked = git(root, ["ls-files", "--others", "--exclude-standard"]);
      if (untracked) {
        for (const file of untracked.split("\n").filter(Boolean)) files.add(file);
      }
      return [...files];
    }
  }
  return [];
}

function selectedChecks(root, files, options) {
  const plan = buildPlan(root, files);
  return filterByTier(plan, options.tier);
}

function printPlan(checks, files, options) {
  if (options.json) {
    process.stdout.write(
      `${JSON.stringify(
        {
          tier: options.tier,
          files,
          checks: checks.map((check) => ({
            id: check.id,
            command: check.command,
            reasons: check.reasons,
            levels: check.levels,
          })),
        },
        null,
        2,
      )}\n`,
    );
    return;
  }
  if (checks.length === 0) {
    console.log(`No checks required${options.tier ? ` for tier ${options.tier}` : ""}.`);
    return;
  }
  console.log(
    `Validation plan${options.tier ? ` (tier ${options.tier})` : ""} — ${files.length} changed file(s):`,
  );
  for (const check of checks) {
    console.log(`  [${check.id}] ${check.command}`);
    console.log(`      because: ${check.reasons.join(", ")}`);
  }
}

function runChecks(root, checks, options) {
  const evidence = { checks: {} };
  let failed = 0;
  for (const check of checks) {
    console.log(`\n$ ${check.command}`);
    const result = spawnSync(check.command, {
      cwd: root,
      shell: true,
      stdio: "inherit",
      env: process.env,
    });
    const status = result.status === 0 ? "pass" : "fail";
    evidence.checks[check.id] = {
      status,
      command: check.command,
      exit_code: result.status,
    };
    if (status === "fail") failed += 1;
  }
  if (options.evidence) {
    fs.writeFileSync(path.resolve(options.evidence), `${JSON.stringify(evidence, null, 2)}\n`);
    console.log(`\nEvidence written to ${options.evidence}`);
  }
  if (failed > 0) {
    console.error(`\n${failed} check(s) failed.`);
    process.exitCode = 1;
  } else {
    console.log(`\nAll ${checks.length} selected check(s) passed.`);
  }
}

function verifyEvidence(root, checks, evidencePath) {
  const absolute = path.resolve(evidencePath);
  let evidence;
  try {
    evidence = JSON.parse(fs.readFileSync(absolute, "utf8"));
  } catch (error) {
    console.error(`error: cannot read evidence file ${evidencePath}: ${error.message}`);
    process.exit(1);
  }
  const recorded = evidence?.checks;
  if (!recorded || typeof recorded !== "object" || Array.isArray(recorded)) {
    console.error("error: evidence must be { checks: { [id]: { status } } }");
    process.exit(1);
  }
  const errors = [];
  for (const check of checks) {
    const entry = recorded[check.id];
    if (!entry) {
      errors.push(`${check.id}: no evidence recorded (run: ${check.command})`);
      continue;
    }
    const status = typeof entry === "string" ? entry : entry.status;
    if (status !== "pass") {
      errors.push(`${check.id}: evidence status is ${status ?? "missing"} (run: ${check.command})`);
    }
  }
  if (errors.length > 0) {
    for (const error of errors) console.error(`error: ${error}`);
    console.error(`\nEvidence does not cover the ${checks.length} required check(s).`);
    process.exit(1);
  }
  console.log(`Evidence verified: ${checks.length} required check(s) passed.`);
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`error: ${error.message}`);
    process.exit(2);
  }
  if (options.help) {
    console.log(
      "Usage: node scripts/validation-plan.mjs [--base <ref>] [--files a,b] [--staged] [--tier commit|push] [--json] [--run] [--evidence <file>] [--verify <file>] [--root <dir>]",
    );
    return;
  }
  const files = changedFiles(options.root, options);
  const checks = selectedChecks(options.root, files, options);
  if (options.verify) {
    verifyEvidence(options.root, checks, options.verify);
    return;
  }
  printPlan(checks, files, options);
  if (options.run) runChecks(options.root, checks, options);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main();
}
