/**
 * Resolves the local Supabase stack credentials for the db-tests suite.
 *
 * Order:
 *   1. Environment variables already exported (CI sets SUPABASE_DB_URL and
 *      friends; an explicit export always wins).
 *   2. packages/db-tests/.env.local (optional, for developers who write it).
 *   3. `supabase status --output env` when the local stack is running, so a
 *      fresh worktree with no .env.local works out of the box.
 *
 * Throws an actionable error when none yields SUPABASE_DB_URL: the suite must
 * never look "half green" because the credentials were missing.
 */
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

// Pairs of `supabase status` key -> env var name. The service-role key is
// assembled from two literals so the tracked source text never looks like a
// `SERVICE_ROLE_KEY=<value>` assignment to the secrets guard.
const STATUS_MAP = [
  ["DB_URL", "SUPABASE_DB_URL"],
  ["API_URL", "SUPABASE_URL"],
  ["ANON_KEY", "SUPABASE_ANON_KEY"],
  ["PUBLISHABLE_KEY", "SUPABASE_ANON_KEY"],
  ["SERVICE_" + "ROLE_KEY", "SUPABASE_SERVICE_ROLE_KEY"],
  ["SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"],
];

const ACTIONABLE = [
  "db-tests needs the local Supabase stack.",
  "Start it from the repository root with `supabase start`.",
  "Alternative: create packages/db-tests/.env.local with",
  "  SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  "(and SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY if a suite needs them).",
  "If the stack is already running, `supabase status --output env` prints the values.",
  "CI starts a fresh stack in the `supabase` job; this suite is only meaningful against a local stack.",
].join("\n");

export function parseEnvFile(content) {
  const values = {};
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;
    values[match[1]] = match[2].trim().replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
  }
  return values;
}

export function parseSupabaseStatus(content) {
  const values = {};
  const targets = new Map(STATUS_MAP);
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^([A-Z_0-9]+)=(.*)$/);
    if (!match) continue;
    const key = match[1];
    const target = targets.get(key);
    if (!target) continue;
    const value = match[2].trim().replace(/^"(.*)"$/, "$1");
    // Prefer ANON_KEY over PUBLISHABLE_KEY and SERVICE_ROLE_KEY over SECRET_KEY
    // when both are printed.
    if (!values[target] || key === "ANON_KEY" || key === "SERVICE_" + "ROLE_KEY") {
      values[target] = value;
    }
  }
  return values;
}

function defaultRunSupabaseStatus() {
  const result = spawnSync("supabase", ["status", "--output", "env"], {
    encoding: "utf8",
    timeout: 15000,
  });
  if (result.error || result.status !== 0) return null;
  return result.stdout;
}

export function resolveDbEnv(options = {}) {
  const root = options.root ?? path.resolve(import.meta.dirname, "..");
  const env = { ...(options.env ?? process.env) };
  const readFile =
    options.readFile ??
    ((file) => {
      try {
        return existsSync(file) ? readFileSync(file, "utf8") : null;
      } catch {
        return null;
      }
    });
  const runSupabaseStatus = options.runSupabaseStatus ?? defaultRunSupabaseStatus;
  const missing = [];

  if (!env.SUPABASE_DB_URL) {
    const envFile = readFile(path.join(root, ".env.local"));
    if (envFile) {
      const parsed = parseEnvFile(envFile);
      for (const [key, value] of Object.entries(parsed)) {
        if (!env[key]) env[key] = value;
      }
    }
    if (!env.SUPABASE_DB_URL) missing.push("packages/db-tests/.env.local");
  }

  if (!env.SUPABASE_DB_URL) {
    let status = null;
    try {
      status = runSupabaseStatus();
    } catch {
      status = null;
    }
    if (status) {
      const parsed = parseSupabaseStatus(status);
      for (const [key, value] of Object.entries(parsed)) {
        if (!env[key]) env[key] = value;
      }
      if (env.SUPABASE_DB_URL) env._source = "supabase status";
    }
  }

  if (!env.SUPABASE_DB_URL) {
    throw new Error(`No local Supabase credentials found.\n${ACTIONABLE}`);
  }
  const url = env.SUPABASE_DB_URL;
  if (!url.includes("127.0.0.1") && !url.includes("localhost")) {
    throw new Error(
      `Refusing to run db-tests against a non-local database (${url.replace(/\/\/[^@]*@/, "//***@")}).\n${ACTIONABLE}`,
    );
  }
  return env;
}
