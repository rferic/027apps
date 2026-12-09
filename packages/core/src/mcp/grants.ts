import type { QueryClient } from "../api/rate-limit-storage";

/**
 * The instance's own OAuth grant (`public.oauth_grants`).
 *
 * Supabase Auth is the **authorization server**: it issues the token and proves
 * `sub` + `client_id`. It cannot carry module scopes (its `scope` claim is
 * restricted to the OIDC set), so the **grant** is the source of truth for what
 * an OAuth client may do over MCP. The gate reads it on every request; revoking
 * it removes module access immediately, without waiting for the JWT to expire.
 *
 * One row per `(user, client)`. Re-approval updates the scopes and clears
 * `revoked_at`; disconnection sets `revoked_at` and keeps the audit trail.
 */

export interface OauthGrant {
  clientId: string;
  scopes: string[];
  createdAt: string;
}

/** Scopes as stored: trimmed, non-empty strings, de-duplicated, order preserved. */
export function normalizeGrantScopes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const scopes: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const scope = entry.trim();
    if (!scope || seen.has(scope)) continue;
    seen.add(scope);
    scopes.push(scope);
  }
  return scopes;
}

/** The active module scopes this client holds for the user; `[]` when there is no grant. */
export async function oauthGrantScopes(
  db: QueryClient,
  userId: string,
  clientId: string,
): Promise<string[]> {
  const { rows } = await db.query(
    `select scopes
       from public.oauth_grants
      where user_id = $1 and client_id = $2 and revoked_at is null`,
    [userId, clientId],
  );
  return normalizeGrantScopes(rows[0]?.scopes);
}

/**
 * Creates or updates the grant a consent approval just produced, reactivating a
 * previously revoked row. `created_at` is kept: the screen shows since when the
 * client is connected, and a re-approval does not rewrite history.
 */
export async function saveOauthGrant(
  db: QueryClient,
  userId: string,
  clientId: string,
  scopes: readonly string[],
): Promise<void> {
  await db.query(
    `insert into public.oauth_grants (user_id, client_id, scopes)
     values ($1, $2, $3::jsonb)
     on conflict (user_id, client_id)
     do update set scopes = excluded.scopes, revoked_at = null`,
    [userId, clientId, JSON.stringify(normalizeGrantScopes(scopes))],
  );
}

/** Marks the grant revoked. Returns whether an active row was actually closed. */
export async function revokeOauthGrant(
  db: QueryClient,
  userId: string,
  clientId: string,
): Promise<boolean> {
  const { rows } = await db.query(
    `update public.oauth_grants
        set revoked_at = now()
      where user_id = $1 and client_id = $2 and revoked_at is null
      returning revoked_at`,
    [userId, clientId],
  );
  return rows.length > 0;
}

function createdAtOf(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return typeof value === "string" ? value : "";
}

/** The active grants of one user, newest first, for the Connections screen. */
export async function listOauthGrants(db: QueryClient, userId: string): Promise<OauthGrant[]> {
  const { rows } = await db.query(
    `select client_id, scopes, created_at
       from public.oauth_grants
      where user_id = $1 and revoked_at is null
      order by created_at desc`,
    [userId],
  );
  return rows.map((row) => ({
    clientId: String(row.client_id ?? ""),
    scopes: normalizeGrantScopes(row.scopes),
    createdAt: createdAtOf(row.created_at),
  }));
}
