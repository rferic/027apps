"use client";

import type { MouseEvent, ReactNode, Ref, SyntheticEvent } from "react";
import { cn } from "@/lib/cn";

export type DialogVariant = "default" | "fullscreen" | "wide";

/**
 * Contract of every modal in the panel. A native `<dialog>` supplies the focus
 * trap, Escape and the top layer without a dependency; the component owns the
 * one visual pattern (surface background, foreground text and backdrop token)
 * so no dialog can fall back to the UA's black `CanvasText` on a dark surface.
 *
 * The caller keeps the element with a ref: `showModal()` to open and `close()`
 * to dismiss. Dismissal through Escape (`onCancel`), `close` (`onClose`, used
 * to clear state) and backdrop clicks (`onBackdropClick`) stay under the
 * caller's control, so a pending request can block them.
 */
export interface DialogProps {
  /** Id of the element that names the dialog; prefer it over a raw label. */
  labelledBy: string;
  ref?: Ref<HTMLDialogElement>;
  onCancel?: (event: SyntheticEvent<HTMLDialogElement>) => void;
  onClose?: () => void;
  /** Fired when the backdrop — not the dialog box — is clicked. */
  onBackdropClick?: () => void;
  variant?: DialogVariant;
  className?: string;
  children: ReactNode;
}

const baseClasses =
  "m-auto max-h-[85vh] w-[calc(100vw-2rem)] max-w-md overflow-y-auto rounded-card border border-border bg-surface p-4 text-foreground backdrop:bg-foreground/40 sm:w-full";

const variantClasses: Record<DialogVariant, string> = {
  default: baseClasses,
  // Full-screen blocking overlay: the desktop panel centers its progress body
  // on an opaque surface while mobile and PWA fill the whole viewport.
  fullscreen:
    "fixed inset-0 m-0 h-[100dvh] max-h-none w-screen max-w-none overflow-y-auto border-0 bg-surface p-0 text-foreground backdrop:bg-foreground/60",
  // Large centered edit modal on desktop; on narrow viewports it fits with a
  // 1rem gutter and scrolls vertically without horizontal overflow.
  wide:
    "m-auto max-h-[90dvh] w-[calc(100vw-2rem)] max-w-3xl overflow-y-auto rounded-card border border-border bg-surface p-0 text-foreground backdrop:bg-foreground/50",
};

export function Dialog({
  labelledBy,
  ref,
  onCancel,
  onClose,
  onBackdropClick,
  variant = "default",
  className,
  children,
}: DialogProps) {
  function handleClick(event: MouseEvent<HTMLDialogElement>) {
    // The dialog box fills the top layer; a click whose target is the box
    // itself (never a child) means the backdrop was hit.
    if (event.target === event.currentTarget) onBackdropClick?.();
  }

  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      tabIndex={-1}
      onCancel={onCancel}
      onClose={onClose}
      onClick={onBackdropClick ? handleClick : undefined}
      className={cn(variantClasses[variant], className)}
    >
      {children}
    </dialog>
  );
}
