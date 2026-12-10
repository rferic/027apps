/**
 * Routes that must render without Supabase or a session.
 *
 * Help is an explicit allowlist so adding a page under `/help/` never
 * publishes it by accident. Invitations need a pattern instead: the token is
 * dynamic, but only one segment is ever a page (`/invite/<token>`).
 */
const PUBLIC_HELP_PATHS = new Set(["/help", "/help/firebase"]);

/** Product pages: public and Supabase-free. */
const PUBLIC_PAGES = new Set([
  "/",
  "/self-host",
  "/cookies",
  "/integrations/ai",
  "/robots.txt",
  "/sitemap.xml",
  "/welcome",
  "/forgot-password",
  "/auth/confirm",
  // The PWA shell's static entry points: the browser fetches them without a
  // session, and an install must not fail because Supabase is unreachable.
  "/app/manifest.webmanifest",
  "/app/sw.js",
  "/app/offline",
]);

const INVITE_PATH = /^\/invite\/([^/]+)$/;

/** The migration landing page is public too: it only explains and links. */
const MIGRATE_PATH = /^\/migrate\/([^/]+)$/;

/** The rotating QR landing page: public and session-free, like `/invite`. */
const JOIN_PATH = /^\/join\/([^/]+)$/;

/**
 * RFC 9728 protected resource metadata. An MCP client fetches it *before* it
 * has any credential — that is where it learns how to authorize — so it must
 * answer without a session and without reaching Supabase.
 */
const OAUTH_RESOURCE_METADATA = /^\/\.well-known\/oauth-protected-resource(\/|$)/;

export function isPublicPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (PUBLIC_PAGES.has(normalized)) return true;
  if (PUBLIC_HELP_PATHS.has(normalized)) return true;
  if (OAUTH_RESOURCE_METADATA.test(normalized)) return true;

  for (const pattern of [INVITE_PATH, MIGRATE_PATH, JOIN_PATH]) {
    const match = pattern.exec(normalized);
    if (!match) continue;
    const segment = match[1];
    return segment !== "." && segment !== "..";
  }
  return false;
}
