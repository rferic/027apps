import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { Client } from "pg";
import { fixtures, loadEnv, type Fixtures } from "./global-setup";

/**
 * The consent screen's **Server Action**, end to end against a real local
 * Supabase and the real panel.
 *
 * `scripts/oauth-smoke.mjs` proves the OAuth client flow but writes the grant
 * with raw SQL, so the screen's own write (sign in → open consent → approve →
 * `oauth_grants` → token → revoke) was never exercised. This spec drives the
 * browser through the form, so the Server Action's validation, the grant it
 * stores and the gate that reads it are the real ones:
 *
 * 1. a signed-in member reaches `/oauth/consent` for a registered client;
 * 2. approving writes the row in `oauth_grants` with exactly the scopes the
 *    screen showed and checked;
 * 3. a scope that was never displayed is refused and writes nothing;
 * 4. disconnecting from Connections closes module access on the next request,
 *    with the same access token.
 *
 * The module and the client registration are fixtures this spec creates and
 * removes; the grant row is asserted in the database because that row *is* the
 * permission the MCP gate reads.
 */

/** Where the authorization server sends the browser after an approval. */
const CALLBACK = "http://127.0.0.1:3999/callback";
const MODULE_KEY = "todo";
const MODULE_SLUG = "notnow";

/** The module's declared scopes, so the seeded registry is the real ceiling. */
const MANIFEST = JSON.parse(
  readFileSync(join(__dirname, "../../../packages/todo/manifest.json"), "utf8"),
) as { scopes: string[] };

let view: Fixtures;
let db: Client;
let supabaseUrl: string;
let anonKey: string;

/** Prior state this spec must leave as it found it. */
let moduleExisted = false;
let moduleBefore: Record<string, unknown> | null = null;
let userModuleExisted = false;
let userModuleRevokedAt: string | null = null;

interface GrantRow {
  scopes: string[];
  revokedAt: string | null;
}

function pkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

/** Signs a member in through the real form; the session cookie is what the action reads. */
async function signIn(page: Page): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(view.existing.email);
  await page.getByLabel("Password", { exact: true }).fill(view.existing.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/panel/);
}

