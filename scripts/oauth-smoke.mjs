#!/usr/bin/env node
/**
 * End-to-end OAuth smoke test for the MCP server, against the local Supabase
 * stack and a running admin. Supabase Auth is the **authorization server**;
 * this script is a real OAuth client with no UI:
 *
 * 1. dynamic client registration (`/oauth/clients/register`);
 * 2. authorization code with PKCE S256 (`/oauth/authorize`);
 * 3. the consent step, performed the way the panel's `/oauth/consent` screen
 *    performs it: `GET /oauth/authorizations/{id}` and
 *    `POST /oauth/authorizations/{id}/consent` with the user's session token;
 * 4. code exchange at `/oauth/token`;
 * 5. the issued access token against `/mcp` and `/mcp/<module>`.
 *
 * It also proves what the current authorization server cannot do: Supabase
 * Auth v2.191 only accepts the OIDC scopes (`openid`, `profile`, `email`,
 * `phone`, `offline_access`). A module scope (`todo:read`) is rejected with
 * `unsupported scope`, so a token from this flow carries `client_id` and the
 * platform plane works, but no module tool accepts it until the token carries
 * a module scope. That row is recorded as evidence, never hidden.
 *
 * The consent endpoint is a user action, so the "UI" part is simulated without
 * a browser by calling the same two endpoints the screen calls with a real
 * session token. The owner's manual pass is still the only one that clicks the
 * form; this script proves the flow around it.
 *
 * Usage:
 *   node scripts/oauth-smoke.mjs
 *   MCP_BASE_URL=http://127.0.0.1:3003 node scripts/oauth-smoke.mjs
 *
 * Environment (read from `apps/admin/.env.local` by default):
 *   MCP_BASE_URL    the running admin
 *   MCP_ENV_FILE    the env file with the Supabase URL and keys
 */

import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import pg from "pg";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BASE_URL = (process.env.MCP_BASE_URL ?? "http://127.0.0.1:3003").replace(/\/$/, "");
const ENV_FILE = process.env.MCP_ENV_FILE ?? resolve(ROOT, "apps/admin/.env.local");

const QA_EMAIL = "qa-oauth-smoke@test.local";
const QA_PASSWORD = "qa-oauth-smoke-local-027apps";
const CALLBACK = "http://127.0.0.1:3999/callback";
const RUN = randomUUID().slice(0, 8);
const OAUTH_SCOPES = "openid email profile";

/** Every row the script prints; a FAIL anywhere fails the run. */
const results = [];
const observations = [];

function record(area, check, expected, observed, ok) {
  results.push({ area, check, expected, observed, ok });
}

const red = (text) => `\u001b[31m${text}\u001b[0m`;
const green = (text) => `\u001b[32m${text}\u001b[0m`;
const yellow = (text) => `\u001b[33m${text}\u001b[0m`;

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
  const local =
    host === "127.0.0.1" || host === "localhost" || host.startsWith("192.168.") || host.startsWith("10.");
  if (!local) fail(`Refusing to run against a non-local Supabase: ${url}`);
}

// ---------------------------------------------------------------------------
// Infrastructure: local Supabase, a fixture user session, HTTP helpers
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

const AUTH = `${SUPABASE_URL}/auth/v1`;
const db = new pg.Client({ connectionString: DB_URL });

async function query(sql, params = []) {
  const result = await db.query(sql, params);
  return result.rows;
}

async function supabase(path, { method = "GET", key = SERVICE_KEY, token, body } = {}) {
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${token ?? key}`,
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
  return { status: response.status, payload, text, headers: response.headers };
}

/** Creates (or reuses) the fixture user and returns its id and session token. */
async function signInFixture() {
  const created = await supabase("/auth/v1/admin/users", {
    method: "POST",
    body: { email: QA_EMAIL, password: QA_PASSWORD, email_confirm: true },
  });
  if (created.status >= 400 && !String(created.text).toLowerCase().includes("already")) {
    fail(`Could not create the QA user: ${created.text.slice(0, 300)}`);
  }
  const session = await supabase("/auth/v1/token?grant_type=password", {
    method: "POST",
    key: ANON_KEY,
    body: { email: QA_EMAIL, password: QA_PASSWORD },
  });
  if (session.status >= 400 || !session.payload?.access_token) {
    fail(`Could not sign the QA user in: ${session.text.slice(0, 300)}`);
  }
  const userId = session.payload.user.id;
  // The consent screen and the module gate read `profiles`; the auth user alone
  // has none. A plain member role is enough for this flow.
  await query(
    "insert into public.profiles (id, display_name, role) values ($1, 'QA OAuth Smoke', 'user') " +
      "on conflict (id) do update set role = 'user', deactivated_at = null",
    [userId],
  );
  return {
    userId,
    email: session.payload.user.email,
    accessToken: session.payload.access_token,
    refreshToken: session.payload.refresh_token,
  };
}

// ---------------------------------------------------------------------------
// PKCE + the OAuth flow as a client
// ---------------------------------------------------------------------------

function base64url(buffer) {
  return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pkcePair() {
  const verifier = base64url(Buffer.from(randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""), "hex"));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

function decodeJwt(token) {
  const [, payload] = token.split(".");
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}

async function registerClient() {
  const response = await fetch(`${AUTH}/oauth/clients/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: `027apps-oauth-smoke ${RUN}`,
      redirect_uris: [CALLBACK],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.client_id) {
    fail(`Dynamic client registration failed (${response.status}): ${JSON.stringify(payload).slice(0, 300)}`);
  }
  return payload;
}

