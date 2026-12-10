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
 * `read_write`. An OAuth token is narrowed exactly the same way: its `scope`
 * claim carries the same module-level scopes a delegated key does.
 */
export function mcpGrantedScopes(
  caller: Caller,
  moduleKey: string,
  moduleScopes: readonly string[],
): readonly string[] {
  if (caller.kind !== "delegated" && caller.kind !== "oauth") return moduleScopes;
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
 * The tools this request may discover: the module gate plus `audience: user`.
 * `optional` tools are included even when the instance has not switched them
 * on, so `module_tools` can show what exists; the ceiling, the caller's scopes
 * and the audience still bound the list. An `admin` tool needs a role and is
 * never served by the platform endpoint or a module endpoint.
 */
export function discoverableTools(module: McpModule, caller: Caller): McpToolDefinition[] {
  const granted = mcpGrantedScopes(caller, module.key, module.scopes);
  return module.tools.filter(
    (tool) =>
      module.registry[tool.name] !== undefined &&
      tool.audience === "user" &&
      toolVisible(tool, module.exposure, granted),
  );
}

/**
 * True when the module endpoint may serve this tool: a `default` tool is part
 * of the curated catalogue; an `optional` one only when the instance switched
 * it on for this module. A stale name in the instance list matches nothing.
 */
export function toolEnabled(module: McpModule, tool: McpToolDefinition): boolean {
  return tool.exposure === "default" || module.optionalToolsEnabled.includes(tool.name);
}

/**
 * The tools a module endpoint publishes in `tools/list`: the discoverable set
 * narrowed to what the catalogue serves — every `default` tool plus the
 * `optional` ones the instance enabled. Ceiling, scopes and audience already
 * applied in `discoverableTools`.
 */
export function visibleTools(module: McpModule, caller: Caller): McpToolDefinition[] {
  return discoverableTools(module, caller).filter((tool) => toolEnabled(module, tool));
}

/**
 * A module slug with a dash becomes the MCP-safe underscore form (`owe-no` →
 * `owe_no`), the same prefix a module already uses in its manifest tool names.
 */
export function toolPrefix(slug: string): string {
  return slug.replace(/-/g, "_");
}

/** `<slug>_list_tools`: the discovery tool a module endpoint adds. */
export function listToolsName(slug: string): string {
  return `${toolPrefix(slug)}_list_tools`;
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
