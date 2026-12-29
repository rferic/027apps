#!/usr/bin/env node
/**
 * End-to-end authorization matrix against a LOCAL instance.
 *
 * It creates (or reuses) three real sessions — `user`, `admin`, `super_admin` —
 * in the local Supabase, plus a disposable member and machine keys, then calls
 * every administration endpoint over HTTP with the expectation written next to
 * each call. The expectation comes from the served contract
 * (`docs/api/openapi.json`, `x-027-scopes`) and from the explicit super_admin
 * rules enforced below the door.
 *
 * The assertions fail closed:
 *   - `forbidden`: a session without the scope must receive 403
 *     `insufficient_scope` (never 200/204/404: a 404 would mean the request
 *     reached the resource).
 *   - `allowed`: a session that holds the scope must not be rejected by the
 *     guard. A documented business rule (409) or a local-environment block
 *     (403 `not_available`, backups only run in production) is accepted.
 *
 * Local only: it refuses a non-loopback Supabase URL or panel URL, because the
 * run creates and removes accounts, installs and uninstalls the `fixture`
 * module and revokes keys. Never run it with `VERCEL_ENV=production` on the
 * server: the backup actions would then be available.
 *
 * Usage:
 *   pnpm qa:authz [base-url] [--markdown]
 *
 * `base-url` defaults to http://localhost:3000. `--markdown` prints the
 * results as a Markdown table (the doc under docs/security is a snapshot).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENV_FILE = path.join(ROOT, "apps/admin/.env.local");
const PASSWORD = "qa-authz-local-027apps";
const MARKDOWN = process.argv.includes("--markdown");
const BASE_URL = (process.argv.find((arg) => arg.startsWith("http")) ?? "http://localhost:3000").replace(/\/$/, "");

function parseEnvFile(file) {
  const values = {};
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (!match) continue;
    values[match[1]] = match[2].replace(/^"(.*)"$/, "$1");
  }
  return values;
}

const env = parseEnvFile(ENV_FILE);
const SUPABASE_URL = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
const ANON_KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
  console.error("missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY in apps/admin/.env.local");
  process.exit(2);
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const PRIVATE = /^(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)$/;
function assertLocal(url, name) {
  let hostname;
  try {
    hostname = new URL(url).hostname;
  } catch {
    hostname = "";
  }
  if (!LOOPBACK.has(hostname) && !PRIVATE.test(hostname)) {
    console.error(`refusing to run the authorization matrix against a non-local ${name}: ${url}`);
    process.exit(2);
  }
}
assertLocal(SUPABASE_URL, "Supabase URL");
assertLocal(BASE_URL, "panel URL");

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

async function request(url, { method = "GET", token, body, headers = {} } = {}) {
  const response = await fetch(url, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let json = null;
  try {
    json = text.length > 0 ? JSON.parse(text) : null;
  } catch {
    // Markdown (runbook) and empty 204 bodies are not JSON.
  }
  return { status: response.status, json, text };
}

async function supabaseRequest(pathname, { method = "GET", body, key = SERVICE_KEY, prefer } = {}) {
  return request(`${SUPABASE_URL}${pathname}`, {
    method,
    token: key,
    body,
    headers: {
      apikey: key,
      ...(prefer ? { prefer } : {}),
    },
  });
}

// ---------------------------------------------------------------------------
// Provisioning
// ---------------------------------------------------------------------------

async function findAuthUser(email) {
  for (let page = 1; page <= 20; page += 1) {
    const { status, json } = await supabaseRequest(`/auth/v1/admin/users?page=${page}&per_page=200`);
    if (status !== 200 || !json) throw new Error(`could not list auth users: ${status}`);
    const users = json.users ?? [];
    const found = users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
    if (found) return found;
    if (users.length < 200) return null;
  }
  return null;
}

async function ensureAuthUser(email) {
  const created = await supabaseRequest("/auth/v1/admin/users", {
    method: "POST",
    body: { email, password: PASSWORD, email_confirm: true },
  });
  let id = created.json?.id;
  if (!id) {
    const existing = await findAuthUser(email);
    if (!existing) {
      throw new Error(`could not create or find ${email}: ${created.status} ${created.text.slice(0, 200)}`);
    }
    id = existing.id;
    const updated = await supabaseRequest(`/auth/v1/admin/users/${id}`, {
      method: "PUT",
      body: { password: PASSWORD, email_confirm: true },
    });
    if (updated.status !== 200) {
      throw new Error(`could not reset the password of ${email}: ${updated.status}`);
    }
  }
  return id;
}

async function setProfile(id, displayName, role) {
  const { status, text } = await supabaseRequest("/rest/v1/profiles?on_conflict=id", {
    method: "POST",
    body: [{ id, display_name: displayName, role }],
    prefer: "resolution=merge-duplicates,return=minimal",
  });
  if (status !== 200 && status !== 201 && status !== 204) {
    throw new Error(`could not set the profile of ${displayName}: ${status} ${text.slice(0, 200)}`);
  }
}

async function signIn(email) {
  const { status, json, text } = await supabaseRequest("/auth/v1/token?grant_type=password", {
    method: "POST",
    key: ANON_KEY,
    body: { email, password: PASSWORD },
  });
  if (status !== 200 || !json?.access_token) {
    throw new Error(`could not sign in ${email}: ${status} ${text.slice(0, 200)}`);
  }
  return json.access_token;
}

async function provisionSession(email, displayName, role) {
  const id = await ensureAuthUser(email);
  await setProfile(id, displayName, role);
  return { id, token: await signIn(email) };
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

const tokens = { anon: undefined };
const identities = {};
const results = [];
let currentGroup = "General";

function group(name) {
  currentGroup = name;
}

/**
 * `expect`:
 *   forbidden       -> 403 + error.code insufficient_scope
 *   unauthenticated -> 401
 *   env-blocked     -> 403 + error === not_available (authorization passed, local guard)
 *   allowed         -> any status in `statuses`
 */
