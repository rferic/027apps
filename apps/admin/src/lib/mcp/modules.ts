import type { McpToolRegistry } from "@027apps/core/mcp/types.js";
import { datesToolRegistry } from "./dates";
import { financesToolRegistry } from "./finances";
import { notnowToolRegistry } from "./notnow";
import { oweNoToolRegistry } from "./owe-no";
import { papersToolRegistry } from "./papers";
import { routinesToolRegistry } from "./routines";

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
  { key: "finances", slug: "finances", registry: financesToolRegistry },
  { key: "dates", slug: "dates", registry: datesToolRegistry },
  { key: "papers", slug: "papers", registry: papersToolRegistry },
  { key: "routines", slug: "routines", registry: routinesToolRegistry },
];

export function mcpModuleBySlug(slug: string): McpModuleDefinition | undefined {
  return MCP_MODULES.find((module) => module.slug === slug);
}
