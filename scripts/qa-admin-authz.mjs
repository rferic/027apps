#!/usr/bin/env node
/**
 * Authorization matrix for the Administration surface, against a real local instance.
 *
 * The unit matrix (`packages/core/src/auth/guard.matrix.test.ts`) proves the
 * contract and the role map agree. This one proves the wire: three real
 * sessions (`user`, `admin`, `super_admin`) call every administration endpoint
 * and the observed status code is compared with a written expectation.
 *
 * Expectations, derived from the policy and not from the implementation:
 *   - `user`        -> 403 on every administration operation.
 *   - `admin`       -> 403 only where a `super_admin` scope is required.
 *   - `super_admin` -> never 403, except `maintenance:run` (service-only).
 *
 * Requests go through the public HTTP API with a session token, exactly like a
 * client that skipped the app's UI. Writes are sent with an empty body: the
 * door authorizes before it parses, so `403` vs `400` separates authorization
 * from validation and no write happens. Destructive or externally-dependent
 * operations are `skipped` for `admin` and `super_admin`; for `user` they still
 * run, because the guard answers before the handler.
 *
 * Usage (panel on :3000, Supabase local up):
 *   node scripts/qa-admin-authz.mjs
 *
 * Writes `docs/qa/sprint-21-authz-matrix.md` and exits non-zero on any mismatch.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const BASE = process.env.QA_BASE ?? "http://localhost:3000/api/v1";
const QA_PASSWORD = "qa-authz-pass-2026";
const USERS = {
  user: "qa-authz-user@test.local",
  admin: "qa-authz-admin@test.local",
  super_admin: "qa-authz-super@test.local",
};
const ROLES = ["user", "admin", "super_admin"];

if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+/.test(BASE)) {
  console.error(`Refusing to run against ${BASE}: this matrix is local-only.`);
  process.exit(2);
}

const env = Object.fromEntries(
  readFileSync(path.join(ROOT, "apps/admin/.env.local"), "utf8")
    .split("\n")
    .map((line) => /^([A-Z0-9_]+)=(.*)$/.exec(line.trim()))
    .filter(Boolean)
    .map((match) => [match[1], match[2].replace(/^"|"$/g, "")]),
);
const SUPABASE = env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY;
const SERVICE_HEADERS = { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, "content-type": "application/json" };

const randomPassword = () => `${Math.random().toString(36).slice(2)}-${Date.now()}`;
const emptyUuid = () => "00000000-0000-4000-8000-000000000000";

async function bodyOf(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

async function ensureUsers() {
  const listed = await bodyOf(await fetch(`${SUPABASE}/auth/v1/admin/users?per_page=200`, { headers: SERVICE_HEADERS }));
  const byEmail = new Map((listed.users ?? []).map((user) => [user.email, user]));
  for (const [role, email] of Object.entries(USERS)) {
    let user = byEmail.get(email);
    if (!user) {
      user = await bodyOf(
        await fetch(`${SUPABASE}/auth/v1/admin/users`, {
          method: "POST",
          headers: SERVICE_HEADERS,
          body: JSON.stringify({ email, password: QA_PASSWORD, email_confirm: true }),
        }),
      );
      if (!user.id) throw new Error(`could not create ${email}: ${JSON.stringify(user)}`);
    }
    await fetch(`${SUPABASE}/auth/v1/admin/users/${user.id}`, {
      method: "PUT",
      headers: SERVICE_HEADERS,
      body: JSON.stringify({ password: QA_PASSWORD, email_confirm: true }),
    });
    await fetch(`${SUPABASE}/rest/v1/profiles?id=eq.${user.id}`, {
      method: "PATCH",
      headers: { ...SERVICE_HEADERS, prefer: "return=minimal" },
      body: JSON.stringify({ role }),
    });
    byEmail.set(email, user);
  }
  return byEmail;
}

async function signIn(email) {
  const res = await fetch(`${SUPABASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "content-type": "application/json" },
    body: JSON.stringify({ email, password: QA_PASSWORD }),
  });
  const body = await bodyOf(res);
  if (!body.access_token) throw new Error(`sign-in failed for ${email}: ${JSON.stringify(body)}`);
  return body.access_token;
}

/** One retry with a fresh session: a dev-server restart can answer 401 once. */
async function callAs(role, method, route, payload) {
  let status = await api(tokens[role], method, route, payload);
  if (status === 401) {
    tokens[role] = await signIn(USERS[role]);
    status = await api(tokens[role], method, route, payload);
  }
  return status;
}

