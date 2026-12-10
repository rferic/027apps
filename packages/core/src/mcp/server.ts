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
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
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
  fingerprintOf,
  parseIdempotencyKey,
  withIdempotency,
  type IdempotencyStore,
} from "../api/idempotency";
import type { AdminActionResolution, AdminActionStore } from "../api/admin-actions";
import { DEFAULT_MESSAGES, DomainError, HTTP_STATUS } from "../errors";
import { CORE_VERSION } from "../version";
import {
  adminSpec,
  adminTool,
  adminToolsFor,
  type AdminToolDeps,
  type AdminToolSpec,
} from "./admin/catalogue";
import {
  discoverableTools,
  listToolsName,
  mcpGrantedScopes,
  registryCoversTools,
  toolEnabled,
  toolVisible,
  unimplementedTools,
  visibleTools,
} from "./catalog";
import { JSON_RPC, mcpHttpError, mcpMaintenance, toolError, withRequestId } from "./errors";
import type { McpCaller, McpModule, McpTool, McpToolDefinition } from "./types";

/**
 * The plane an MCP endpoint serves:
 *
 * - `platform` (`/mcp`): identity, discovery and dispatch (`me`, `list_modules`,
 *   `module_tools`, `module_call`);
 * - `module` (`/mcp/<slug>`): one module's curated tools plus `<slug>_list_tools`;
 * - `admin` (`/mcp/admin`): the administration catalogue, empty until it exists.
 */
export type McpPlane = "platform" | "module" | "admin";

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
  /**
   * The administration plane's ports: the use cases each tool reuses and the
   * audit trail every call claims a row in. Absent means the plane cannot run
   * a tool; production always wires it (`apps/admin/src/lib/mcp/admin-deps.ts`).
   */
  admin?: AdminToolDeps;
  /**
   * Icons the client may show for this server, advertised in `serverInfo`
   * (MCP 2025-11-25). The handler fills them with the instance's own public
   * origin, so a self-hosted copy never points at someone else's files.
   */
  icons?(): readonly McpServerIcon[];
}

/** One `serverInfo.icons` entry: an absolute URL the client may fetch. */
export interface McpServerIcon {
  src: string;
  mimeType: string;
  sizes?: string[];
  theme?: "light" | "dark";
}

/** One resolved request: who calls, which endpoint and which modules it may see. */
export interface McpRequestContext {
  requestId: string;
  caller: McpCaller;
  modules: readonly McpModule[];
  /** Endpoint label for logs, e.g. `mcp`, `mcp/notnow` or `mcp/admin`. */
  endpoint: string;
  /** What the endpoint serves; see `McpPlane`. */
  plane: McpPlane;
}

/**
 * The flow `initialize` describes on `/mcp`: identity, discovery, dispatch, and
 * the one multi-step the catalogue exists for. It names no secret and no id.
 */
const PLATFORM_INSTRUCTIONS = [
  "This server exposes a 027apps instance.",
  "Call `me` to identify yourself and list the modules your key can use, or `list_modules` for the catalogue alone.",
  "Call `module_tools` with a module slug to see the tools you may run there, each with its argument schema, then `module_call` to run one by name.",
  "To record an expense in OweNo, take the `groupId` from `oweno_list_groups`, resolve the participants with `oweno_list_members`, and ask the user for anything still missing before you call a write tool.",
].join(" ");

/** `/mcp/admin` publishes the administration catalogue; the text says how to use it. */
const ADMIN_INSTRUCTIONS =
  "This endpoint serves this instance's administration tools. Use `tools/list` to see the ones your key may run, each with its argument schema. Reads are safe; a write is audited and, when it is retried with the same Idempotency-Key, replayed instead of repeated. Invitation links are delivered by email and never returned to you.";

