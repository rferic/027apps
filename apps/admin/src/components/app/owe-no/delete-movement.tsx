"use client";

import { useActionState, useEffect, useState } from "react";
import type { DeleteMovementState } from "@/app/app/owe-no/actions";

export interface DeleteMovementLabels {
  delete: string;
  title: string;
  note: string;
  cancel: string;
  failed: string;
}

const INITIAL: DeleteMovementState = { status: "idle" };

/**
 * Delete with a confirmation step, as the app's sheet asks before a movement
 * disappears. The write is soft: the history stops showing it and the shares
 * leave the balances, but the row and its audit stay.
 */
export function DeleteMovement({
  groupId,
  movementId,
  labels,
  action,
  onClose,
  onDeleted,
}: {
  groupId: string;
  movementId: string;
  labels: DeleteMovementLabels;
  action: (state: DeleteMovementState, formData: FormData) => Promise<DeleteMovementState>;
  onClose: () => void;
  /** A successful delete: the caller drops any locally loaded, now-stale page. */
  onDeleted?: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState(action, INITIAL);

  useEffect(() => {
    if (state.status !== "success") return;
    onDeleted?.();
    onClose();
  }, [state, onDeleted, onClose]);

  if (!confirming) {
    return (
      <button
        type="button"
        className="app-btn app-btn--danger app-delete-movement"
        onClick={() => setConfirming(true)}
      >
        {labels.delete}
      </button>
    );
  }

  return (
    <form action={formAction} className="app-delete-movement">
      <input type="hidden" name="group" value={groupId} />
      <input type="hidden" name="movement" value={movementId} />
      <p className="app-member-note">{labels.note}</p>
      {state.status === "error" ? (
        <p role="alert" className="app-form-error">
          {labels.failed}
        </p>
      ) : null}
      <div className="app-form-actions">
        <button type="button" className="app-btn app-btn--ghost" onClick={() => setConfirming(false)}>
          {labels.cancel}
        </button>
        <button type="submit" className="app-btn app-btn--danger" disabled={pending}>
          {labels.delete}
        </button>
      </div>
    </form>
  );
}
