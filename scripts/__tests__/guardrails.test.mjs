import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveDbEnv, parseEnvFile, parseSupabaseStatus } from "../../packages/db-tests/scripts/resolve-env.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const scripts = path.join(repoRoot, "scripts");

function tempDir() {
  return mkdtempSync(path.join(os.tmpdir(), "027apps-guardrails-"));
}

function run(command, args, options = {}) {
  return spawnSync(command, args, { encoding: "utf8", ...options });
}

function gitInit(dir) {
  run("git", ["init", "-q"], { cwd: dir });
  run("git", ["config", "user.email", "guardrails@test.local"], { cwd: dir });
  run("git", ["config", "user.name", "Guardrails Test"], { cwd: dir });
  run("git", ["add", "-A"], { cwd: dir });
}

function write(dir, relative, content) {
  const file = path.join(dir, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function cleanup(dir) {
  rmSync(dir, { recursive: true, force: true });
}

// Synthetic secret-like values are assembled at runtime so this test file
// itself never contains a string the real guard would flag in CI.
function syntheticSecret() {
  return ["sb", "secret", "A".repeat(24)].join("_");
}

// ---------------------------------------------------------------------------
// guard-secrets
// ---------------------------------------------------------------------------

test("check-secrets passes on a clean repository", () => {
  const dir = tempDir();
  try {
    write(dir, "README.md", "# clean\n");
    gitInit(dir);
    const result = run("bash", [path.join(scripts, "check-secrets.sh"), dir]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  } finally {
    cleanup(dir);
  }
});

test("check-secrets fails when a .env file is tracked and never prints its content", () => {
  const dir = tempDir();
  try {
    write(dir, ".env", "SOME_FLAG=not-a-real-secret\n");
    gitInit(dir);
    // The runner's global gitignore may ignore .env; force-add like `git add -f`.
    run("git", ["add", "-f", ".env"], { cwd: dir });
    const result = run("bash", [path.join(scripts, "check-secrets.sh"), dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /\.env/);
    assert.doesNotMatch(result.stdout + result.stderr, /not-a-real-secret/);
  } finally {
    cleanup(dir);
  }
});

test("check-secrets fails on a tracked secret-like value and prints only the file name", () => {
  const dir = tempDir();
  try {
    const token = syntheticSecret();
    write(dir, "config.txt", `token = "${token}"\n`);
    gitInit(dir);
    const result = run("bash", [path.join(scripts, "check-secrets.sh"), dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /config\.txt/);
    assert.ok(!(result.stdout + result.stderr).includes(token));
  } finally {
    cleanup(dir);
  }
});

test("check-secrets fails when a keystore is tracked", () => {
  const dir = tempDir();
  try {
    write(dir, "release.jks", "binary-ish");
    gitInit(dir);
    const result = run("bash", [path.join(scripts, "check-secrets.sh"), dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stdout, /release\.jks/);
  } finally {
    cleanup(dir);
  }
});

// ---------------------------------------------------------------------------
// check-destructive-db
// ---------------------------------------------------------------------------

test("check-destructive-db passes on a clean repository", () => {
  const dir = tempDir();
  try {
    write(dir, "scripts/ok.sh", "echo ok\n");
    gitInit(dir);
    const result = run("bash", [path.join(scripts, "check-destructive-db.sh"), dir]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  } finally {
    cleanup(dir);
  }
});

test("check-destructive-db fails when automation resets a remote database", () => {
  const dir = tempDir();
  try {
    const command = "supabase db " + "reset --remote";
    write(dir, ".github/workflows/bad.yml", `jobs:\n  x:\n    steps:\n      - run: ${command}\n`);
    gitInit(dir);
    const result = run("bash", [path.join(scripts, "check-destructive-db.sh"), dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /bad\.yml/);
  } finally {
    cleanup(dir);
  }
});

// ---------------------------------------------------------------------------
// check-ai-docs
// ---------------------------------------------------------------------------

function aiDocsFixture({ schemaVersion = "1.2.0", docVersion = "1.2.0", pointer = true } = {}) {
  const dir = tempDir();
  write(dir, "docs/ai/manifest.schema.json", JSON.stringify({ "x-manifest-version": schemaVersion }));
  write(dir, "docs/ai/module-system.md", `# Mod\nes\n\n**Manifest version:** ${docVersion}\n`);
  const pointers = [
    "AGENTS.md",
    "CLAUDE.md",
    ".opencode/skills/new-module/SKILL.md",
    ".claude/skills/new-module/SKILL.md",
    ".agents/skills/new-module/SKILL.md",
  ];
  for (const file of pointers) {
    write(dir, file, pointer ? "See docs/ai/module-system.md\n" : "No canonical pointer\n");
  }
  return dir;
}

test("check-ai-docs passes on a consistent tree", () => {
  const dir = aiDocsFixture();
  try {
    const result = run("node", [path.join(scripts, "check-ai-docs.mjs"), "--root", dir]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  } finally {
    cleanup(dir);
  }
});

test("check-ai-docs fails when the schema and doc versions diverge", () => {
  const dir = aiDocsFixture({ schemaVersion: "1.3.0" });
  try {
    const result = run("node", [path.join(scripts, "check-ai-docs.mjs"), "--root", dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Manifest version mismatch/);
  } finally {
    cleanup(dir);
  }
});

test("check-ai-docs fails when a pointer to the canonical doc is missing", () => {
  const dir = aiDocsFixture({ pointer: false });
  try {
    const result = run("node", [path.join(scripts, "check-ai-docs.mjs"), "--root", dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Missing canonical doc pointer in AGENTS\.md/);
  } finally {
    cleanup(dir);
  }
});

// ---------------------------------------------------------------------------
// check-traceability
// ---------------------------------------------------------------------------

function traceabilityFixture({ specExtra = "", traceability, testExists = true, given = true } = {}) {
  const dir = tempDir();
  const criteria = given
    ? "- **Given** a state\n- **When** an action\n- **Then** an outcome\n"
    : "- **Given** a state\n- **When** an action\n";
  write(
    dir,
    "docs/specs/ui.md",
    `# UI spec\n\n### REQ-ui-001 — First requirement\n\n${criteria}${specExtra}\n`,
  );
  write(
    dir,
    "docs/specs/traceability.json",
    JSON.stringify(
      traceability ?? { version: 1, requirements: { "REQ-ui-001": ["tests/example.test.ts"] } },
      null,
      2,
    ),
  );
  if (testExists) write(dir, "tests/example.test.ts", "// covered\n");
  return dir;
}

test("check-traceability passes when every requirement maps to an existing test", () => {
  const dir = traceabilityFixture();
  try {
    const result = run("node", [path.join(scripts, "check-traceability.mjs"), "--root", dir]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  } finally {
    cleanup(dir);
  }
});

test("check-traceability fails when a requirement has no test mapped", () => {
  const dir = traceabilityFixture({ traceability: { version: 1, requirements: {} } });
  try {
    const result = run("node", [path.join(scripts, "check-traceability.mjs"), "--root", dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /REQ-ui-001 has no test mapped/);
  } finally {
    cleanup(dir);
  }
});

test("check-traceability fails when a mapped test file disappears", () => {
  const dir = traceabilityFixture({ testExists: false });
  try {
    const result = run("node", [path.join(scripts, "check-traceability.mjs"), "--root", dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /maps missing test file: tests\/example\.test\.ts/);
  } finally {
    cleanup(dir);
  }
});

test("check-traceability fails when a test points to an unknown requirement", () => {
  const dir = traceabilityFixture({
    traceability: {
      version: 1,
      requirements: {
        "REQ-ui-001": ["tests/example.test.ts"],
        "REQ-ui-999": ["tests/example.test.ts"],
      },
    },
  });
  try {
    const result = run("node", [path.join(scripts, "check-traceability.mjs"), "--root", dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /REQ-ui-999, which is not declared/);
  } finally {
    cleanup(dir);
  }
});

test("check-traceability fails when a requirement lacks Given/When/Then criteria", () => {
  const dir = traceabilityFixture({ given: false });
  try {
    const result = run("node", [path.join(scripts, "check-traceability.mjs"), "--root", dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /missing a Then criterion/);
  } finally {
    cleanup(dir);
  }
});

// ---------------------------------------------------------------------------
// check-docs-links
// ---------------------------------------------------------------------------

function docsFixture(files) {
  const dir = tempDir();
  write(dir, "package.json", JSON.stringify({ scripts: { "check:foo": "true", "i18n:check": "true" } }));
  write(dir, ".github/workflows/ci.yml", "jobs:\n  admin:\n    steps: []\n  ai-docs:\n    steps: []\n");
  for (const [relative, content] of Object.entries(files)) write(dir, relative, content);
  return dir;
}

test("check-docs-links passes on a consistent tree", () => {
  const dir = docsFixture({
    "docs/flows/a.md": "See [b](b.md) and `docs/flows/b.md`.\nCI job `admin` and jobs `admin`, `ai-docs`.\nRun `pnpm check:foo` or `pnpm i18n:check`.\n",
    "docs/flows/b.md": "# B\n",
  });
  try {
    const result = run("node", [path.join(scripts, "check-docs-links.mjs"), "--root", dir]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  } finally {
    cleanup(dir);
  }
});

test("check-docs-links fails on a broken relative link", () => {
  const dir = docsFixture({ "docs/flows/a.md": "See [missing](nope.md).\n" });
  try {
    const result = run("node", [path.join(scripts, "check-docs-links.mjs"), "--root", dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /broken link -> nope\.md/);
  } finally {
    cleanup(dir);
  }
});

test("check-docs-links fails on an unknown CI job reference", () => {
  const dir = docsFixture({ "docs/flows/a.md": "The job `ghost` must stay green.\n" });
  try {
    const result = run("node", [path.join(scripts, "check-docs-links.mjs"), "--root", dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /unknown CI job `ghost`/);
  } finally {
    cleanup(dir);
  }
});

test("check-docs-links fails on an unknown pnpm script and a missing path", () => {
  const dir = docsFixture({
    "docs/flows/a.md": "Run `pnpm check:nope` and read `docs/missing.md`.\n",
  });
  try {
    const result = run("node", [path.join(scripts, "check-docs-links.mjs"), "--root", dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /unknown package\.json script "check:nope"/);
    assert.match(result.stderr, /missing path `docs\/missing\.md`/);
  } finally {
    cleanup(dir);
  }
});

// ---------------------------------------------------------------------------
// validation-plan
// ---------------------------------------------------------------------------

function plannerFixture() {
  const dir = tempDir();
  write(dir, "packages/alpha/package.json", JSON.stringify({ name: "@x/alpha", scripts: { test: "vitest", tsc: "tsc" } }));
  write(dir, "apps/admin/src/page.tsx", "export default function Page() { return null; }\n");
  write(dir, "docs/flows/a.md", "# A\n");
  write(dir, "scripts/tool.mjs", "export const x = 1;\n");
  return dir;
}

function planJson(dir, extraArgs) {
  const result = run("node", [path.join(scripts, "validation-plan.mjs"), "--root", dir, "--json", ...extraArgs]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return JSON.parse(result.stdout);
}

test("validation-plan maps touched files to the required checks", () => {
  const dir = plannerFixture();
  try {
    const adminPlan = planJson(dir, ["--files", "apps/admin/src/page.tsx"]);
    const adminIds = adminPlan.checks.map((check) => check.id);
    for (const id of ["admin:lint", "admin:tsc", "admin:test", "admin:build", "i18n:check", "guard:secrets"]) {
      assert.ok(adminIds.includes(id), `missing ${id} in ${adminIds.join(", ")}`);
    }

    const packagePlan = planJson(dir, ["--files", "packages/alpha/src/index.ts"]);
    const packageIds = packagePlan.checks.map((check) => check.id);
    assert.ok(packageIds.includes("pkg:alpha:test"));
    assert.ok(packageIds.includes("pkg:alpha:tsc"));

    const androidPlan = planJson(dir, ["--files", "apps/android/app/build.gradle.kts"]);
    const androidIds = androidPlan.checks.map((check) => check.id);
    assert.ok(androidIds.includes("android:test"));
    assert.ok(androidIds.includes("android:changelog"));

    const docsPlan = planJson(dir, ["--files", "docs/flows/a.md"]);
    const docsIds = docsPlan.checks.map((check) => check.id);
    assert.ok(docsIds.includes("docs:links"));
    assert.ok(!docsIds.includes("admin:build"));

    const migrationPlan = planJson(dir, ["--files", "supabase/migrations/0100_x.sql"]);
    const migrationIds = migrationPlan.checks.map((check) => check.id);
    assert.ok(migrationIds.includes("db:destructive-migrations"));
    assert.ok(migrationIds.includes("db:tests"));
  } finally {
    cleanup(dir);
  }
});

test("validation-plan limits cheap tiers to applicable checks", () => {
  const dir = plannerFixture();
  try {
    const commitPlan = planJson(dir, ["--files", "scripts/tool.mjs", "--tier", "commit"]);
    const commitIds = commitPlan.checks.map((check) => check.id);
    assert.ok(!commitIds.includes("guard:scripts"), "guard tests are not a commit-tier check");
    const adminCommit = planJson(dir, ["--files", "apps/admin/src/page.tsx", "--tier", "commit"]);
    assert.ok(!adminCommit.checks.some((check) => check.id.startsWith("admin:")), "admin checks are push/ci only");

    const pushPlan = planJson(dir, ["--files", "scripts/tool.mjs", "--tier", "push"]);
    assert.ok(pushPlan.checks.some((check) => check.id === "guard:scripts"));
  } finally {
    cleanup(dir);
  }
});

test("validation-plan --verify fails on missing or failed evidence and passes when complete", () => {
  const dir = plannerFixture();
  try {
    const plan = planJson(dir, ["--files", "apps/admin/src/page.tsx"]);
    const complete = {
      checks: Object.fromEntries(plan.checks.map((check) => [check.id, { status: "pass", command: check.command }])),
    };
    const evidence = path.join(dir, "evidence.json");
    writeFileSync(evidence, JSON.stringify(complete));

    const passResult = run("node", [path.join(scripts, "validation-plan.mjs"), "--root", dir, "--files", "apps/admin/src/page.tsx", "--verify", evidence]);
    assert.equal(passResult.status, 0, passResult.stdout + passResult.stderr);

    const partial = { checks: { ...complete.checks } };
    delete partial.checks["admin:test"];
    partial.checks["admin:lint"] = { status: "fail" };
    const partialPath = path.join(dir, "partial.json");
    writeFileSync(partialPath, JSON.stringify(partial));
    const failResult = run("node", [path.join(scripts, "validation-plan.mjs"), "--root", dir, "--files", "apps/admin/src/page.tsx", "--verify", partialPath]);
    assert.notEqual(failResult.status, 0);
    assert.match(failResult.stderr, /admin:test: no evidence recorded/);
    assert.match(failResult.stderr, /admin:lint: evidence status is fail/);
  } finally {
    cleanup(dir);
  }
});

test("validation-plan --staged reads the staged files of a git repository", () => {
  const dir = plannerFixture();
  try {
    gitInit(dir);
    const result = run("node", [path.join(scripts, "validation-plan.mjs"), "--root", dir, "--staged", "--json"]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const plan = JSON.parse(result.stdout);
    const ids = plan.checks.map((check) => check.id);
    assert.ok(ids.includes("guard:secrets"));
    assert.ok(ids.includes("docs:links"));
  } finally {
    cleanup(dir);
  }
});

// ---------------------------------------------------------------------------
// db-tests environment resolver
// ---------------------------------------------------------------------------

test("db-tests resolver explains exactly how to fix a missing local stack", () => {
  assert.throws(
    () =>
      resolveDbEnv({
        root: "/nonexistent-db-tests-root",
        env: {},
        readFile: () => null,
        runSupabaseStatus: () => null,
      }),
    (error) => /supabase start/.test(error.message) && /\.env\.local/.test(error.message),
  );
});

test("db-tests resolver reads the package .env.local", () => {
  const env = resolveDbEnv({
    root: "/fixture",
    env: {},
    readFile: () => "SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres\nSUPABASE_ANON_KEY=anon\n",
    runSupabaseStatus: () => null,
  });
  assert.equal(env.SUPABASE_DB_URL, "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
  assert.equal(env.SUPABASE_ANON_KEY, "anon");
});

test("db-tests resolver falls back to supabase status in a worktree without .env.local", () => {
  const status = 'API_URL="http://127.0.0.1:54321"\nANON_KEY="anon-key"\nSERVICE_ROLE_KEY="service-key"\nDB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"\n';
  const env = resolveDbEnv({
    root: "/fixture",
    env: {},
    readFile: () => null,
    runSupabaseStatus: () => status,
  });
  assert.equal(env.SUPABASE_DB_URL, "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
  assert.equal(env.SUPABASE_URL, "http://127.0.0.1:54321");
  assert.equal(env.SUPABASE_ANON_KEY, "anon-key");
  assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, "service-key");
});

test("db-tests resolver prefers exported env and refuses a non-local database", () => {
  const env = resolveDbEnv({
    root: "/fixture",
    env: { SUPABASE_DB_URL: "postgresql://postgres:postgres@localhost:54322/postgres" },
    readFile: () => null,
    runSupabaseStatus: () => null,
  });
  assert.equal(env.SUPABASE_DB_URL, "postgresql://postgres:postgres@localhost:54322/postgres");
  assert.throws(
    () =>
      resolveDbEnv({
        root: "/fixture",
        env: { SUPABASE_DB_URL: "postgresql://user:pass@db.example.com:5432/postgres" },
        readFile: () => null,
        runSupabaseStatus: () => null,
      }),
    /Refusing to run db-tests against a non-local database/,
  );
  assert.deepEqual(parseEnvFile('A="x y"\nB=z\n'), { A: "x y", B: "z" });
  assert.equal(parseSupabaseStatus("DB_URL=x\n").SUPABASE_DB_URL, "x");
});

// ---------------------------------------------------------------------------
// check-android-changelog
// ---------------------------------------------------------------------------

test("check-android-changelog fails without a current entry or a missing locale", () => {
  const dir = tempDir();
  try {
    write(dir, "apps/android/app/build.gradle.kts", 'android {\n  defaultConfig {\n    versionCode = 2\n    versionName = "1.2.3"\n  }\n}\n');
    const changelog = (entry) =>
      `object Changelog {\n    val shippedLocales: List<String> = listOf("en", "es")\n    val entries: List<ChangelogEntry> = listOf(\n${entry}\n    )\n}\n`;
    const oldEntry = '        ChangelogEntry(\n            version = "1.2.2",\n            notes = mapOf("en" to listOf("x"), "es" to listOf("x")),\n        ),';
    write(dir, "apps/android/app/src/main/java/com/rferic/zero27apps/Changelog.kt", changelog(oldEntry));

    let result = run("node", [path.join(scripts, "check-android-changelog.mjs"), "--root", dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /no ChangelogEntry with version = "1\.2\.3"/);

    const onlyEnglish = oldEntry + '\n        ChangelogEntry(\n            version = "1.2.3",\n            notes = mapOf("en" to listOf("x")),\n        ),';
    write(dir, "apps/android/app/src/main/java/com/rferic/zero27apps/Changelog.kt", changelog(onlyEnglish));
    result = run("node", [path.join(scripts, "check-android-changelog.mjs"), "--root", dir]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /missing locale "es"/);

    const complete = oldEntry + '\n        ChangelogEntry(\n            version = "1.2.3",\n            notes = mapOf("en" to listOf("x"), "es" to listOf("x")),\n        ),';
    write(dir, "apps/android/app/src/main/java/com/rferic/zero27apps/Changelog.kt", changelog(complete));
    result = run("node", [path.join(scripts, "check-android-changelog.mjs"), "--root", dir]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  } finally {
    cleanup(dir);
  }
});