/** The instructions one endpoint sends in `initialize`. */
function instructionsFor(context: McpRequestContext): string | undefined {
  if (context.plane === "platform") return PLATFORM_INSTRUCTIONS;
  if (context.plane === "admin") return ADMIN_INSTRUCTIONS;
  const module = context.modules[0];
  if (!module) return undefined;
  return [
    `This endpoint serves the ${module.slug} module.`,
    `Call \`${listToolsName(module.slug)}\` to see the tools you may run, each with its argument schema, then call one by name.`,
    "Ask the user for anything a write tool needs before you call it.",
  ].join(" ");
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
  if (context.plane === "module" && context.modules.length === 0) {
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
  const adminPrepared = context.plane === "admin" ? prepareAdminTools(context.caller) : [];
  const icons = deps.icons?.() ?? [];
  const server = new Server(
    { name: "027apps", version: CORE_VERSION, ...(icons.length > 0 ? { icons: [...icons] } : {}) },
    { capabilities: { tools: {} }, instructions: instructionsFor(context) },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools:
      context.plane === "platform"
        ? PLATFORM_TOOLS.map(advertisedPlatformTool)
        : context.plane === "admin"
          ? adminPrepared.map((spec) => advertisedAdminTool(spec))
          : prepared.map(({ name, tool, entry }) => advertisedTool(name, tool, entry)),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const name = request.params.name;
    const key = idempotencyKeyOf(request.params, req);
    const started = Date.now();
    const result =
      context.plane === "platform"
        ? await callPlatformTool(name, request.params.arguments, context, deps, key)
        : context.plane === "admin"
          ? await callAdminTool(name, request.params.arguments, context, deps, key)
          : await callRoutedTool(name, request.params.arguments, context, deps, key, prepared);
    deps.logger?.({
      level: result.isError ? "warn" : "info",
      requestId,
      message: "mcp tool",
      route: `mcp/${context.plane}/${name}`,
      status: result.isError ? 400 : 200,
      durationMs: Date.now() - started,
      actor: actorLabel(caller),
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
    actor: actorLabel(caller),
  });
  return withRequestId(response, requestId);
}

interface PreparedTool {
  name: string;
  module: McpModule;
  tool: McpToolDefinition;
  entry: McpTool;
}

interface PlatformToolSpec {
  readonly name: string;
  readonly description: string;
  readonly schema: ZodType;
  readonly readOnly: boolean;
}

/**
 * The platform tools, registered on `/mcp` whatever the caller can reach: an
 * empty catalogue is answered by `me`/`list_modules`, never by a missing tool.
 * `module_tools` is the discovery door (optional tools included, with their
 * schemas); `module_call` is the dispatch door and runs through the same gate,
 * zod, outbox and idempotency as a direct `tools/call`.
 */
const PLATFORM_TOOLS: readonly PlatformToolSpec[] = [
  {
    name: "me",
    description:
      "Identify the caller and list the modules this key can use, with the questions each module answers.",
    schema: z.object({}),
    readOnly: true,
  },
  {
    name: "list_modules",
    description: "List the modules this key can use, with the questions each module answers.",
    schema: z.object({}),
    readOnly: true,
  },
  {
    name: "module_tools",
    description:
      "List the tools a module offers to this caller — curated and discovered ones — with their argument schemas.",
    schema: z.object({ module: z.string().min(1) }),
    readOnly: true,
  },
  {
    name: "module_call",
    description:
      "Run one tool of a module by name, with the same validation, permissions, outbox and idempotency as a direct call.",
    schema: z.object({
      module: z.string().min(1),
      tool: z.string().min(1),
      arguments: z.unknown().optional(),
    }),
    readOnly: false,
  },
];

/**
 * The tools this endpoint advertises, in a stable name order. The platform
 * plane advertises its own four, the admin plane its administration catalogue
 * (filtered by the caller's role and scopes), and a module endpoint its curated
 * tools plus `<slug>_list_tools`.
 */
function prepareTools(context: McpRequestContext): PreparedTool[] {
  if (context.plane !== "module") return [];
  const prepared: PreparedTool[] = [];
  for (const module of context.modules) {
    if (module.exposure === "none") continue;
    for (const tool of visibleTools(module, context.caller)) {
      const entry = module.registry[tool.name];
      // Unreachable: the catalogue guard above answers 500 first. Kept for the
      // type narrowing, never as a way to hide a declared tool.
      if (!entry) continue;
      prepared.push({ name: tool.name, module, tool, entry });
    }
    const discovery = listToolsName(module.slug);
    if (prepared.some((candidate) => candidate.name === discovery)) continue;
    prepared.push({
      name: discovery,
      module,
      tool: {
        name: discovery,
        kind: "read",
        description: `List the ${module.name} tools this caller can use, with their argument schemas.`,
        scopes: [],
        audience: "user",
        exposure: "default",
      },
      entry: {
        schema: z.object({}),
        async run(_args, toolContext) {
          return { module: module.slug, tools: toolDescriptions(module, toolContext.caller) };
        },
      },
    });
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

function advertisedPlatformTool(spec: PlatformToolSpec): Tool {
  const annotations: ToolAnnotations = {
    readOnlyHint: spec.readOnly,
    destructiveHint: false,
    idempotentHint: spec.readOnly,
  };
  return {
    name: spec.name,
    description: spec.description,
    inputSchema: jsonSchemaOf(spec.schema),
    annotations,
  };
}

/**
 * The administration catalogue this caller may run, out of the one declaration
 * in `admin/catalogue.ts`. Filtering here and executing through `adminTool`
 * keep `tools/list` and `tools/call` from ever disagreeing. Name order is
 * stable, like every other plane's listing.
 */
function prepareAdminTools(caller: McpCaller): readonly AdminToolSpec[] {
  return [...adminToolsFor(caller)].sort((left, right) => left.name.localeCompare(right.name));
}

function advertisedAdminTool(spec: AdminToolSpec): Tool {
  const annotations: ToolAnnotations = {
    readOnlyHint: spec.kind === "read",
    // Nothing in this catalogue destroys data: the two irreversible actions
    // (upgrade/uninstall) stay out until the audit port can back their preview.
    destructiveHint: spec.destructive === true,
    idempotentHint: spec.kind === "read",
  };
  return {
    name: spec.name,
    description: spec.description,
    inputSchema: jsonSchemaOf(spec.schema),
    annotations,
  };
}

/**
 * The zod the use case already validates with is what the client sees, through
 * the very converter `registerTool` uses for `tools/list`: the SDK's
 * `toJsonSchemaCompat` (Zod v4's `toJSONSchema`). One converter, so a schema
 * advertised by `module_tools` and one advertised by `tools/list` cannot drift.
 * A schema JSON Schema cannot express falls back to an open object instead of
 * hiding the tool; validation still runs before the domain function.
 */
function jsonSchemaOf(schema: ZodType): Tool["inputSchema"] {
  try {
    const json = toJsonSchemaCompat(
      schema as unknown as Parameters<typeof toJsonSchemaCompat>[0],
      { strictUnions: true, pipeStrategy: "input" },
    );
    if (json !== null && typeof json === "object" && !Array.isArray(json)) {
      return json as Tool["inputSchema"];
    }
  } catch {
    // Fall through to the open object: validation still runs in the handler.
  }
  return { type: "object" };
}

/**
 * The catalogue entry `module_tools` and `<slug>_list_tools` share. It is the
 * discovery listing: every tool the ceiling, scopes and audience allow,
 * `optional` ones included, each flagged with whether the instance has switched
 * it on. Being discoverable is not being served; `/mcp/<slug>` only advertises
 * the enabled ones.
 */
function toolDescriptions(module: McpModule, caller: Caller) {
  return discoverableTools(module, caller)
    .map((tool) => {
      const entry = module.registry[tool.name];
      return {
        name: tool.name,
        description: tool.description,
        kind: tool.kind,
        audience: tool.audience,
        exposure: tool.exposure,
        enabled: toolEnabled(module, tool),
        scopes: [...tool.scopes],
        inputSchema: entry ? jsonSchemaOf(entry.schema) : { type: "object" },
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

function okResult(value: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(value) }],
    structuredContent: value,
  };
}

/** The correlation label a log line carries for one credential. */
function actorLabel(caller: McpCaller): string {
  return caller.kind === "oauth" ? `oauth:${caller.userId}` : `${caller.kind}:${caller.keyId}`;
}

/** The rate-limit bucket of one credential: its key, or the OAuth token's user. */
function bucketOf(caller: McpCaller): string {
  return caller.kind === "oauth" ? `mcp:oauth:${caller.userId}` : `mcp:key:${caller.keyId}`;
}

/** A wrapper that does not match its own schema: the model gets the schema back. */
function invalidArguments(
  toolName: string,
  error: { flatten(): { formErrors: unknown; fieldErrors: unknown } },
  schema: ZodType,
  requestId: string,
): CallToolResult {
  return toolError(
    new DomainError("validation_failed", "Validation failed", {
      tool: toolName,
      schema: jsonSchemaOf(schema),
      ...error.flatten(),
    }),
    requestId,
  );
}

function callerIdentity(caller: McpCaller) {
  if (caller.kind === "service") {
    return { type: "service", id: caller.keyId, roles: [caller.roleCap] };
  }
  if (caller.kind === "oauth") {
    // An OAuth token always acts as its user, never as the client's app.
    return { type: "oauth", id: caller.userId, roles: ["user"], clientId: caller.clientId };
  }
  return { type: "delegated", id: caller.userId, roles: [caller.roleCap] };
}

function moduleSummary(module: McpModule) {
  return {
    slug: module.slug,
    name: module.name,
    description: module.description,
    questions: [...module.questions],
  };
}

function unknownTool(name: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: `Tool ${name} not found` }] };
}

/** Runs one `/mcp` platform tool; never registered on another plane. */
async function callPlatformTool(
  name: string,
  args: unknown,
  context: McpRequestContext,
  deps: McpHandlerDeps,
  rawIdempotencyKey: string | null,
): Promise<CallToolResult> {
  const spec = PLATFORM_TOOLS.find((candidate) => candidate.name === name);
  if (!spec) return unknownTool(name);
  const parsed = spec.schema.safeParse(args ?? {});
  if (!parsed.success) {
    return invalidArguments(name, parsed.error, spec.schema, context.requestId);
  }
  const data = parsed.data as Record<string, unknown>;

  switch (name) {
    case "me":
      return okResult({
        caller: callerIdentity(context.caller),
        modules: context.modules.map(moduleSummary),
      });
    case "list_modules":
      return okResult({ modules: context.modules.map(moduleSummary) });
    case "module_tools": {
      const module = context.modules.find((candidate) => candidate.slug === data.module);
      // Every cause (unknown, inactive, hidden, not granted) answers the same,
      // so the platform endpoint cannot be used to enumerate modules.
      if (!module) return toolError(new DomainError("not_found"), context.requestId);
      return okResult({ module: module.slug, tools: toolDescriptions(module, context.caller) });
    }
    case "module_call": {
      const module = context.modules.find((candidate) => candidate.slug === data.module);
      if (!module) return toolError(new DomainError("not_found"), context.requestId);
      const tool = module.tools.find((candidate) => candidate.name === data.tool);
      const entry = tool ? module.registry[tool.name] : undefined;
      // A tool the manifest does not declare, or one this deploy cannot run,
      // answers exactly like an unknown tool: never an existence hint.
      if (!tool || !entry) return unknownTool(String(data.tool));
      return callTool(
        { name: tool.name, module, tool, entry },
        data.arguments,
        context,
        deps,
        rawIdempotencyKey,
      );
    }
    default:
      return unknownTool(name);
  }
}

/**
 * Resolves a `tools/call` against the module endpoint's own catalogue. A name
 * this request did not register (unknown, hidden or revoked) answers the
 * standard unknown-tool error, never a 403 hint.
 */
async function callRoutedTool(
  name: string,
  args: unknown,
  context: McpRequestContext,
  deps: McpHandlerDeps,
  rawIdempotencyKey: string | null,
  prepared: readonly PreparedTool[],
): Promise<CallToolResult> {
  const routed = prepared.find((candidate) => candidate.name === name);
  if (!routed) return unknownTool(name);
  return callTool(routed, args, context, deps, rawIdempotencyKey);
}

/**
 * Runs one administration tool.
 *
 * Every call is audited with the `admin_actions` port: the row is claimed
 * before the use case and closed with its outcome, so a successful write always
 * has a row and a process that dies leaves `pending` evidence instead of a
 * silent gap. A validation failure closes the row as `denied`; a use case that
 * refuses (a missing role, a conflict) closes it as `denied`/`failed` with its
 * error code.
 *
 * A `write` runs inside `withIdempotency` with `endpoint = mcp/admin/<tool>`,
 * and the claim lives *inside* `invoke`: a retry that replays the stored answer
 * never reaches `claim` and therefore never records the same action twice.
 */
async function callAdminTool(
  name: string,
  args: unknown,
  context: McpRequestContext,
  deps: McpHandlerDeps,
  rawIdempotencyKey: string | null,
): Promise<CallToolResult> {
  const { requestId } = context;
  const admin = deps.admin;
  // The route's gate already refuses every non-service caller; this is the same
  // rule stated where the tools run, so the core server can never be mounted
  // without it.
  if (!admin || context.caller.kind !== "service") return unknownTool(name);
  const caller = context.caller;

  const spec = adminTool(caller, name);
  if (!spec) {
    // A tool that exists but is out of this key's reach answers exactly like an
    // unknown one — and the attempt is recorded, because a probe is evidence.
    const hidden = adminSpec(name);
    if (hidden) await recordRefusal(admin.actions, caller, requestId, hidden, args, "insufficient_scope", deps);
    return unknownTool(name);
  }

  const parsed = (spec.schema as ZodType).safeParse(args ?? {});
  if (!parsed.success) {
    await recordRefusal(admin.actions, caller, requestId, spec, args, "validation_failed", deps);
    return invalidArguments(name, parsed.error, spec.schema, requestId);
  }
  const data = parsed.data as Record<string, unknown>;

  /** Claim → run → close. The claim is inside the idempotent `invoke`. */
  const invoke = async (): Promise<Record<string, unknown>> => {
    const { id } = await admin.actions.claim({
      actorKind: caller.kind,
      actorId: caller.keyId,
      actorRole: caller.roleCap,
      action: spec.action,
      // A module action names the module it touched; the same key the target
      // carries, so "what happened to this module" is one index lookup.
      moduleKey: spec.targetKind === "module" ? (spec.targetOf?.(data) ?? null) : null,
      targetKind: spec.targetKind ?? null,
      targetId: spec.targetOf?.(data) ?? null,
      payloadHash: fingerprintOf(data),
      via: "mcp",
      requestId,
    });
    try {
      const result = await spec.run(data, { caller, requestId, deps: admin });
      await closeAction(admin.actions, id, "succeeded", spec.resultTarget?.(result) ?? null, null, requestId, deps);
      return result;
    } catch (error) {
      await closeAction(
        admin.actions,
        id,
        refusalOutcome(error),
        null,
        error instanceof DomainError ? error.code : "internal",
        requestId,
        deps,
      );
      throw error;
    }
  };

  try {
    const idempotencyKey = spec.kind === "write" ? parseIdempotencyKey(rawIdempotencyKey) : null;
    const structured =
      idempotencyKey && deps.idempotency
        ? await withIdempotency(
            deps.idempotency,
            {
              callerKind: "service",
              callerId: caller.keyId,
              endpoint: `mcp/admin/${spec.name}`,
              key: idempotencyKey,
            },
            data,
            invoke,
          )
        : await invoke();

    // Fire and forget, exactly like a module tool and the REST door: the answer
    // already exists and a slow publish must never block it.
    if (spec.kind === "write") {
      void Promise.resolve(deps.afterWrite?.()).catch(() => undefined);
    }
    return okResult(structured);
  } catch (error) {
    deps.logger?.({
      level: error instanceof DomainError ? "warn" : "error",
      requestId,
      message: "mcp tool failed",
      route: `mcp/admin/${name}`,
      status: error instanceof DomainError ? 400 : 500,
      code: error instanceof DomainError ? error.code : "internal",
      actor: `service:${caller.keyId}`,
      ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
    });
    return toolError(error, requestId);
  }
}

/** An authorization refusal is `denied`; any other use-case failure is `failed`. */
function refusalOutcome(error: unknown): AdminActionResolution {
  if (!(error instanceof DomainError)) return "failed";
  return error.code === "insufficient_scope" ||
    error.code === "unauthorized" ||
    error.code === "forbidden"
    ? "denied"
    : "failed";
}

/**
 * Closes one claimed row. A failure to close never touches the answer the caller
 * already earned: the row simply stays unresolved, which is the visible
 * evidence the protocol is designed to leave.
 */
async function closeAction(
  actions: AdminActionStore,
  id: string,
  outcome: AdminActionResolution,
  targetId: string | null,
  errorCode: string | null,
  requestId: string,
  deps: McpHandlerDeps,
): Promise<void> {
  try {
    // Only the fields this outcome has: the store/Database keeps the claim's
    // target when completion does not name one (`coalesce` in the adapter).
    await actions.complete(id, outcome, {
      ...(targetId ? { targetId } : {}),
      ...(errorCode ? { errorCode } : {}),
    });
  } catch (error) {
    deps.logger?.({
      level: "error",
      requestId,
      message: "admin action completion failed; the row stays unresolved",
      ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
    });
  }
}

/**
 * Records a call that never ran: arguments the schema refused, or a tool the
 * key may not use. Written and closed at once, so it never stays `pending`.
 */
async function recordRefusal(
  actions: AdminActionStore,
  caller: Extract<Caller, { kind: "service" }>,
  requestId: string,
  spec: AdminToolSpec,
  args: unknown,
  errorCode: string,
  deps: McpHandlerDeps,
): Promise<void> {
  try {
    const { id } = await actions.claim({
      actorKind: "service",
      actorId: caller.keyId,
      actorRole: caller.roleCap,
      action: spec.action,
      moduleKey: null,
      targetKind: spec.targetKind ?? null,
      targetId: null,
      payloadHash: fingerprintOf(args ?? {}),
      via: "mcp",
      requestId,
    });
    await actions.complete(id, "denied", { errorCode });
  } catch (error) {
    // An audit write that fails must not turn a refusal into a 500: the caller
    // gets the answer it earned, and the log records that the trail is missing.
    deps.logger?.({
      level: "error",
      requestId,
      message: "admin action refusal could not be recorded",
      code: errorCode,
      ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
    });
  }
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
  // An `admin` tool requires a role and is served by the admin plane only; the
  // platform and module endpoints never execute one, even if a call names it.
  if (tool.audience !== "user") {
    return unknownTool(routed.name);
  }

  const granted = mcpGrantedScopes(caller, module.key, access.scopes);
  if (!toolVisible(tool, access.mcp_exposed, granted)) {
    return unknownTool(routed.name);
  }

  // A no-argument tool may omit `arguments`; a required one still fails here.
  const parsed = (entry.schema as ZodType).safeParse(args ?? {});
  if (!parsed.success) {
    return invalidArguments(tool.name, parsed.error, entry.schema, requestId);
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
              callerKind: caller.kind === "service" ? "service" : "delegated",
              // A service key represents the instance; a delegated key and an
              // OAuth token represent their user, so the same user's retry
              // replays whichever credential it arrives with.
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

/** One bucket per credential, whatever endpoint or tool the call uses; null when allowed. */
async function checkMcpRateLimit(
  deps: McpHandlerDeps,
  caller: McpCaller,
  units: number,
  requestId: string,
): Promise<Response | null> {
  // The budget is the API-key budget (`rate_limit.api_key_per_min`), one bucket
  // per credential. The endpoint is deliberately not part of the key: `/mcp`,
  // `/mcp/notnow` and `/mcp/oweno` are three doors to the same key, and keying
  // by route tripled the budget the setting promises. `keyId` is unique across
  // service and delegated keys, so the kind is not needed either. An OAuth
  // token has no key id: its bucket is its user, so two clients of one person
  // share the budget instead of doubling it.
  // See docs/api/README.md §10.4.
  const limit = deps.rateLimitPerMinute
    ? await deps.rateLimitPerMinute()
    : MCP_RATE_LIMIT_PER_MINUTE;
  const result = await checkRateLimit(
    deps.rateLimitStorage,
    bucketOf(caller),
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