async function api(token, method, route, payload) {
  const res = await fetch(`${BASE}${route}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(payload === undefined ? {} : { "content-type": "application/json" }) },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  return res.status;
}

async function apiJson(token, method, route, payload) {
  const res = await fetch(`${BASE}${route}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(payload === undefined ? {} : { "content-type": "application/json" }) },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  return { status: res.status, body: await bodyOf(res) };
}

function loadOperations() {
  const doc = JSON.parse(readFileSync(path.join(ROOT, "docs/api/openapi.json"), "utf8"));
  const blocks = ["users", "invitations", "invitation-requests", "user-categories", "settings", "settings-categories", "backups", "maintenance", "currencies"];
  const userFacing = new Set(["GET /modules", "GET /modules/{key}", "GET /modules/{key}/jobs", "GET /modules/{key}/icon", "GET /currencies"]);
  const operations = [];
  for (const [route, methods] of Object.entries(doc.paths)) {
    for (const [method, op] of Object.entries(methods)) {
      const upper = method.toUpperCase();
      const security = op.security ?? [];
      const allowsSession = security.some((scheme) => "sessionAuth" in scheme);
      const adminResource = route.startsWith("/modules") || blocks.some((prefix) => route === `/${prefix}` || route.startsWith(`/${prefix}/`));
      if (security.length === 0 || !allowsSession || !adminResource) continue;
      if (userFacing.has(`${upper} ${route}`)) continue;
      operations.push({ method: upper, route, scopes: op["x-027-scopes"] ?? [] });
    }
  }
  return operations.sort((a, b) => `${a.route} ${a.method}`.localeCompare(`${b.route} ${b.method}`));
}

/** A throwaway person; never signs in, never touches production. */
async function createTargetUser() {
  const email = `qa-matrix-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.test`;
  const created = await bodyOf(
    await fetch(`${SUPABASE}/auth/v1/admin/users`, {
      method: "POST",
      headers: SERVICE_HEADERS,
      body: JSON.stringify({ email, password: randomPassword(), email_confirm: true }),
    }),
  );
  if (!created.id) throw new Error(`could not create target user: ${JSON.stringify(created)}`);
  // Users created through the admin API skip the sign-up trigger, so the
  // profile row has to exist or every `/users/{id}` call answers 404.
  await fetch(`${SUPABASE}/rest/v1/profiles`, {
    method: "POST",
    headers: { ...SERVICE_HEADERS, prefer: "return=minimal" },
    body: JSON.stringify({ id: created.id, role: "user", display_name: "QA Matrix Target" }),
  });
  return created.id;
}

async function makeInvitation(superToken) {
  const created = await apiJson(superToken, "POST", "/invitations", {
    email: `qa-matrix-invite-${Date.now()}@example.test`,
    name: "QA Matrix",
    role: "user",
    delivery: "email",
  });
  return created.body.id ?? created.body.invitation?.id;
}

async function makeCategory(superToken) {
  const created = await apiJson(superToken, "POST", "/user-categories", { name: `QA Matrix ${Date.now()}` });
  return created.body.id ?? created.body.category?.id;
}

async function makeKey(superToken) {
  const created = await apiJson(superToken, "POST", "/api-keys", {
    kind: "delegated",
    name: `QA Matrix ${Date.now()}`,
    scopes: ["currencies:read"],
  });
  return created.body.id ?? created.body.key?.id;
}

