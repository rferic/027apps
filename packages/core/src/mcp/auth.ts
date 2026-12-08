/**
 * MCP authentication: a Bearer API key, never a browser session.
 *
 * `resolveCaller` already decides by prefix (`027_svc_` / `027_usr_`) and
 * re-reads revocation and expiry on every request, so MCP reuses it instead of
 * parsing tokens again. The type of key is not fixed per endpoint: an instance
 * key is what an automation uses, and a delegated key is what a person's agent
 * uses; both are bounded by the module gate.
 */

import type { Caller } from "../api/types";
import { DomainError } from "../errors";
import { mcpHttpError, mcpUnauthorized, JSON_RPC } from "./errors";
import type { McpCaller } from "./types";

export type McpCallerResult =
  | { ok: true; caller: McpCaller }
  | { ok: false; response: Response };

/**
 * Resolves the caller or returns the response to send. An invalid, revoked or
 * expired key is a 401 with `WWW-Authenticate`; a valid browser session is a
 * 403 (authenticated, but MCP is key-only); a broken resolver is a 500 without
 * internals.
 */
export async function mcpCaller(
  req: Request,
  auth: (req: Request) => Promise<Caller>,
  requestId: string,
): Promise<McpCallerResult> {
  let caller: Caller;
  try {
    caller = await auth(req);
  } catch (error) {
    if (error instanceof DomainError && error.code === "unauthorized") {
      return { ok: false, response: mcpUnauthorized(requestId) };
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

  if (caller.kind === "anon") return { ok: false, response: mcpUnauthorized(requestId) };
  if (caller.kind === "session") {
    return {
      ok: false,
      response: mcpHttpError({
        status: 403,
        code: JSON_RPC.invalidRequest,
        message: "MCP requires an API key",
        requestId,
      }),
    };
  }
  return { ok: true, caller };
}
