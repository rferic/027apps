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
import { DomainError } from "../errors";
import { CORE_VERSION } from "../version";
import { mcpGrantedScopes, qualifiedToolName, toolVisible, visibleTools } from "./catalog";
import { JSON_RPC, mcpHttpError, toolError, withRequestId } from "./errors";
import type { McpCaller, McpModule, McpTool, McpToolDefinition } from "./types";

/**
 * One budget per key and endpoint, shared by every tool: alternating tools
 * must never multiply the budget. 30/min mirrors `rate_limit.api_key_per_min`.
 */
export const MCP_RATE_LIMIT_PER_MINUTE = 30;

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
}

/** One resolved request: who calls, which endpoint and which modules it may see. */
export interface McpRequestContext {
  requestId: string;
  caller: McpCaller;
  modules: readonly McpModule[];
  /** Stable rate-limit bucket, e.g. `mcp` or `mcp/notnow`. */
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

  const limited = await checkMcpRateLimit(deps, caller, context.endpoint, requestId);
  if (limited) return limited;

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
    const result = await callTool(routed, request.params.arguments, context, deps);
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
  });
  await server.connect(transport);

  const response = await transport.handleRequest(req);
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

  try {
    const result = await entry.run(parsed.data, { caller, requestId, moduleKey: module.key });
    const structured =
      result !== null && typeof result === "object" && !Array.isArray(result)
        ? (result as Record<string, unknown>)
        : { result };
    return {
      content: [{ type: "text", text: JSON.stringify(structured) }],
      structuredContent: structured,
    };
  } catch (error) {
    logFailure(deps, error, requestId, module, tool);
    return toolError(error, requestId);
  }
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

/** Fixed-window limit keyed by key id and endpoint; null when allowed. */
async function checkMcpRateLimit(
  deps: McpHandlerDeps,
  caller: McpCaller,
  endpoint: string,
  requestId: string,
): Promise<Response | null> {
  const result = await checkRateLimit(
    deps.rateLimitStorage,
    `mcp:${endpoint}:${caller.keyId}`,
    { limit: MCP_RATE_LIMIT_PER_MINUTE, windowSeconds: 60 },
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
