import { moduleMcpAccessForCaller } from "@027apps/core/modules/service.js";
import { validateManifest } from "@027apps/core/modules/manifest.js";
import { createPostgresIdempotencyStore } from "@027apps/core/api/idempotency.js";
import type { LogEntry } from "@027apps/core/api/types.js";
import { mcpCaller } from "@027apps/core/mcp/auth.js";
import { JSON_RPC, mcpHttpError } from "@027apps/core/mcp/errors.js";
import { oauthGrantScopes } from "@027apps/core/mcp/grants.js";
import {
  handleMcpRequest,
  mcpMethodNotAllowed,
  type McpPlane,
  type McpServerIcon,
} from "@027apps/core/mcp/server.js";
import type { McpCaller, McpModule } from "@027apps/core/mcp/types.js";
import type { Caller } from "@027apps/core/api/types.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { getInfra } from "@/lib/api/door";
import { loadModuleManifest } from "@/lib/modules";
import { adminMcpDeps } from "@/lib/mcp/admin-deps";
import { loadApiKeyPerMinute } from "@/lib/mcp/limits";
import { oauthVerifier, resourceMetadataUrl } from "@/lib/mcp/oauth";
import { MCP_MODULES, type McpModuleDefinition } from "./modules";

/**
 * The single entry point both MCP routes delegate to: resolve the caller with
 * the shared `resolveCaller`, resolve the modules this request may see, and
 * hand everything to the stateless core server. No MCP logic lives in a route
 * handler, so `/mcp`, `/mcp/<module>` and `/mcp/admin` cannot drift apart.
 *
 * The three write-side pieces are the door's own, not copies: `maintenanceMode`
 * (503 `maintenance`), `afterWrite` (outbox publication) and `rateLimitStorage`
 * come from the same `DoorDeps` instance `/api/v1` uses, and the idempotency
 * store is the shared Core adapter over the same contract.
 */
export async function handleMcpRoute(req: Request, slug?: string): Promise<Response> {
  const requestId = crypto.randomUUID();
  // Stateless has no standalone SSE stream and no session to delete.
  if (req.method !== "POST") return mcpMethodNotAllowed(requestId);

  const { pool, auth, deps, profiles } = await getInfra();
  // OAuth is the second credential beside the API key: the verifier proves the
  // token and the same gate below bounds what it reaches. The metadata URL lets
  // a 401 tell an MCP client where to authorize.
  const resolved = await mcpCaller(req, auth, requestId, {
    oauth: oauthVerifier(),
    resourceMetadata: resourceMetadataUrl(req, slug),
    profiles,
  });
  if (!resolved.ok) return resolved.response;

  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      const result = await pool.query(sql, params);
      return { rows: result.rows as Record<string, unknown>[] };
    },
  };

  // The token proves who and which client; the grant says what that client may
  // do. Resolved on every request, so disconnecting a client takes effect at
  // once instead of when the JWT expires.
  const caller = await callerWithGrant(resolved.caller, db, deps.logger, requestId);

  const plane = planeOf(slug);
  // The admin plane requires an instance key with an administration role. Any
  // other caller gets the same 404 a hidden module gets: the plane exists, but
  // a caller without the role learns nothing from the answer.
  const refused = adminRefusal(caller, plane, requestId);
  if (refused) return refused;

  const definitions = definitionsFor(plane, slug);

  let modules: McpModule[];
  try {
    modules = plane === "admin" ? [] : await resolveModules(definitions, caller, db);
  } catch (error) {
    deps.logger({
      level: "error",
      requestId,
      message: "mcp module resolution failed",
      route: slug === undefined ? "POST /mcp" : `POST /mcp/${slug}`,
      ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
    });
    return mcpHttpError({
      status: 500,
      code: JSON_RPC.internalError,
      message: "Internal server error",
      requestId,
    });
  }

  // Same body for unknown, inactive, not exposed and not granted: a module's
  // existence is never confirmed to a caller that cannot use it. The core
  // server owns the answer so every plane and every test share one shape.
  // A slug no module owns has no catalogue at all, and the old URL of a renamed
  // module (`/mcp/owe-no`) must not read as an empty catalogue either: both get
  // the same uniform 404 as the admin plane without a role.
  const absent = absentModuleRefusal(plane, modules, requestId);
  if (absent) return absent;

  return handleMcpRequest(
    req,
    {
      requestId,
      caller,
      modules,
      endpoint: endpointOf(slug),
      plane,
    },
    {
      rateLimitStorage: deps.rateLimitStorage,
      moduleAccess: (caller: Caller, key: string) => moduleMcpAccessForCaller({ db }, caller, key),
      logger: deps.logger,
      // The door's own reader and publisher: MCP never re-implements them.
      maintenanceMode: deps.maintenanceMode,
      afterWrite: deps.afterWrite,
      // `rate_limit.api_key_per_min`, never a constant in the server.
      rateLimitPerMinute: () => loadApiKeyPerMinute(db),
      idempotency: createPostgresIdempotencyStore(db),
      // Only the admin plane needs the use cases and the audit trail; every
      // other plane keeps its lighter wiring.
      ...(await planeWiring(plane, db)),
      // Absolute URLs: the client fetches them, so they name this instance's
      // own origin, never a hardcoded domain shared with a fork.
      icons: () => serverIcons(publicOrigin(req)),
    },
  );
}

/**
 * The deps only one plane needs. Kept out of `handleMcpRoute` so the route's
 * own flow (auth, gate, resolution, delegation) stays readable.
 */
