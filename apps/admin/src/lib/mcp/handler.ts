import { moduleMcpAccessForCaller } from "@027apps/core/modules/service.js";
import { validateManifest } from "@027apps/core/modules/manifest.js";
import { createPostgresIdempotencyStore } from "@027apps/core/api/idempotency.js";
import { mcpCaller } from "@027apps/core/mcp/auth.js";
import { JSON_RPC, mcpHttpError } from "@027apps/core/mcp/errors.js";
import { handleMcpRequest, mcpMethodNotAllowed } from "@027apps/core/mcp/server.js";
import type { McpModule } from "@027apps/core/mcp/types.js";
import type { Caller } from "@027apps/core/api/types.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { getInfra } from "@/lib/api/door";
import { loadModuleManifest } from "@/lib/modules";
import { loadApiKeyPerMinute } from "@/lib/mcp/limits";
import { MCP_MODULES, type McpModuleDefinition } from "./modules";

/**
 * The single entry point both MCP routes delegate to: resolve the caller with
 * the shared `resolveCaller`, resolve the modules this request may see, and
 * hand everything to the stateless core server. No MCP logic lives in a route
 * handler, so `/mcp` and `/mcp/<module>` cannot drift apart.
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

  const { pool, auth, deps } = await getInfra();
  const resolved = await mcpCaller(req, auth, requestId);
  if (!resolved.ok) return resolved.response;

  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      const result = await pool.query(sql, params);
      return { rows: result.rows as Record<string, unknown>[] };
    },
  };

  const definitions =
    slug === undefined ? MCP_MODULES : MCP_MODULES.filter((module) => module.slug === slug);

  let modules: McpModule[];
  try {
    modules = await resolveModules(definitions, resolved.caller, db);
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
  // server owns the answer so both routes and every test share one shape.

  return handleMcpRequest(
    req,
    {
      requestId,
      caller: resolved.caller,
      modules,
      endpoint: slug === undefined ? "mcp" : `mcp/${slug}`,
      aggregate: slug === undefined,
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
    },
  );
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
      exposure: access.mcp_exposed,
      scopes: access.scopes,
      tools: manifest.mcp_tools,
      registry: definition.registry,
    });
  }
  return modules;
}
