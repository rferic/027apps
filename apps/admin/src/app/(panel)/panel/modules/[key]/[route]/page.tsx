import { permanentRedirect } from "next/navigation";

/**
 * The module pages moved to `/panel/<key>/<route>` (D27). The built-in
 * settings page lives at `/panel/<key>/settings`, so `settings` and every
 * other old shape redirect there permanently.
 */
export const instant = false;

export default async function LegacyModulePage({
  params,
}: {
  params: Promise<{ key: string; route: string }>;
}) {
  const { key, route } = await params;
  const moduleKey = encodeURIComponent(key);
  if (route === "settings") permanentRedirect(`/panel/${moduleKey}/settings`);
  permanentRedirect(`/panel/${moduleKey}/${encodeURIComponent(route)}`);
}
