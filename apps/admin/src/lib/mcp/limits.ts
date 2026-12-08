import { CATALOG_DEFAULTS } from "@027apps/core/settings/catalog.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";

/**
 * `rate_limit.api_key_per_min`: the instance setting that names what one API key
 * may spend per minute. MCP reads it on every request, so an owner who raises the
 * budget in the panel changes the agent's budget too — never a constant compiled
 * into the server. The catalog default applies while the row is missing, the same
 * fallback `/app` writes use for `rate_limit.write_per_min`.
 */
export async function loadApiKeyPerMinute(db: QueryClient): Promise<number> {
  const { rows } = await db.query("select value from public.settings where key = $1", [
    "rate_limit.api_key_per_min",
  ]);
  const value = Number(rows[0]?.value);
  return Number.isFinite(value) && value > 0
    ? value
    : Number(CATALOG_DEFAULTS["rate_limit.api_key_per_min"]);
}
