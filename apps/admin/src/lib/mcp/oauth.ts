import { createOauthTokenVerifier, type OauthTokenVerifier } from "@027apps/core/mcp/oauth.js";

/**
 * OAuth wiring for the MCP endpoint. The instance is a **Resource Server**:
 * Supabase Auth, the same service the panel already signs users in with, is the
 * **Authorization Server** (`/oauth/authorize`, `/oauth/token` with PKCE,
 * `/oauth/clients/register`). Nothing here issues a token or renders consent.
 *
 * The issuer is derived from `NEXT_PUBLIC_SUPABASE_URL` (`…/auth/v1`), which is
 * the issuer Supabase puts in every token it signs. Two optional overrides
 * exist for a project that needs them:
 *
 * - `MCP_OAUTH_ISSUER`: the issuer, when the auth server is not on the Supabase
 *   URL the app talks to (a custom domain, for example).
 * - `MCP_OAUTH_AUDIENCE`: the user audience; Supabase's default is `authenticated`.
 * - `MCP_OAUTH_JWT_SECRET`: the legacy HS256 signing secret. Omit it on a
 *   project with asymmetric signing keys: the JWKS path is the one that runs.
 * - `MCP_PUBLIC_URL`: the public base URL of the instance, when it is served
 *   behind a proxy whose origin is not the one the request reports.
 */

/** The authorization server's issuer, or `null` when the app has no Supabase URL. */
export function oauthIssuer(): string | null {
  const explicit = process.env.MCP_OAUTH_ISSUER?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!supabase) return null;
  return `${supabase.replace(/\/+$/, "")}/auth/v1`;
}

/** The user audience every Supabase token carries unless the project changed it. */
export function oauthAudience(): string {
  return process.env.MCP_OAUTH_AUDIENCE?.trim() || "authenticated";
}

/**
 * One verifier per process: the JWKS cache lives inside it, so creating a
 * verifier per request would refetch the key set on every call.
 */
let cached: { key: string; verifier: OauthTokenVerifier } | null = null;

/** The OAuth verifier for this deployment, or `undefined` when OAuth is not wired. */
export function oauthVerifier(): OauthTokenVerifier | undefined {
  const issuer = oauthIssuer();
  if (!issuer) return undefined;
  const audience = oauthAudience();
  const secret = process.env.MCP_OAUTH_JWT_SECRET?.trim() || undefined;
  const key = JSON.stringify({ issuer, audience, secret: secret ? "set" : null });
  if (cached?.key === key) return cached.verifier;
  cached = { key, verifier: createOauthTokenVerifier({ issuer, audience, ...(secret ? { secret } : {}) }) };
  return cached.verifier;
}

/** The public base URL of the instance, without a trailing slash. */
export function mcpPublicBase(req: Request): string {
  const configured = process.env.MCP_PUBLIC_URL?.trim();
  return (configured || new URL(req.url).origin).replace(/\/+$/, "");
}

/**
 * The RFC 9728 metadata URL of one MCP endpoint. The well-known suffix is
 * inserted between the host and the resource path, so `/mcp/notnow` is
 * described at `/.well-known/oauth-protected-resource/mcp/notnow`.
 *
 * `/mcp/admin` has none: instance administration stays service-key-only, so a
 * client asking for it is never sent to authorize.
 */
export function resourceMetadataUrl(req: Request, slug?: string): string | undefined {
  if (slug === "admin") return undefined;
  const path = slug === undefined ? "/mcp" : `/mcp/${slug}`;
  return `${mcpPublicBase(req)}/.well-known/oauth-protected-resource${path}`;
}
