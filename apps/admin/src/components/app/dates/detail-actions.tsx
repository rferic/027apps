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

const INITIAL_STATE: DatesActionState = { status: "idle" };

/**
 * The event's actions for any audience of the event: edit, delete (with a
 * confirmation) and, for a participant, leave (also confirmed). The creator
 * never gets an enabled «Leave event»: the button is disabled and the domain
 * error `owner_cannot_leave` is shown beside it, matching the API and panel.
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
      <div className="app-dates-action-row">
        <Link className="app-btn app-btn--ghost" href={editHref}>
          {labels.edit}
        </Link>
        {confirmDelete ? (
          <div role="alertdialog" aria-label={labels.deleteConfirm} className="app-todo-confirm">
            <p className="app-todo-confirm-text">{labels.deleteConfirm}</p>
            <form action={deleteAction}>
              <input type="hidden" name="event" value={eventId} />
              <button type="submit" className="app-btn app-btn--danger app-btn--block">
                {labels.delete}
              </button>
            </form>
            <button
              type="button"
              className="app-btn app-btn--ghost app-btn--block"
              onClick={() => setConfirmDelete(false)}
            >
              {labels.cancel}
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="app-btn app-btn--ghost app-dates-danger"
            onClick={() => setConfirmDelete(true)}
          >
            {labels.delete}
          </button>
        )}
      </div>

      {isCreator ? (
        <div className="app-dates-leave">
          <button
            type="button"
            disabled
            aria-disabled="true"
            title={labels.ownerCannotLeave}
            className="app-btn app-btn--ghost"
          >
            {labels.leave}
          </button>
          <p role="alert" data-code="owner_cannot_leave" className="app-form-error">
            {labels.ownerCannotLeave}
          </p>
        </div>
      ) : isParticipant ? (
        confirmLeave ? (
          <div role="alertdialog" aria-label={labels.leaveConfirm} className="app-todo-confirm">
            <p className="app-todo-confirm-text">{labels.leaveConfirm}</p>
            <form action={leaveAction}>
              <input type="hidden" name="event" value={eventId} />
              <button type="submit" className="app-btn app-btn--ghost app-btn--block">
                {labels.leave}
              </button>
            </form>
            <button
              type="button"
              className="app-btn app-btn--ghost app-btn--block"
              onClick={() => setConfirmLeave(false)}
            >
              {labels.cancel}
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="app-btn app-btn--ghost app-btn--block"
            onClick={() => setConfirmLeave(true)}
          >
            {labels.leave}
          </button>
        )
      ) : null}

      {failure ? (
        <p role="alert" className="app-form-error">
          {failure}
        </p>
      ) : null}
    </div>
  );
}
