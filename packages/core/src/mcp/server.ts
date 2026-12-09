/**
 * The MCP server, assembled once per HTTP request (stateless).
 *
 * MCP is JSON-RPC over HTTP, so each route builds a fresh `Server` and a fresh
 * `WebStandardStreamableHTTPServerTransport`: no session id, no memory between
 * requests, which is what a Next route handler and a serverless function can
 * guarantee. Only the tools this caller may run are registered; the module gate
 * is read again on every `tools/call`, because a key can be revoked and a
 * module hidden between two requests.
 *
 * The low-level `Server` is used instead of `McpServer`: `McpServer` installs
 * the `tools/*` request handlers lazily on the first `registerTool`, so a
 * catalogue that is legitimately empty (manifests without `mcp_tools`) would
 * answer `-32601` and initialize without the `tools` capability. Custom
 * handlers keep `tools/list` valid with zero tools and let a validation failure
 * answer the ADR 0007 envelope (`code` + `request_id`) instead of the SDK's
 * generic invalid-arguments text.
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
  type Tool,
  type ToolAnnotations,
} from "@modelcontextprotocol/sdk/types.js";
import { z, type ZodType } from "zod";
import type { Caller, LogEntry } from "../api/types";
import type { ModuleMcpAccess } from "../modules/service";
import { checkRateLimit } from "../api/rate-limit";
import type { RateLimitStorage } from "../api/rate-limit-storage";
import {
  parseIdempotencyKey,
  withIdempotency,
  type IdempotencyStore,
} from "../api/idempotency";
import { DEFAULT_MESSAGES, DomainError, HTTP_STATUS } from "../errors";
import { CORE_VERSION } from "../version";
import {
  mcpGrantedScopes,
  qualifiedToolName,
  registryCoversTools,
  toolVisible,
  unimplementedTools,
  visibleTools,
} from "./catalog";
import { JSON_RPC, mcpHttpError, mcpMaintenance, toolError, withRequestId } from "./errors";
import type { McpCaller, McpModule, McpTool, McpToolDefinition } from "./types";

/**
 * Fallback budget per key, shared by every endpoint and every tool: alternating
 * endpoints or tools must never multiply the budget. Production resolves the
 * limit from `rate_limit.api_key_per_min` (whose catalog default is this value)
 * through `McpHandlerDeps.rateLimitPerMinute`.
 */
export const MCP_RATE_LIMIT_PER_MINUTE = 30;

/**
 * The body cap MCP shares with the REST door (`MAX_BODY_BYTES` in `../api/door`):
 * 1 MiB. The SDK default is 4 MiB; one cap per surface is easier to reason
 * about and the panel's JSON-RPC messages never approach it.
 */
export const MCP_MAX_BODY_BYTES = 1024 * 1024;

/**
 * The SDK's own batch ceiling (`MAX_BATCH_SIZE`), restated here because the
 * package does not export it. The transport refuses a larger array with 400 and
 * runs nothing, so the request is charged the minimum and the ceiling is kept,
 * never lifted.
 */
export const MCP_MAX_BATCH_MESSAGES = 100;

/** HTTP-level server error used by the transport for 429/405 bodies. */
const TRANSPORT_ERROR = -32000;

export interface McpHandlerDeps {
  rateLimitStorage: RateLimitStorage;
  /**
   * Fresh access to one module, read inside every `tools/call`. Production
   * wires `moduleMcpAccessForCaller`; tests inject a fake.
   */
  moduleAccess(caller: Caller, moduleKey: string): Promise<ModuleMcpAccess | null>;
  logger?(entry: LogEntry): void;
  now?(): Date;
  /**
   * `rate_limit.api_key_per_min`, read per request. MCP keeps one bucket per
   * key (`checkMcpRateLimit`); this only parameterizes it.
   */
  rateLimitPerMinute?(): Promise<number>;
  /**
   * The instance-wide write flag, the same reader the REST door uses. Every MCP
   * request is a POST, so maintenance refuses the whole endpoint exactly as the
   * door refuses every unsafe method.
   */
  maintenanceMode?(): Promise<boolean>;
  /**
   * The door's outbox publisher, fired after a successful `write` tool so a
   * task created over MCP notifies exactly like one created over REST.
   */
  afterWrite?(): Promise<void> | void;
  /** Shared store that makes a retried `write` tool call replay instead of repeat. */
  idempotency?: IdempotencyStore;
}