function judge(expect, response) {
  const code = response.json?.error?.code;
  if (expect.kind === "forbidden") {
    return { ok: response.status === 403 && code === "insufficient_scope", expected: "403 insufficient_scope" };
  }
  if (expect.kind === "unauthenticated") {
    return { ok: response.status === 401, expected: "401" };
  }
  if (expect.kind === "env-blocked") {
    return { ok: response.status === 403 && response.json?.error === "not_available", expected: "403 not_available (local guard)" };
  }
  if (expect.kind === "allowed") {
    return { ok: expect.statuses.includes(response.status), expected: expect.statuses.join("/") };
  }
  throw new Error(`unknown expectation ${expect.kind}`);
}

async function probe(id, role, method, pathname, expect, body) {
  const token = tokens[role];
  const response = await request(`${BASE_URL}${pathname}`, { method, token, body });
  const verdict = judge(expect, response);
  results.push({ id, group: currentGroup, role, method, pathname, expect, status: response.status, json: response.json, verdict });
  const marker = verdict.ok ? "ok  " : "FAIL";
  const code = response.json?.error?.code ?? response.json?.error ?? "";
  console.log(`${marker} ${role.padEnd(18)} ${method.padEnd(6)} ${pathname.padEnd(72)} ${String(response.status).padEnd(4)} ${code}`);
  return response;
}

function checkContent(id, ok, detail) {
  results.push({ id, group: currentGroup, role: "—", method: "CHECK", pathname: detail, status: ok ? "ok" : "FAIL", verdict: { ok, expected: "content invariant" } });
  console.log(`${ok ? "ok  " : "FAIL"} ${"content".padEnd(18)} CHECK  ${detail}`);
}

const forbidden = { kind: "forbidden" };
const unauthenticated = { kind: "unauthenticated" };
const envBlocked = { kind: "env-blocked" };
const allowed = (...statuses) => ({ kind: "allowed", statuses });

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

const fixtureState = { preexisting: false, installedByUs: false };
const cleanup = { invitationId: null, categoryId: null, keys: [], targetId: null };

