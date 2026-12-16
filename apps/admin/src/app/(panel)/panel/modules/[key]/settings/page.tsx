import { permanentRedirect } from "next/navigation";

/**
 * The module settings moved into the module workspace at `/panel/<key>/settings`.
 * This address stays as a permanent redirect for bookmarks and old links.
 */
export const instant = false;

export default async function LegacyModuleSettingsPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  permanentRedirect(`/panel/${encodeURIComponent(key)}/settings`);
}
