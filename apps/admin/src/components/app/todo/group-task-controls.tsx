"use client";

import { useActionState, useState } from "react";
import {
  claimTaskAction,
  completeTaskAction,
  deleteTaskAction,
  reopenTaskAction,
  type TaskState,
} from "@/app/app/todo/actions";

import { DialogActions } from "@/components/ui/action-dock";

const INITIAL_STATE: TaskState = { status: "idle" };

export interface GroupTaskControlLabels {
  complete: string;
  reopen: string;
  claim: string;
  delete: string;
  deleteConfirm: string;
  cancel: string;
  failed: string;
  conflict: string;
}

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={14}
      height={14}
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m5 12 5 5 9-9" />
    </svg>
  );
}

/**
 * The left edge of a group's card: the holder completes or undoes on the spot,
 * everybody else sees a ring that is not theirs to press.
 */
export function GroupTaskState({
  taskId,
  done,
  enabled,
  labels,
}: {
  taskId: string;
  done: boolean;
  enabled: boolean;
  labels: GroupTaskControlLabels;
}) {
  const [completeState, completeAction] = useActionState(completeTaskAction, INITIAL_STATE);
  const [reopenState, reopenAction] = useActionState(reopenTaskAction, INITIAL_STATE);
  const failed = completeState.status === "error" || reopenState.status === "error";

  if (!enabled) {
    return (
      <span className="app-todo-state-form" aria-hidden="true">
        {done ? (
          <span className="app-todo-task-check">
            <CheckIcon />
          </span>
        ) : (
          <span className="app-todo-task-ring" />
        )}
      </span>
    );
  }

  return (
    <form action={done ? reopenAction : completeAction} className="app-todo-state-form">
      <input type="hidden" name="task" value={taskId} />
      <button
        type="submit"
        className="app-todo-task-state"
        aria-label={done ? labels.reopen : labels.complete}
      >
        {done ? (
          <span className="app-todo-task-check">
            <CheckIcon />
          </span>
        ) : (
          <span className="app-todo-task-ring" />
        )}
      </button>
      {failed ? (
        <span role="alert" className="app-todo-card-error">
          {labels.failed}
        </span>
      ) : null}
    </form>
  );
}

/** Right edge of a free task: the list offers it, the caller takes it. */
export function GroupTaskClaim({
  taskId,
  labels,
}: {
  taskId: string;
  labels: GroupTaskControlLabels;
}) {
  const [state, action] = useActionState(claimTaskAction, INITIAL_STATE);

  return (
    <div className="app-todo-taskaction-form">
      <form action={action}>
        <input type="hidden" name="task" value={taskId} />
        <button type="submit" className="app-todo-taskaction">
          {labels.claim}
        </button>
      </form>
      {state.status === "error" ? (
        <p role="alert" className="app-form-error">
          {state.failure === "conflict" ? labels.conflict : labels.failed}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The bin of a task. Only the holder deletes a pending one (or a free task is
 * nobody's, so it may go too); a done task only its holder. The confirmation
 * is a dialog, not a second tap on the same button.
 */
export function GroupTaskDelete({
  taskId,
  groupId,
  labels,
}: {
  taskId: string;
  groupId: string;
  labels: GroupTaskControlLabels;
}) {
  const [state, action] = useActionState(deleteTaskAction, INITIAL_STATE);
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <button
        type="button"
        className="app-todo-taskdelete"
        aria-label={labels.delete}
        aria-haspopup="dialog"
        onClick={() => setConfirming(true)}
      >
        🗑
      </button>
      {confirming ? (
        <div className="app-sheet-overlay">
          <button
            type="button"
            className="app-sheet-scrim"
            aria-label={labels.cancel}
            onClick={() => setConfirming(false)}
          />
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={labels.deleteConfirm}
            className="app-sheet-panel app-todo-confirm-panel"
          >
            <span className="app-sheet-handle" aria-hidden="true" />
            <p className="app-form-title">{labels.deleteConfirm}</p>
            <DialogActions>
              <button
                type="button"
                className="app-btn app-btn--text"
                onClick={() => setConfirming(false)}
              >
                {labels.cancel}
              </button>
              <form action={action}>
                <input type="hidden" name="task" value={taskId} />
                <input type="hidden" name="group" value={groupId} />
                <button type="submit" className="app-btn app-btn--danger">
                  {labels.delete}
                </button>
              </form>
            </DialogActions>
            {state.status === "error" ? (
              <p role="alert" className="app-form-error">
                {labels.failed}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
