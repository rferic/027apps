"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  deleteEventAction,
  leaveEventAction,
  type DatesActionState,
} from "@/app/app/dates/actions";
import {
  datesFailureText,
  type DatesDetailLabels,
} from "@/lib/app/dates-labels";
import {
  ActionDock,
  ActionDockActions,
  ActionDockStart,
} from "@/components/ui/action-dock";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

const INITIAL_STATE: DatesActionState = { status: "idle" };

/**
 * The event's actions for any audience of the event: edit, delete (with a
 * confirmation) and, for a participant, leave (also confirmed). Both
 * confirmations are native modal dialogs with focus trap and return. The
 * creator never gets an enabled «Leave event»: the button is disabled and the
 * domain error `owner_cannot_leave` is shown beside it, matching the API and
 * panel. The dock keeps delete isolated at the start, the secondary actions
 * grouped before the primary edit at the far end.
 */
export function DatesDetailActions({
  eventId,
  editHref,
  contextFields,
  isCreator,
  isParticipant,
  labels,
}: {
  eventId: string;
  editHref: string;
  /** Hidden fields that keep the list tab and month after deleting or leaving. */
  contextFields?: Record<string, string>;
  isCreator: boolean;
  isParticipant: boolean;
  labels: DatesDetailLabels;
}) {
  const fields = { event: eventId, ...contextFields };
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteEventAction,
    INITIAL_STATE,
  );
  const [leaveState, leaveAction, leavePending] = useActionState(
    leaveEventAction,
    INITIAL_STATE,
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const failed = [deleteState, leaveState].find((state) => state.status === "error") ?? null;
  const failure = datesFailureText(failed?.failure, labels);

  return (
    <div className="app-dates-detail-actions">
      <ConfirmDialog
        open={confirmDelete}
        title={labels.deleteConfirm}
        confirmLabel={labels.delete}
        cancelLabel={labels.cancel}
        pending={deletePending}
        onCancel={() => setConfirmDelete(false)}
        action={deleteAction}
        fields={fields}
      />

      <ConfirmDialog
        open={confirmLeave}
        title={labels.leaveConfirm}
        confirmLabel={labels.leave}
        cancelLabel={labels.cancel}
        pending={leavePending}
        onCancel={() => setConfirmLeave(false)}
        action={leaveAction}
        fields={fields}
      />

      <ActionDock>
        <ActionDockStart>
          <button
            type="button"
            className="app-btn app-btn--danger-soft"
            aria-haspopup="dialog"
            onClick={() => setConfirmDelete(true)}
            disabled={deletePending}
          >
            {labels.delete}
          </button>
        </ActionDockStart>
        <ActionDockActions>
          {isCreator ? (
            <span className="app-dates-leave">
              <button
                type="button"
                disabled
                aria-disabled="true"
                title={labels.ownerCannotLeave}
                className="app-btn app-btn--ghost"
              >
                {labels.leave}
              </button>
            </span>
          ) : isParticipant ? (
            <button
              type="button"
              className="app-btn app-btn--ghost"
              onClick={() => setConfirmLeave(true)}
              disabled={leavePending}
            >
              {labels.leave}
            </button>
          ) : null}
          <Link className="app-btn app-btn--primary" href={editHref}>
            {labels.edit}
          </Link>
        </ActionDockActions>
      </ActionDock>

      {isCreator ? (
        <p role="alert" data-code="owner_cannot_leave" className="app-form-error">
          {labels.ownerCannotLeave}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="app-form-error">
          {failure}
        </p>
      ) : null}
    </div>
  );
}
