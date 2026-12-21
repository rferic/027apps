"use client";

import { useState } from "react";

export interface DocumentNumberLabels {
  field: string;
  hint: string;
  reveal: string;
  hide: string;
  failed: string;
  empty: string;
}

export interface RevealNumberResult {
  ok: boolean;
  number?: string;
  code?: string;
}

const BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center rounded-control border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * Panel detail reveal: only the masked last four characters show by default.
 * The full number is requested from the server action only when the user asks,
 * so opening the detail never fetches or caches it.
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
  reveal?: (documentId: string) => Promise<RevealNumberResult>;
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
    if (!reveal) {
      setFailed(true);
      return;
    }
    setPending(true);
    setFailed(false);
    try {
      const result = await reveal(documentId);
      if (result.ok && typeof result.number === "string") setNumber(result.number);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5" data-document-number-reveal="true">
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
