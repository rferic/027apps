import type { McpToolRegistry } from "@027apps/core/mcp/types.js";

/**
 * NotNow's MCP tools, keyed by the name `packages/todo/manifest.json` declares
 * in `mcp_tools`. Empty while the manifest declares none; the registry never
 * repeats the name, kind, description or scopes, so the manifest stays the
 * single source of truth.
 *
 * Adding one tool is one entry here plus one `mcp_tools` entry there, and the
 * entry mirrors the REST route at `apps/admin/src/app/api/v1/notnow/**`:
 *
 *   tool_name: {
 *     schema: theSameZodTheRouteUses,
 *     run: async (args, { caller }) => theSameDomainCallAsTheRoute(args, caller),
 *   },
 *
 * `run` may throw `DomainError` (or a module error mapped with `DomainError`);
 * the server turns it into `isError: true` with the code and the request id.
 */
export const notnowToolRegistry: McpToolRegistry = {};
