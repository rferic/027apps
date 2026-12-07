import { checkRateLimit } from "@027apps/core/api/rate-limit.js";
import type { RateLimitStorage } from "@027apps/core/api/rate-limit-storage.js";
import type { LiveScreen } from "@/lib/app/live-channel";

/**
 * Caps for the live channel (sprint 22 security audit, H3).
 *
 * Each open screen holds a 2 GB function for up to 290 s and polls a marker
 * every 4 s, so an unbounded number of tabs is what the audit measured. The
 * project's existing fixed-window counter over `rate_limit_counters` is the
 * shared store: no new table, and the API door already funds it.
 *
 * The window is 300 s, a little longer than one stream lifetime. That makes
 * each window a proxy for "connections alive now": a reconnecting tab spends
 * another attempt, so the per-identity cap leaves room for one reconnect.
 *
 * Per identity, 3: the PWA is a single window on iOS; 3 leaves margin for a
 * tablet with tabs and never reaches the cost the audit warns about. Per pair
 * `(screen, id)`, 30: a family instance shares a group with a few people, and
 * 30 streams is already 7.5 marker reads per second for the same row. A client
 * over the cap keeps the focus revalidation, so losing the channel degrades to
 * what the app did before task 14.
 */
export const LIVE_MAX_PER_IDENTITY = 3;
export const LIVE_MAX_PER_PAIR = 30;
/** Coarse per-IP cap in the proxy, before the route starts a function. */
export const LIVE_MAX_PER_IP = 30;
export const LIVE_LIMIT_WINDOW_SECONDS = 300;

export interface LiveLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/** One channel per visible screen; a person mostly needs one. */
export function checkLiveIdentity(
  storage: RateLimitStorage,
  userId: string,
): Promise<LiveLimitResult> {
  return checkRateLimit(storage, `live:user:${userId}`, {
    limit: LIVE_MAX_PER_IDENTITY,
    windowSeconds: LIVE_LIMIT_WINDOW_SECONDS,
  });
}

/** Many people watching the same group still poll the same row: cap the pair. */
export function checkLivePair(
  storage: RateLimitStorage,
  screen: LiveScreen,
  id: string,
): Promise<LiveLimitResult> {
  return checkRateLimit(storage, `live:pair:${screen}:${id}`, {
    limit: LIVE_MAX_PER_PAIR,
    windowSeconds: LIVE_LIMIT_WINDOW_SECONDS,
  });
}

/** The proxy's early shed: an unauthenticated source cannot open many streams. */
export function checkLiveIp(
  storage: RateLimitStorage,
  ip: string,
): Promise<LiveLimitResult> {
  return checkRateLimit(storage, `live:ip:${ip}`, {
    limit: LIVE_MAX_PER_IP,
    windowSeconds: LIVE_LIMIT_WINDOW_SECONDS,
  });
}
