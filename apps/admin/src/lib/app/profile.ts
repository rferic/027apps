import { getInfra } from "@/lib/api/door";

/**
 * The profile's IANA timezone, used to present instants in the user's own
 * clock. The stored value is validated at the formatting edge with
 * `resolveTimeZone`; missing profiles keep the app's historical fallback.
 */
export async function loadProfileTimezone(userId: string): Promise<string> {
  const { settingsDeps } = await getInfra();
  const { rows } = await settingsDeps.db.query(
    "select timezone from public.profiles where id = $1",
    [userId],
  );
  const timezone = rows[0]?.timezone;
  return typeof timezone === "string" && timezone.length > 0 ? timezone : "Europe/Madrid";
}
