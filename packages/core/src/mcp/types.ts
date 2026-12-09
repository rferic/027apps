/**
 * MCP domain types (sprint 24). The manifest is the source of truth for what a
 * module exposes (`mcp_tools`); the registry maps each declared tool to the
 * same use case and zod schema its REST route uses. Nothing here knows about
 * HTTP: the transport and the SDK live in `server.ts`.
 */

import type { ZodType } from "zod";
import type { Caller } from "../api/types";

/** Instance-level ceiling: `none` hides the module, `read` hides every write tool. */
export type McpExposure = "none" | "read" | "read_write";

/** A tool either reads or mutates; the ceiling and the annotations follow it. */
export type McpToolKind = "read" | "write";

/**
 * Who a tool is for. The admin plane is served apart and requires a role; a
 * module endpoint only ever serves `user` tools, whatever the manifest says.
 */
export type McpToolAudience = "user" | "admin";

/**
 * `default` is part of the module's curated catalogue and fills `tools/list`;
 * `optional` stays declared and is discovered with `module_tools`.
 */
export type McpToolExposure = "default" | "optional";

/** One entry of the module manifest's `mcp_tools`, already validated. */
export interface McpToolDefinition {
  readonly name: string;
  readonly kind: McpToolKind;
  readonly description: string;
  readonly scopes: readonly string[];
  readonly audience: McpToolAudience;
  readonly exposure: McpToolExposure;
}

/** What a tool handler receives: who called and which request to correlate. */
export interface McpToolContext {
  readonly caller: Caller;
  readonly requestId: string;
  readonly moduleKey: string;
}

/**
 * A declared tool wired to its implementation. The name, kind and scopes are
 * NOT repeated here: they come from the manifest, the single source of truth.
 * `schema` is the use case's own zod (advertised in `tools/list` and enforced
 * before `run`) and `run` is the domain function, never a second
 * implementation of it.
 */
export interface McpTool {
  readonly schema: ZodType;
  run(args: unknown, context: McpToolContext): Promise<unknown>;
}

/** Tool name → implementation, one registry per module package. */
export type McpToolRegistry = Readonly<Record<string, McpTool>>;

/**
 * One module as seen by a single MCP request: the manifest catalogue and its
 * registry, plus the exposure and scopes read from `module_registry` when the
 * request resolved its caller.
 */
export interface McpModule {
  readonly key: string;
  /** Public slug used in the URL and as the `<slug>_list_tools` prefix. */
  readonly slug: string;
  /** Human name from the manifest, shown by `list_modules`. */
  readonly name: string;
  /** One-line description from the manifest's `mcp` block (branding otherwise). */
  readonly description: string;
  /** Real questions the module answers, from the manifest's `mcp` block. */
  readonly questions: readonly string[];
  readonly exposure: McpExposure;
  readonly scopes: readonly string[];
  /**
   * Manifest names of the `optional` tools this instance switched on. An empty
   * list keeps the module endpoint at its curated `default` catalogue; a name
   * the manifest no longer declares is ignored.
   */
  readonly optionalToolsEnabled: readonly string[];
  readonly tools: readonly McpToolDefinition[];
  readonly registry: McpToolRegistry;
}

/**
 * An OAuth 2.1 access token accepted as a session: the user it was issued for,
 * the third-party client it was issued to and the module scopes it carries.
 */
export type McpOauthCaller = Extract<Caller, { kind: "oauth" }>;

/** A caller that may speak MCP: an API key or an OAuth token, never a browser session. */
export type McpCaller = Extract<Caller, { kind: "service" | "delegated" | "oauth" }>;
