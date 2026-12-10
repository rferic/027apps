"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type RefObject } from "react";
import { ClientLogo, clientIconClass } from "@/components/landing/client-logo";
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
            <span className={clientIconClass(client.id)} aria-hidden="true">
              <ClientLogo id={client.id} />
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
            <span className={clientIconClass(client.id)} aria-hidden="true">
              <ClientLogo id={client.id} />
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

