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
  DialogActions,
} from "@/components/ui/action-dock";

const INITIAL_STATE: DatesActionState = { status: "idle" };

/**
 * The event's actions for any audience of the event: edit, delete (with a
 * confirmation) and, for a participant, leave (also confirmed). The creator
 * never gets an enabled «Leave event»: the button is disabled and the domain
 * error `owner_cannot_leave` is shown beside it, matching the API and panel.
 * The dock keeps delete isolated at the start, the secondary actions grouped
 * before the primary edit at the far end.
 */
export function DatesDetailActions({
  eventId,
  editHref,
  isCreator,
  isParticipant,
  labels,
}: {
  eventId: string;
  editHref: string;
  isCreator: boolean;
  isParticipant: boolean;
  labels: DatesDetailLabels;
}) {
  const [deleteState, deleteAction] = useActionState(deleteEventAction, INITIAL_STATE);
  const [leaveState, leaveAction] = useActionState(leaveEventAction, INITIAL_STATE);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const failed = [deleteState, leaveState].find((state) => state.status === "error") ?? null;
  const failure = datesFailureText(failed?.failure, labels);

  return (
    <div className="app-dates-detail-actions">
      {confirmDelete ? (
        <div role="alertdialog" aria-label={labels.deleteConfirm} className="app-todo-confirm">
          <p className="app-todo-confirm-text">{labels.deleteConfirm}</p>
          <form action={deleteAction}>
            <input type="hidden" name="event" value={eventId} />
            <DialogActions>
              <button
                type="button"
                className="app-btn app-btn--text"
                onClick={() => setConfirmDelete(false)}
              >
                {labels.cancel}
              </button>
              <button type="submit" className="app-btn app-btn--danger">
                {labels.delete}
              </button>
            </DialogActions>
          </form>
        </div>
      ) : null}

      {confirmLeave ? (
        <div role="alertdialog" aria-label={labels.leaveConfirm} className="app-todo-confirm">
          <p className="app-todo-confirm-text">{labels.leaveConfirm}</p>
          <form action={leaveAction}>
            <input type="hidden" name="event" value={eventId} />
            <DialogActions>
              <button
                type="button"
                className="app-btn app-btn--text"
                onClick={() => setConfirmLeave(false)}
              >
                {labels.cancel}
              </button>
              <button type="submit" className="app-btn app-btn--danger">
                {labels.leave}
              </button>
            </DialogActions>
          </form>
        </div>
      ) : null}

      <ActionDock>
        <ActionDockStart>
          <button
            type="button"
            className="app-btn app-btn--danger-soft"
            aria-haspopup="dialog"
            onClick={() => setConfirmDelete(true)}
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
