"use client";

import { useId, useRef } from "react";
import { useFormStatus } from "react-dom";

function ConfirmButton({ label, className }: { label: string; className: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`${className} disabled:opacity-60`}>
      {label}
    </button>
  );
}

/**
 * A destructive panel action behind a native `<dialog>`: focus trap, Escape
 * and focus return come from the browser, and the form only submits from
 * inside the confirmation. Shared by the Dates panel delete actions.
 */
export function ConfirmForm({
  action,
  fields,
  label,
  title,
  body,
  confirmLabel,
  cancelLabel,
  className = "",
  triggerClassName = "",
}: {
  action?: (formData: FormData) => void | Promise<void>;
  fields: Record<string, string>;
  label: string;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  className?: string;
  triggerClassName?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const titleId = `${id}-title`;
  const bodyId = `${id}-body`;

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className={`inline-flex min-h-11 items-center justify-center rounded-control border border-destructive/40 bg-background px-3 text-xs font-semibold text-destructive hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
        className="m-auto max-h-[85vh] w-[calc(100vw-2rem)] max-w-md overflow-y-auto rounded-card border border-border bg-surface p-4 text-foreground backdrop:bg-foreground/40"
      >
        <h2 id={titleId} className="text-sm font-bold">
          {title}
        </h2>
        <p id={bodyId} className="mt-1 text-xs text-muted-foreground">
          {body}
        </p>
        <form action={action} className="action-dialog-actions mt-4">
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="inline-flex min-h-11 items-center rounded-control px-3 text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {cancelLabel}
          </button>
          <ConfirmButton
            label={confirmLabel}
            className={`inline-flex min-h-11 items-center rounded-control px-3 text-xs font-semibold bg-destructive text-destructive-foreground ${triggerClassName}`}
          />
        </form>
      </dialog>
    </>
  );
}
