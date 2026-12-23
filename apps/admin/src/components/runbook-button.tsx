"use client";

import { useState } from "react";

/** Fetches the generated runbook and copies it; nothing is rendered from it. */
export function RunbookButton({
  runId,
  label,
  copied,
  failed,
}: {
  runId: string;
  label: string;
  copied: string;
  failed: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      const response = await fetch(`/api/v1/backups/${runId}/runbook`);
      if (!response.ok) throw new Error("runbook");
      await navigator.clipboard.writeText(await response.text());
      setState("copied");
    } catch {
      setState("failed");
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      className="min-h-11 rounded-control border border-border px-3 text-xs font-semibold"
    >
      {state === "copied" ? copied : state === "failed" ? failed : label}
    </button>
  );
}