/** Registers a public PKCE client the way an MCP client does (`/oauth/clients/register`). */
async function registerClient(clientName: string): Promise<string> {
  const response = await fetch(`${supabaseUrl}/auth/v1/oauth/clients/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: clientName,
      redirect_uris: [CALLBACK],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
  });
  const body = (await response.json().catch(() => null)) as { client_id?: unknown } | null;
  if (!response.ok || typeof body?.client_id !== "string") {
    throw new Error(
      `dynamic client registration failed (${response.status}): ${JSON.stringify(body).slice(0, 300)}`,
    );
  }
  return body.client_id;
}

/** The authorization URL that makes Supabase redirect the browser to the panel. */
function authorizeUrl(clientId: string, challenge: string): string {
  const url = new URL(`${supabaseUrl}/auth/v1/oauth/authorize`);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: CALLBACK,
    state: randomBytes(8).toString("hex"),
    scope: "openid email profile",
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

/**
 * Starts an authorization request the way a client does and returns the id the
 * panel's consent screen is opened with.
 *
 * The redirect itself is read server-side, so the suite does not depend on the
 * local stack's `site_url` resolving in the browser; the panel is then opened
 * on the same path on `E2E_BASE_URL`, which is where a real browser lands.
 */
async function beginAuthorization(clientId: string, challenge: string): Promise<string> {
  const response = await fetch(authorizeUrl(clientId, challenge), { redirect: "manual" });
  const location = response.headers.get("location");
  expect(location, "the authorization endpoint must redirect to the consent screen").toBeTruthy();
  const consent = new URL(location!);
  expect(consent.pathname).toBe("/oauth/consent");
  const authorizationId = consent.searchParams.get("authorization_id");
  expect(authorizationId, "the redirect must carry the authorization id").toBeTruthy();
  return authorizationId!;
}

/** The active grant row of one (user, client), or null. */
async function grantRow(userId: string, clientId: string): Promise<GrantRow | null> {
  const { rows } = await db.query(
    "select scopes, revoked_at from public.oauth_grants where user_id = $1 and client_id = $2",
    [userId, clientId],
  );
  const row = rows[0] as { scopes?: unknown; revoked_at?: Date | string | null } | undefined;
  if (!row) return null;
  return {
    scopes: Array.isArray(row.scopes) ? row.scopes.map(String) : [],
    revokedAt: row.revoked_at instanceof Date ? row.revoked_at.toISOString() : (row.revoked_at ?? null),
  };
}

/** Exchanges the authorization code at `/oauth/token` with PKCE, like a client. */
async function exchangeCode(
  request: APIRequestContext,
  input: { code: string; verifier: string; clientId: string },
): Promise<string> {
  const response = await request.post(`${supabaseUrl}/auth/v1/oauth/token`, {
    headers: { apikey: anonKey },
    form: {
      grant_type: "authorization_code",
      code: input.code,
      client_id: input.clientId,
      redirect_uri: CALLBACK,
      code_verifier: input.verifier,
    },
  });
  const body = await response.text();
  expect(response.ok(), `token exchange failed: ${body.slice(0, 300)}`).toBe(true);
  const tokens = JSON.parse(body) as { access_token?: unknown };
  expect(typeof tokens.access_token).toBe("string");
  return tokens.access_token as string;
}

interface DiscoveredTool {
  name: string;
  kind: "read" | "write";
}

/** `module_tools` on the platform endpoint with the OAuth access token. */
async function moduleTools(request: APIRequestContext, token: string): Promise<DiscoveredTool[]> {
  const response = await request.post(`${view.baseURL}/mcp`, {
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "module_tools", arguments: { module: MODULE_SLUG } },
    },
  });
  const text = await response.text();
  expect(response.ok(), `MCP call failed (${response.status}): ${text.slice(0, 300)}`).toBe(true);
  const body = JSON.parse(text) as {
    result?: { structuredContent?: { tools?: unknown } };
  };
  const tools = body.result?.structuredContent?.tools;
  return Array.isArray(tools) ? (tools as DiscoveredTool[]) : [];
}

/** Makes the module grantable to the fixture member and restorable afterwards. */
async function seedModule(userId: string): Promise<void> {
  const existing = await db.query(
    "select state, is_public, mcp_exposed, scopes from public.module_registry where key = $1",
    [MODULE_KEY],
  );
  moduleExisted = existing.rows.length > 0;
  moduleBefore = (existing.rows[0] as Record<string, unknown> | undefined) ?? null;

  if (moduleExisted) {
    await db.query(
      "update public.module_registry set state = 'active', mcp_exposed = 'read_write', scopes = $2::text[] where key = $1",
      [MODULE_KEY, MANIFEST.scopes],
    );
  } else {
    await db.query(
      `insert into public.module_registry
         (key, name, version, state, is_public, mcp_exposed, manifest_digest, scopes)
       values ($1, 'NotNow', '1.0.0', 'active', false, 'read_write', $2, $3::text[])`,
      [MODULE_KEY, `sha256:${"0".repeat(64)}`, MANIFEST.scopes],
    );
  }

  const grant = await db.query(
    "select revoked_at from public.user_modules where user_id = $1 and module_key = $2",
    [userId, MODULE_KEY],
  );
  userModuleExisted = grant.rows.length > 0;
  const prior = grant.rows[0] as { revoked_at?: Date | string | null } | undefined;
  userModuleRevokedAt =
    prior?.revoked_at instanceof Date ? prior.revoked_at.toISOString() : (prior?.revoked_at ?? null);

  await db.query(
    `insert into public.user_modules (user_id, module_key, granted_by)
     values ($1, $2, $1)
     on conflict (user_id, module_key) do update set revoked_at = null, granted_by = excluded.granted_by`,
    [userId, MODULE_KEY],
  );
}

/** Puts the registry and the user's module access back where they were. */
async function teardownFixture(userId: string, clientIds: readonly string[]): Promise<void> {
  await db.query("delete from public.oauth_grants where user_id = $1 and client_id = any($2::text[])", [
    userId,
    clientIds,
  ]);
  if (userModuleExisted) {
    await db.query("update public.user_modules set revoked_at = $3 where user_id = $1 and module_key = $2", [
      userId,
      MODULE_KEY,
      userModuleRevokedAt,
    ]);
  } else {
    await db.query("delete from public.user_modules where user_id = $1 and module_key = $2", [
      userId,
      MODULE_KEY,
    ]);
  }
  if (moduleExisted && moduleBefore) {
    await db.query(
      "update public.module_registry set state = $2, is_public = $3, mcp_exposed = $4, scopes = $5::text[] where key = $1",
      [
        MODULE_KEY,
        moduleBefore.state,
        moduleBefore.is_public,
        moduleBefore.mcp_exposed,
        Array.isArray(moduleBefore.scopes) ? moduleBefore.scopes : [],
      ],
    );
  } else {
    await db.query("delete from public.module_registry where key = $1", [MODULE_KEY]);
  }
}

const clientIds: string[] = [];

test.beforeAll(async () => {
  loadEnv();
  view = fixtures();
  supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  db = new Client({ connectionString: process.env.SUPABASE_DB_URL });
  await db.connect();
  await seedModule(view.existing.id);
});

test.afterAll(async () => {
  try {
    await teardownFixture(view.existing.id, clientIds);
  } finally {
    await db?.end();
  }
});

test("the consent Server Action stores exactly what was approved, refuses an unseen scope and revokes at once", async ({
  page,
  request,
}) => {
  // Cold Next.js compiles every screen this test touches: consent, the panel,
  // Connections and the MCP route.
  test.slow();

  // 1. A signed-in member reaches the consent screen of a registered client.
  await signIn(page);
  const clientName = `E2E consent ${Date.now()}`;
  const clientId = await registerClient(clientName);
  clientIds.push(clientId);
  const pair = pkce();

  const authorizationId = await beginAuthorization(clientId, pair.challenge);
  await page.goto(`${view.baseURL}/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`);
  await expect(page).toHaveURL(/\/oauth\/consent\?authorization_id=/);
  await expect(page.getByRole("heading", { name: "Authorize an application" })).toBeVisible();
  await expect(page.getByText(clientName)).toBeVisible();
  // The module is offered because the instance exposes it and the member holds it.
  await expect(page.getByRole("checkbox", { name: "Read", exact: true })).toBeChecked();

  // The approval ends at the client's callback; intercept it so the browser can
  // finish the navigation without a listener on that port.
  await page.route("http://127.0.0.1:3999/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>callback</title>" }),
  );

  // 2. Approving runs the real Server Action and writes the grant it read.
  await page.getByRole("button", { name: "Accept" }).click();
  await page.waitForURL(/127\.0\.0\.1:3999\/callback\?code=/, { timeout: 30_000 });
  const code = new URL(page.url()).searchParams.get("code");
  expect(code, "the approval should answer with an authorization code").toBeTruthy();

  const stored = await grantRow(view.existing.id, clientId);
  expect(stored, "the approval must create the grant row").not.toBeNull();
  // Exactly the scope the screen showed and left checked, nothing else.
  expect(stored?.scopes).toEqual(["todo:read"]);
  expect(stored?.revokedAt).toBeNull();

  // The token the client receives carries no module authority; the grant does.
  const accessToken = await exchangeCode(request, {
    code: code!,
    verifier: pair.verifier,
    clientId,
  });
  const before = await moduleTools(request, accessToken);
  expect(before).toHaveLength(10);
  expect(before.every((tool) => tool.kind === "read")).toBe(true);

  // 3. A scope the screen never showed is refused, and nothing is written. A
  // second client is needed: Supabase auto-approves a client the user already
  // consented to, so the same one would never render the form again.
  const forgedClientId = await registerClient(`${clientName} forged`);
  clientIds.push(forgedClientId);
  const forgedAuthorizationId = await beginAuthorization(forgedClientId, pkce().challenge);
  await page.goto(
    `${view.baseURL}/oauth/consent?authorization_id=${encodeURIComponent(forgedAuthorizationId)}`,
  );
  await expect(page).toHaveURL(/\/oauth\/consent\?authorization_id=/);

  // Add a field the screen never rendered, then submit the real form. This is
  // the forged POST the Server Action has to reject.
  await page.evaluate(() => {
    const form = document.querySelector("form");
    if (!form) throw new Error("the consent form is missing");
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = "scope";
    input.value = "admin:write";
    form.appendChild(input);
  });
  await page.getByRole("button", { name: "Accept" }).click();
  await page.waitForURL(/error=invalid_scope/);
  await expect(
    page.getByRole("alert").filter({ hasText: "permission that was not shown" }),
  ).toBeVisible();
  expect(await grantRow(view.existing.id, forgedClientId)).toBeNull();

  // 4. Disconnecting from Connections takes effect on the very next request:
  // the same access token discovers no module tool.
  await page.goto("/app/settings/connections");
  const connection = page.locator("li").filter({ hasText: clientName });
  await expect(connection).toBeVisible();
  await connection.getByRole("button", { name: "Disconnect" }).click();
  await expect
    .poll(async () => (await grantRow(view.existing.id, clientId))?.revokedAt ?? null, {
      timeout: 20_000,
    })
    .not.toBeNull();

  expect(await moduleTools(request, accessToken)).toEqual([]);
});
