#!/usr/bin/env node
/**
 * End-to-end MCP smoke test against a running instance, with the official
 * `@modelcontextprotocol/sdk` as the client.
 *
 * Not `curl`: this is the same client library an agent host embeds. It proves
 * the three things a hand-written HTTP probe cannot:
 *
 * 1. The planes split the way the curated catalogue says: `/mcp` carries
 *    exactly `me`, `list_modules`, `module_tools` and `module_call` (never the
 *    57 module tools aggregated), `/mcp/<slug>` carries only its curated set
 *    plus `<slug>_list_tools` (15 NotNow, 12 OweNo), and `/mcp/admin` answers
 *    a service key with an administration role while a delegated key gets the
 *    same uniform 404 a hidden module gets.
 * 2. Discovery and dispatch work: `module_tools` lists every declared tool with
 *    its `inputSchema` and an `enabled` flag, `module_call` runs an optional
 *    tool the instance left switched off (a read), and a bad argument comes
 *    back as `validation_failed` with the expected schema in `details.schema`.
 * 3. The gates and the transport behave: a `todo:read` key and the
 *    `mcp_exposed = read` ceiling both hide the write tools and answer an
 *    unknown tool, `read_write` and the instance's optional switch let them
 *    through, a repeated `Idempotency-Key` writes once, and the write leaves
 *    its outbox event behind.
 * 4. A real read and a real write per module still work through `tools/call`.
 *
 * It is a manual script, not part of CI: it needs the dev server, the local
 * Supabase stack and a superadmin to mint the keys. The part that needs neither
 * a server nor a database (catalogue and gate) runs in CI as
 * `apps/admin/src/lib/mcp/catalogue.test.ts`.
 *
 * What it creates and removes again (never committed, never left behind):
 * a `qa-mcp-smoke@test.local` superadmin, two delegated keys (one `read`, one
 * `read_write`) and one service key, the OweNo grant those keys need, one group
 * per module, and the tasks and movements it writes. It restores the instance's
 * `mcp_exposed` and `mcp_tools_optional_enabled` to what it found. Nothing runs
 * against anything but a loopback Supabase.
 *
 * Usage:
 *   node scripts/mcp-smoke.mjs
 *   MCP_BASE_URL=http://127.0.0.1:3003 node scripts/mcp-smoke.mjs
 *
 * Environment (all optional, read from `apps/admin/.env.local` by default):
 *   MCP_BASE_URL    the running admin (`http://127.0.0.1:3003`)
 *   MCP_ENV_FILE    the env file with NEXT_PUBLIC_SUPABASE_URL and the keys
 */

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import pg from "pg";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BASE_URL = (process.env.MCP_BASE_URL ?? "http://127.0.0.1:3003").replace(/\/$/, "");
const ADMIN_URL = `${BASE_URL}/mcp/admin`;
const ENV_FILE = process.env.MCP_ENV_FILE ?? resolve(ROOT, "apps/admin/.env.local");

const QA_EMAIL = "qa-mcp-smoke@test.local";
const QA_PASSWORD = "qa-mcp-smoke-local-027apps";
const RUN = randomUUID().slice(0, 8);

/** Every row the script prints; a FAIL anywhere fails the run. */
const results = [];
function record(module, tool, expected, observed, ok) {
  results.push({ module, tool, expected, observed, ok });
}

const red = (text) => `\u001b[31m${text}\u001b[0m`;
const green = (text) => `\u001b[32m${text}\u001b[0m`;

function fail(message) {
  console.error(red(`\n${message}`));
  process.exit(2);
}

function readEnvFile(path) {
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    fail(`Missing ${path}. Copy apps/admin/.env.example and point it at the local stack.`);
  }
  const env = {};
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const index = line.indexOf("=");
    if (index === -1) continue;
    env[line.slice(0, index).trim()] = line
      .slice(index + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
  return env;
}

function assertLocalSupabase(url) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    fail(`NEXT_PUBLIC_SUPABASE_URL is not a URL: ${url}`);
  }
  const local = host === "127.0.0.1" || host === "localhost" || host.startsWith("192.168.") || host.startsWith("10.");
  if (!local) fail(`Refusing to run against a non-local Supabase: ${url}`);
}

// ---------------------------------------------------------------------------
// Infrastructure: local Supabase, a superadmin session, the panel API
// ---------------------------------------------------------------------------

const env = readEnvFile(ENV_FILE);
const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const DB_URL = env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
  fail(`Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY in ${ENV_FILE}`);
}
assertLocalSupabase(SUPABASE_URL);

const db = new pg.Client({ connectionString: DB_URL });

async function query(sql, params = []) {
  const result = await db.query(sql, params);
  return result.rows;
}

async function supabase(path, { method = "GET", key = SERVICE_KEY, body } = {}) {
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  return { status: response.status, payload, text };
}

async function panel(path, { method = "GET", token, body } = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  if (!response.ok) {
    throw new Error(`${method} ${path} answered ${response.status}: ${text.slice(0, 300)}`);
  }
  return payload;
}

