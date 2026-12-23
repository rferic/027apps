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
import {
  ActionDock,
  ActionDockActions,
  ActionDockStart,
  DialogActions,
} from "@/components/ui/action-dock";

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
        className={primary ? "app-btn app-btn--primary" : "app-btn app-btn--ghost"}
      >
        {label}
      </button>
    </form>
  );
}

function TaskPrimaryAction({
  taskId,
  canClaim,
  canComplete,
  canReopen,
  claimAction,
  completeAction,
  reopenAction,
  labels,
}: {
  taskId: string;
  canClaim: boolean;
  canComplete: boolean;
  canReopen: boolean;
  claimAction: (formData: FormData) => void;
  completeAction: (formData: FormData) => void;
  reopenAction: (formData: FormData) => void;
  labels: TaskDetailLabels;
}) {
  if (canClaim) {
    return <ActionForm taskId={taskId} action={claimAction} label={labels.claim} primary />;
  }
  if (canComplete) {
    return (
      <ActionForm taskId={taskId} action={completeAction} label={labels.complete} primary />
    );
  }
  if (canReopen) {
    return <ActionForm taskId={taskId} action={reopenAction} label={labels.undo} primary />;
  }
  return null;
}

function TaskDeleteConfirm({
  taskId,
  groupId,
  action,
  labels,
  onCancel,
}: {
  taskId: string;
  groupId: string;
  action: (formData: FormData) => void;
  labels: TaskDetailLabels;
  onCancel: () => void;
}) {
  return (
    <div role="alertdialog" aria-label={labels.deleteConfirm} className="app-todo-confirm">
      <p className="app-todo-confirm-text">{labels.deleteConfirm}</p>
      <form action={action}>
        <input type="hidden" name="task" value={taskId} />
        <input type="hidden" name="group" value={groupId} />
        <DialogActions>
          <button type="button" className="app-btn app-btn--text" onClick={onCancel}>
            {labels.cancel}
          </button>
          <button type="submit" className="app-btn app-btn--danger">
            {labels.delete}
          </button>
        </DialogActions>
      </form>
    </div>
  );
}

/**
 * The task's own actions: claim a free one, complete it, release it back to the
 * list, undo a completion, delete it after a confirmation or leave. Each is a
 * server action and the page refreshes with its result; a delete returns to the
 * task's list, so «back» never lands on a row that no longer exists. Leaving
 * always goes to the task's list, not to «My tasks»: the list is its origin.
 * The dock separates delete at the start and keeps the primary action at the
 * far end, with the secondary actions grouped before it.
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
  const hasPrimary = canClaim || canComplete || canReopen;

  return (
    <div className="app-todo-detail-actions">
      {confirming ? (
        <TaskDeleteConfirm
          taskId={taskId}
          groupId={groupId}
          action={deleteAction}
          labels={labels}
          onCancel={() => setConfirming(false)}
        />
      ) : null}

      <ActionDock>
        <ActionDockStart>
          {canDelete ? (
            <button
              type="button"
              className="app-btn app-btn--danger-soft"
              aria-haspopup="dialog"
              onClick={() => setConfirming(true)}
            >
              {labels.delete}
            </button>
          ) : null}
        </ActionDockStart>
        <ActionDockActions>
          {canRelease ? (
            <ActionForm taskId={taskId} action={releaseAction} label={labels.release} />
          ) : null}
          <Link
            className={hasPrimary ? "app-btn app-btn--ghost" : "app-btn app-btn--primary"}
            href={backHref}
          >
            {labels.close}
          </Link>
          <TaskPrimaryAction
            taskId={taskId}
            canClaim={canClaim}
            canComplete={canComplete}
            canReopen={canReopen}
            claimAction={claimAction}
            completeAction={completeAction}
            reopenAction={reopenAction}
            labels={labels}
          />
        </ActionDockActions>
      </ActionDock>

      {failed ? (
        <p role="alert" className="app-form-error">
          {failureText(failed, labels)}
        </p>
      ) : null}
    </div>
  );
}
