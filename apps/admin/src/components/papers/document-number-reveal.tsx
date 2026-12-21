"use client";

import { useState } from "react";
import type { DocumentNumberLabels, RevealDocumentNumberResult } from "@/lib/document-numbers";

const BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center rounded-control border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * Shows only the masked last four characters by default. The full number is
 * fetched only when the user asks for it, so opening a detail never requests
 * or caches the reveal (spec 2026-12-14 §8.5).
 */
export function DocumentNumberReveal({
  documentId,
  masked,
  labels,
  reveal,
}: {
  documentId: string;
  masked: string | null;
  labels: DocumentNumberLabels;
  reveal: (documentId: string) => Promise<RevealDocumentNumberResult>;
}) {
  const [number, setNumber] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);

  async function toggle() {
    if (number !== null) {
      setNumber(null);
      setFailed(false);
      return;
    }
    setPending(true);
    setFailed(false);
    try {
      const result = await reveal(documentId);
      if (result.ok) setNumber(result.number);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold">{labels.field}</span>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm tabular-nums" aria-live="polite">
          {number ?? masked ?? labels.empty}
        </span>
        {masked !== null ? (
          <button type="button" className={BUTTON_CLASS} disabled={pending} onClick={toggle}>
            {number !== null ? labels.hide : labels.reveal}
          </button>
        ) : null}
      </div>
      {failed ? (
        <p role="alert" className="text-xs font-semibold text-destructive">
          {labels.failed}
        </p>
      ) : null}
    </div>
  );
}