async function planeWiring(
  plane: McpPlane,
  db: QueryClient,
): Promise<{ admin?: Awaited<ReturnType<typeof adminMcpDeps>> }> {
  if (plane !== "admin") return {};
  return { admin: await adminMcpDeps(db) };
}

/**
 * The origin this instance answers on, for the files a client fetches:
 * `MCP_PUBLIC_URL` wins when a proxy hides the real host (the same variable
 * `originFromRequestHeaders` documents), otherwise the request's own origin.
 */
function publicOrigin(req: Request): string {
  const configured = process.env.MCP_PUBLIC_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  try {
    return new URL(req.url).origin;
  } catch {
    return "https://027apps.ericrf.com";
  }
}

/**
 * The mark the app already serves: the raster for avatars (clients that want a
 * fixed size) and the SVG for anything that can scale it. The heartbeat, never
 * the "027" wordmark, which is unreadable at avatar size.
 */
function serverIcons(origin: string): McpServerIcon[] {
  return [
    { src: `${origin}/icon.png`, mimeType: "image/png", sizes: ["512x512"] },
    { src: `${origin}/icon.svg`, mimeType: "image/svg+xml", sizes: ["any"] },
  ];
}

/** The route this request arrived on, spelled the way logs and tests name it. */
function endpointOf(slug: string | undefined): string {
  return slug === undefined ? "mcp" : `mcp/${slug}`;
}

/**
 * What an OAuth client may do over MCP: the active grant, read on every
 * request. The token only proves `sub` + `client_id`; its `scope` claim is not
 * authority. No grant, a revoked one, or an unreadable table means no module
 * access — never a 500: the platform plane still identifies the caller.
 */
async function callerWithGrant(
  caller: McpCaller,
  db: QueryClient,
  logger: (entry: LogEntry) => void,
  requestId: string,
): Promise<McpCaller> {
  if (caller.kind !== "oauth") return caller;
  try {
    const scopes = await oauthGrantScopes(db, caller.userId, caller.clientId);
    return { ...caller, scopes };
  } catch (error) {
    logger({
      level: "warn",
      requestId,
      message: "oauth grant read failed; treating it as no module access",
      ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
    });
    return { ...caller, scopes: [] };
  }
}

/** `/mcp` is the platform plane; `/mcp/admin` is administration; the rest is one module. */
function planeOf(slug: string | undefined): McpPlane {
  if (slug === undefined) return "platform";
  return slug === "admin" ? "admin" : "module";
}

/** The modules one endpoint resolves: all of them, one by slug, or none. */
function definitionsFor(plane: McpPlane, slug: string | undefined): readonly McpModuleDefinition[] {
  if (plane === "platform") return MCP_MODULES;
  if (plane === "module") return MCP_MODULES.filter((module) => module.slug === slug);
  return [];
}

/** The uniform 404 a caller without an administration role gets on `/mcp/admin`. */
function adminRefusal(caller: McpCaller, plane: McpPlane, requestId: string): Response | null {
  if (plane !== "admin" || canAdministrate(caller)) return null;
  return mcpHttpError({
    status: 404,
    code: JSON_RPC.methodNotFound,
    message: "Not found",
    requestId,
  });
}

/**
 * The same uniform 404 every "this address serves nothing" answer shares: the
 * old URL of a renamed module (`/mcp/owe-no`), a name that never existed
 * (`/mcp/nope`), and a module the caller cannot see all answer identically. A
 * stale client link is told the address is wrong instead of being handed an
 * empty catalogue and concluding the module has no tools.
 */
function absentModuleRefusal(
  plane: McpPlane,
  modules: readonly McpModule[],
  requestId: string,
): Response | null {
  if (plane !== "module" || modules.length > 0) return null;
  return mcpHttpError({
    status: 404,
    code: JSON_RPC.methodNotFound,
    message: "Not found",
    requestId,
  });
}

/**
 * The admin plane is instance administration: a service key (`027_svc_`) and an
 * administration role. A delegated key or an OAuth token never acts as the
 * instance; a role cap or a client grant alone does not promote it.
 */
function canAdministrate(caller: McpCaller): boolean {
  return caller.kind === "service" && (caller.roleCap === "admin" || caller.roleCap === "super_admin");
}

/**
 * Reads each module's access and manifest catalogue. The manifest is validated
 * again here (installing already did): a package whose manifest does not match
 * its registry key is a broken deploy, not a caller error.
 */
async function resolveModules(
  definitions: readonly McpModuleDefinition[],
  caller: Caller,
  db: QueryClient,
): Promise<McpModule[]> {
  const modules: McpModule[] = [];
  for (const definition of definitions) {
    const access = await moduleMcpAccessForCaller({ db }, caller, definition.key);
    if (!access || access.mcp_exposed === "none") continue;

    const manifest = validateManifest(await loadModuleManifest(definition.key));
    if (manifest.key !== definition.key) {
      throw new Error(`module package ${definition.key} exposes manifest ${manifest.key}`);
    }

    modules.push({
      key: definition.key,
      slug: definition.slug,
      name: manifest.name,
      description: manifest.mcp?.description ?? manifest.branding.description,
      questions: manifest.mcp?.questions ?? [],
      exposure: access.mcp_exposed,
      scopes: access.scopes,
      optionalToolsEnabled: access.mcp_tools_optional_enabled,
      tools: manifest.mcp_tools,
      registry: definition.registry,
    });
  }
  return modules;
}