/** One resolved request: who calls, which endpoint and which modules it may see. */
export interface McpRequestContext {
  requestId: string;
  caller: McpCaller;
  modules: readonly McpModule[];
  /** Endpoint label for logs, e.g. `mcp` or `mcp/notnow`. */
  endpoint: string;
  /** Aggregate endpoint namespaces tools as `<slug>__<tool>`. */
  aggregate: boolean;
}

/** 405 for GET/DELETE: stateless has no standalone SSE stream to open or close. */
export function mcpMethodNotAllowed(requestId: string): Response {
  return mcpHttpError({
    status: 405,
    code: JSON_RPC.invalidRequest,
    message: "Method not allowed: stateless MCP accepts POST only",
    requestId,
    headers: { allow: "POST" },
  });
}

/**
 * Handles one MCP HTTP request. The caller is already authenticated; this
 * function owns the rate limit, the origin check, tool registration, the
 * per-call gate and the two error channels.
 */
export async function handleMcpRequest(
  req: Request,
  context: McpRequestContext,
  deps: McpHandlerDeps,
): Promise<Response> {
  const { requestId, caller } = context;

  if (req.method !== "POST") return mcpMethodNotAllowed(requestId);

  // DNS-rebinding guard: a browser cross-origin call must never reach a key
  // the page cannot see. CLI/agent clients send no Origin at all.
  const origin = req.headers.get("origin");
  if (origin !== null && origin !== new URL(req.url).origin) {
    return mcpHttpError({
      status: 403,
      code: JSON_RPC.invalidRequest,
      message: "Cross-origin request rejected",
      requestId,
    });
  }

  // The body is read here, under a 1 MiB cap, because the budget is charged per
  // `tools/call` inside the batch: the count is only known after parsing. The
  // parsed body goes to the transport, so JSON is never parsed twice.
  const body = await readMcpBody(req, requestId);
  if (!body.ok) return body.response;

  const limited = await checkMcpRateLimit(deps, caller, body.units, requestId);
  if (limited) return limited;

  // Maintenance mode, after auth and rate limiting like the door: every MCP
  // request is a POST, so the door's rule refuses it outright. Reads are not
  // exempt here even though REST keeps serving GET: an agent acting on stale
  // state during maintenance is the same mistake as a write, and the door has
  // no safe method to distinguish on this surface.
  if (deps.maintenanceMode && (await deps.maintenanceMode())) {
    return mcpMaintenance(requestId);
  }

  // One body for unknown, inactive, not exposed and not granted: a single
  // module endpoint never confirms that a module exists.
  if (!context.aggregate && context.modules.length === 0) {
    return mcpHttpError({
      status: 404,
      code: JSON_RPC.methodNotFound,
      message: "Module not available",
      requestId,
    });
  }

  // A declared tool with no implementation is a broken deploy, never a tool
  // that quietly disappears from `tools/list`: an agent that sees 20 of 29
  // tools cannot tell the difference from an instance with 20 tools. A module
  // the instance exposes as `none` is out of scope: it advertises nothing by
  // design, so an incomplete registry there cannot mislead anyone.
  const broken = context.modules.filter(
    (module) => module.exposure !== "none" && !registryCoversTools(module.tools, module.registry),
  );
  if (broken.length > 0) {
    const missing = broken
      .map((module) => `${module.key}: ${unimplementedTools(module).join(", ")}`)
      .join("; ");
    deps.logger?.({
      level: "error",
      requestId,
      // The names are public (the manifest is the contract); the log is where
      // they belong, not the 500 body.
      message: `mcp catalogue incomplete: ${missing}`,
      route: `POST /${context.endpoint}`,
      status: 500,
      code: "internal",
    });
    return mcpHttpError({
      status: 500,
      code: JSON_RPC.internalError,
      message: DEFAULT_MESSAGES.internal,
      requestId,
    });
  }

  const prepared = prepareTools(context);
  const server = new Server(
    { name: "027apps", version: CORE_VERSION },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: prepared.map(({ name, tool, entry }) => advertisedTool(name, tool, entry)),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const routed = prepared.find((candidate) => candidate.name === request.params.name);
    if (!routed) {
      // Stateless: a tool this request did not register (unknown, hidden or
      // revoked) answers the same standard error, never a 403 hint.
      return unknownTool(request.params.name);
    }
    const started = Date.now();
    const result = await callTool(
      routed,
      request.params.arguments,
      context,
      deps,
      idempotencyKeyOf(request.params, req),
    );
    deps.logger?.({
      level: result.isError ? "warn" : "info",
      requestId,
      message: "mcp tool",
      route: `mcp/${routed.module.slug}/${routed.tool.name}`,
      status: result.isError ? 400 : 200,
      durationMs: Date.now() - started,
      actor: `${caller.kind}:${caller.keyId}`,
    });
    return result;
  });

  const transport = new WebStandardStreamableHTTPServerTransport({
    // Explicitly stateless: no session id, no session validation.
    sessionIdGenerator: undefined,
    // JSON responses instead of an SSE stream: the serverless runtime does not
    // keep a connection alive, and every response is a plain JSON-RPC answer.
    enableJsonResponse: true,
    // Belt and braces: the body is already read under this same cap above, so
    // the transport never reads it. Anything that bypassed `readMcpBody` would
    // still meet the REST door's 1 MiB instead of the SDK's 4 MiB default.
    maxRequestBodySize: MCP_MAX_BODY_BYTES,
  });
  await server.connect(transport);

  const response = await transport.handleRequest(req, { parsedBody: body.body });
  deps.logger?.({
    level: response.status >= 500 ? "error" : "info",
    requestId,
    message: "mcp request",
    route: `${req.method} /${context.endpoint}`,
    status: response.status,
    actor: `${caller.kind}:${caller.keyId}`,
  });
  return withRequestId(response, requestId);
}

