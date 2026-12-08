import type { ModuleMcpExposure } from "@/lib/panel-modules";
import type { MutationFailure } from "@/lib/mutation-result";

/** One MCP tool as the panel shows it: the manifest's `mcp_tools` entry, trimmed. */
export interface ModuleMcpTool {
  name: string;
  kind: "read" | "write";
  /** The scopes the tool demands; the manifest already validates they exist. */
  scopes: string[];
}

export type { ModuleMcpExposure };

const EXPOSURES: readonly ModuleMcpExposure[] = ["none", "read", "read_write"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

/**
 * The tools a manifest declares. The page only sees a manifest the Core schema
 * accepted, but a tool the panel cannot render is dropped instead of shown as a
 * broken row: the table never invents a name, a kind or a scope.
 */
export function readMcpTools(value: unknown): ModuleMcpTool[] {
  if (!Array.isArray(value)) return [];
  const tools: ModuleMcpTool[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const name = readString(entry.name);
    const kind = entry.kind === "read" || entry.kind === "write" ? entry.kind : undefined;
    const scopes = Array.isArray(entry.scopes)
      ? entry.scopes.filter((scope): scope is string => readString(scope) !== undefined)
      : [];
    if (!name || !kind || scopes.length === 0) continue;
    tools.push({ name, kind, scopes });
  }
  return tools;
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
 * The message a refused save shows. A role refusal is explained as such instead
 * of hidden behind the generic failure: the panel must not swallow why the
 * Core said no.
 */
export function mcpExposureFailureMessage(failure: MutationFailure): string {
  return failure.code === "insufficient_scope"
    ? "Only a superadmin can expose read and write access."
    : "We couldn't save that change.";
}
