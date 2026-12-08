"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  claimTaskAction,
  completeTaskAction,
  deleteTaskAction,
  releaseTaskAction,
  reopenTaskAction,
  type TaskState,
} from "@/app/app/todo/actions";

const INITIAL_STATE: TaskState = { status: "idle" };

export interface TaskDetailLabels {
  claim: string;
  complete: string;
  undo: string;
  release: string;
  delete: string;
  deleteConfirm: string;
  cancel: string;
  close: string;
  failed: string;
  conflict: string;
  seasonClosed: string;
}

function failureText(state: TaskState, labels: TaskDetailLabels): string {
  if (state.failure === "conflict") return labels.conflict;
  if (state.failure === "season_closed") return labels.seasonClosed;
  return labels.failed;
}

function ActionForm({
  taskId,
  action,
  label,
  primary,
}: {
  taskId: string;
  action: (formData: FormData) => void;
  label: string;
  primary?: boolean;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="task" value={taskId} />
      <button
        type="submit"
        className={`app-btn app-btn--block ${primary ? "app-btn--primary" : "app-btn--ghost"}`}
      >
        {label}
      </button>
    </form>
  );
}

/**
 * The task's own actions: claim a free one, complete it, release it back to the
 * list, undo a completion, delete it after a confirmation or leave. Each is a
 * server action and the page refreshes with its result; a delete returns to the
 * task's list, so «back» never lands on a row that no longer exists. Leaving
 * always goes to the task's list, not to «My tasks»: the list is its origin.
 */
export function TaskDetailActions({
  taskId,
  groupId,
  backHref,
  canClaim,
  canComplete,
  canReopen,
  canRelease,
  canDelete,
  labels,
}: {
  taskId: string;
  groupId: string;
  backHref: string;
  canClaim: boolean;
  canComplete: boolean;
  canReopen: boolean;
  canRelease: boolean;
  canDelete: boolean;
  labels: TaskDetailLabels;
}) {
  const [claimState, claimAction] = useActionState(claimTaskAction, INITIAL_STATE);
  const [completeState, completeAction] = useActionState(completeTaskAction, INITIAL_STATE);
  const [reopenState, reopenAction] = useActionState(reopenTaskAction, INITIAL_STATE);
  const [releaseState, releaseAction] = useActionState(releaseTaskAction, INITIAL_STATE);
  const [deleteState, deleteAction] = useActionState(deleteTaskAction, INITIAL_STATE);
  const [confirming, setConfirming] = useState(false);

  const failed =
    [claimState, completeState, reopenState, releaseState, deleteState].find(
      (state) => state.status === "error",
    ) ?? null;

  return (
    <div className="app-todo-detail-actions">
      {canClaim ? (
        <ActionForm taskId={taskId} action={claimAction} label={labels.claim} primary />
      ) : null}
      {canComplete ? (
        <ActionForm taskId={taskId} action={completeAction} label={labels.complete} primary />
      ) : null}
      {canRelease ? (
        <ActionForm taskId={taskId} action={releaseAction} label={labels.release} />
      ) : null}
      {canReopen ? (
        <ActionForm taskId={taskId} action={reopenAction} label={labels.undo} />
      ) : null}

      {canDelete ? (
        confirming ? (
          <div role="alertdialog" aria-label={labels.deleteConfirm} className="app-todo-confirm">
            <p className="app-todo-confirm-text">{labels.deleteConfirm}</p>
            <form action={deleteAction}>
              <input type="hidden" name="task" value={taskId} />
              <input type="hidden" name="group" value={groupId} />
              <button type="submit" className="app-btn app-btn--danger app-btn--block">
                {labels.delete}
              </button>
            </form>
            <button
              type="button"
              className="app-btn app-btn--ghost app-btn--block"
              onClick={() => setConfirming(false)}
            >
              {labels.cancel}
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="app-btn app-btn--ghost app-btn--block app-btn--danger"
            onClick={() => setConfirming(true)}
          >
            {labels.delete}
          </button>
        )
      ) : null}

      <Link className="app-btn app-btn--ghost app-btn--block" href={backHref}>
        {labels.close}
      </Link>
      {failed ? (
        <p role="alert" className="app-form-error">
          {failureText(failed, labels)}
        </p>
      ) : null}
    </div>
  );
}