interface PreparedTool {
  name: string;
  module: McpModule;
  tool: McpToolDefinition;
  entry: McpTool;
}

/** The tools this request advertises, in a stable name order. */
function prepareTools(context: McpRequestContext): PreparedTool[] {
  const prepared: PreparedTool[] = [];
  for (const module of context.modules) {
    if (module.exposure === "none") continue;
    for (const tool of visibleTools(module, context.caller)) {
      const entry = module.registry[tool.name];
      // Unreachable: the catalogue guard above answers 500 first. Kept for the
      // type narrowing, never as a way to hide a declared tool.
      if (!entry) continue;
      prepared.push({
        name: context.aggregate ? qualifiedToolName(module.slug, tool.name) : tool.name,
        module,
        tool,
        entry,
      });
    }
  }
  return prepared.sort((left, right) => left.name.localeCompare(right.name));
}

function advertisedTool(name: string, tool: McpToolDefinition, entry: McpTool): Tool {
  const annotations: ToolAnnotations = {
    readOnlyHint: tool.kind === "read",
    destructiveHint: false,
    idempotentHint: tool.kind === "read",
  };
  return {
    name,
    description: tool.description,
    inputSchema: jsonSchemaOf(entry.schema),
    annotations,
  };
}

/**
 * The zod the use case already validates with is what the client sees. A
 * schema JSON Schema cannot express (a transform, a custom refinement) falls
 * back to an open object instead of hiding the tool.
 */
function jsonSchemaOf(schema: ZodType): Tool["inputSchema"] {
  try {
    const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
    if (json !== null && typeof json === "object" && !Array.isArray(json)) {
      const { $schema: _schema, ...rest } = json as Record<string, unknown>;
      return rest as Tool["inputSchema"];
    }
  } catch {
    // Fall through to the open object: validation still runs in the handler.
  }
  return { type: "object" };
}

