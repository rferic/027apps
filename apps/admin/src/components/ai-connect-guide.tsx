"use client";

import { useEffect, useId, useReducer, useRef } from "react";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { AiProviderLogo } from "@/components/ai-provider-logo";
import { CloseIcon, ExternalLinkIcon } from "@/components/panel-icons";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { aiConnectGuide } from "@/lib/ai-connect-guide";
import { aiProviderMeta, type AiProviderId } from "@/lib/ai-providers";

const externalLinkClass =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control border border-border bg-muted px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export type ConnectGuideAction =
  | { type: "open"; provider: AiProviderId }
  | { type: "close" };

/** Open state of the tutorial: one provider's guide, or closed. */
export function connectGuideReducer(
  state: AiProviderId | null,
  action: ConnectGuideAction,
): AiProviderId | null {
  if (action.type === "open") return action.provider;
  return null;
}

/**
 * The step-by-step tutorial for one provider, in the same visual language as
 * the public /integrations/ai guide: logo tile, title, short summary, numbered
 * steps, optional note and a direct link to the provider's key console. The
 * native dialog supplies focus trapping, Escape and the top layer.
 */
export function AiConnectGuideDialog({
  provider,
  messages,
  onClose,
}: {
  provider: string | null;
  messages: TranslationMap;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = `ai-connect-guide-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const guide = provider ? aiConnectGuide(provider, messages) : null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (provider && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    } else if (!provider && dialog.open) {
      dialog.close();
    }
  }, [provider]);

  return (
    <Dialog
      ref={dialogRef}
      labelledBy={titleId}
      className="max-w-xl"
      onClose={onClose}
      onBackdropClick={onClose}
    >
      {guide ? (
        <>
          <header className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-card border border-border bg-background">
              <AiProviderLogo provider={guide.provider} className="h-6 w-6" />
            </span>
            <h2 id={titleId} className="min-w-0 flex-1 text-base font-bold">
              {guide.title}
            </h2>
            <button
              type="button"
              aria-label={t("Close", messages)}
              onClick={onClose}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control border border-border text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </header>

          <p className="mt-3 text-xs text-muted-foreground">{guide.summary}</p>

          <ol className="mt-4 flex flex-col gap-3">
            {guide.steps.map((step, index) => (
              <li key={step} className="relative pl-8 text-xs leading-relaxed text-muted-foreground">
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-0 flex h-5 w-5 items-center justify-center rounded-control bg-primary/10 text-[11px] font-semibold text-foreground"
                >
                  {index + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>

          {guide.note ? (
            <p className="mt-4 rounded-control border-l-2 border-accent bg-muted px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              {guide.note}
            </p>
          ) : null}

          <div className="mt-4 flex justify-end">
            <a
              href={guide.consoleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={externalLinkClass}
            >
              {guide.consoleLabel}
              <ExternalLinkIcon className="h-3.5 w-3.5" />
            </a>
          </div>
        </>
      ) : null}
    </Dialog>
  );
}

/**
 * "Cómo conectar" trigger that owns one provider's tutorial dialog. The form
 * and each connector card use it, so the key is never passed to the dialog.
 */
export function AiConnectGuideButton({
  provider,
  messages,
}: {
  provider: string;
  messages: TranslationMap;
}) {
  const [openProvider, dispatch] = useReducer(connectGuideReducer, null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const meta = aiProviderMeta(provider);

  if (!meta) return null;

  return (
    <>
      <Button
        ref={triggerRef}
        variant="secondary"
        className="min-h-11"
        aria-haspopup="dialog"
        aria-label={t("How to connect {provider}", messages, { provider: meta.label })}
        onClick={() => dispatch({ type: "open", provider: meta.id })}
      >
        {t("How to connect", messages)}
      </Button>
      <AiConnectGuideDialog
        provider={openProvider}
        messages={messages}
        onClose={() => {
          dispatch({ type: "close" });
          triggerRef.current?.focus();
        }}
      />
    </>
  );
}
