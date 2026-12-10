import type { ModuleMcpExposure } from "@/lib/panel-modules";
import type { MutationFailure } from "@/lib/mutation-result";

/** Who the tool is for: the module endpoint (`user`) or the administration plane. */
export type ModuleMcpAudience = "user" | "admin";
/** `default` is always visible; `optional` is switched on per instance. */
export type ModuleMcpToolExposure = "default" | "optional";

/**
 * One MCP tool as the panel shows it: the manifest's `mcp_tools` entry, trimmed.
 * `audience` and `exposure` carry the manifest defaults when an older module
 * does not declare them.
 */
export interface ModuleMcpTool {
  name: string;
  kind: "read" | "write";
  /** The scopes the tool demands; the manifest already validates they exist. */
  scopes: string[];
  audience: ModuleMcpAudience;
  exposure: ModuleMcpToolExposure;
}

/** A tool plus the two decisions the instance owns: the switch and the ceiling. */
export interface ModuleMcpToolState extends ModuleMcpTool {
  /** `default` tools are always on; an `optional` one only when the instance enabled it. */
  enabled: boolean;
  /** Enabled and still allowed by the ceiling (`none` hides everything, `read` hides writes). */
  exposed: boolean;
}

/** The two lists the detail page renders, split by the manifest's `audience`. */
export interface ModuleMcpToolGroups {
  user: ModuleMcpToolState[];
  admin: ModuleMcpToolState[];
}

export type { ModuleMcpExposure };

const EXPOSURES: readonly ModuleMcpExposure[] = ["none", "read", "read_write"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

function readKind(value: unknown): ModuleMcpTool["kind"] | undefined {
  return value === "read" || value === "write" ? value : undefined;
}

function readScopes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((scope): scope is string => readString(scope) !== undefined);
}

function readAudience(value: unknown): ModuleMcpAudience {
  return value === "admin" ? "admin" : "user";
}

function readToolExposure(value: unknown): ModuleMcpToolExposure {
  return value === "optional" ? "optional" : "default";
}

/** One declared tool, or `null` when the panel cannot render it faithfully. */
function readMcpTool(entry: unknown): ModuleMcpTool | null {
  if (!isRecord(entry)) return null;
  const name = readString(entry.name);
  const kind = readKind(entry.kind);
  const scopes = readScopes(entry.scopes);
  if (!name || !kind || scopes.length === 0) return null;
  return {
    name,
    kind,
    scopes,
    audience: readAudience(entry.audience),
    exposure: readToolExposure(entry.exposure),
  };
}

/**
 * The tools a manifest declares. The page only sees a manifest the Core schema
 * accepted, but a tool the panel cannot render is dropped instead of shown as a
 * broken row: the table never invents a name, a kind or a scope. `audience` and
 * `exposure` fall back to the schema's own defaults.
 */
export function readMcpTools(value: unknown): ModuleMcpTool[] {
  if (!Array.isArray(value)) return [];
  const tools: ModuleMcpTool[] = [];
  for (const entry of value) {
    const tool = readMcpTool(entry);
    if (tool) tools.push(tool);
  }
  return tools;
}

/** Whether the instance ceiling lets a tool of this kind be called. */
function ceilingAllows(kind: ModuleMcpTool["kind"], ceiling: ModuleMcpExposure): boolean {
  if (ceiling === "none") return false;
  if (ceiling === "read") return kind === "read";
  return true;
}

/**
 * Combines the three sources of truth: the manifest decides which tools exist
 * and their exposure, `optionalEnabled` decides which optional ones the instance
 * switched on, and the ceiling decides how far any of them may go. A tool is
 * `enabled` when it is a default or the instance listed it, and `exposed` only
 * when it is also inside the ceiling. The two lists keep the manifest order.
 */
export function combineMcpTools(
  tools: readonly ModuleMcpTool[],
  optionalEnabled: readonly string[],
  ceiling: ModuleMcpExposure,
): ModuleMcpToolGroups {
  const switchedOn = new Set(optionalEnabled);
  const groups: ModuleMcpToolGroups = { user: [], admin: [] };
  for (const tool of tools) {
    const enabled = tool.exposure === "default" || switchedOn.has(tool.name);
    groups[tool.audience].push({
      ...tool,
      enabled,
      exposed: enabled && ceilingAllows(tool.kind, ceiling),
    });
  }
  return groups;
}

/**
 * Whether the session may pick an exposure. `read_write` is reserved for a
 * superadmin: the Core answers `insufficient_scope` for anyone else, so the
 * panel disables the option instead of offering a choice it knows will fail.
 */
export function canChooseMcpExposure(
  exposure: ModuleMcpExposure,
  canWrite: boolean,
): boolean {
  return exposure !== "read_write" || canWrite;
}

/** Every exposure, in the order the selector offers them. */
export function mcpExposureOptions(): readonly ModuleMcpExposure[] {
  return EXPOSURES;
}

/**
 * The message a refused save shows. Changing the ceiling or switching an
 * optional tool is a superadmin decision, so a role refusal is explained as
 * such instead of hidden behind the generic failure: the panel must not swallow
 * why the Core said no.
 */
export function mcpExposureFailureMessage(failure: MutationFailure): string {
  return failure.code === "insufficient_scope"
    ? "Only a superadmin can change MCP exposure."
    : "We couldn't save that change.";
}
