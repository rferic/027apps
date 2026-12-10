"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { setModuleMcpExposure, setModuleMcpOptionalTools } from "@/lib/module-mutations";
import type { MutationFailure } from "@/lib/mutation-result";
import {
  canChooseMcpExposure,
  combineMcpTools,
  mcpExposureFailureMessage,
  mcpExposureOptions,
  type ModuleMcpExposure,
  type ModuleMcpTool,
  type ModuleMcpToolExposure,
  type ModuleMcpToolGroups,
  type ModuleMcpToolState,
} from "@/lib/module-mcp";

const EXPOSURE_LABELS: Record<ModuleMcpExposure, string> = {
  none: "None",
  read: "Read",
  read_write: "Read and write",
};

const KIND_LABELS: Record<ModuleMcpTool["kind"], string> = {
  read: "Read",
  write: "Write",
};

const TOOL_EXPOSURE_LABELS: Record<ModuleMcpToolExposure, string> = {
  default: "Default",
  optional: "Optional",
};

function ToolTable({
  tools,
  canWrite,
  pendingTool,
  messages,
  onToggle,
}: {
  tools: ModuleMcpToolState[];
  canWrite: boolean;
  pendingTool: string | null;
  messages: TranslationMap;
  onToggle: (tool: ModuleMcpToolState, next: boolean) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <caption className="sr-only">{t("Tools", messages)}</caption>
        <thead>
          <tr className="border-b border-border text-muted-foreground">
            <th scope="col" className="py-2 pr-3 font-semibold">
              {t("Tool", messages)}
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold">
              {t("Kind", messages)}
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold">
              {t("Exposure", messages)}
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold">
              {t("Scopes", messages)}
            </th>
            <th scope="col" className="py-2 font-semibold">
              {t("Enabled", messages)}
            </th>
          </tr>
        </thead>
        <tbody>
          {tools.map((tool) => (
            <tr key={tool.name} className="border-b border-border last:border-b-0 align-top">
              <th scope="row" className="py-2 pr-3 text-left font-mono text-[11px] font-normal">
                {tool.name}
              </th>
              <td className="py-2 pr-3">{t(KIND_LABELS[tool.kind], messages)}</td>
              <td className="py-2 pr-3">{t(TOOL_EXPOSURE_LABELS[tool.exposure], messages)}</td>
              <td className="py-2 pr-3 font-mono text-[11px] text-muted-foreground">
                {tool.scopes.join(", ")}
              </td>
              <td className="py-2">
                {tool.exposure === "default" ? (
                  <span className="text-muted-foreground">{t("Visible always", messages)}</span>
                ) : (
                  <label
                    htmlFor={`module-mcp-tool-${tool.name}`}
                    className="flex items-center gap-2"
                  >
                    <input
                      id={`module-mcp-tool-${tool.name}`}
                      type="checkbox"
                      checked={tool.enabled}
                      disabled={!canWrite || pendingTool !== null}
                      onChange={(event) => onToggle(tool, event.target.checked)}
                      className="h-4 w-4 accent-accent"
                    />
                    <span className="sr-only">{tool.name}</span>
                  </label>
                )}
                {tool.enabled && !tool.exposed ? (
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    {t("Hidden while the ceiling is read-only", messages)}
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ToolGroups({
  groups,
  canWrite,
  pendingTool,
  messages,
  onToggle,
}: {
  groups: ModuleMcpToolGroups;
  canWrite: boolean;
  pendingTool: string | null;
  messages: TranslationMap;
  onToggle: (tool: ModuleMcpToolState, next: boolean) => void;
}) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold text-muted-foreground">{t("User tools", messages)}</h3>
        {groups.user.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t("This module declares no user tools.", messages)}
          </p>
        ) : (
          <ToolTable
            tools={groups.user}
            canWrite={canWrite}
            pendingTool={pendingTool}
            messages={messages}
            onToggle={onToggle}
          />
        )}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold text-muted-foreground">
          {t("Administration tools", messages)}
        </h3>
        {groups.admin.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t("This module declares no administration tools.", messages)}
          </p>
        ) : (
          <ToolTable
            tools={groups.admin}
            canWrite={canWrite}
            pendingTool={pendingTool}
            messages={messages}
            onToggle={onToggle}
          />
        )}
      </div>
    </>
  );
}

/**
 * The module's MCP surface: the tools it declares, split by who they are for,
 * and the two instance decisions. The switch on each optional tool says what is
 * visible by default; the ceiling says the most a key can do. They are not the
 * same thing: `read` still hides and blocks the module's write tools, and the
 * manifest still decides what exists. A superadmin is the only role that may
 * change either, and a refusal from the Core is shown, never swallowed.
 */
export function ModuleMcpExposurePanel({
  moduleKey,
  exposure,
  optionalEnabled = [],
  canWrite,
  tools,
  messages,
}: {
  moduleKey: string;
  exposure: ModuleMcpExposure;
  /** The optional tools the instance switched on; default tools ignore it. */
  optionalEnabled?: readonly string[];
  /** Whether the session is a superadmin, the only role allowed to change this. */
  canWrite: boolean;
  tools: ModuleMcpTool[];
  messages: TranslationMap;
}) {
  const router = useRouter();
  const [ceiling, setCeiling] = useState<ModuleMcpExposure>(exposure);
  const [enabled, setEnabled] = useState<string[]>(() => {
    const optional = new Set(
      tools.filter((tool) => tool.exposure === "optional").map((tool) => tool.name),
    );
    return optionalEnabled.filter((name) => optional.has(name)).sort();
  });
  const [pending, setPending] = useState(false);
  const [pendingTool, setPendingTool] = useState<string | null>(null);
  const [failure, setFailure] = useState<MutationFailure | null>(null);
  const exposureId = "module-mcp-exposure";

  async function changeCeiling(next: ModuleMcpExposure) {
    const previous = ceiling;
    setCeiling(next);
    setPending(true);
    setFailure(null);
    const result = await setModuleMcpExposure(moduleKey, next);
    setPending(false);
    if (!result.ok) {
      // The stored ceiling did not move: keep the selector on the real value.
      setCeiling(previous);
      setFailure(result);
      return;
    }
    router.refresh();
  }

  async function toggleTool(tool: ModuleMcpToolState, next: boolean) {
    const previous = enabled;
    const nextEnabled = (
      next ? [...previous, tool.name] : previous.filter((name) => name !== tool.name)
    ).sort();
    setEnabled(nextEnabled);
    setPendingTool(tool.name);
    setFailure(null);
    const result = await setModuleMcpOptionalTools(moduleKey, nextEnabled);
    setPendingTool(null);
    if (!result.ok) {
      // The stored list did not move: put the switch back where it was.
      setEnabled(previous);
      setFailure(result);
      return;
    }
    router.refresh();
  }

  const groups = combineMcpTools(tools, enabled, ceiling);

  return (
    <section
      aria-labelledby="module-mcp-title"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <h2 id="module-mcp-title" className="text-sm font-semibold">
        {t("MCP", messages)}
      </h2>

      <ToolGroups
        groups={groups}
        canWrite={canWrite}
        pendingTool={pendingTool}
        messages={messages}
        onToggle={(tool, next) => void toggleTool(tool, next)}
      />

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <h3 className="text-xs font-semibold text-muted-foreground">
          {t("Exposure ceiling", messages)}
        </h3>
        <p className="text-xs text-muted-foreground">
          {t(
            "The ceiling is the most a key can do with this module over MCP, so it says what the instance allows. The switch on each optional tool says what is visible by default; the ceiling still hides write tools when it is read.",
            messages,
          )}
        </p>
        <label htmlFor={exposureId} className="flex flex-col gap-1 text-xs sm:max-w-60">
          <span className="font-semibold">{t("Exposure ceiling", messages)}</span>
          <select
            id={exposureId}
            value={ceiling}
            disabled={pending || pendingTool !== null}
            onChange={(event) => void changeCeiling(event.target.value as ModuleMcpExposure)}
            className="min-h-10 w-full rounded-control border border-border bg-background px-2 text-sm"
          >
            {mcpExposureOptions().map((option) => (
              <option
                key={option}
                value={option}
                disabled={!canChooseMcpExposure(option, canWrite)}
              >
                {t(EXPOSURE_LABELS[option], messages)}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-muted-foreground">
          {t(
            "A ceiling of none exposes nothing; read allows only reading; read and write allows reading and writing.",
            messages,
          )}
        </p>
        {!canWrite && (
          <p className="text-xs text-muted-foreground">
            {t("Only a superadmin can change MCP exposure.", messages)}
          </p>
        )}
        {(pending || pendingTool !== null) && (
          <span className="text-xs text-muted-foreground">{t("Saving…", messages)}</span>
        )}
        {failure && (
          <p role="alert" className="text-xs font-semibold text-destructive">
            {t(mcpExposureFailureMessage(failure), messages)}
          </p>
        )}
      </div>
    </section>
  );
}
