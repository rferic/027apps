/**
 * MCP authentication: an API key or an OAuth 2.1 access token, never a browser
 * session.
 *
 * Two credentials are accepted, and they are told apart by their shape:
 *
 * - `027_svc_` / `027_usr_` is an API key. `resolveCaller` re-reads revocation
 *   and expiry on every request, so MCP reuses it instead of parsing tokens
 *   again. The type of key is not fixed per endpoint: an instance key is what
 *   an automation uses, and a delegated key is what a person's agent uses; both
 *   are bounded by the module gate.
 * - Anything else is an OAuth access token, verified by the injected verifier
 *   (`./oauth.ts`). It is accepted only when it was issued to a client
 *   (`client_id`) for this resource; a regular web session JWT is not.
 *
 * A browser session is never a credential here: the panel cookie is not read,
 * and a session JWT answers 401 like any other token this resource refuses.
 */

import type { Caller } from "../api/types";
import { DomainError } from "../errors";
import { mcpHttpError, mcpUnauthorized, JSON_RPC } from "./errors";
import type { OauthTokenVerifier } from "./oauth";
import type { McpCaller } from "./types";

export interface McpAuthOptions {
  /**
   * Verifies an OAuth access token. Omitted only where OAuth is not wired
   * (tests and scripts): a non-key credential then follows the session path and
   * answers 403, exactly as before OAuth existed.
   */
  oauth?: OauthTokenVerifier;
  /**
   * The absolute URL of this endpoint's protected resource metadata. When set,
   * the 401 challenge carries `resource_metadata`, which is how an MCP client
   * discovers where to authorize (RFC 9728 §5).
   */
  resourceMetadata?: string;
  /**
   * Resolves whether an OAuth token's user still has an active profile. A
   * deactivated or missing profile refuses the token uniformly, the same check
   * REST performs, so revocation never leaves MCP open until `exp`. Omitted
   * only where no profile store is wired (unit tests and scripts).
   */
  profiles?: { isActive(userId: string): Promise<boolean> };
}

export type McpCallerResult =
  | { ok: true; caller: McpCaller }
  | { ok: false; response: Response };

const API_KEY_PREFIXES = ["027_svc_", "027_usr_"] as const;

/** True for a machine key; anything else a Bearer carries is an OAuth token. */
function isApiKey(token: string): boolean {
  return API_KEY_PREFIXES.some((prefix) => token.startsWith(prefix));
}

/**
 * Resolves the caller or returns the response to send. An invalid, revoked or
 * expired key is a 401 with `WWW-Authenticate`; a valid browser session is a
 * 403 (authenticated, but MCP is not its surface); an OAuth token the resource
 * refuses is a 401; a broken resolver or an unreadable key set is a 500
 * without internals.
 */
export async function mcpCaller(
  req: Request,
  auth: (req: Request) => Promise<Caller>,
  requestId: string,
  options: McpAuthOptions = {},
): Promise<McpCallerResult> {
  const token = bearerOf(req);
  if (token !== null && !isApiKey(token) && options.oauth) {
    let verified;
    try {
      verified = await options.oauth.verify(token);
    } catch {
      // The verifier answers with a result; a throw is an infrastructure bug
      // and must never confirm anything about the token.
      verified = { ok: false as const, reason: "unavailable" as const };
    }
    if (!verified.ok) {
      if (verified.reason === "invalid") {
        return { ok: false, response: mcpUnauthorized(requestId, options.resourceMetadata) };
      }
      return {
        ok: false,
        response: mcpHttpError({
          status: 500,
          code: JSON_RPC.internalError,
          message: "Internal server error",
          requestId,
        }),
      };
    }
    // The token proves identity and client; the profile check proves the user
    // still exists and is not deactivated. A deactivated profile refuses the
    // token uniformly — before grants are read and before any tool dispatches —
    // so deactivation cuts MCP access at once, not when the JWT expires.
    if (options.profiles && !(await options.profiles.isActive(verified.caller.userId))) {
      return { ok: false, response: mcpUnauthorized(requestId, options.resourceMetadata) };
    }
    return { ok: true, caller: verified.caller };
  }

  let caller: Caller;
  try {
    caller = await auth(req);
  } catch (error) {
    if (error instanceof DomainError && error.code === "unauthorized") {
      return { ok: false, response: mcpUnauthorized(requestId, options.resourceMetadata) };
    }
    return {
      ok: false,
      response: mcpHttpError({
        status: 500,
        code: JSON_RPC.internalError,
        message: "Internal server error",
        requestId,
      }),
    };
  }

  if (caller.kind === "anon") {
    return { ok: false, response: mcpUnauthorized(requestId, options.resourceMetadata) };
  }
  if (caller.kind === "session") {
    return {
      ok: false,
      response: mcpHttpError({
        status: 403,
        code: JSON_RPC.invalidRequest,
        message: "MCP requires an API key or an OAuth token",
        requestId,
      }),
    };
  }
  return { ok: true, caller };
}

/** The Bearer token a request carries, or `null` when it carries none. */
function bearerOf(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}