/** Creates (or reuses) the QA account and returns its user id and session token. */
async function signInSuperadmin() {
  const created = await supabase("/auth/v1/admin/users", {
    method: "POST",
    body: { email: QA_EMAIL, password: QA_PASSWORD, email_confirm: true },
  });
  if (created.status >= 400 && !String(created.text).toLowerCase().includes("already")) {
    fail(`Could not create the QA superadmin: ${created.text.slice(0, 300)}`);
  }
  const session = await supabase("/auth/v1/token?grant_type=password", {
    method: "POST",
    key: ANON_KEY,
    body: { email: QA_EMAIL, password: QA_PASSWORD },
  });
  if (session.status >= 400 || !session.payload?.access_token) {
    fail(`Could not sign the QA superadmin in: ${session.text.slice(0, 300)}`);
  }
  const userId = session.payload.user.id;
  // The panel reads the role from `profiles`; the auth user has none by itself.
  await query(
    "insert into public.profiles (id, display_name, role) values ($1, 'QA MCP Smoke', 'super_admin') " +
      "on conflict (id) do update set role = 'super_admin', deactivated_at = null",
    [userId],
  );
  return { userId, token: session.payload.access_token };
}

/** The OweNo grant a delegated key needs: the module is not public. */
async function ensureOweNoGrant(userId) {
  const rows = await query(
    "select 1 from public.user_modules where user_id = $1 and module_key = 'owe-no' and revoked_at is null",
    [userId],
  );
  if (rows.length > 0) return false;
  await query(
    "insert into public.user_modules (user_id, module_key, granted_by) values ($1, 'owe-no', $1) " +
      "on conflict (user_id, module_key) do update set revoked_at = null, granted_by = excluded.granted_by",
    [userId],
  );
  return true;
}

async function createKey(token, body) {
  const payload = await panel("/api/v1/api-keys", { method: "POST", token, body });
  const key = payload.api_key ?? payload;
  const secret = payload.secret;
  if (!secret) throw new Error("the panel did not return the key secret");
  return { id: key.id, secret };
}

// ---------------------------------------------------------------------------
// MCP client
// ---------------------------------------------------------------------------

async function connect(url, secret, headers = {}) {
  const client = new Client({ name: "027apps-mcp-smoke", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: `Bearer ${secret}`, ...headers } },
  });
  await client.connect(transport);
  return client;
}

async function close(client) {
  try {
    await client.close();
  } catch {
    // A one-shot transport; a close error changes nothing about the result.
  }
}

function names(tools) {
  return tools.map((tool) => tool.name).sort();
}

