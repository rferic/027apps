import type { McpToolRegistry } from "@027apps/core/mcp/types.js";
import { notnowToolRegistry } from "./notnow";
import { oweNoToolRegistry } from "./owe-no";

/** One module the instance serves over MCP, with its tool registry. */
export interface McpModuleDefinition {
  /** Technical key in `module_registry` (and the schema, package and settings). */
  readonly key: string;
  /** Public name in the URL (`/mcp/<slug>`), mirroring the REST route. */
  readonly slug: string;
  readonly registry: McpToolRegistry;
}

/**
 * The modules this instance exposes over MCP. `key` and `slug` differ when the
 * brand differs from the technical key (NotNow lives in `key: "todo"` and is
 * served at `/mcp/notnow`, exactly like `/api/v1/notnow`). A new module adds
 * one line here and one registry file next to this one.
 */
export const MCP_MODULES: readonly McpModuleDefinition[] = [
  { key: "todo", slug: "notnow", registry: notnowToolRegistry },
  { key: "owe-no", slug: "oweno", registry: oweNoToolRegistry },
];

/**
 * The module-level scopes an OAuth client may request, which are the same ones
 * a delegated API key carries: `<module key>:read` and `<module key>:read_write`.
 * The manifest's own scopes (`tasks:read`, `expenses:read_write`) are finer and
 * belong to the module; the token never needs them.
 */
export const MCP_SUPPORTED_SCOPES: readonly string[] = MCP_MODULES.flatMap((module) => [
  `${module.key}:read`,
  `${module.key}:read_write`,
]);

export function mcpModuleBySlug(slug: string): McpModuleDefinition | undefined {
  return MCP_MODULES.find((module) => module.slug === slug);
}
