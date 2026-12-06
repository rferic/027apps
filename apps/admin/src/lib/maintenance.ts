import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";

/** The one setting that gates writes instance-wide (catalog `instance.maintenance_mode`). */
export const MAINTENANCE_MODE_KEY = "instance.maintenance_mode";

/**
 * Reads the flag through an injected client. The API door passes a service-role
 * client (it runs before auth on public routers); the panel passes the settings
 * client. One SQL, one place.
 */
export async function readMaintenanceMode(db: QueryClient): Promise<boolean> {
  const { rows } = await db.query(
    "select value from public.settings where key = $1",
    [MAINTENANCE_MODE_KEY],
  );
  return rows[0]?.value === true;
}