async function main() {
  console.log(`authorization matrix -> ${BASE_URL} (Supabase ${SUPABASE_URL})`);

  identities.user = await provisionSession("qa-authz-user@example.test", "QA Authz User", "user");
  identities.admin = await provisionSession("qa-authz-admin@example.test", "QA Authz Admin", "admin");
  identities.super = await provisionSession("qa-authz-super@example.test", "QA Authz Super", "super_admin");
  tokens.user = identities.user.token;
  tokens.admin = identities.admin.token;
  tokens.super = identities.super.token;

  const runId = Date.now().toString(36);
  const targetEmail = `qa-authz-target-${runId}@example.test`;
  const targetId = await ensureAuthUser(targetEmail);
  await setProfile(targetId, "QA Authz Target", "user");
  cleanup.targetId = targetId;

  const bogus = "00000000-0000-4000-8000-000000000000";

  // Machine keys the matrix needs before the maintenance section.
  group("API keys");
  const serviceSuper = await probe("api-keys.service.create", "super", "POST", "/api/v1/api-keys", allowed(201), {
    kind: "service",
    name: "QA service super",
    scopes: ["maintenance:run", "users:read", "settings:read"],
    role_cap: "super_admin",
  });
  tokens.service = serviceSuper.json?.secret;
  if (serviceSuper.json?.api_key?.id) cleanup.keys.push(serviceSuper.json.api_key.id);

  const serviceAdmin = await probe("api-keys.service.create", "super", "POST", "/api/v1/api-keys", allowed(201), {
    kind: "service",
    name: "QA service admin cap",
    scopes: ["users:read", "settings:read"],
    role_cap: "admin",
  });
  tokens["service-admin"] = serviceAdmin.json?.secret;
  if (serviceAdmin.json?.api_key?.id) cleanup.keys.push(serviceAdmin.json.api_key.id);

  // ---------------------------------------------------------------- users ---
  group("Users");
  await probe("users.list", "user", "GET", "/api/v1/users", forbidden);
  await probe("users.list", "admin", "GET", "/api/v1/users", allowed(200));
  await probe("users.list", "super", "GET", "/api/v1/users", allowed(200));

  await probe("users.detail", "user", "GET", `/api/v1/users/${targetId}`, forbidden);
  await probe("users.detail", "admin", "GET", `/api/v1/users/${targetId}`, allowed(200));
  await probe("users.detail", "super", "GET", `/api/v1/users/${targetId}`, allowed(200));

  await probe("users.modules.list", "user", "GET", `/api/v1/users/${targetId}/modules`, forbidden);
  await probe("users.modules.list", "admin", "GET", `/api/v1/users/${targetId}/modules`, allowed(200));
  await probe("users.modules.list", "super", "GET", `/api/v1/users/${targetId}/modules`, allowed(200));
  await probe("users.modules.grant", "user", "POST", `/api/v1/users/${targetId}/modules/todo`, forbidden, {});
  await probe("users.modules.grant", "admin", "POST", `/api/v1/users/${targetId}/modules/todo`, allowed(200, 201, 204), {});
  await probe("users.modules.grant", "super", "POST", `/api/v1/users/${targetId}/modules/todo`, allowed(200, 201, 204), {});
  await probe("users.modules.revoke", "user", "DELETE", `/api/v1/users/${targetId}/modules/todo`, forbidden);
  await probe("users.modules.revoke", "admin", "DELETE", `/api/v1/users/${targetId}/modules/todo`, allowed(200, 204));
  await probe("users.modules.revoke", "super", "DELETE", `/api/v1/users/${targetId}/modules/todo`, allowed(200, 204));

  await probe("users.grants.list", "user", "GET", `/api/v1/users/${targetId}/invitation-grants`, forbidden);
  await probe("users.grants.list", "admin", "GET", `/api/v1/users/${targetId}/invitation-grants`, allowed(200));
  await probe("users.grants.list", "super", "GET", `/api/v1/users/${targetId}/invitation-grants`, allowed(200));
  await probe("users.grants.create", "user", "POST", `/api/v1/users/${targetId}/invitation-grants`, forbidden, { amount: 1, reason: "authorization matrix" });
  const grant = await probe("users.grants.create", "admin", "POST", `/api/v1/users/${targetId}/invitation-grants`, allowed(201), { amount: 1, reason: "authorization matrix" });
  const grantId = grant.json?.grant?.id ?? bogus;
  await probe("users.grants.revoke", "user", "DELETE", `/api/v1/users/${targetId}/invitation-grants/${grantId}`, forbidden);
  await probe("users.grants.revoke", "admin", "DELETE", `/api/v1/users/${targetId}/invitation-grants/${grantId}`, allowed(200, 204));
  const superGrant = await probe("users.grants.create", "super", "POST", `/api/v1/users/${targetId}/invitation-grants`, allowed(201), { amount: 1, reason: "authorization matrix" });
  await probe("users.grants.revoke", "super", "DELETE", `/api/v1/users/${targetId}/invitation-grants/${superGrant.json?.grant?.id ?? bogus}`, allowed(200, 204));

  await probe("users.patch.profile", "user", "PATCH", `/api/v1/users/${targetId}`, forbidden, { display_name: "QA Authz Target" });
  await probe("users.patch.profile", "admin", "PATCH", `/api/v1/users/${targetId}`, allowed(200), { display_name: "QA Authz Target" });
  await probe("users.patch.profile", "super", "PATCH", `/api/v1/users/${targetId}`, allowed(200), { display_name: "QA Authz Target" });

  await probe("users.patch.role.admin", "user", "PATCH", `/api/v1/users/${targetId}`, forbidden, { role: "admin" });
  await probe("users.patch.role.admin", "admin", "PATCH", `/api/v1/users/${targetId}`, allowed(200), { role: "admin" });
  await probe("users.patch.role.super_admin", "admin", "PATCH", `/api/v1/users/${targetId}`, forbidden, { role: "super_admin" });
  await probe("users.patch.role.demote", "super", "PATCH", `/api/v1/users/${targetId}`, allowed(200), { role: "user" });
  await probe("users.patch.role.over_super", "admin", "PATCH", `/api/v1/users/${identities.super.id}`, forbidden, { role: "user" });

  const root = (await request(`${BASE_URL}/api/v1/users?role=super_admin&state=all&limit=100`, { token: tokens.super })).json?.users?.[0]?.id;
  await probe("users.patch.role.self", "super", "PATCH", `/api/v1/users/${identities.super.id}`, allowed(409), { role: "admin" });
  if (root) await probe("users.patch.role.root", "super", "PATCH", `/api/v1/users/${root}`, allowed(409), { role: "user" });

  await probe("users.deactivate", "user", "DELETE", `/api/v1/users/${targetId}`, forbidden);
  await probe("users.deactivate", "admin", "DELETE", `/api/v1/users/${targetId}`, forbidden);
  await probe("users.deactivate", "super", "DELETE", `/api/v1/users/${targetId}`, allowed(200));
  await probe("users.restore", "user", "POST", `/api/v1/users/${targetId}/restore`, forbidden);
  await probe("users.restore", "admin", "POST", `/api/v1/users/${targetId}/restore`, forbidden);
  await probe("users.restore", "super", "POST", `/api/v1/users/${targetId}/restore`, allowed(200));
  await probe("users.purge", "user", "DELETE", `/api/v1/users/${targetId}/purge`, forbidden);
  await probe("users.purge", "admin", "DELETE", `/api/v1/users/${targetId}/purge`, forbidden);
  await request(`${BASE_URL}/api/v1/users/${targetId}`, { method: "DELETE", token: tokens.super });
  await probe("users.purge", "super", "DELETE", `/api/v1/users/${targetId}/purge`, allowed(204));
  cleanup.targetId = null;

  // ---------------------------------------------------------- invitations ---
  group("Invitations");
  await probe("invitations.list", "user", "GET", "/api/v1/invitations", forbidden);
  await probe("invitations.list", "admin", "GET", "/api/v1/invitations", allowed(200));
  await probe("invitations.list", "super", "GET", "/api/v1/invitations", allowed(200));
  await probe("invitations.create", "user", "POST", "/api/v1/invitations", forbidden, { email: `qa-authz-invite-${runId}-u@example.test`, name: "QA Invite", delivery: "link" });
  const invitation = await probe("invitations.create", "admin", "POST", "/api/v1/invitations", allowed(201), { email: `qa-authz-invite-${runId}@example.test`, name: "QA Invite", delivery: "link" });
  const invitationId = invitation.json?.invitation?.id ?? bogus;
  cleanup.invitationId = invitationId !== bogus ? invitationId : null;
  const superInvitation = await probe("invitations.create", "super", "POST", "/api/v1/invitations", allowed(201), { email: `qa-authz-invite-${runId}-s@example.test`, name: "QA Invite", delivery: "link" });
  const superInvitationId = superInvitation.json?.invitation?.id ?? bogus;

  await probe("invitations.detail", "user", "GET", `/api/v1/invitations/${invitationId}`, forbidden);
  await probe("invitations.detail", "admin", "GET", `/api/v1/invitations/${invitationId}`, allowed(200));
  await probe("invitations.detail", "super", "GET", `/api/v1/invitations/${invitationId}`, allowed(200));
  await probe("invitations.link", "user", "POST", `/api/v1/invitations/${invitationId}/link`, forbidden);
  await probe("invitations.link", "admin", "POST", `/api/v1/invitations/${invitationId}/link`, allowed(200));
  await probe("invitations.link", "super", "POST", `/api/v1/invitations/${superInvitationId}/link`, allowed(200));
  await probe("invitations.renew", "user", "POST", `/api/v1/invitations/${invitationId}/renew`, forbidden);
  await probe("invitations.renew", "admin", "POST", `/api/v1/invitations/${invitationId}/renew`, allowed(409));
  await probe("invitations.resend", "user", "POST", `/api/v1/invitations/${invitationId}/resend-email`, forbidden);
  await probe("invitations.resend", "admin", "POST", `/api/v1/invitations/${invitationId}/resend-email`, allowed(200, 202));
  await probe("invitations.revoke", "user", "DELETE", `/api/v1/invitations/${invitationId}`, forbidden);
  await probe("invitations.revoke", "admin", "DELETE", `/api/v1/invitations/${invitationId}`, allowed(200, 204));
  await probe("invitations.revoke", "super", "DELETE", `/api/v1/invitations/${superInvitationId}`, allowed(200, 204));
  cleanup.invitationId = null;

  await probe("invitation-requests.list", "user", "GET", "/api/v1/invitation-requests", forbidden);
  await probe("invitation-requests.list", "admin", "GET", "/api/v1/invitation-requests", allowed(200));
  await probe("invitation-requests.list", "super", "GET", "/api/v1/invitation-requests", allowed(200));
  await probe("invitation-requests.approve", "user", "POST", `/api/v1/invitation-requests/${bogus}/approve`, forbidden, { amount: 1 });
  await probe("invitation-requests.approve", "admin", "POST", `/api/v1/invitation-requests/${bogus}/approve`, allowed(404), { amount: 1 });
  await probe("invitation-requests.approve", "super", "POST", `/api/v1/invitation-requests/${bogus}/approve`, allowed(404), { amount: 1 });
  await probe("invitation-requests.reject", "user", "POST", `/api/v1/invitation-requests/${bogus}/reject`, forbidden, { reason: "no" });
  await probe("invitation-requests.reject", "admin", "POST", `/api/v1/invitation-requests/${bogus}/reject`, allowed(404), { reason: "no" });
  await probe("invitation-requests.reject", "super", "POST", `/api/v1/invitation-requests/${bogus}/reject`, allowed(404), { reason: "no" });

  // --------------------------------------------------------------- modules ---
  group("Modules");
  const catalogue = await request(`${BASE_URL}/api/v1/modules`, { token: tokens.super });
  fixtureState.preexisting = (catalogue.json?.modules ?? []).some((module) => module.key === "fixture");

  await probe("modules.list", "user", "GET", "/api/v1/modules", allowed(200));
  await probe("modules.list", "admin", "GET", "/api/v1/modules", allowed(200));
  await probe("modules.list", "super", "GET", "/api/v1/modules", allowed(200));
  await probe("modules.packages", "user", "GET", "/api/v1/modules/packages", forbidden);
  await probe("modules.packages", "admin", "GET", "/api/v1/modules/packages", allowed(200));
  await probe("modules.packages", "super", "GET", "/api/v1/modules/packages", allowed(200));
  // A plain user sees a module only when it is active and public (or granted);
  // `modules:read` is a user scope on purpose, the app lists its own modules.
  const publicModule = (catalogue.json?.modules ?? []).find((module) => module.is_public === true && module.state === "active");
  if (publicModule) {
    await probe("modules.detail.public", "user", "GET", `/api/v1/modules/${publicModule.key}`, allowed(200));
    await probe("modules.detail.public", "admin", "GET", `/api/v1/modules/${publicModule.key}`, allowed(200));
    await probe("modules.detail.public", "super", "GET", `/api/v1/modules/${publicModule.key}`, allowed(200));
    await probe("modules.settings.read", "user", "GET", `/api/v1/modules/${publicModule.key}/settings`, forbidden);
    await probe("modules.settings.read", "admin", "GET", `/api/v1/modules/${publicModule.key}/settings`, allowed(200));
    await probe("modules.settings.read", "super", "GET", `/api/v1/modules/${publicModule.key}/settings`, allowed(200));
    await probe("modules.icon", "user", "GET", `/api/v1/modules/${publicModule.key}/icon`, allowed(200));
  } else {
    checkContent("modules.detail.public", true, "skipped: no active public module (environment state)");
  }

  if (!fixtureState.preexisting) {
    await probe("modules.install", "user", "POST", "/api/v1/modules/fixture/install", forbidden, {});
    await probe("modules.install", "admin", "POST", "/api/v1/modules/fixture/install", allowed(201), {});
    fixtureState.installedByUs = true;
    await probe("modules.install", "super", "POST", "/api/v1/modules/fixture/install", allowed(409), {});
  }

  const fixtureDetail = await probe("modules.detail.private", "admin", "GET", "/api/v1/modules/fixture", allowed(200));
  checkContent("modules.detail.admin_screens", Array.isArray(fixtureDetail.json?.module?.admin_screens), "admin GET /modules/fixture publishes admin_screens (an array)");
  await probe("modules.detail.private", "user", "GET", "/api/v1/modules/fixture", allowed(404));
  await probe("modules.detail.private", "super", "GET", "/api/v1/modules/fixture", allowed(200));

  await probe("modules.activate", "user", "POST", "/api/v1/modules/fixture/activate", forbidden, {});
  await probe("modules.activate", "admin", "POST", "/api/v1/modules/fixture/activate", allowed(200), {});
  await probe("modules.deactivate", "user", "POST", "/api/v1/modules/fixture/deactivate", forbidden, {});
  await probe("modules.deactivate", "super", "POST", "/api/v1/modules/fixture/deactivate", allowed(200), {});
  await probe("modules.activate", "super", "POST", "/api/v1/modules/fixture/activate", allowed(200), {});
  await probe("modules.update", "user", "PATCH", "/api/v1/modules/fixture", forbidden, { is_public: false });
  await probe("modules.update", "admin", "PATCH", "/api/v1/modules/fixture", allowed(200), { is_public: false });
  await probe("modules.update", "super", "PATCH", "/api/v1/modules/fixture", allowed(200), { is_public: false });
  await probe("modules.settings.write", "user", "PATCH", "/api/v1/modules/fixture/settings", forbidden, { key: "enabled", value: true });
  await probe("modules.settings.write", "admin", "PATCH", "/api/v1/modules/fixture/settings", allowed(200), { key: "enabled", value: true });
  await probe("modules.settings.write", "super", "PATCH", "/api/v1/modules/fixture/settings", allowed(200), { key: "enabled", value: true });
  await probe("modules.grants", "user", "GET", "/api/v1/modules/fixture/grants", forbidden);
  await probe("modules.grants", "admin", "GET", "/api/v1/modules/fixture/grants", allowed(200));
  await probe("modules.grants", "super", "GET", "/api/v1/modules/fixture/grants", allowed(200));
  await probe("modules.jobs.read", "user", "GET", "/api/v1/modules/fixture/jobs", forbidden);
  await probe("modules.jobs.read", "admin", "GET", "/api/v1/modules/fixture/jobs", allowed(200));
  await probe("modules.jobs.read", "super", "GET", "/api/v1/modules/fixture/jobs", allowed(200));
  await probe("modules.jobs.run", "user", "POST", "/api/v1/modules/fixture/jobs/ping/run", forbidden, {});
  await probe("modules.jobs.run", "admin", "POST", "/api/v1/modules/fixture/jobs/ping/run", allowed(200), {});
  await probe("modules.jobs.run", "super", "POST", "/api/v1/modules/fixture/jobs/ping/run", allowed(200), {});
  await probe("modules.deactivate", "admin", "POST", "/api/v1/modules/fixture/deactivate", allowed(200), {});

  const withFixture = await request(`${BASE_URL}/api/v1/modules`, { token: tokens.super });
  const order = (withFixture.json?.modules ?? []).map((module) => module.key);
  await probe("modules.order", "user", "PATCH", "/api/v1/modules/order", forbidden, { keys: order });
  await probe("modules.order", "admin", "PATCH", "/api/v1/modules/order", allowed(200), { keys: order });
  await probe("modules.order", "super", "PATCH", "/api/v1/modules/order", allowed(200), { keys: order });
  await probe("modules.upgrade", "user", "POST", "/api/v1/modules/fixture/upgrade", forbidden, {});
  await probe("modules.upgrade", "admin", "POST", "/api/v1/modules/fixture/upgrade", allowed(200, 400, 409), {});
  await probe("modules.upgrade", "super", "POST", "/api/v1/modules/fixture/upgrade", allowed(200, 400, 409), {});
  await probe("modules.uninstall", "user", "POST", "/api/v1/modules/fixture/uninstall", forbidden, { confirm: true });
  await probe("modules.uninstall", "admin", "POST", "/api/v1/modules/fixture/uninstall", forbidden, { confirm: true });
  if (fixtureState.installedByUs) {
    await probe("modules.uninstall", "super", "POST", "/api/v1/modules/fixture/uninstall", allowed(204), { confirm: true });
  }

  // ------------------------------------------------------- user categories ---
  group("User categories");
  await probe("user-categories.list", "user", "GET", "/api/v1/user-categories", forbidden);
  await probe("user-categories.list", "admin", "GET", "/api/v1/user-categories", allowed(200));
  await probe("user-categories.list", "super", "GET", "/api/v1/user-categories", allowed(200));
  await probe("user-categories.create", "user", "POST", "/api/v1/user-categories", forbidden, { name: `QA Authz ${runId}` });
  const category = await probe("user-categories.create", "admin", "POST", "/api/v1/user-categories", allowed(201), { name: `QA Authz ${runId}` });
  const categoryId = category.json?.category?.id ?? category.json?.id ?? bogus;
  cleanup.categoryId = categoryId !== bogus ? categoryId : null;
  const superCategory = await probe("user-categories.create", "super", "POST", "/api/v1/user-categories", allowed(201), { name: `QA Authz super ${runId}` });
  const superCategoryId = superCategory.json?.category?.id ?? superCategory.json?.id ?? bogus;
  await probe("user-categories.detail", "user", "GET", `/api/v1/user-categories/${categoryId}`, forbidden);
  await probe("user-categories.detail", "admin", "GET", `/api/v1/user-categories/${categoryId}`, allowed(200));
  await probe("user-categories.detail", "super", "GET", `/api/v1/user-categories/${categoryId}`, allowed(200));
  await probe("user-categories.rename", "user", "PATCH", `/api/v1/user-categories/${categoryId}`, forbidden, { name: "QA Authz Renamed" });
  await probe("user-categories.rename", "admin", "PATCH", `/api/v1/user-categories/${categoryId}`, allowed(200), { name: "QA Authz Renamed" });
  await probe("user-categories.rename", "super", "PATCH", `/api/v1/user-categories/${superCategoryId}`, allowed(200), { name: "QA Authz super renamed" });
  await probe("user-categories.member.add", "user", "POST", `/api/v1/user-categories/${categoryId}/members/${identities.user.id}`, forbidden, {});
  await probe("user-categories.member.add", "admin", "POST", `/api/v1/user-categories/${categoryId}/members/${identities.user.id}`, allowed(200, 201, 204), {});
  await probe("user-categories.member.add", "super", "POST", `/api/v1/user-categories/${superCategoryId}/members/${identities.user.id}`, allowed(200, 201, 204), {});
  await probe("user-categories.member.remove", "user", "DELETE", `/api/v1/user-categories/${categoryId}/members/${identities.user.id}`, forbidden);
  await probe("user-categories.member.remove", "admin", "DELETE", `/api/v1/user-categories/${categoryId}/members/${identities.user.id}`, allowed(200, 204));
  await probe("user-categories.member.remove", "super", "DELETE", `/api/v1/user-categories/${superCategoryId}/members/${identities.user.id}`, allowed(200, 204));
  await probe("user-categories.modules.list", "user", "GET", `/api/v1/user-categories/${categoryId}/modules`, forbidden);
  await probe("user-categories.modules.list", "admin", "GET", `/api/v1/user-categories/${categoryId}/modules`, allowed(200));
  await probe("user-categories.modules.list", "super", "GET", `/api/v1/user-categories/${categoryId}/modules`, allowed(200));
  await probe("user-categories.modules.add", "user", "POST", `/api/v1/user-categories/${categoryId}/modules/todo`, forbidden, {});
  await probe("user-categories.modules.add", "admin", "POST", `/api/v1/user-categories/${categoryId}/modules/todo`, allowed(200, 201, 204), {});
  await probe("user-categories.modules.add", "super", "POST", `/api/v1/user-categories/${superCategoryId}/modules/todo`, allowed(200, 201, 204), {});
  await probe("user-categories.modules.remove", "user", "DELETE", `/api/v1/user-categories/${categoryId}/modules/todo`, forbidden);
  await probe("user-categories.modules.remove", "admin", "DELETE", `/api/v1/user-categories/${categoryId}/modules/todo`, allowed(200, 204));
  await probe("user-categories.modules.remove", "super", "DELETE", `/api/v1/user-categories/${superCategoryId}/modules/todo`, allowed(200, 204));
  await probe("user-categories.delete", "user", "DELETE", `/api/v1/user-categories/${categoryId}`, forbidden);
  await probe("user-categories.delete", "admin", "DELETE", `/api/v1/user-categories/${categoryId}`, allowed(200, 204));
  await probe("user-categories.delete", "super", "DELETE", `/api/v1/user-categories/${superCategoryId}`, allowed(200, 204));
  cleanup.categoryId = null;

  // -------------------------------------------------------------- settings ---
  group("Settings");
  const allSettings = await request(`${BASE_URL}/api/v1/settings`, { token: tokens.super });
  const settingValue = (key) => allSettings.json?.settings?.find((setting) => setting.key === key)?.value;
  const instanceName = settingValue("instance.name") ?? "027Apps";
  const jwtExpiry = settingValue("security.jwt_expiry") ?? 900;
  const corsAllowlist = settingValue("security.cors_allowlist") ?? [];

  await probe("settings.list", "user", "GET", "/api/v1/settings", forbidden);
  const adminSettings = await probe("settings.list", "admin", "GET", "/api/v1/settings", allowed(200));
  await probe("settings.list", "super", "GET", "/api/v1/settings", allowed(200));
  await probe("settings-categories.list", "user", "GET", "/api/v1/settings-categories", forbidden);
  const adminCategories = await probe("settings-categories.list", "admin", "GET", "/api/v1/settings-categories", allowed(200));
  await probe("settings-categories.list", "super", "GET", "/api/v1/settings-categories", allowed(200));

  const adminKeys = (adminSettings.json?.settings ?? []).map((setting) => setting.key);
  const adminCategoryKeys = (adminSettings.json?.settings ?? []).map((setting) => setting.categoryKey);
  const adminCategorySecuritySettings = (adminCategories.json?.categories ?? [])
    .flatMap((item) => item.settings ?? [])
    .filter((setting) => String(setting.key).startsWith("security."));
  const superKeys = (allSettings.json?.settings ?? []).map((setting) => setting.key);
  checkContent("settings.admin.security.hidden", !adminKeys.some((key) => key.startsWith("security.")), "admin GET /settings omits security.*");
  checkContent("settings-categories.admin.security.hidden", adminCategoryKeys.length > 0 && adminCategorySecuritySettings.length === 0, "admin GET /settings-categories omits every security.* setting");
  checkContent("settings.super.security.visible", superKeys.some((key) => key.startsWith("security.")), "super GET /settings includes security.*");

  await probe("settings.write.instance", "user", "PATCH", "/api/v1/settings/instance/name", forbidden, { value: instanceName });
  await probe("settings.write.instance", "admin", "PATCH", "/api/v1/settings/instance/name", allowed(200), { value: instanceName });
  await probe("settings.write.instance", "super", "PATCH", "/api/v1/settings/instance/name", allowed(200), { value: instanceName });
  await probe("settings.write.security", "user", "PATCH", "/api/v1/settings/security/jwt_expiry", forbidden, { value: jwtExpiry });
  // `security.jwt_expiry` is read-only: every writer gets 409, so it proves the
  // read-only rule but not the super_admin rule. `security.cors_allowlist`
  // (writable) is the one that distinguishes admin from super_admin below.
  await probe("settings.write.security.readonly", "admin", "PATCH", "/api/v1/settings/security/jwt_expiry", allowed(409), { value: jwtExpiry });
  await probe("settings.write.security.readonly", "super", "PATCH", "/api/v1/settings/security/jwt_expiry", allowed(409), { value: jwtExpiry });
  await probe("settings.write.batch", "user", "PATCH", "/api/v1/settings", forbidden, { updates: [{ key: "instance.name", value: instanceName }] });
  await probe("settings.write.batch", "admin", "PATCH", "/api/v1/settings", allowed(200), { updates: [{ key: "instance.name", value: instanceName }] });
  await probe("settings.write.batch", "super", "PATCH", "/api/v1/settings", allowed(200), { updates: [{ key: "instance.name", value: instanceName }] });
  await probe("settings.write.cors", "user", "PATCH", "/api/v1/settings/security/cors_allowlist", forbidden, { value: corsAllowlist });
  await probe("settings.write.cors", "admin", "PATCH", "/api/v1/settings/security/cors_allowlist", forbidden, { value: corsAllowlist });
  await probe("settings.write.cors", "super", "PATCH", "/api/v1/settings/security/cors_allowlist", allowed(200), { value: corsAllowlist });

  // --------------------------------------------------------------- backups ---
  group("Backups");
  await probe("backups.list", "user", "GET", "/api/v1/backups", forbidden);
  await probe("backups.list", "admin", "GET", "/api/v1/backups", allowed(200));
  await probe("backups.list", "super", "GET", "/api/v1/backups", allowed(200));
  await probe("backups.runbook", "user", "GET", `/api/v1/backups/${bogus}/runbook`, forbidden);
  await probe("backups.runbook", "admin", "GET", `/api/v1/backups/${bogus}/runbook`, allowed(404));
  await probe("backups.runbook", "super", "GET", `/api/v1/backups/${bogus}/runbook`, allowed(404));
  const restoreBody = { snapshot: "latest", target_url: "postgresql://qa@127.0.0.1:5432/qa" };
  await probe("backups.run", "user", "POST", "/api/v1/backups/run", forbidden);
  await probe("backups.run", "admin", "POST", "/api/v1/backups/run", envBlocked);
  await probe("backups.run", "super", "POST", "/api/v1/backups/run", envBlocked);
  await probe("backups.drill", "user", "POST", "/api/v1/backups/drill", forbidden, {});
  await probe("backups.drill", "admin", "POST", "/api/v1/backups/drill", envBlocked, {});
  await probe("backups.drill", "super", "POST", "/api/v1/backups/drill", envBlocked, {});
  await probe("backups.verify", "user", "POST", "/api/v1/backups/verify", forbidden);
  await probe("backups.verify", "admin", "POST", "/api/v1/backups/verify", envBlocked);
  await probe("backups.verify", "super", "POST", "/api/v1/backups/verify", envBlocked);
  await probe("backups.restore", "user", "POST", "/api/v1/backups/restore", forbidden, restoreBody);
  await probe("backups.restore", "admin", "POST", "/api/v1/backups/restore", envBlocked, restoreBody);
  await probe("backups.restore", "super", "POST", "/api/v1/backups/restore", envBlocked, restoreBody);

  // ----------------------------------------------------------- maintenance ---
  group("Maintenance");
  await probe("maintenance.status", "user", "GET", "/api/v1/maintenance/status", forbidden);
  await probe("maintenance.status", "admin", "GET", "/api/v1/maintenance/status", forbidden);
  await probe("maintenance.status", "super", "GET", "/api/v1/maintenance/status", allowed(200));
  await probe("maintenance.run", "user", "POST", "/api/v1/maintenance/run", forbidden, { jobs: ["maintenance.purge"] });
  await probe("maintenance.run", "admin", "POST", "/api/v1/maintenance/run", forbidden, { jobs: ["maintenance.purge"] });
  await probe("maintenance.run", "super", "POST", "/api/v1/maintenance/run", forbidden, { jobs: ["maintenance.purge"] });
  await probe("maintenance.run", "service", "POST", "/api/v1/maintenance/run", allowed(200), { jobs: ["maintenance.purge"] });
  for (const role of ["user", "admin", "super"]) {
    await probe("maintenance.cron.backup", role, "GET", "/api/v1/maintenance/backup", unauthenticated);
    await probe("maintenance.cron.finish", role, "POST", `/api/v1/maintenance/backups/${bogus}`, unauthenticated, { status: "failed" });
    await probe("maintenance.cron.target", role, "GET", `/api/v1/maintenance/backups/${bogus}/target`, unauthenticated);
    await probe("maintenance.cron.drill", role, "POST", "/api/v1/maintenance/backups/drill", unauthenticated);
    await probe("maintenance.module-jobs", role, "GET", "/api/v1/maintenance/module-jobs", unauthenticated);
  }

  // ------------------------------------------------------------- API keys ---
  group("API keys");
  await probe("api-keys.list", "user", "GET", "/api/v1/api-keys", allowed(200));
  await probe("api-keys.list", "admin", "GET", "/api/v1/api-keys", allowed(200));
  await probe("api-keys.list", "super", "GET", "/api/v1/api-keys", allowed(200));
  await probe("api-keys.list", "service", "GET", "/api/v1/api-keys", forbidden);
  const scopes = await probe("api-keys.scopes", "user", "GET", "/api/v1/api-keys/scopes", allowed(200));
  await probe("api-keys.scopes", "admin", "GET", "/api/v1/api-keys/scopes", allowed(200));
  await probe("api-keys.scopes", "super", "GET", "/api/v1/api-keys/scopes", allowed(200));
  checkContent("api-keys.scopes.service-only-super", !scopes.json?.service?.admin.includes("users:deactivate") && scopes.json?.service?.super_admin.includes("users:deactivate"), "service admin cap excludes users:deactivate; super cap includes it");

  await probe("api-keys.service", "user", "POST", "/api/v1/api-keys", forbidden, { kind: "service", name: "QA service user", scopes: ["users:read"] });
  await probe("api-keys.service", "admin", "POST", "/api/v1/api-keys", forbidden, { kind: "service", name: "QA service admin", scopes: ["users:read"] });
  const delegated = await probe("api-keys.delegated", "user", "POST", "/api/v1/api-keys", allowed(201), { kind: "delegated", name: "QA delegated", scopes: ["profile:read", "modules:read"] });
  const delegatedId = delegated.json?.api_key?.id ?? bogus;
  if (delegatedId !== bogus) cleanup.keys.push(delegatedId);
  const delegatedSuper = await probe("api-keys.delegated", "super", "POST", "/api/v1/api-keys", allowed(201), { kind: "delegated", name: "QA delegated super", scopes: ["profile:read"], user_id: identities.user.id });
  const delegatedSuperId = delegatedSuper.json?.api_key?.id ?? bogus;
  if (delegatedSuperId !== bogus) cleanup.keys.push(delegatedSuperId);
  const userList = await request(`${BASE_URL}/api/v1/api-keys`, { token: tokens.user });
  checkContent("api-keys.user.list.scoped", (userList.json?.api_keys ?? []).every((key) => key.id !== serviceSuper.json?.api_key?.id), "a user's key list never includes the super_admin's service key");
  await probe("api-keys.detail", "user", "GET", `/api/v1/api-keys/${delegatedId}`, allowed(200));
  await probe("api-keys.detail", "super", "GET", `/api/v1/api-keys/${delegatedId}`, allowed(200));
  await probe("api-keys.update", "user", "PATCH", `/api/v1/api-keys/${delegatedId}`, allowed(200), { name: "QA delegated renamed" });
  await probe("api-keys.update", "super", "PATCH", `/api/v1/api-keys/${delegatedSuperId}`, allowed(200), { name: "QA delegated super renamed" });
  await probe("api-keys.revoke", "user", "DELETE", `/api/v1/api-keys/${delegatedId}`, allowed(204));
  await probe("api-keys.revoke", "super", "DELETE", `/api/v1/api-keys/${delegatedSuperId}`, allowed(204));

  // A service key is blast radius, not a role: the super cap is the only one
  // that may run maintenance, and neither cap reaches personal data or keys.
  await probe("api-keys.service-admin.users.read", "service-admin", "GET", "/api/v1/users", allowed(200));
  await probe("api-keys.service-admin.deactivate", "service-admin", "DELETE", `/api/v1/users/${identities.user.id}`, forbidden);
  await probe("api-keys.service-admin.maintenance", "service-admin", "POST", "/api/v1/maintenance/run", forbidden, { jobs: ["maintenance.purge"] });
  await probe("api-keys.service.devices", "service", "GET", "/api/v1/devices", forbidden);
}

