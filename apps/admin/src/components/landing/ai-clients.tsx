"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Dialog } from "@/components/ui/dialog";
import {
  openSelection,
  switchVariant,
  type ClientId,
  type GuideClient,
  type GuideSelection,
} from "@/components/landing/ai-guide";

/** Dialog chrome, translated by the server so the client never bundles the dictionary. */
export interface GuideLabels {
  close: string;
  copy: string;
  copied: string;
  variants: string;
  address: string;
  disconnect: string;
}

interface AiClientsProps {
  clients: GuideClient[];
  mcpUrl: string;
  labels: GuideLabels;
}

/**
 * The client cards and the step-by-step dialog. It is the only interactive
 * part of the page: the rest stays a server component, so the cookie notice
 * keeps reading the request.
 */
export function AiClients({ clients, mcpUrl, labels }: AiClientsProps) {
  const [selection, setSelection] = useState<GuideSelection | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  // The native dialog owns the focus trap and the top layer; React only opens
  // and closes it, and hands the focus back to the card that opened it.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selection && !dialog.open) {
      const focused = document.activeElement;
      returnFocusRef.current = focused instanceof HTMLElement ? focused : null;
      dialog.showModal();
      dialog.focus();
    } else if (!selection && dialog.open) {
      dialog.close();
    }
  }, [selection]);

  function closeGuide() {
    setSelection(null);
  }

  function handleDialogClose() {
    setSelection(null);
    returnFocusRef.current?.focus();
    returnFocusRef.current = null;
  }

  return (
    <>
      <div className="client-grid">
        {clients.map((client) => (
          <button
            key={client.id}
            type="button"
            className="client-card"
            aria-haspopup="dialog"
            onClick={() => setSelection(openSelection(client.id))}
          >
            <span className="client-icon" aria-hidden="true">
              <ClientIcon id={client.id} />
            </span>
            <span className="client-text">
              <strong>{client.name}</strong>
              <span>{client.summary}</span>
            </span>
            <svg
              className="chev"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
        ))}
      </div>

      <AiClientGuide
        dialogRef={dialogRef}
        selection={selection}
        clients={clients}
        mcpUrl={mcpUrl}
        labels={labels}
        onClose={closeGuide}
        onDialogClose={handleDialogClose}
        onSelectVariant={(client, variant) =>
          setSelection((current) =>
            current && current.client === client ? switchVariant(current, variant) : current,
          )
        }
      />
    </>
  );
}

interface AiClientGuideProps {
  dialogRef: RefObject<HTMLDialogElement | null>;
  selection: GuideSelection | null;
  clients: GuideClient[];
  mcpUrl: string;
  labels: GuideLabels;
  onClose: () => void;
  onDialogClose: () => void;
  onSelectVariant: (client: ClientId, variant: number) => void;
}

/**
 * The step-by-step guide for one client. A native `<dialog>` with
 * `showModal()` traps the focus, closes on Escape and keeps the content in the
 * top layer; the backdrop click is the caller's decision.
 */
export function AiClientGuide({
  dialogRef,
  selection,
  clients,
  mcpUrl,
  labels,
  onClose,
  onDialogClose,
  onSelectVariant,
}: AiClientGuideProps) {
  const client = selection ? clients.find((entry) => entry.id === selection.client) : undefined;
  // "Copied" belongs to one client and variant: any other selection shows the
  // plain Copy label again, without an effect that would render twice.
  const [copiedSelection, setCopiedSelection] = useState<GuideSelection | null>(null);
  const copied = selection !== null && copiedSelection === selection;

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(mcpUrl);
      setCopiedSelection(selection);
    } catch {
      setCopiedSelection(null);
    }
  }

  return (
    <Dialog
      ref={dialogRef}
      labelledBy="ai-guide-title"
      className="ai-dialog"
      onClose={onDialogClose}
      onBackdropClick={onClose}
    >
      {client && selection ? (
        <>
          <header className="ai-dialog-head">
            <span className="client-icon" aria-hidden="true">
              <ClientIcon id={client.id} />
            </span>
            <h2 id="ai-guide-title">{client.title}</h2>
            <button
              type="button"
              className="ai-close"
              aria-label={labels.close}
              onClick={onClose}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </header>

          {client.variants.length > 1 ? (
            <div className="segmented ai-variants" role="group" aria-label={labels.variants}>
              {client.variants.map((variant, index) => (
                <button
                  key={variant.id}
                  type="button"
                  aria-pressed={index === selection.variant}
                  className={index === selection.variant ? "on" : undefined}
                  onClick={() => onSelectVariant(client.id, index)}
                >
                  {variant.label}
                </button>
              ))}
            </div>
          ) : null}

          <div className="ai-url">
            <div>
              <p>{labels.address}</p>
              <code>{mcpUrl}</code>
            </div>
            <button type="button" className="ai-copy" onClick={copyAddress}>
              {copied ? labels.copied : labels.copy}
            </button>
          </div>

          <ol className="ai-steps">
            {client.variants[selection.variant]?.steps.map((step) => (
              <li key={step.text}>
                {step.text}
                {step.code ? (
                  <pre className="ai-code">
                    <code>{step.code}</code>
                  </pre>
                ) : null}
              </li>
            ))}
          </ol>

          {client.note ? <p className="ai-note">{client.note}</p> : null}

          <Link className="ai-disconnect" href="/app/settings/connections">
            {labels.disconnect}
          </Link>
        </>
      ) : null}
    </Dialog>
  );
}

/** Monochrome client marks, drawn inline so they follow the text colour. */
function ClientIcon({ id }: { id: ClientId }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {id === "claude" ? (
        <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" />
      ) : null}
      {id === "chatgpt" ? (
        <>
          <path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.3 8.9 8.9 0 0 1-3.8-.8L4 21l1.9-4.6a8.1 8.1 0 0 1-.9-3.7A8.4 8.4 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5Z" />
          <path d="M8.6 11.5h.01M12.5 11.5h.01M16.4 11.5h.01" strokeWidth="2.2" />
        </>
      ) : null}
      {id === "gemini" ? (
        <>
          <path
            d="M12 2.5c.8 4.6 2 5.8 6.6 6.6-4.6.8-5.8 2-6.6 6.6-.8-4.6-2-5.8-6.6-6.6 4.6-.8 5.8-2 6.6-6.6Z"
            fill="currentColor"
            stroke="none"
          />
          <path d="M18 15.5c.4 2.2 1 2.8 3.2 3.2-2.2.4-2.8 1-3.2 3.2-.4-2.2-1-2.8-3.2-3.2 2.2-.4 2.8-1 3.2-3.2Z" fill="currentColor" stroke="none" />
        </>
      ) : null}
      {id === "opencode" ? (
        <>
          <rect x="3.5" y="5" width="17" height="14" rx="2" />
          <path d="m7.5 10 2.2 2-2.2 2M12.5 14h4" />
        </>
      ) : null}
      {id === "cursor" ? (
        <path d="M6 3.5 19 12l-5.8 1.5L10 20 6 3.5Z" />
      ) : null}
      {id === "other" ? (
        <>
          <path d="M9 3v5M15 3v5M7 8h10v4a5 5 0 0 1-10 0V8Z" />
          <path d="M12 17v4" />
        </>
      ) : null}
    </svg>
  );
}
