/**
 * MCP catalogue: which declared tools a caller may see and run.
 *
 * Two decisions live here and nowhere else:
 * - the instance ceiling (`mcp_exposed`): `none` hides the module, `read`
 *   hides every `write` tool;
 * - the caller's scopes: a delegated key only gets what its own module scopes
 *   allow (`todo:read` vs `todo:read_write`), exactly like the REST door.
 */

import type { Caller } from "../api/types";
import type { McpExposure, McpModule, McpToolDefinition, McpToolRegistry } from "./types";

/** Writes are the scopes the door classifies as mutations. */
export function isWriteScope(scope: string): boolean {
  return scope.endsWith(":write") || scope.endsWith(":read_write");
}

/**
 * The scopes a caller effectively holds for one module.
 *
 * A `027_svc_` key is instance administration: it is not grant-scoped the way a
 * person is, so it holds every scope its module declares, and `is_public` and
 * `user_modules` do not bound it. That is the door's reading too
 * (`authorizeRequest`: only a `delegated` key is narrowed), so a service key has
 * the same reach over MCP as over `/api/v1` — and it is still capped by the
 * module's `mcp_exposed` ceiling and by the module being `active`.
 *
 * A delegated key is narrowed by its own `todo:read` / `todo:read_write`, so a
 * read key can never exercise a write tool even when the module is exposed as
 * `read_write`.
 */
export function mcpGrantedScopes(
  caller: Caller,
  moduleKey: string,
  moduleScopes: readonly string[],
): readonly string[] {
  if (caller.kind !== "delegated") return moduleScopes;
  const readWrite = caller.scopes.includes(`${moduleKey}:read_write`);
  const read = readWrite || caller.scopes.includes(`${moduleKey}:read`);
  return moduleScopes.filter((scope) => (isWriteScope(scope) ? readWrite : read));
}

/** Every declared scope of the tool is held and the instance ceiling allows its kind. */
export function toolVisible(
  tool: McpToolDefinition,
  exposure: McpExposure,
  grantedScopes: readonly string[],
): boolean {
  if (exposure === "none") return false;
  if (tool.kind === "write" && exposure !== "read_write") return false;
  return tool.scopes.every((scope) => grantedScopes.includes(scope));
}

/**
 * The tools this request may advertise. A manifest tool without a registry
 * entry is a packaging bug: hiding it keeps `tools/list` honest (an advertised
 * tool that cannot run is worse than one that is missing).
 */
export function visibleTools(module: McpModule, caller: Caller): McpToolDefinition[] {
  const granted = mcpGrantedScopes(caller, module.key, module.scopes);
  return module.tools.filter(
    (tool) => module.registry[tool.name] !== undefined && toolVisible(tool, module.exposure, granted),
  );
}

/**
 * Aggregate names are `<slug>__<tool>`. Two modules already share names like
 * `groups_list`, and MCP tool names allow `_` but not `.`; the double
 * underscore keeps the endpoint prefix readable and collision-free.
 */
export function qualifiedToolName(slug: string, toolName: string): string {
  return `${slug}__${toolName}`;
}

/** True when a registry entry exists for every manifest tool (used by CI/tests). */
export function registryCoversTools(tools: readonly McpToolDefinition[], registry: McpToolRegistry): boolean {
  return tools.every((tool) => registry[tool.name] !== undefined);
}

/**
 * The declared tools this module cannot run, by name. A non-empty list is a
 * broken deploy: the server refuses to serve the endpoint instead of publishing
 * a catalogue that is missing tools nobody announced were missing.
 */
export function unimplementedTools(module: McpModule): string[] {
  return module.tools
    .filter((tool) => module.registry[tool.name] === undefined)
    .map((tool) => tool.name);
}