function textOf(result) {
  const first = result?.content?.find?.((entry) => entry.type === "text");
  return first?.text ?? "";
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

const manifests = {
  notnow: JSON.parse(readFileSync(resolve(ROOT, "packages/todo/manifest.json"), "utf8")).mcp_tools,
  "owe-no": JSON.parse(readFileSync(resolve(ROOT, "packages/owe-no/manifest.json"), "utf8")).mcp_tools,
};
/** Every tool the manifest declares: what `module_tools` discovers. */
const declared = {
  notnow: manifests.notnow.map((tool) => tool.name).sort(),
  "owe-no": manifests["owe-no"].map((tool) => tool.name).sort(),
};
/** What a module endpoint publishes: its curated `default`, user-audience set. */
const curated = {
  notnow: manifests.notnow
    .filter((tool) => tool.exposure === "default" && tool.audience === "user")
    .map((tool) => tool.name)
    .sort(),
  "owe-no": manifests["owe-no"]
    .filter((tool) => tool.exposure === "default" && tool.audience === "user")
    .map((tool) => tool.name)
    .sort(),
};
const curatedRead = {
  notnow: manifests.notnow
    .filter((tool) => tool.kind === "read" && tool.exposure === "default" && tool.audience === "user")
    .map((tool) => tool.name)
    .sort(),
  "owe-no": manifests["owe-no"]
    .filter((tool) => tool.kind === "read" && tool.exposure === "default" && tool.audience === "user")
    .map((tool) => tool.name)
    .sort(),
};
const discoveryName = { notnow: "notnow_list_tools", "owe-no": "owe_no_list_tools" };

/** One `<slug>_list_tools` call over the module endpoint. */
async function callModule(client, module, tool, args = {}, headers = {}) {
  return client.callTool({ name: "module_call", arguments: { module, tool, arguments: args } });
}

const created = { keys: [], notnowGroup: null, oweNoGroup: null, user: null };
/** What the instance looked like before the run; restored in cleanup. */
const previousExposure = { todo: "read", "owe-no": "read" };
const previousOptional = { todo: [], "owe-no": [] };
let previousApiKeyPerMinute = null;
let sessionToken = null;

/**
 * One key now owns one budget, shared by `/mcp`, every `/mcp/<module>` and one
 * unit per `tools/call` in a batch. This script drives ~30 MCP requests in a
 * minute with the same delegated key, so it raises `rate_limit.api_key_per_min`
 * for its own run and restores it in cleanup: it verifies the endpoint, not the
 * ceiling.
 */
const SMOKE_API_KEY_PER_MINUTE = 240;

async function readApiKeyBudget(token) {
  const { settings } = await panel("/api/v1/settings", { token });
  return Number(settings.find((entry) => entry.key === "rate_limit.api_key_per_min")?.value);
}

async function writeApiKeyBudget(token, value) {
  await panel("/api/v1/settings", {
    method: "PATCH",
    token,
    body: { updates: [{ key: "rate_limit.api_key_per_min", value }] },
  });
}

async function setExposure(token, exposure) {
  for (const key of ["todo", "owe-no"]) {
    await panel(`/api/v1/modules/${key}`, { method: "PATCH", token, body: { mcp_exposed: exposure } });
  }
}

/** The optional tools the instance switches on; superadmin only, like `read_write`. */
async function setOptionalTools(token, moduleKey, tools) {
  await panel(`/api/v1/modules/${moduleKey}`, {
    method: "PATCH",
    token,
    body: { mcp_tools_optional_enabled: tools },
  });
}

async function cleanup(token) {
  // Delete by name, not by remembered id: a run that failed after the group was
  // created never assigned the id, and the name is what marks the fixtures.
  try {
    await query("delete from module_todo.todo_groups where name = $1", [`mcp-smoke ${RUN}`]);
    await query("delete from module_owe_no.owe_no_groups where name = $1", [`mcp-smoke ${RUN}`]);
    // The writes left their outbox events behind; a dev database keeps only the
    // history of real data, so the fixtures' events go with the fixtures.
    await query(
      "delete from public.event_outbox where resource->>'description' like $1 or resource->>'name' like $1",
      [`%${RUN}%`],
    );
  } catch {
    // A leftover group is noise in a dev database, never a broken run.
  }
  try {
    for (const key of ["todo", "owe-no"]) {
      await panel(`/api/v1/modules/${key}`, { method: "PATCH", token, body: { mcp_exposed: previousExposure[key] } });
    }
  } catch {
    // The panel refused; the database still holds a valid exposure.
  }
  try {
    for (const key of ["todo", "owe-no"]) {
      await setOptionalTools(token, key, previousOptional[key]);
    }
  } catch {
    // The panel refused; the stored switch is still a valid list.
  }
  try {
    if (previousApiKeyPerMinute !== null) await writeApiKeyBudget(token, previousApiKeyPerMinute);
  } catch {
    // The panel refused; the previous budget is still recorded in `settings`.
  }
  try {
    if (created.keys.length > 0) {
      await query("delete from public.api_keys where id = any($1::uuid[])", [created.keys]);
    }
    if (created.user) {
      await query("delete from public.api_idempotency where caller_id = $1", [created.user]);
      // The budget write above recorded this run's throwaway superadmin as
      // `settings.updated_by`; the FK would block deleting the profile.
      await query("update public.settings set updated_by = null where updated_by = $1", [created.user]);
      await query("delete from public.profiles where id = $1", [created.user]);
      await query("delete from auth.users where id = $1", [created.user]);
      await query("delete from auth.users where email = $1", [QA_EMAIL]);
    }
  } catch {
    // The QA account is disposable; a failed cleanup never hides the results.
  }
}

async function main() {
  await db.connect();

  // --- bootstrap ---------------------------------------------------------
  const { userId, token } = await signInSuperadmin();
  created.user = userId;
  sessionToken = token;
  await ensureOweNoGrant(userId);

  const budget = await readApiKeyBudget(token);
  previousApiKeyPerMinute = Number.isFinite(budget) && budget > 0 ? budget : null;
  const effective = previousApiKeyPerMinute ?? SMOKE_API_KEY_PER_MINUTE;
  if (effective < SMOKE_API_KEY_PER_MINUTE) {
    await writeApiKeyBudget(token, SMOKE_API_KEY_PER_MINUTE);
  }
  record(
    "setup",
    "api-key budget",
    `>= ${SMOKE_API_KEY_PER_MINUTE}/min for this run`,
    `${Math.max(effective, SMOKE_API_KEY_PER_MINUTE)}/min`,
    true,
  );

  const registry = await query(
    "select key, state, mcp_exposed, mcp_tools_optional_enabled from public.module_registry order by key",
  );
  const byKey = Object.fromEntries(registry.map((row) => [row.key, row]));
  if (byKey.todo?.state !== "active" || byKey["owe-no"]?.state !== "active") {
    fail(`Both modules must be installed and active: ${JSON.stringify(registry)}`);
  }
  for (const key of ["todo", "owe-no"]) {
    previousExposure[key] = byKey[key].mcp_exposed;
    previousOptional[key] = Array.isArray(byKey[key].mcp_tools_optional_enabled)
      ? byKey[key].mcp_tools_optional_enabled
      : [];
  }
  // Baseline: the catalogue's curated set only, so "an optional tool is off" is
  // a fact of this run and not whatever the instance had before. Restored later.
  for (const key of ["todo", "owe-no"]) {
    await setOptionalTools(token, key, []);
  }
  record("setup", "installed modules", "todo and owe-no active", registry.map((row) => `${row.key}:${row.state}`).join(", "), true);

  // Module scopes are named after the technical key (`todo:read_write`), the
  // gate the MCP catalogue reads. OweNo is private, so it needs the grant above.
  // Two delegated keys prove the scope gate on its own, apart from the ceiling.
  const delegatedRead = await createKey(token, {
    kind: "delegated",
    name: `mcp-smoke ${RUN} read`,
    scopes: ["profile:read", "modules:read", "todo:read", "owe-no:read"],
  });
  created.keys.push(delegatedRead.id);
  record("setup", "delegated read key", "027_usr_ key with module read", "created", delegatedRead.secret.startsWith("027_usr_"));

  const delegated = await createKey(token, {
    kind: "delegated",
    name: `mcp-smoke ${RUN} delegated`,
    scopes: ["profile:read", "modules:read", "todo:read_write", "owe-no:read_write"],
  });
  created.keys.push(delegated.id);
  record("setup", "delegated key", "027_usr_ key with module read_write", "created", delegated.secret.startsWith("027_usr_"));

  const service = await createKey(token, {
    kind: "service",
    name: `mcp-smoke ${RUN} service`,
    role_cap: "super_admin",
    scopes: [
      "users:read",
      "settings:read",
      "modules:read",
      "modules:manage",
      "currencies:read",
      "users:write",
      "roles:assign",
      "user_categories:read",
      "user_categories:write",
      "invitations:read",
      "invitations:write",
      "settings:write",
      "maintenance:run",
      "users:deactivate",
      "currencies:write",
      "modules:grant",
    ],
  });
  created.keys.push(service.id);
  record("setup", "service key", "027_svc_ key, super_admin cap", "created", service.secret.startsWith("027_svc_"));

  // --- the instance ceiling: read ---------------------------------------
  await setExposure(token, "read");

  for (const slug of ["notnow", "owe-no"]) {
    const client = await connect(`${BASE_URL}/mcp/${slug}`, delegated.secret);
    const listed = await client.listTools();
    const observed = names(listed.tools);
    const expected = [...curatedRead[slug], discoveryName[slug]].sort();
    const same = JSON.stringify(observed) === JSON.stringify(expected);
    record(
      slug,
      "tools/list (mcp_exposed: read)",
      `${curatedRead[slug].length} curated reads + ${discoveryName[slug]}, no write`,
      `${observed.length} tools${same ? ", matches the manifest read set" : `: ${observed.slice(0, 3).join(", ")}…`}`,
      same,
    );
    await close(client);
  }

  const readGate = [
    { slug: "notnow", tool: "notnow_create_task", args: { group_id: randomUUID(), title: "never", idempotency_key: randomUUID() } },
    {
      slug: "owe-no",
      tool: "owe_no_create_movement",
      args: {
        group_id: randomUUID(),
        kind: "expense",
        description: "never",
        amount_minor: 100,
        occurred_on: "2026-01-01",
        paid_by: randomUUID(),
        participants: [{ member_id: randomUUID() }],
      },
    },
  ];
  for (const gate of readGate) {
    const client = await connect(`${BASE_URL}/mcp/${gate.slug}`, delegated.secret);
    const result = await client.callTool({ name: gate.tool, arguments: gate.args });
    await close(client);
    record(
      gate.slug,
      `tools/call ${gate.tool} (read)`,
      "isError: tool not found",
      `isError=${result.isError} “${textOf(result).slice(0, 40)}”`,
      result.isError === true && textOf(result).toLowerCase().includes("not found"),
    );
  }

  // The same write through `module_call` under the read ceiling must answer an
  // unknown tool too: the platform plane is a door, not a bypass.
  const platformUnderRead = await connect(`${BASE_URL}/mcp`, delegated.secret);
  const writeThroughPlatform = await callModule(platformUnderRead, "notnow", "notnow_create_task", {
    group_id: randomUUID(),
    title: "never",
    idempotency_key: randomUUID(),
  });
  await close(platformUnderRead);
  record(
    "/mcp",
    "module_call notnow_create_task (read ceiling)",
    "isError: tool not found",
    `isError=${writeThroughPlatform.isError} “${textOf(writeThroughPlatform).slice(0, 40)}”`,
    writeThroughPlatform.isError === true && textOf(writeThroughPlatform).toLowerCase().includes("not found"),
  );

  // --- read_write: the curated catalogue, both keys, and discovery -------
  await setExposure(token, "read_write");

  // The endpoint counts the plan fixes: 14 curated + list_tools on NotNow,
  // 11 + list_tools on OweNo. The manifest is the source; the number is the
  // assertion that curation did not silently drift.
  const endpointCount = { notnow: 15, "owe-no": 12 };
  for (const slug of ["notnow", "owe-no"]) {
    const client = await connect(`${BASE_URL}/mcp/${slug}`, delegated.secret);
    const listed = await client.listTools();
    const observed = names(listed.tools);
    const expected = [...curated[slug], discoveryName[slug]].sort();
    record(
      slug,
      "tools/list (mcp_exposed: read_write)",
      `${endpointCount[slug]} tools: ${curated[slug].length} curated + ${discoveryName[slug]}`,
      `${observed.length} tools`,
      observed.length === endpointCount[slug] && JSON.stringify(observed) === JSON.stringify(expected),
    );
    await close(client);
  }

  // A `todo:read` key sees the curated reads only, even when the instance
  // allows writes: the scope gate is narrower than the ceiling, not equal to it.
  for (const slug of ["notnow", "owe-no"]) {
    const client = await connect(`${BASE_URL}/mcp/${slug}`, delegatedRead.secret);
    const listed = await client.listTools();
    const observed = names(listed.tools);
    const expected = [...curatedRead[slug], discoveryName[slug]].sort();
    record(
      slug,
      "tools/list (delegated read key, read_write)",
      `${curatedRead[slug].length} curated reads + ${discoveryName[slug]}, no write`,
      `${observed.length} tools`,
      JSON.stringify(observed) === JSON.stringify(expected),
    );
    await close(client);
  }

  const platformReadKey = await connect(`${BASE_URL}/mcp`, delegatedRead.secret);
  const readKeyWrite = await callModule(platformReadKey, "notnow", "notnow_create_task", {
    group_id: randomUUID(),
    title: "never",
    idempotency_key: randomUUID(),
  });
  await close(platformReadKey);
  record(
    "notnow",
    "module_call notnow_create_task (read key, read_write)",
    "isError: tool not found — a read key never reaches a write",
    `isError=${readKeyWrite.isError} “${textOf(readKeyWrite).slice(0, 40)}”`,
    readKeyWrite.isError === true && textOf(readKeyWrite).toLowerCase().includes("not found"),
  );

  // The platform plane carries four tools and never the 57 module tools
  // aggregated: those live behind `module_tools` and `module_call`.
  const platform = await connect(`${BASE_URL}/mcp`, delegated.secret);
  const platformList = await platform.listTools();
  const platformNames = names(platformList.tools);
  record(
    "/mcp",
    "tools/list (platform)",
    "exactly me, list_modules, module_tools, module_call — never the module tools",
    `${platformNames.length} tools`,
    JSON.stringify(platformNames) === JSON.stringify(["list_modules", "me", "module_call", "module_tools"]),
  );

  const whoami = await platform.callTool({ name: "me", arguments: {} });
  const meModules = whoami.structuredContent?.modules ?? [];
  const meSlugs = meModules.map((module) => module.slug).sort();
  const meDescribed = meModules.every(
    (module) => typeof module.description === "string" && module.description.length > 0 && Array.isArray(module.questions) && module.questions.length > 0,
  );
  record(
    "/mcp",
    "tools/call me",
    "caller identity and both modules with description/questions",
    `caller=${whoami.structuredContent?.caller?.type ?? "-"}, modules=${meSlugs.join(",")}, described=${meDescribed}`,
    whoami.isError !== true && meSlugs.join(",") === "notnow,owe-no" && meDescribed,
  );

  const listModules = await platform.callTool({ name: "list_modules", arguments: {} });
  const listedModules = listModules.structuredContent?.modules ?? [];
  record(
    "/mcp",
    "tools/call list_modules",
    "both modules, each with description and questions",
    `${listedModules.length} module(s), described=${listedModules.every((module) => module.description && module.questions?.length > 0)}`,
    listModules.isError !== true &&
      listedModules.length === 2 &&
      listedModules.every((module) => typeof module.description === "string" && module.questions?.length > 0),
  );

  // `module_tools` is the discovery door: every declared tool with its schema
  // and `enabled`. The optional tool this run keeps off must say so, yet still
  // publish its schema — discovery is not serving.
  const optionalProbe = "notnow_get_group";
  const optionalProbeDeclared = manifests.notnow.find((tool) => tool.name === optionalProbe);
  if (optionalProbeDeclared?.exposure !== "optional") {
    fail(`${optionalProbe} must stay an optional tool in the NotNow manifest; pick another probe`);
  }
  for (const slug of ["notnow", "owe-no"]) {
    const discovered = await platform.callTool({
      name: "module_tools",
      arguments: { module: slug },
    });
    const tools = discovered.structuredContent?.tools ?? [];
    const discoveredNames = tools.map((tool) => tool.name).sort();
    const everySchema = tools.every((tool) => tool.inputSchema?.type === "object");
    const everyEnabledFlag = tools.every((tool) => typeof tool.enabled === "boolean");
    const offProbe =
      slug === "notnow"
        ? tools.find((tool) => tool.name === optionalProbe)
        : tools.find((tool) => tool.enabled === false);
    record(
      "/mcp",
      `module_tools ${slug}`,
      `${declared[slug].length} tools, each with inputSchema and enabled`,
      `${discoveredNames.length} tools, schemas=${everySchema}, enabled=${everyEnabledFlag}`,
      discovered.isError !== true &&
        JSON.stringify(discoveredNames) === JSON.stringify(declared[slug]) &&
        everySchema &&
        everyEnabledFlag,
    );
    if (slug === "notnow") {
      record(
        "notnow",
        "module_tools off optional",
        `${optionalProbe} discovered with enabled: false and its schema`,
        `enabled=${offProbe?.enabled}, schema=${offProbe?.inputSchema?.type ?? "missing"}`,
        offProbe?.enabled === false && offProbe?.inputSchema?.type === "object",
      );
    }
  }
  await close(platform);

  // --- NotNow: read, write, idempotent replay, outbox --------------------
  const notnow = await connect(`${BASE_URL}/mcp/notnow`, delegated.secret);

  const groupsBefore = await notnow.callTool({ name: "notnow_list_groups", arguments: {} });
  record(
    "notnow",
    "tools/call notnow_list_groups",
    "ok, array of groups",
    `isError=${groupsBefore.isError}, ${Array.isArray(groupsBefore.structuredContent?.groups) ? "array" : "not an array"}`,
    groupsBefore.isError !== true && Array.isArray(groupsBefore.structuredContent?.groups),
  );

  const platformForWrites = await connect(`${BASE_URL}/mcp`, delegated.secret);
  const group = await callModule(platformForWrites, "notnow", "notnow_create_group", {
    name: `mcp-smoke ${RUN}`,
  });
  created.notnowGroup = group.structuredContent?.group?.id;
  record(
    "notnow",
    "tools/call notnow_create_group",
    "ok, group id",
    created.notnowGroup ? `group ${created.notnowGroup.slice(0, 8)}…` : textOf(group).slice(0, 60),
    group.isError !== true && typeof created.notnowGroup === "string",
  );

  // The optional tool the instance left off is still runnable through
  // `module_call`: discovery is not serving, and dispatch is not gated on the
  // switch (the ceiling, scopes and audience still are).
  if (created.notnowGroup) {
    const offOptional = await callModule(platformForWrites, "notnow", optionalProbe, {
      group_id: created.notnowGroup,
    });
    record(
      "notnow",
      `module_call ${optionalProbe} (off optional)`,
      "ok, the group it read",
      `isError=${offOptional.isError}, group=${offOptional.structuredContent?.group?.id === created.notnowGroup}`,
      offOptional.isError !== true && offOptional.structuredContent?.group?.id === created.notnowGroup,
    );

    // A bad argument answers the ADR 0007 envelope with the expected schema.
    const badArgs = await callModule(platformForWrites, "notnow", optionalProbe, {});
    const envelope = badArgs.structuredContent?.error;
    record(
      "notnow",
      `module_call ${optionalProbe} (bad arguments)`,
      "isError: validation_failed with details.schema",
      `isError=${badArgs.isError}, code=${envelope?.code ?? "-"}, schema=${envelope?.details?.schema?.type ?? "missing"}`,
      badArgs.isError === true &&
        envelope?.code === "validation_failed" &&
        envelope?.details?.schema?.type === "object",
    );
  }

  // The write and its retry share one Idempotency-Key header, sent by the
  // transport exactly as an HTTP client would.
  const taskKey = randomUUID();
  const taskArgs = {
    group_id: created.notnowGroup,
    title: `mcp-smoke task ${RUN}`,
    idempotency_key: taskKey,
  };
  const writeOnce = await connect(`${BASE_URL}/mcp/notnow`, delegated.secret, { "Idempotency-Key": taskKey });
  const task = await writeOnce.callTool({ name: "notnow_create_task", arguments: taskArgs });
  await close(writeOnce);
  const taskId = task.structuredContent?.task?.id;
  record(
    "notnow",
    "tools/call notnow_create_task",
    "ok, task id",
    taskId ? `task ${taskId.slice(0, 8)}…` : textOf(task).slice(0, 60),
    task.isError !== true && typeof taskId === "string",
  );

  if (taskId) {
    const retried = await connect(`${BASE_URL}/mcp/notnow`, delegated.secret, { "Idempotency-Key": taskKey });
    const replay = await retried.callTool({ name: "notnow_create_task", arguments: taskArgs });
    await close(retried);
    const taskRows = await query("select count(*)::int as n from module_todo.todo_tasks where id = $1", [taskId]);
    record(
      "notnow",
      "same Idempotency-Key, same arguments",
      "replay the first answer, write once",
      `same id=${replay.structuredContent?.task?.id === taskId}, rows=${taskRows[0].n}`,
      replay.structuredContent?.task?.id === taskId && taskRows[0].n === 1,
    );

    const events = await query(
      "select count(*)::int as n from public.event_outbox where type = 'todo.task_created' and resource->>'task_id' = $1",
      [taskId],
    );
    record(
      "notnow",
      "outbox after the write",
      "one todo.task_created event",
      `${events[0].n} event(s)`,
      events[0].n === 1,
    );

    const listed = await notnow.callTool({ name: "notnow_list_tasks", arguments: { group_id: created.notnowGroup } });
    const taskIds = (listed.structuredContent?.tasks ?? []).map((entry) => entry.id);
    record(
      "notnow",
      "tools/call notnow_list_tasks",
      "the task it just wrote",
      `${taskIds.length} task(s), written one listed: ${taskIds.includes(taskId)}`,
      taskIds.includes(taskId),
    );
  }
  await close(notnow);

  // --- OweNo: read, write, idempotent replay, outbox --------------------
  const oweNo = await connect(`${BASE_URL}/mcp/owe-no`, delegated.secret);

  const oweGroup = await callModule(platformForWrites, "owe-no", "owe_no_create_group", {
    name: `mcp-smoke ${RUN}`,
    currency: "EUR",
  });
  created.oweNoGroup = oweGroup.structuredContent?.group?.id;
  record(
    "owe-no",
    "tools/call owe_no_create_group",
    "ok, group id",
    created.oweNoGroup ? `group ${created.oweNoGroup.slice(0, 8)}…` : textOf(oweGroup).slice(0, 60),
    oweGroup.isError !== true && typeof created.oweNoGroup === "string",
  );

  const members = await oweNo.callTool({ name: "owe_no_list_members", arguments: { group_id: created.oweNoGroup } });
  const memberList = members.structuredContent?.members ?? [];
  const me = memberList[0]?.id;
  record(
    "owe-no",
    "tools/call owe_no_list_members",
    "ok, the creator is a member",
    `${memberList.length} member(s)`,
    members.isError !== true && typeof me === "string",
  );

  if (me) {
    const movementKey = randomUUID();
    const movementArgs = {
      group_id: created.oweNoGroup,
      kind: "expense",
      description: `mcp-smoke movement ${RUN}`,
      amount_minor: 1234,
      occurred_on: "2026-01-01",
      paid_by: me,
      participants: [{ member_id: me }],
    };
    const writeMovement = await connect(`${BASE_URL}/mcp/owe-no`, delegated.secret, {
      "Idempotency-Key": movementKey,
    });
    const movement = await writeMovement.callTool({ name: "owe_no_create_movement", arguments: movementArgs });
    await close(writeMovement);
    const movementId = movement.structuredContent?.movement?.id;
    record(
      "owe-no",
      "tools/call owe_no_create_movement",
      "ok, movement id",
      movementId ? `movement ${movementId.slice(0, 8)}…` : textOf(movement).slice(0, 60),
      movement.isError !== true && typeof movementId === "string",
    );

    if (movementId) {
      const retried = await connect(`${BASE_URL}/mcp/owe-no`, delegated.secret, {
        "Idempotency-Key": movementKey,
      });
      const replay = await retried.callTool({ name: "owe_no_create_movement", arguments: movementArgs });
      await close(retried);
      const movementRows = await query(
        "select count(*)::int as n from module_owe_no.owe_no_movements where group_id = $1 and deleted_at is null",
        [created.oweNoGroup],
      );
      record(
        "owe-no",
        "same Idempotency-Key, same arguments",
        "replay the first answer, write once",
        `same id=${replay.structuredContent?.movement?.id === movementId}, rows=${movementRows[0].n}`,
        replay.structuredContent?.movement?.id === movementId && movementRows[0].n === 1,
      );

      const events = await query(
        "select count(*)::int as n from public.event_outbox where type = 'owe_no.movement_created' and resource->>'movement_id' = $1",
        [movementId],
      );
      record(
        "owe-no",
        "outbox after the write",
        "one owe_no.movement_created event",
        `${events[0].n} event(s)`,
        events[0].n === 1,
      );
    }

    const listGroups = await oweNo.callTool({ name: "owe_no_list_groups", arguments: {} });
    const groupIds = (listGroups.structuredContent?.groups ?? []).map((entry) => entry.id);
    record(
      "owe-no",
      "tools/call owe_no_list_groups",
      "ok, includes the group it wrote",
      `${groupIds.length} group(s)`,
      listGroups.isError !== true && groupIds.includes(created.oweNoGroup),
    );
  }
  await close(oweNo);
  await close(platformForWrites);

  // --- the instance switch: an enabled optional joins the module endpoint -
  // The panel writes `mcp_tools_optional_enabled`; the next request to the
  // module endpoint must advertise the tool it switched on.
  await setOptionalTools(token, "todo", [optionalProbe]);
  const afterSwitch = await connect(`${BASE_URL}/mcp/notnow`, delegated.secret);
  const afterSwitchNames = names((await afterSwitch.listTools()).tools);
  await close(afterSwitch);
  record(
    "notnow",
    `tools/list after enabling ${optionalProbe}`,
    `${optionalProbe} served on /mcp/notnow next request (16 tools)`,
    `${afterSwitchNames.length} tools, contains=${afterSwitchNames.includes(optionalProbe)}`,
    afterSwitchNames.includes(optionalProbe) && afterSwitchNames.length === 16,
  );

  const switchPlatform = await connect(`${BASE_URL}/mcp`, delegated.secret);
  const switchDiscovered = await switchPlatform.callTool({ name: "module_tools", arguments: { module: "notnow" } });
  const switchEntry = (switchDiscovered.structuredContent?.tools ?? []).find((tool) => tool.name === optionalProbe);
  await close(switchPlatform);
  record(
    "notnow",
    "module_tools after enabling the optional",
    `${optionalProbe} flagged enabled: true`,
    `enabled=${switchEntry?.enabled}`,
    switchEntry?.enabled === true,
  );
  // Back to the curated set for the remaining checks; cleanup restores what
  // the instance had before the run.
  await setOptionalTools(token, "todo", []);

  // --- /mcp/admin: one 404 for a delegated key, a real plane for a service --
  const delegatedAdmin = await fetch(ADMIN_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${delegated.secret}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "mcp-smoke", version: "1.0.0" } },
    }),
  });
  const delegatedAdminBody = await delegatedAdmin.json().catch(() => null);
  record(
    "/mcp/admin",
    "initialize (delegated key)",
    "HTTP 404 with the uniform JSON-RPC -32601 Not found",
    `status=${delegatedAdmin.status}, code=${delegatedAdminBody?.error?.code ?? "-"}`,
    delegatedAdmin.status === 404 && delegatedAdminBody?.error?.code === -32601,
  );

  let adminInitialized = false;
  let adminToolCount = null;
  try {
    const adminClient = await connect(ADMIN_URL, service.secret);
    adminToolCount = (await adminClient.listTools()).tools.length;
    adminInitialized = true;
    await close(adminClient);
  } catch (error) {
    record("/mcp/admin", "initialize (service key)", "initialize succeeds", String(error?.message ?? error).slice(0, 80), false);
  }
  record(
    "/mcp/admin",
    "initialize (service key, super_admin)",
    "initialize succeeds; no administration tool published yet",
    `initialized=${adminInitialized}, tools=${adminToolCount ?? "-"}`,
    adminInitialized && adminToolCount === 0,
  );

  // --- the service key: catalogue yes, user data no ----------------------
  const serviceClient = await connect(`${BASE_URL}/mcp`, service.secret);
  const serviceList = await serviceClient.listTools();
  record(
    "service key",
    "/mcp tools/list",
    "the four platform tools",
    `${serviceList.tools.length} tools`,
    serviceList.tools.length === 4,
  );
  const serviceMe = await serviceClient.callTool({ name: "list_modules", arguments: {} });
  record(
    "service key",
    "/mcp tools/call list_modules",
    "the catalogue of both modules",
    `${serviceMe.structuredContent?.modules?.length ?? 0} module(s)`,
    serviceMe.isError !== true && (serviceMe.structuredContent?.modules ?? []).length === 2,
  );
  const serviceCall = await callModule(serviceClient, "notnow", "notnow_list_groups");
  record(
    "service key",
    "/mcp tools/call module_call notnow_list_groups",
    "isError: insufficient_scope (user-scoped module)",
    `isError=${serviceCall.isError}, code=${serviceCall.structuredContent?.error?.code ?? "-"}`,
    serviceCall.isError === true && serviceCall.structuredContent?.error?.code === "insufficient_scope",
  );
  await close(serviceClient);
}