/** Runs `/oauth/authorize` without following: the answer is the consent redirect. */
async function authorize(clientId, { scope = OAUTH_SCOPES, state = randomUUID() } = {}) {
  const { verifier, challenge } = pkcePair();
  const url = new URL(`${AUTH}/oauth/authorize`);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: CALLBACK,
    state,
    scope,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();

  const response = await fetch(url, { redirect: "manual" });
  const location = response.headers.get("location");
  return { response, location, verifier, state };
}

/** The two calls `/oauth/consent` makes with the signed-in user's session. */
async function consentDetails(session, authorizationId) {
  return supabase(`/auth/v1/oauth/authorizations/${authorizationId}`, {
    token: session.accessToken,
  });
}

async function consentDecision(session, authorizationId, action) {
  return supabase(`/auth/v1/oauth/authorizations/${authorizationId}/consent`, {
    method: "POST",
    token: session.accessToken,
    body: { action },
  });
}

async function exchangeCode({ code, verifier, clientId }) {
  const response = await fetch(`${AUTH}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", apikey: ANON_KEY },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: clientId,
      redirect_uri: CALLBACK,
      code_verifier: verifier,
    }),
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  return { response, payload };
}

// ---------------------------------------------------------------------------
// MCP client
// ---------------------------------------------------------------------------

async function connect(path, token) {
  const client = new Client({ name: "027apps-oauth-smoke", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${BASE_URL}${path}`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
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

async function postMcp(path, body, token) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  return { status: response.status, payload };
}

const initialize = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "oauth-smoke", version: "1.0.0" },
  },
};

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

