import type { McpToolRegistry } from "@027apps/core/mcp/types.js";

/**
 * OweNo's MCP tools, keyed by the name `packages/owe-no/manifest.json` declares
 * in `mcp_tools`. Empty while the manifest declares none; see
 * `apps/admin/src/lib/mcp/notnow.ts` for the entry shape and the rule that the
 * tool reuses the REST route's zod and domain function.
 */
export const oweNoToolRegistry: McpToolRegistry = {};
