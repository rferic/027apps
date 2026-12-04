import { createHash } from "node:crypto";

/** The shape the caller resolver needs from a verified session. */
export type VerifiedUser = { id: string; email: string | null };

export type UserLookup = {
  data: { user: VerifiedUser | null };
  error: { message: string; status?: number } | null;
};

/**
 * A short-lived cache of verified tokens.
 *
 * The door verifies the bearer token against Supabase Auth on every request, so
 * a blip of that service used to reach the app as a rejected session. Asking once
 * per token per minute keeps the same guarantee (a revoked token stops working
 * within [ttlMs]) with a fraction of the calls.
 *
 * Only successful verifications are cached: an error must be answered as it came
 * (the resolver decides whether it is a rejected token or an unavailable
 * service). The key is the token's digest, never the token itself.
 */
export function createSessionCache(
  fetchUser: (jwt: string) => Promise<UserLookup>,
  options: { ttlMs?: number; max?: number; now?: () => number } = {},
): (jwt: string) => Promise<UserLookup> {
  const ttlMs = options.ttlMs ?? 30_000;
  const max = options.max ?? 500;
  const now = options.now ?? Date.now;
  const entries = new Map<string, { user: VerifiedUser; expiresAt: number }>();
  const key = (jwt: string) => createHash("sha256").update(jwt).digest("hex");

  return async function getUser(jwt: string): Promise<UserLookup> {
    const digest = key(jwt);
    const hit = entries.get(digest);
    if (hit && hit.expiresAt > now()) {
      return { data: { user: hit.user }, error: null };
    }
    if (hit) entries.delete(digest);

    const result = await fetchUser(jwt);
    if (!result.error && result.data.user) {
      entries.set(digest, { user: result.data.user, expiresAt: now() + ttlMs });
      if (entries.size > max) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
    }
    return result;
  };
}
