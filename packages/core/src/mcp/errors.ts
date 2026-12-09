/**
 * MCP error channels (ADR 0007).
 *
 * - Protocol and transport failures (missing key, unknown module, rate limit,
 *   method not allowed) answer an HTTP status plus a JSON-RPC error body; the
 *   `request_id` travels in `error.data`.
 * - A tool that ran and failed answers `isError: true` with the ADR 0007
 *   envelope as `structuredContent` and the same JSON as text. Never a stack,
 *   SQL, path or secret.
 */

import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { DEFAULT_MESSAGES, DomainError, HTTP_STATUS, toEnvelope } from "../errors";

/** Standard JSON-RPC codes (no legacy -32000 range for authenticated traffic). */
export const JSON_RPC = {
  parseError: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internalError: -32603,
} as const;

export interface McpHttpErrorOptions {
  status: number;
  code: number;
  message: string;
  requestId: string;
  headers?: Record<string, string>;
  /** Extra machine-readable fields merged into `error.data`, never internals. */
  data?: Record<string, unknown>;
}

/**
 * A pre-protocol failure. MCP clients read the HTTP status first and the
 * JSON-RPC body second; both must be there, and 401 must carry
 * `WWW-Authenticate` (MCP spec).
 */
export function mcpHttpError({
  status,
  code,
  message,
  requestId,
  headers = {},
  data,
}: McpHttpErrorOptions): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id: null,
      error: { code, message, data: { ...data, request_id: requestId } },
    }),
    {
      status,
      headers: {
        "content-type": "application/json",
        "x-request-id": requestId,
        ...headers,
      },
    },
  );
}

/**
 * 401 with the challenge every MCP client looks for. When the endpoint can be
 * named, the challenge carries `resource_metadata`: that is how a client finds
 * where to authorize before it retries (RFC 9728 §5, MCP authorization).
 */
export function mcpUnauthorized(requestId: string, resourceMetadata?: string): Response {
  const challenge = resourceMetadata
    ? `Bearer resource_metadata="${resourceMetadata}"`
    : "Bearer";
  return mcpHttpError({
    status: 401,
    code: JSON_RPC.invalidRequest,
    message: "Authentication required",
    requestId,
    headers: { "www-authenticate": challenge },
  });
}

/**
 * 503 while `instance.maintenance_mode` is on: the same status, `code` and
 * message the REST door answers for an unsafe method. Every MCP request is a
 * POST, so the whole endpoint is refused, reads included.
 */
export function mcpMaintenance(requestId: string): Response {
  return mcpHttpError({
    status: HTTP_STATUS.maintenance,
    code: JSON_RPC.internalError,
    message: DEFAULT_MESSAGES.maintenance,
    requestId,
    data: { code: "maintenance" },
  });
}

/**
 * Turns anything a tool threw into the execution-channel result. The code and
 * the request id are stable; an unexpected error collapses to `internal` and
 * is only logged server-side.
 */
export function toolError(error: unknown, requestId: string): CallToolResult {
  const domain = error instanceof DomainError ? error : new DomainError("internal");
  const envelope = toEnvelope(domain, requestId);
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify(envelope) }],
    structuredContent: envelope as unknown as Record<string, unknown>,
  };
}

/** Adds the correlation header to a transport response without touching its body. */
export function withRequestId(response: Response, requestId: string): Response {
  const headers = new Headers(response.headers);
  headers.set("x-request-id", requestId);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