const operations = loadOperations();
const users = await ensureUsers();
const tokens = {};
for (const role of ROLES) tokens[role] = await signIn(USERS[role]);

const me = await apiJson(tokens.super_admin, "GET", "/me");
if (me.body.user?.role !== "super_admin") throw new Error(`token check failed: /me returned ${JSON.stringify(me.body)}`);
const userMe = await apiJson(tokens.user, "GET", "/me");
if (userMe.body.user?.role !== "user") throw new Error(`user token check failed: /me returned ${JSON.stringify(userMe.body)}`);

// Discover real resource names from the running instance.
const settings = await apiJson(tokens.super_admin, "GET", "/settings");
const settingsList = settings.body.settings ?? [];
// `security.jwt_expiry` is read-only (409 before the role check); the writable
// super_admin rule is the CORS allowlist.
const securitySetting =
  settingsList.find((entry) => entry.key === "security.cors_allowlist") ??
  settingsList.find((entry) => entry.key.startsWith("security."));
const changeableSetting = settingsList.find((entry) => !entry.isSecret && entry.category !== "security");
const settingPath = securitySetting
  ? `/settings/${securitySetting.category}/${securitySetting.key.slice(securitySetting.category.length + 1)}`
  : changeableSetting
    ? `/settings/${changeableSetting.category}/${changeableSetting.key.slice(changeableSetting.category.length + 1)}`
    : "";
const jobs = await apiJson(tokens.super_admin, "GET", "/modules/todo/jobs");
const jobName = jobs.body.jobs?.[0]?.name ?? "hourly";

function substitute(route, ids) {
  if (route.startsWith("/users")) return route.replaceAll("{id}", ids.targetUser).replaceAll("{userId}", ids.targetUser);
  if (route.startsWith("/user-categories/{id}/members")) {
    return route.replace("{id}", ids.category).replace("{userId}", ids.targetUser);
  }
  if (route.startsWith("/user-categories/{id}/modules")) {
    return route.replace("{id}", ids.category).replace("{key}", "todo");
  }
  if (route.startsWith("/user-categories")) return route.replaceAll("{id}", ids.category);
  if (route.startsWith("/invitations")) return route.replaceAll("{id}", ids.invitation);
  if (route.startsWith("/invitation-requests")) return route.replaceAll("{id}", emptyUuid());
  if (route.startsWith("/api-keys")) return route.replaceAll("{id}", ids.apiKey);
  if (route.startsWith("/backups/{id}")) return route.replace("{id}", emptyUuid());
  if (route.startsWith("/settings/{category}/{key}")) return settingPath || route.replace("{category}", "instance").replace("{key}", "name");
  if (route.startsWith("/settings")) return route;
  if (route.startsWith("/modules/{key}")) return route.replaceAll("{key}", "todo").replaceAll("{job}", jobName);
  if (route.startsWith("/modules")) return route;
  if (route.startsWith("/currencies")) return route.replace("{code}", "EUR");
  return route;
}

function bodyFor(method, route) {
  if (method === "GET" || method === "HEAD") return undefined;
  if (route === "/settings/{category}/{key}") return { value: securitySetting?.value ?? changeableSetting?.value ?? "QA Matrix" };
  // `PATCH /users/{id}` is authentication-only at the door and authorizes in
  // the service (self-service profile edits), so it needs a body that passes
  // validation for the `403` to be the answer and not a `400`.
  if (route === "/users/{id}" && method === "PATCH") return { display_name: "QA Matrix" };
  // Every other write gets an empty body: the door authorizes before it parses,
  // so `403` vs `400` separates authorization from validation and nothing is
  // written for the roles that are allowed through.
  return {};
}

