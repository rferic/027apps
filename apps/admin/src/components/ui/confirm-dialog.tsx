"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Dialog } from "./dialog";
import { DialogActions } from "./action-dock";

/**
 * A confirmation dialog with full modal semantics: the native `<dialog>`
 * supplies the focus trap, the top layer, Escape handling and focus return to
 * the trigger; this component owns the title/body/actions layout and blocks
 * dismissal while the action is pending. Confirm submits a form carrying the
 * hidden `fields` when `action` is given, or runs `onConfirm` for an imperative
 * caller.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel,
  pending = false,
  destructive = true,
  onCancel,
  onConfirm,
  action,
  fields,
  confirmTestId,
}: {
  open: boolean;
  title: ReactNode;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  pending?: boolean;
  destructive?: boolean;
  onCancel: () => void;
  onConfirm?: () => void;
  action?: (formData: FormData) => void;
  fields?: Record<string, string>;
  confirmTestId?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      if (typeof node.showModal === "function") node.showModal();
      else node.setAttribute("open", "");
    } else if (!open && node.open) {
      if (typeof node.close === "function") node.close();
      else node.removeAttribute("open");
    }
  }, [open]);

  const requestCancel = () => {
    if (!pending) onCancel();
  };

  const confirmClass = destructive
    ? "app-btn app-btn--danger"
    : "app-btn app-btn--primary";

  return (
    <Dialog
      ref={dialog}
      labelledBy={titleId}
      variant="default"
      className="app-confirm-dialog"
      onCancel={(event) => {
        event.preventDefault();
        requestCancel();
      }}
      onBackdropClick={requestCancel}
    >
      <h2 id={titleId} className="app-confirm-dialog-title">
        {title}
      </h2>
      {children ? <div className="app-confirm-dialog-body">{children}</div> : null}
      {onConfirm ? (
        <DialogActions>
          <button
            type="button"
            className="app-btn app-btn--text"
            onClick={requestCancel}
            disabled={pending}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={confirmClass}
            onClick={() => {
              if (!pending) onConfirm();
            }}
            disabled={pending}
            data-confirm-testid={confirmTestId}
          >
            {confirmLabel}
          </button>
        </DialogActions>
      ) : (
        <form action={action}>
          {Object.entries(fields ?? {}).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <DialogActions>
            <button
              type="button"
              className="app-btn app-btn--text"
              onClick={requestCancel}
              disabled={pending}
            >
              {cancelLabel}
            </button>
            <button
              type="submit"
              className={confirmClass}
              disabled={pending}
              data-confirm-testid={confirmTestId}
            >
              {confirmLabel}
            </button>
          </DialogActions>
        </form>
      )}
    </Dialog>
  );
}
