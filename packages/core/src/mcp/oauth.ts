/**
 * MCP as an OAuth 2.1 **Resource Server**: token verification and the protected
 * resource metadata (RFC 9728).
 *
 * The instance's authorization server is **Supabase Auth** (`/oauth/authorize`,
 * `/oauth/token` with PKCE, `/oauth/clients/register`); this server never issues
 * a token, it only proves one and accepts it. That keeps one authorization
 * server, one consent screen and one revocation path for the whole product.
 *
 * A token is accepted as an MCP session only when it proves all of this:
 *
 * 1. the signature checks out (the project's JWKS, or its legacy HS256 secret);
 * 2. `iss` is the project's auth issuer and `aud` is the project's user audience;
 * 3. it is not expired (`exp` is required, and `nbf`/`iat` are honoured);
 * 4. `sub` names a user;
 * 5. it carries **`client_id`**, the claim Supabase adds only to a session an
 *    OAuth client was granted. A regular web session JWT is a valid Supabase
 *    token but has no `client_id`, so it never opens MCP.
 *
 * The token's **`scope` claim is not authority**. The hosted authorization
 * server only issues the OIDC scopes, and a token is just a proof of identity
 * and client: what that client may do over MCP is the instance's own grant
 * (`public.oauth_grants`, see `./grants.ts`). The verifier therefore leaves
 * `scopes` empty and the handler fills them from the active grant on every
 * request, so revoking a connection takes effect without waiting for `exp`.
 */

import { createRemoteJWKSet, customFetch, decodeProtectedHeader, jwtVerify, type JWTPayload } from "jose";
import type { McpOauthCaller } from "./types";

/** The algorithms Supabase can sign with: RS256 by default, ECC/Ed25519 optional. */
const ASYMMETRIC_ALGORITHMS = ["RS256", "ES256", "EdDSA"] as const;

export interface OauthVerifierConfig {
  /** The authorization server's issuer, e.g. `https://<ref>.supabase.co/auth/v1`. */
  issuer: string;
  /** The project's user audience; Supabase's default is `authenticated`. */
  audience: string | readonly string[];
  /**
   * The project's legacy HS256 signing secret, when it still signs with one.
   * Omit it on a project whose signing keys are asymmetric: the JWKS path is
   * the one that runs, and an HS256 token is refused.
   */
  secret?: string;
  /** Overrides the JWKS location; default `${issuer}/.well-known/jwks.json`. */
  jwksUrl?: string;
  /** Injected in tests; defaults to the platform `fetch`. */
  fetch?: typeof fetch;
  /** Clock skew tolerated on `exp`/`nbf`, in seconds. Defaults to 30. */
  clockToleranceSeconds?: number;
  /** How long a fetched JWKS is trusted, in milliseconds. Defaults to 10 minutes. */
  jwksCacheMaxAgeMs?: number;
}

/** What a successful verification proves. */
export type OauthTokenResult =
  | { ok: true; caller: McpOauthCaller }
  /**
   * `invalid` is a client error (401): the token is not one this resource
   * accepts. `unavailable` is ours (500): the JWKS could not be read, so the
   * token was never judged.
   */
  | { ok: false; reason: "invalid" | "unavailable" };

export interface OauthTokenVerifier {
  verify(token: string): Promise<OauthTokenResult>;
}

/**
 * Builds a verifier with a cached JWKS. Create **one per process** (the admin
 * wires a memoized instance): the key set caches its fetch, and rebuilding it
 * per request would refetch the JWKS on every call.
 */