const SKIP = new Set([
  "POST /backups/run",
  "POST /backups/drill",
  "POST /backups/verify",
  "POST /backups/restore",
  "POST /modules/{key}/install",
  "POST /modules/{key}/uninstall",
  "POST /modules/{key}/upgrade",
  "POST /modules/{key}/jobs/{job}/run",
  "DELETE /users/{id}/purge",
]);
const ROLE_GATED = new Set(["GET /maintenance/status"]);
const ADMIN_SCOPES = new Set([
  "users:read",
  "users:write",
  "roles:assign",
  "user_categories:read",
  "user_categories:write",
  "modules:read",
  "modules:manage",
  "modules:grant",
  "invitations:read",
  "invitations:write",
  "settings:read",
  "settings:write",
  "currencies:read",
  "currencies:write",
]);

function expectations(operation, context) {
  const superOnly = operation.scopes.some((scope) => !ADMIN_SCOPES.has(scope) && scope !== "maintenance:run");
  const maintenance = operation.scopes.includes("maintenance:run");
  const roleGated = ROLE_GATED.has(`${operation.method} ${operation.route}`);
  // `security.*` settings are super_admin by business rule, not by scope.
  const securitySetting = context.security && operation.route === "/settings/{category}/{key}";
  return {
    user: 403,
    admin: superOnly || roleGated || securitySetting ? 403 : "≠403",
    super_admin: maintenance ? 403 : "≠403",
  };
}

const rows = [];
let failures = 0;
const notes = [];

/** Removes the throwaway fixtures a run created. Never touches seeded data. */
async function cleanup() {
  for (const role of ROLES) {
    const fixtureIds = createdFixtures[role];
    if (!fixtureIds) continue;
    await api(tokens.super_admin, "DELETE", `/users/${fixtureIds.targetUser}`).catch(() => undefined);
    await api(tokens.super_admin, "DELETE", `/users/${fixtureIds.targetUser}/purge`).catch(() => undefined);
    await api(tokens.super_admin, "DELETE", `/invitations/${fixtureIds.invitation}`).catch(() => undefined);
    await api(tokens.super_admin, "DELETE", `/user-categories/${fixtureIds.category}`).catch(() => undefined);
    await api(tokens.super_admin, "DELETE", `/api-keys/${fixtureIds.apiKey}`).catch(() => undefined);
  }
}

async function businessChecks() {
  const results = [];
  const push = (name, expected, observed, ok) => results.push({ name, expected, observed, ok });

  // A service key is a super_admin act, whatever the scope says.
  for (const role of ROLES) {
    const res = await apiJson(tokens[role], "POST", "/api-keys", {
      kind: "service",
      name: `QA matrix service ${Date.now()}`,
      scopes: ["currencies:read"],
    });
    push(
      `POST /api-keys (kind=service) as ${role}`,
      role === "super_admin" ? "2xx" : 403,
      res.status,
      role === "super_admin" ? res.status < 300 : res.status === 403,
    );
    const id = res.body.id ?? res.body.key?.id;
    if (role === "super_admin" && res.status < 300 && id) {
      await api(tokens.super_admin, "DELETE", `/api-keys/${id}`);
    }
  }

  // The super_admin cannot demote itself through the users endpoint.
  const selfRole = await apiJson(tokens.super_admin, "PATCH", `/users/${me.body.user.id}`, { role: "user" });
  push("PATCH /users/{self} role=user", "4xx", selfRole.status, selfRole.status >= 400 && selfRole.status < 500);
  const after = await apiJson(tokens.super_admin, "GET", "/me");
  push("own role unchanged after the attempt", "super_admin", after.body.user?.role, after.body.user?.role === "super_admin");

  return results;
}

const business = await businessChecks();
for (const entry of business) if (!entry.ok) failures += 1;

// One set of fixtures per role: a DELETE in the super_admin pass must not
// change what the user or admin pass observes.
const createdFixtures = {};
const fixtures = {};
for (const role of ROLES) {
  fixtures[role] = {
    targetUser: await createTargetUser(),
    category: (await makeCategory(tokens.super_admin)) ?? emptyUuid(),
    invitation: (await makeInvitation(tokens.super_admin)) ?? emptyUuid(),
    apiKey: (await makeKey(tokens.super_admin)) ?? emptyUuid(),
  };
  createdFixtures[role] = fixtures[role];
}