function unknownTool(name: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: `Tool ${name} not found` }] };
}

/**
 * Runs one tool behind the fresh gate:
 *
 * 1. module `active` and the caller still has access;
 * 2. `mcp_exposed` is not `none`;
 * 3. the caller still holds the tool's scopes;
 * 4. `kind: write` needs `mcp_exposed = read_write`.
 *
 * The request already registered only the tools that passed these checks, so a
 * failure here means the state changed between requests: it answers like an
 * unknown tool, never confirming the tool exists.
 */
async function callTool(
  routed: PreparedTool,
  args: unknown,
  context: McpRequestContext,
  deps: McpHandlerDeps,
  rawIdempotencyKey: string | null = null,
): Promise<CallToolResult> {
  const { module, tool, entry } = routed;
  const { caller, requestId } = context;

  let access: ModuleMcpAccess | null;
  try {
    access = await deps.moduleAccess(caller, module.key);
  } catch (error) {
    logFailure(deps, error, requestId, module, tool);
    return toolError(new DomainError("internal"), requestId);
  }
  if (!access || access.mcp_exposed === "none") {
    return unknownTool(routed.name);
  }

  const granted = mcpGrantedScopes(caller, module.key, access.scopes);
  if (!toolVisible(tool, access.mcp_exposed, granted)) {
    return unknownTool(routed.name);
  }

  const parsed = (entry.schema as ZodType).safeParse(args);
  if (!parsed.success) {
    return toolError(
      new DomainError("validation_failed", "Validation failed", parsed.error.flatten()),
      requestId,
    );
  }

  /**
   * Runs the domain function and, on success, publishes the outbox exactly like
   * the REST door does after a write. Inside `invoke` on purpose: a replayed
   * idempotent call never runs it, so a replay never publishes a second time.
   */
  const invoke = async (): Promise<Record<string, unknown>> => {
    const result = await entry.run(parsed.data, { caller, requestId, moduleKey: module.key });
    const structured =
      result !== null && typeof result === "object" && !Array.isArray(result)
        ? (result as Record<string, unknown>)
        : { result };
    // Fire and forget, like the door: the answer already exists and a slow
    // publish must never block it.
    if (tool.kind === "write") {
      void Promise.resolve(deps.afterWrite?.()).catch(() => undefined);
    }
    return structured;
  };

  try {
    const idempotencyKey = tool.kind === "write" ? parseIdempotencyKey(rawIdempotencyKey) : null;
    const structured =
      idempotencyKey && deps.idempotency
        ? await withIdempotency(
            deps.idempotency,
            {
              callerKind: caller.kind,
              // A service key represents the instance; a delegated key its user.
              callerId: caller.kind === "service" ? caller.keyId : caller.userId,
              endpoint: `mcp/${module.slug}/${tool.name}`,
              key: idempotencyKey,
            },
            parsed.data,
            invoke,
          )
        : await invoke();

    return {
      content: [{ type: "text", text: JSON.stringify(structured) }],
      structuredContent: structured,
    };
  } catch (error) {
    logFailure(deps, error, requestId, module, tool);
    return toolError(error, requestId);
  }
}

/**
 * The retry key of one `tools/call`, or `null` when the client sent none. The
 * header is canonical (every HTTP bridge forwards it); `params._meta` is the
 * fallback for clients that cannot set one. Only `write` tools consume it, and
 * validation happens inside the tool's own error channel.
 */
function idempotencyKeyOf(params: unknown, req: Request): string | null {
  const meta = (params as { _meta?: Record<string, unknown> } | undefined)?._meta;
  const fromMeta = typeof meta?.idempotency_key === "string" ? meta.idempotency_key : null;
  return req.headers.get("idempotency-key") ?? fromMeta;
}

function logFailure(
  deps: McpHandlerDeps,
  error: unknown,
  requestId: string,
  module: McpModule,
  tool: McpToolDefinition,
): void {
  deps.logger?.({
    level: error instanceof DomainError ? "warn" : "error",
    requestId,
    message: "mcp tool failed",
    route: `mcp/${module.slug}/${tool.name}`,
    status: error instanceof DomainError ? 400 : 500,
    code: error instanceof DomainError ? error.code : "internal",
    ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
  });
}