// ---------------------------------------------------------------------------
// Cleanup + report
// ---------------------------------------------------------------------------

async function cleanupAll() {
  try {
    if (cleanup.categoryId) {
      await request(`${BASE_URL}/api/v1/user-categories/${cleanup.categoryId}`, { method: "DELETE", token: tokens.admin });
    }
    if (cleanup.invitationId) {
      await request(`${BASE_URL}/api/v1/invitations/${cleanup.invitationId}`, { method: "DELETE", token: tokens.admin });
    }
    for (const id of cleanup.keys) {
      await request(`${BASE_URL}/api/v1/api-keys/${id}`, { method: "DELETE", token: tokens.super });
    }
    if (cleanup.targetId) {
      await request(`${BASE_URL}/api/v1/users/${cleanup.targetId}`, { method: "DELETE", token: tokens.super });
      await request(`${BASE_URL}/api/v1/users/${cleanup.targetId}/purge`, { method: "DELETE", token: tokens.super });
    }
    if (fixtureState.installedByUs && !fixtureState.preexisting) {
      await request(`${BASE_URL}/api/v1/modules/fixture/uninstall`, { method: "POST", token: tokens.super, body: { confirm: true } });
    }
  } catch (error) {
    console.error("cleanup failed:", error.message);
  }
}

