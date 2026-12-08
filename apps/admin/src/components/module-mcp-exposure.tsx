"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { setModuleMcpExposure } from "@/lib/module-mutations";
import type { MutationFailure } from "@/lib/mutation-result";
import {
  canChooseMcpExposure,
  mcpExposureFailureMessage,
  mcpExposureOptions,
  type ModuleMcpExposure,
  type ModuleMcpTool,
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

/**
 * The module's MCP surface: the tools it declares and the exposure ceiling the
 * instance grants them. The ceiling is not the tool list — the manifest decides
 * what exists and the ceiling decides how far a key can go; `read` hides and
 * blocks the module's write tools. A superadmin is the only role that may raise
 * the ceiling to `read_write`, and a refusal from the Core is shown, never
 * swallowed.
 */
export function ModuleMcpExposurePanel({
  moduleKey,
  exposure,
  canWrite,
  tools,
  messages,
}: {
  moduleKey: string;
  exposure: ModuleMcpExposure;
  /** Whether the session is a superadmin, the only role allowed `read_write`. */
  canWrite: boolean;
  tools: ModuleMcpTool[];
  messages: TranslationMap;
}) {
  const router = useRouter();
  const [value, setValue] = useState<ModuleMcpExposure>(exposure);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<MutationFailure | null>(null);
  const id = "module-mcp-exposure";

  async function change(next: ModuleMcpExposure) {
    const previous = value;
    setValue(next);
    setPending(true);
    setFailure(null);
    const result = await setModuleMcpExposure(moduleKey, next);
    setPending(false);
    if (!result.ok) {
      // The stored ceiling did not move: keep the selector on the real value.
      setValue(previous);
      setFailure(result);
      return;
    }
    router.refresh();
  }

  return (
    <section
      aria-labelledby="module-mcp-title"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <h2 id="module-mcp-title" className="text-sm font-semibold">
        {t("MCP", messages)}
      </h2>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold text-muted-foreground">{t("Tools", messages)}</h3>
        {tools.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t("This module declares no MCP tools.", messages)}
          </p>
        ) : (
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
                  <th scope="col" className="py-2 font-semibold">
                    {t("Scopes", messages)}
                  </th>
                </tr>
              </thead>
              <tbody>
                {tools.map((tool) => (
                  <tr key={tool.name} className="border-b border-border last:border-b-0">
                    <th scope="row" className="py-2 pr-3 text-left font-mono text-[11px] font-normal">
                      {tool.name}
                    </th>
                    <td className="py-2 pr-3">{t(KIND_LABELS[tool.kind], messages)}</td>
                    <td className="py-2 font-mono text-[11px] text-muted-foreground">
                      {tool.scopes.join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <h3 className="text-xs font-semibold text-muted-foreground">
          {t("Exposure ceiling", messages)}
        </h3>
        <p className="text-xs text-muted-foreground">
          {t(
            "The ceiling is the most a key can do with this module over MCP. The tools the module declares still decide what is available, and read hides its write tools.",
            messages,
          )}
        </p>
        <label htmlFor={id} className="flex flex-col gap-1 text-xs sm:max-w-60">
          <span className="font-semibold">{t("Exposure ceiling", messages)}</span>
          <select
            id={id}
            value={value}
            disabled={pending}
            onChange={(event) => void change(event.target.value as ModuleMcpExposure)}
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
        {!canWrite && (
          <p className="text-xs text-muted-foreground">
            {t("Only a superadmin can expose read and write access.", messages)}
          </p>
        )}
        {pending && <span className="text-xs text-muted-foreground">{t("Saving…", messages)}</span>}
        {failure && (
          <p role="alert" className="text-xs font-semibold text-destructive">
            {t(mcpExposureFailureMessage(failure), messages)}
          </p>
        )}
      </div>
    </section>
  );
}