/** One bucket per API key, whatever endpoint or tool the call uses; null when allowed. */
async function checkMcpRateLimit(
  deps: McpHandlerDeps,
  caller: McpCaller,
  units: number,
  requestId: string,
): Promise<Response | null> {
  // The budget is the API-key budget (`rate_limit.api_key_per_min`), one bucket
  // per key. The endpoint is deliberately not part of the key: `/mcp`,
  // `/mcp/notnow` and `/mcp/owe-no` are three doors to the same key, and keying
  // by route tripled the budget the setting promises. `keyId` is unique across
  // service and delegated keys, so the kind is not needed either. There is no
  // REST per-key bucket to share: the door keys every route separately.
  // See docs/api/README.md §10.4.
  const limit = deps.rateLimitPerMinute
    ? await deps.rateLimitPerMinute()
    : MCP_RATE_LIMIT_PER_MINUTE;
  const result = await checkRateLimit(
    deps.rateLimitStorage,
    `mcp:key:${caller.keyId}`,
    { limit, windowSeconds: 60, amount: units },
    deps.now ? deps.now() : new Date(),
  );
  if (result.allowed) return null;
  return mcpHttpError({
    status: 429,
    code: TRANSPORT_ERROR,
    message: "Too many requests",
    requestId,
    headers: { "retry-after": String(result.retryAfterSeconds) },
  });
}

type McpBody =
  | { ok: true; body: unknown; units: number }
  | { ok: false; response: Response };

/**
 * Reads the JSON-RPC body under the same 1 MiB cap the REST door uses, and
 * charges one unit per `tools/call` it carries. A batch of `n` calls is `n`
 * write/read operations, not one request: counting the array as a single unit
 * let `[initialize, ...99 tools/call]` spend 1 of 30 units while running 99
 * tools. A request without calls (initialize, tools/list, ping) costs the
 * minimum of one, and the SDK's 100-message batch ceiling is kept, never lifted.
 */
async function readMcpBody(req: Request, requestId: string): Promise<McpBody> {
  const declared = req.headers.get("content-length");
  if (declared !== null && Number(declared) > MCP_MAX_BODY_BYTES) {
    return { ok: false, response: bodyTooLarge(requestId) };
  }
  const text = await readBodyText(req, MCP_MAX_BODY_BYTES);
  if (text === null) return { ok: false, response: bodyTooLarge(requestId) };

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return {
      ok: false,
      response: mcpHttpError({
        status: 400,
        code: JSON_RPC.parseError,
        message: "Parse error: Invalid JSON",
        requestId,
      }),
    };
  }
  return { ok: true, body, units: rateUnitsOf(body) };
}

/**
 * Reads the request stream up to `maxBytes`, aborting as soon as the cap is
 * exceeded (the door's rule for chunked bodies, repeated here so MCP has one
 * place to own its own limit). `null` means the body was too large.
 */
async function readBodyText(req: Request, maxBytes: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

function bodyTooLarge(requestId: string): Response {
  return mcpHttpError({
    status: 413,
    code: TRANSPORT_ERROR,
    message: `Payload Too Large: Request body must not exceed ${MCP_MAX_BODY_BYTES} bytes`,
    requestId,
    data: { code: "payload_too_large" },
  });
}

/** A `tools/call` costs one unit; a request with none costs the minimum of one. */
function rateUnitsOf(body: unknown): number {
  if (!Array.isArray(body)) return 1;
  // The transport refuses an oversized batch with 400 and runs nothing, so it
  // cannot hide work behind one unit: charge the minimum and let it answer.
  if (body.length > MCP_MAX_BATCH_MESSAGES) return 1;
  const calls = body.filter(
    (message) => (message as { method?: unknown } | null)?.method === "tools/call",
  ).length;
  return Math.max(1, calls);
}
