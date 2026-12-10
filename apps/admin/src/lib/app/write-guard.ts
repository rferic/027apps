import { checkRateLimit } from "@027apps/core/api/rate-limit.js";
import { CATALOG_DEFAULTS } from "@027apps/core/settings/catalog.js";
import { getInfra } from "@/lib/api/door";
import { readMaintenanceMode } from "@/lib/maintenance";

/**
 * The write guard the API door applies to `/api/v1` writes, for the server
 * actions and route handlers of `/app` — and for the panel's Splitwise upload,
 * which is a route handler too (sprint 22 security audit, H4).
 *
 * A server action is a public POST endpoint and never reaches the door, so the
 * PWA kept writing while the instance was in maintenance and skipped the write
 * budget. This composes the same two primitives the door uses — the one
 * maintenance reader and the one fixed-window rate limiter over
 * `rate_limit_counters` — instead of reading the flag or counting requests on
 * its own.
 *
 * The budget is `rate_limit.write_per_min`, the instance setting that names the
 * write cost; the default catalog value applies when the row is missing. The
 * bucket is per user, so a stale tab cannot spend another member's budget.
 */

export type AppWriteBlock = "maintenance" | "rate_limited";

const WINDOW_SECONDS = 60;
const DEFAULT_WRITE_LIMIT = Number(CATALOG_DEFAULTS["rate_limit.write_per_min"]);

/** `rate_limit.write_per_min`, with the catalog default when the row is missing. */
export async function loadWritePerMinute(): Promise<number> {
  const { settingsDeps } = await getInfra();
  const { rows } = await settingsDeps.db.query(
    "select value from public.settings where key = $1",
    ["rate_limit.write_per_min"],
  );
  const value = Number(rows[0]?.value);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_WRITE_LIMIT;
}

/**
 * `null` when the write may proceed; otherwise why it is refused. Maintenance
 * wins over the budget, like the door: an instance under maintenance never
 * spends a member's writes. Callers surface the reason; the guard never writes.
 */
export async function appWriteBlock(userId: string): Promise<AppWriteBlock | null> {
  const { deps, settingsDeps } = await getInfra();
  if (await readMaintenanceMode(settingsDeps.db)) return "maintenance";

  const limit = await loadWritePerMinute();
  const result = await checkRateLimit(deps.rateLimitStorage, `app-write:${userId}`, {
    limit,
    windowSeconds: WINDOW_SECONDS,
  });
  return result.allowed ? null : "rate_limited";
}