for (const operation of operations) {
  const label = `${operation.method} ${operation.route}`;
  const expected = expectations(operation, { security: Boolean(securitySetting) });
  const row = { label, scopes: operation.scopes.join(","), expected, observed: {} };
  for (const role of ROLES) {
    if (role !== "user" && SKIP.has(label)) {
      row.observed[role] = "skipped";
      continue;
    }
    const ids = fixtures[role];
    const route = substitute(operation.route, ids);
    const status = await callAs(role, operation.method, route, bodyFor(operation.method, operation.route));
    row.observed[role] = status;
    const want = expected[role];
    const ok = want === 403 ? status === 403 : status !== 403 && status !== 401;
    if (!ok) {
      failures += 1;
      notes.push(`${label} as ${role}: expected ${want}, got ${status}`);
    }
  }
  rows.push(row);
}

await cleanup();

const lines = [
  "# Matriz de autorización — Administración (sprint 21)",
  "",
  "Generado por `scripts/qa-admin-authz.mjs` contra la instancia local (`http://localhost:3000/api/v1`,",
  "Supabase local). Tres sesiones reales, peticiones HTTP directas sin pasar por la UI.",
  "",
  "Crea en la base **local** tres cuentas `qa-authz-*@test.local` con contraseña conocida y",
  "fixtures desechables (persona, invitación, categoría y clave). No toca staging ni producción;",
  "el script se niega a correr contra cualquier host que no sea `localhost`/`127.0.0.1`.",
  "",
  `Operaciones recorridas: **${operations.length}**. Desajustes: **${failures}**.`,
  "",
  "| Operación | Scopes | user | admin | super_admin |",
  "|---|---|---|---|---|",
  ...rows.map((row) => `| \`${row.label}\` | ${row.scopes || "—"} | ${row.observed.user} | ${row.observed.admin ?? "—"} | ${row.observed.super_admin ?? "—"} |`),
  "",
  "Expectativa: `user` → 403 en todas; `admin` → 403 solo donde se exige un scope de `super_admin`",
  "(desactivar y purgar personas, `maintenance:run`, la sección `security` de ajustes, claves de",
  "servicio) ; `super_admin` → nunca 403 salvo `maintenance:run`, que es de clave de servicio.",
  "",
  "Cómo leer los códigos: un `400` en `admin` o `super_admin` significa **autorizado con cuerpo",
  "inválido** — las escrituras se envían con cuerpo vacío a propósito, porque la puerta autoriza",
  "antes de validar, y así se prueba el permiso sin crear nada. `skipped` son operaciones",
  "destructivas o que dependen de restic/R2: solo se ejecutan con `user`, donde el guard contesta",
  "antes del handler. Los `404` usan un recurso que no existe a propósito.",
  "",
  "## Reglas de negocio (además del scope)",
  "",
  "| Caso | Esperado | Observado | Veredicto |",
  "|---|---|---|---|",
  ...business.map((entry) => `| ${entry.name} | ${entry.expected} | ${entry.observed} | ${entry.ok ? "OK" : "FALLA"} |`),
  "",
  ...(notes.length ? ["## Desajustes", "", ...notes.map((note) => `- ${note}`), ""] : []),
];

mkdirSync(path.join(ROOT, "docs/qa"), { recursive: true });
writeFileSync(path.join(ROOT, "docs/qa/sprint-21-authz-matrix.md"), lines.join("\n"));
console.log(`operations=${operations.length} failures=${failures}`);
for (const note of notes) console.log(`MISMATCH ${note}`);
console.log(`table: docs/qa/sprint-21-authz-matrix.md`);
process.exit(failures === 0 ? 0 : 1);
