/**
 * Caller resolution: turns an HTTP request into a `Caller` (ADR 0004).
 *
 * `Authorization: Bearer <jwt>` → session caller after the JWT is verified with
 * `getUser(jwt)` and the profile role is read from `profiles`. No header →
 * anon caller (the door decides whether it is admitted). Invalid token → 401.
 *
 * An **OAuth client token** is not a session: it carries a `client_id` claim
 * because a client, not the browser, obtained it. That credential exists for
 * the MCP surface the user consented to (bounded by `oauth_grants`), so the
 * REST door refuses it with 403 `forbidden` instead of handing it the user's
 * full role. Sessions and API keys keep the whole `/api/v1` surface.
 *
 * The Supabase client and the profiles port are injected so the door can be
 * tested without the real database.
 */

import { decodeJwt } from 'jose';
import { DomainError } from '../errors';
import type { Caller } from '../api/types';

export interface SupabaseSessionClient {
  getUser(jwt: string): Promise<{
    data: { user: { id: string; email: string | null } | null };
    /** `status` is the auth service's HTTP status; absent on a network failure. */
    error: { message: string; status?: number } | null;
  }>;
}

export interface ProfilesPort {
  /** Reads the role for a user id; `null` if the profile does not exist. */
  getRole(userId: string): Promise<'super_admin' | 'admin' | 'user' | null>;
  /** True when the profile exists and is not deactivated. */
  isActive(userId: string): Promise<boolean>;
}

/** Resolves a machine token (service/delegated) live from the database. */
export interface ApiKeyTokenPort {
  resolve(token: string): Promise<{
    id: string;
    kind: 'service' | 'delegated';
    scopes: string[];
    roleCap: 'admin' | 'super_admin' | null;
    userId: string | null;
  } | null>;
}

export interface CallerResolverDeps {
  supabase: SupabaseSessionClient;
  profiles: ProfilesPort;
  apiKeys?: ApiKeyTokenPort;
}

export async function resolveCaller(req: Request, deps: CallerResolverDeps): Promise<Caller> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return { kind: 'anon' };
  }

  const token = authHeader.slice('Bearer '.length).trim();

  // Machine tokens: revocation and expiry are checked on every request, so a
  // revoked key stops working on the very next call (tokens spec §5/§6).
  if (token.startsWith('027_svc_') || token.startsWith('027_usr_')) {
    const key = await deps.apiKeys?.resolve(token);
    if (!key) throw new DomainError('unauthorized', 'Invalid, revoked or expired API key');
    if (key.kind === 'service') {
      if (!key.roleCap) throw new DomainError('unauthorized', 'Service key without a role cap');
      return { kind: 'service', keyId: key.id, scopes: key.scopes, roleCap: key.roleCap };
    }
    if (!key.userId) throw new DomainError('unauthorized', 'Delegated key without a user');
    const active = await deps.profiles.isActive(key.userId);
    if (!active) throw new DomainError('unauthorized', 'Profile missing or deactivated');
    // A delegated key is always a plain user: the owner's live role (and any
    // stored role_cap) is ignored, so it can never widen into administration.
    return {
      kind: 'delegated',
      keyId: key.id,
      scopes: key.scopes,
      roleCap: 'user',
      userId: key.userId,
    };
  }

  let session: Awaited<ReturnType<SupabaseSessionClient['getUser']>>;
  try {
    session = await deps.supabase.getUser(token);
  } catch {
    // The auth service did not answer: the token was never judged.
    throw new DomainError('internal', 'The auth service is unavailable');
  }
  const { data, error } = session;
  if (error || !data.user) {
    // Only "this token is not valid" is a 401. A blip of the auth service (5xx,
    // a rate limit, a timeout) is a 500, so the app retries instead of signing
    // the user out of a session that was never revoked.
    const status = error?.status;
    // The SDK decides the token when it answers without a status (a malformed
    // JWT, a missing session); a transport failure throws and is caught above.
    const invalid = status === undefined ? true : status < 500 && status !== 429;
    if (!invalid) throw new DomainError('internal', 'The auth service is unavailable');
    throw new DomainError('unauthorized', error?.message ?? 'Invalid session token');
  }

  // `getUser` proved this token; reading the claim it already verified is not a
  // second verifier. An OAuth client token is MCP-only: `/api/v1` would give it
  // the user's whole role, beyond the module scopes the consent screen showed.
  if (isOauthClientToken(token)) {
    throw new DomainError('forbidden');
  }

  const { id: userId } = data.user;
  const [role, active] = await Promise.all([
    deps.profiles.getRole(userId),
    deps.profiles.isActive(userId),
  ]);
  if (!role || !active) {
    throw new DomainError('unauthorized', 'Profile missing or deactivated');
  }

  return { kind: 'session', userId, role };
}

/**
 * Whether a verified Supabase JWT was issued to an OAuth client. Supabase adds
 * `client_id` only to a token a registered client obtained; a browser or mobile
 * session does not carry it. `decodeJwt` reads the payload without verifying:
 * `getUser` already verified the same bytes, and a token that cannot be decoded
 * is not one this path admits.
 */
function isOauthClientToken(token: string): boolean {
  try {
    const claims = decodeJwt(token);
    return typeof claims.client_id === 'string' && claims.client_id.length > 0;
  } catch {
    return false;
  }
}