function printSummary() {
  const failures = results.filter((result) => !result.verdict.ok);
  const holes = failures.filter(
    (result) => result.expect?.kind === "forbidden" && result.status >= 200 && result.status < 300,
  );
  console.log("");
  console.log(`cases: ${results.length}  failures: ${failures.length}  holes (2xx where 403 was required): ${holes.length}`);
  if (holes.length > 0) {
    console.log("PRIORITY HOLES:");
    for (const hole of holes) console.log(`  ${hole.role} ${hole.method} ${hole.pathname} -> ${hole.status}`);
  }
  if (failures.length > 0) {
    console.log("FAILURES:");
    for (const failure of failures) {
      console.log(
        `  [${failure.group}] ${failure.role} ${failure.method} ${failure.pathname} expected ${failure.verdict.expected} got ${failure.status} ${failure.json?.error?.code ?? failure.json?.error ?? ""}`,
      );
    }
  }
  if (MARKDOWN) printMarkdown();
  return failures.length;
}

function printMarkdown() {
  console.log("");
  console.log("| # | Endpoint | Role | Expected | Observed | Verdict |");
  console.log("|---|---|---|---|---|---|");
  results.forEach((result, index) => {
    const observed = result.method === "CHECK" ? result.status : `${result.status} ${result.json?.error?.code ?? result.json?.error ?? ""}`.trim();
    const endpoint = result.method === "CHECK" ? result.pathname : `${result.method} ${result.pathname}`;
    console.log(`| ${index + 1} | \`${endpoint}\` | ${result.role} | ${result.verdict.expected} | ${observed} | ${result.verdict.ok ? "ok" : "**FAIL**"} |`);
  });
}

try {
  await main();
} catch (error) {
  console.error("matrix aborted:", error.message);
  process.exitCode = 2;
} finally {
  await cleanupAll();
  const failures = printSummary();
  if (failures > 0) process.exitCode = 1;
}
