"use client";

import { useState } from "react";
import type { DocumentNumberLabels, RevealDocumentNumberResult } from "@/lib/document-numbers";

/**
 * The PWA detail's masked number with an explicit reveal button: nothing is
 * fetched until the user taps it, and hiding drops the value from the screen.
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
    <div className="app-field">
      <span className="app-field-label">{labels.field}</span>
      <div className="app-title-row">
        <span className="app-member-note" aria-live="polite">
          {number ?? masked ?? labels.empty}
        </span>
        {masked !== null ? (
          <button type="button" className="app-btn app-btn--ghost" disabled={pending} onClick={toggle}>
            {number !== null ? labels.hide : labels.reveal}
          </button>
        ) : null}
      </div>
      {failed ? (
        <p role="alert" className="app-form-error">
          {labels.failed}
        </p>
      ) : null}
    </div>
  );
}