export function createOauthTokenVerifier(config: OauthVerifierConfig): OauthTokenVerifier {
  const audience = [...(Array.isArray(config.audience) ? config.audience : [config.audience])];
  const clockTolerance = config.clockToleranceSeconds ?? 30;
  const jwksUrl = config.jwksUrl ?? `${config.issuer.replace(/\/+$/, "")}/.well-known/jwks.json`;
  const jwks = createRemoteJWKSet(new URL(jwksUrl), {
    ...(config.fetch ? { [customFetch]: config.fetch } : {}),
    cacheMaxAge: config.jwksCacheMaxAgeMs ?? 10 * 60 * 1000,
    cooldownDuration: 30 * 1000,
  });

  return {
    async verify(token: string): Promise<OauthTokenResult> {
      let payload: JWTPayload;
      try {
        payload = await verifySignature(token);
      } catch (error) {
        return { ok: false, reason: signatureUnavailable(error) ? "unavailable" : "invalid" };
      }
      const caller = oauthCallerFromClaims(payload);
      return caller ? { ok: true, caller } : { ok: false, reason: "invalid" };
    },
  };

  async function verifySignature(token: string): Promise<JWTPayload> {
    let header: ReturnType<typeof decodeProtectedHeader>;
    try {
      header = decodeProtectedHeader(token);
    } catch {
      // Not a JWT at all: the client's problem, never ours.
      throw new InvalidToken("malformed JWT");
    }
    if (header.alg === "HS256") {
      // The shared secret only ever verifies HS256. Never fall back to the
      // JWKS here: a token that claims an algorithm the key cannot speak is bad.
      if (!config.secret) throw new InvalidToken("HS256 token without a configured secret");
      const { payload } = await jwtVerify(token, new TextEncoder().encode(config.secret), {
        issuer: config.issuer,
        audience,
        algorithms: ["HS256"],
        clockTolerance,
        requiredClaims: ["sub", "exp"],
      });
      return payload;
    }
    if (!(ASYMMETRIC_ALGORITHMS as readonly string[]).includes(header.alg ?? "")) {
      throw new InvalidToken(`unsupported algorithm ${header.alg ?? "none"}`);
    }
    const { payload } = await jwtVerify(token, jwks, {
      issuer: config.issuer,
      audience,
      algorithms: [...ASYMMETRIC_ALGORITHMS],
      clockTolerance,
      requiredClaims: ["sub", "exp"],
    });
    return payload;
  }
}

/** A token this resource refuses; anything else is an infrastructure failure. */
class InvalidToken extends Error {}

/**
 * jose reports a refusal with a `ERR_JWT_*`/`ERR_JWS_*` code; a key set that
 * could not be read is a timeout, a non-200, unparseable JSON or a transport
 * failure. Only a refusal is the client's problem.
 */
function signatureUnavailable(error: unknown): boolean {
  if (error instanceof InvalidToken) return false;
  const code = (error as { code?: unknown }).code;
  if (typeof code !== "string") return true;
  if (code.startsWith("ERR_JWT_") || code.startsWith("ERR_JWS_")) return false;
  if (code === "ERR_JWKS_NO_MATCHING_KEY" || code === "ERR_JOSE_ALG_NOT_ALLOWED") return false;
  return true;
}

/**
 * The claims that make a token an MCP session, or `null`. `jwtVerify` already
 * checked `iss`, `aud`, `exp` and `sub`; this reads what no library can decide:
 * whether the token belongs to an OAuth client and who the user is.
 *
 * `scopes` starts empty on purpose: the token's `scope` claim is not the
 * grant. The handler replaces it with the active `oauth_grants` row.
 */
export function oauthCallerFromClaims(payload: JWTPayload): McpOauthCaller | null {
  const userId = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const clientId = typeof payload.client_id === "string" ? payload.client_id.trim() : "";
  // No `client_id` means a regular session token, which never opens MCP.
  if (!userId || !clientId) return null;
  return { kind: "oauth", userId, clientId, scopes: [] };
}

/**
 * The scopes this instance's authorization server (Supabase Auth) accepts at
 * `/oauth/authorize`. It only issues OIDC: a module scope such as `todo:read` is
 * refused there with `unsupported scope`, so it must never be advertised as
 * requestable from the resource metadata.
 *
 * Module permissions are the instance's own grant (`public.oauth_grants`), not
 * a scope of the token: the consent screen chooses them, and the gate reads
 * them on every request.
 */
export const OAUTH_SERVER_SCOPES = ["openid", "email", "profile", "offline_access"] as const;

/** One entry of an RFC 9728 protected resource metadata document. */
export interface ProtectedResourceMetadata {
  /** The MCP endpoint this document describes, by its public URL. */
  resource: string;
  /** The authorization servers a client uses for this resource. */
  authorization_servers: string[];
  /**
   * The scopes a client may request from the authorization server. Only the
   * OIDC scopes it accepts: module permissions are chosen on the consent
   * screen and stored in `public.oauth_grants`, never requested here.
   */
  scopes_supported: string[];
  /** Only the header carries the token: never a query parameter or form field. */
  bearer_methods_supported: string[];
}

/**
 * The `/.well-known/oauth-protected-resource` body. RFC 9728 leaves the document
 * describing one resource, so the URL it is served at must name it: the route
 * builds one document per MCP endpoint, all from this same shape.
 */
export function protectedResourceMetadata(input: {
  resource: string;
  authorizationServer: string;
  scopes: readonly string[];
}): ProtectedResourceMetadata {
  return {
    resource: input.resource,
    authorization_servers: [input.authorizationServer],
    scopes_supported: [...input.scopes],
    bearer_methods_supported: ["header"],
  };
}