async function main() {
  await db.connect();

  const session = await signInFixture();
  record("fixture", "session for the consent step", "a password session for a plain member", session.email, true);

  // --- 1. Dynamic client registration ------------------------------------
  const client = await registerClient();
  record(
    "registration",
    "POST /oauth/clients/register",
    "a public client with PKCE and no secret",
    `client_id=${client.client_id}, auth=${client.token_endpoint_auth_method}`,
    client.client_type === "public" && client.token_endpoint_auth_method === "none",
  );

  // --- 2. Authorize: Supabase redirects to the consent screen -------------
  const first = await authorize(client.client_id);
  const consentUrl = first.location ? new URL(first.location) : null;
  const authorizationId = consentUrl?.searchParams.get("authorization_id");
  record(
    "authorize",
    "GET /oauth/authorize (PKCE S256)",
    "302 to /oauth/consent?authorization_id=…",
    first.location
      ? `${first.response.status} ${consentUrl.origin}${consentUrl.pathname}?authorization_id=…`
      : `status=${first.response.status}`,
    first.response.status === 302 &&
      consentUrl?.pathname === "/oauth/consent" &&
      typeof authorizationId === "string",
  );
  if (!authorizationId) fail("The authorization endpoint did not redirect to a consent screen.");

  // --- 3. The consent screen's own reads ---------------------------------
  const details = await consentDetails(session, authorizationId);
  const detail = details.payload;
  record(
    "consent",
    "GET /oauth/authorizations/{id}",
    "the client, the redirect URI and the requested scopes",
    `client=${detail?.client?.name ?? "-"}, scope=${detail?.scope ?? "-"}`,
    details.status === 200 &&
      detail?.client?.name === client.client_name &&
      detail?.redirect_uri === CALLBACK &&
      detail?.user?.id === session.userId &&
      detail?.scope === OAUTH_SCOPES,
  );

  // --- 4. Approve, exactly like the form's Server Action -----------------
  const approved = await consentDecision(session, authorizationId, "approve");
  const redirectUrl = approved.payload?.redirect_url ? new URL(approved.payload.redirect_url) : null;
  const code = redirectUrl?.searchParams.get("code");
  record(
    "consent",
    "POST /oauth/authorizations/{id}/consent (approve)",
    "redirect_url with code and the same state",
    redirectUrl ? `${redirectUrl.origin}${redirectUrl.pathname}?code=…` : `status=${approved.status}`,
    approved.status === 200 &&
      redirectUrl?.origin + redirectUrl?.pathname === CALLBACK &&
      typeof code === "string" &&
      redirectUrl.searchParams.get("state") === first.state,
  );
  if (!code) fail("Consent did not return an authorization code.");

  // --- 5. Token exchange --------------------------------------------------
  const tokens = await exchangeCode({ code, verifier: first.verifier, clientId: client.client_id });
  const accessToken = tokens.payload?.access_token;
  record(
    "token",
    "POST /oauth/token (authorization_code + PKCE)",
    "access_token and refresh_token",
    `status=${tokens.response.status}, scope=${tokens.payload?.scope ?? "-"}`,
    tokens.response.ok && typeof accessToken === "string" && typeof tokens.payload?.refresh_token === "string",
  );
  if (typeof accessToken !== "string") fail("The token endpoint did not return an access token.");

  const claims = decodeJwt(accessToken);
  record(
    "token",
    "access token claims",
    "sub = user, client_id = registered client (what the resource server requires)",
    `sub=${claims.sub}, client_id=${claims.client_id}, scope=${claims.scope}`,
    claims.sub === session.userId &&
      claims.client_id === client.client_id &&
      claims.iss === `${SUPABASE_URL}/auth/v1`,
  );

  // --- 6. The resource server accepts it ---------------------------------
  const platform = await connect("/mcp", accessToken);
  const platformTools = (await platform.listTools()).tools.map((tool) => tool.name).sort();
  const expectedPlatform = ["list_modules", "me", "module_call", "module_tools"];
  record(
    "/mcp",
    "initialize + tools/list with the OAuth token",
    "the four platform tools",
    platformTools.join(", "),
    JSON.stringify(platformTools) === JSON.stringify(expectedPlatform),
  );

  const me = await platform.callTool({ name: "me", arguments: {} });
  const identity = me.structuredContent?.caller;
  record(
    "/mcp",
    "tools/call me",
    "caller type oauth with the client id",
    `type=${identity?.type ?? "-"}, clientId=${identity?.clientId ?? "-"}`,
    identity?.type === "oauth" && identity?.clientId === client.client_id,
  );

  // The current Supabase scope set carries no module scope: discoverable, no data.
  const moduleTools = await platform.callTool({
    name: "module_tools",
    arguments: { module: "notnow" },
  });
  record(
    "/mcp",
    "tools/call module_tools notnow",
    "no tool: the token carries no module scope",
    `${moduleTools.structuredContent?.tools?.length ?? "-"} tool(s)`,
    Array.isArray(moduleTools.structuredContent?.tools) &&
      moduleTools.structuredContent.tools.length === 0,
  );
  await close(platform);

  // --- 7. A module endpoint still answers, with discovery only -----------
  const modules = await query("select key from public.module_registry where key = 'todo' and state = 'active'");
  if (modules.length === 0) {
    observations.push("NotNow is not installed in this instance: the /mcp/notnow check was skipped.");
  } else {
    const notnow = await connect("/mcp/notnow", accessToken);
    const notnowTools = (await notnow.listTools()).tools.map((tool) => tool.name).sort();
    record(
      "/mcp/notnow",
      "initialize + tools/list with the OAuth token",
      "only the discovery tool while there is no module scope",
      notnowTools.join(", "),
      JSON.stringify(notnowTools) === JSON.stringify(["notnow_list_tools"]),
    );
    await close(notnow);
  }

  // --- 8. The admin plane refuses an OAuth token -------------------------
  const admin = await postMcp("/mcp/admin", initialize, accessToken);
  record(
    "/mcp/admin",
    "initialize with the OAuth token",
    "HTTP 404 with the uniform JSON-RPC -32601 Not found",
    `status=${admin.status}, code=${admin.payload?.error?.code ?? "-"}`,
    admin.status === 404 && admin.payload?.error?.code === -32601,
  );

  // --- 9. Deny returns access_denied -------------------------------------
  // A second client: the first one already has a consent for these scopes, and
  // Supabase would auto-approve it without showing the screen again.
  const denyClient = await registerClient();
  const denied = await authorize(denyClient.client_id, { state: randomUUID() });
  const deniedId = denied.location ? new URL(denied.location).searchParams.get("authorization_id") : null;
  if (!deniedId) {
    record("consent", "deny", "a pending authorization to deny", "no authorization id", false);
  } else {
    // The screen always reads the details first: that call binds the pending
    // authorization to the signed-in user, and the consent endpoint requires it.
    await consentDetails(session, deniedId);
    const denial = await consentDecision(session, deniedId, "deny");
    const deniedUrl = denial.payload?.redirect_url ? new URL(denial.payload.redirect_url) : null;
    record(
      "consent",
      "POST /oauth/authorizations/{id}/consent (deny)",
      "redirect_url with error=access_denied and the same state",
      deniedUrl
        ? `error=${deniedUrl.searchParams.get("error") ?? "-"}, state=${deniedUrl.searchParams.get("state") === denied.state}`
        : `status=${denial.status}`,
      denial.status === 200 &&
        deniedUrl?.searchParams.get("error") === "access_denied" &&
        deniedUrl.searchParams.get("state") === denied.state,
    );
  }

  // --- 10. The scope the design wants is not supported (evidence) --------
  const moduleScope = await authorize(client.client_id, { scope: "todo:read" });
  const scopeError = moduleScope.location ? new URL(moduleScope.location).searchParams.get("error") : null;
  const description = moduleScope.location
    ? new URL(moduleScope.location).searchParams.get("error_description")
    : "";
  record(
    "authorize",
    "GET /oauth/authorize?scope=todo:read",
    "rejected today: Supabase only accepts OIDC scopes",
    `${scopeError ?? "-"}: ${description ?? "-"}`,
    scopeError === "invalid_request" && /unsupported scope: todo:read/.test(description ?? ""),
  );
  observations.push(
    "Supabase Auth v2.191 accepts only openid, email, profile, phone and offline_access. Until it accepts custom scopes (or the instance maps client → module scopes with a custom access-token hook), an OAuth token can use the platform plane but no module data.",
  );

  // --- 11. Revocation kills the refresh path -----------------------------
  const revoked = await supabase(`/auth/v1/user/oauth/grants?client_id=${client.client_id}`, {
    method: "DELETE",
    token: session.accessToken,
  });
  record(
    "revocation",
    "DELETE /user/oauth/grants?client_id=",
    "the grant is revoked",
    `status=${revoked.status}`,
    revoked.status >= 200 && revoked.status < 300,
  );

  const refresh = await fetch(`${AUTH}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", apikey: ANON_KEY },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: tokens.payload.refresh_token,
      client_id: client.client_id,
    }),
  });
  const refreshBody = await refresh.json().catch(() => null);
  record(
    "revocation",
    "POST /oauth/token (refresh_token after revoke)",
    "4xx: no new access token",
    `status=${refresh.status}, error=${refreshBody?.error ?? refreshBody?.error_code ?? "-"}`,
    refresh.status >= 400 && refresh.status < 500,
  );

  // The access token is a stateless JWT: revoking the grant does not rewrite
  // it. Recorded so nobody believes revocation is instant for this credential.
  const afterRevoke = await postMcp("/mcp", initialize, accessToken);
  observations.push(
    `After revoking the grant, the already-issued access token still opens /mcp (status ${afterRevoke.status}) until it expires (${Math.round((claims.exp - Date.now() / 1000) / 60)} min left here): Supabase JWTs are stateless and the resource server validates the signature, not a session.`,
  );

  // --- 12. The session token itself is not an MCP credential -------------
  const sessionMcp = await fetch(`${BASE_URL}/mcp`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(initialize),
  });
  record(
    "/mcp",
    "the user's login session token instead of the OAuth token",
    "401: a login session is not an OAuth client token",
    `status=${sessionMcp.status}`,
    sessionMcp.status === 401,
  );
}

// ---------------------------------------------------------------------------

let exitCode = 0;
try {
  await main();
} catch (error) {
  console.error(error);
  record("run", "unexpected failure", "no throw", String(error?.message ?? error).slice(0, 160), false);
} finally {
  await db.end().catch(() => undefined);
}

const headers = ["area", "check", "expected", "observed", ""];
const rows = results.map((row) => [
  row.area,
  row.check,
  row.expected,
  row.observed,
  row.ok ? green("PASS") : red("FAIL"),
]);
const sizes = headers.map((header, index) =>
  Math.max(
    String(header).length,
    ...rows.map((row) => String(row[index]).replace(/\u001b\[\d+m/g, "").length),
  ),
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

if (observations.length > 0) {
  console.log("");
  console.log(yellow("Observations"));
  for (const note of observations) console.log(`- ${note}`);
}

const failed = results.filter((row) => !row.ok);
const passed = results.length - failed.length;
console.log("");
console.log(
  failed.length === 0
    ? green(`${passed}/${results.length} checks passed`)
    : red(`${failed.length} of ${results.length} checks failed`),
);
if (failed.length > 0) exitCode = 1;
process.exit(exitCode);
