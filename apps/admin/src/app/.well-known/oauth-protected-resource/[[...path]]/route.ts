import { OAUTH_SERVER_SCOPES, protectedResourceMetadata } from "@027apps/core/mcp/oauth.js";
import { mcpPublicBase, oauthIssuer } from "@/lib/mcp/oauth";
import { MCP_MODULES } from "@/lib/mcp/modules";

/**
 * RFC 9728 protected resource metadata: how an MCP client learns that this
 * instance's MCP endpoints are protected by Supabase Auth and which scopes it
 * may ask for.
 *
 * RFC 9728 describes **one** resource per document and forms the well-known URL
 * by inserting `/.well-known/oauth-protected-resource` between the host and the
 * resource path:
 *
 * - `/.well-known/oauth-protected-resource` → the platform endpoint, `/mcp`
 * - `/.well-known/oauth-protected-resource/mcp` → the same, addressed explicitly
 * - `/.well-known/oauth-protected-resource/mcp/<slug>` → one module endpoint
 *
 * Serving every form from one document builder keeps them from drifting, and
 * an unknown module slug answers 404 instead of inventing a resource.
 *
 * Scopes are the ones the **authorization server** accepts and this resource
 * uses: the OIDC sign-in scopes. A module scope such as `todo:read` is never
 * announced here, because Supabase Auth refuses it at `/oauth/authorize` with
 * `unsupported scope`. What the client may do over MCP is the instance's own
 * grant (`public.oauth_grants`), chosen on the consent screen.
 */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ path?: string[] }> },
): Promise<Response> {
  const { path = [] } = await ctx.params;

  const slug = resourceSlug(path);
  if (slug === null) {
    return Response.json({ error: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });
  }

  const issuer = oauthIssuer();
  if (!issuer) {
    // The instance has no authorization server configured: there is no OAuth
    // resource to describe, and a 404 is better than a document naming nothing.
    return Response.json({ error: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });
  }

  const base = mcpPublicBase(req);
  const resource = slug === undefined ? `${base}/mcp` : `${base}/mcp/${slug}`;
  const body = protectedResourceMetadata({
    resource,
    authorizationServer: issuer,
    scopes: OAUTH_SERVER_SCOPES,
  });

  return Response.json(body, {
    // Public metadata: no secret, safe to cache briefly, and the URL does not
    // change between requests of one deployment.
    headers: { "cache-control": "public, max-age=300" },
  });
}

/**
 * The module slug one metadata path names, `undefined` for the platform
 * endpoint, or `null` for a path this resource does not exist at.
 */
function resourceSlug(path: readonly string[]): string | undefined | null {
  if (path.length === 0) return undefined;
  if (path[0] !== "mcp") return null;
  if (path.length === 1) return undefined;
  if (path.length > 2) return null;
  const slug = path[1]!;
  // `/mcp/admin` is key-only (§10 of the API reference): advertising it as an
  // OAuth resource would tell a client to authorize for a plane OAuth never
  // reaches, so it answers 404 like any unknown resource.
  return MCP_MODULES.some((module) => module.slug === slug) ? slug : null;
}