// ---------------------------------------------------------------------------

let exitCode = 0;
try {
  await main();
} catch (error) {
  console.error(error);
  record("run", "unexpected failure", "no throw", String(error?.message ?? error).slice(0, 120), false);
} finally {
  try {
    const token = sessionToken ?? (await signInSuperadmin()).token;
    await cleanup(token);
  } catch {
    // The QA account may not exist if bootstrap failed before creating it.
  }
  await db.end().catch(() => undefined);
}

const headers = ["module", "check", "expected", "observed", ""];
const rows = results.map((row) => [row.module, row.tool, row.expected, row.observed, row.ok ? green("PASS") : red("FAIL")]);
const sizes = headers.map((header, index) =>
  Math.max(String(header).length, ...rows.map((row) => String(row[index]).replace(/\u001b\[\d+m/g, "").length)),
);
const line = (cells) =>
  cells
    .map((cell, index) => {
      const visible = String(cell).replace(/\u001b\[\d+m/g, "").length;
      return String(cell) + " ".repeat(Math.max(0, sizes[index] - visible));
    })
    .join("  ")
    .trimEnd();

console.log("");
console.log(line(headers));
console.log(sizes.map((size) => "-".repeat(size)).join("  "));
for (const row of rows) console.log(line(row));

const failed = results.filter((row) => !row.ok);
const passed = results.length - failed.length;
console.log("");
console.log(failed.length === 0 ? green(`${passed}/${results.length} checks passed`) : red(`${failed.length} of ${results.length} checks failed`));
if (failed.length > 0) exitCode = 1;
process.exit(exitCode);
