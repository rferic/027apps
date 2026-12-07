"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  claimTaskAction,
  completeTaskAction,
  reopenTaskAction,
  type TaskState,
} from "@/app/app/todo/actions";

const INITIAL_STATE: TaskState = { status: "idle" };

export interface TaskDetailLabels {
  claim: string;
  complete: string;
  undo: string;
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
 * The task's own actions: claim a free one, complete it, undo a completion or
 * leave. Each is a server action and the page refreshes with its result.
 */
export function TaskDetailActions({
  taskId,
  canClaim,
  canComplete,
  canReopen,
  labels,
}: {
  taskId: string;
  canClaim: boolean;
  canComplete: boolean;
  canReopen: boolean;
  labels: TaskDetailLabels;
}) {
  const [claimState, claimAction] = useActionState(claimTaskAction, INITIAL_STATE);
  const [completeState, completeAction] = useActionState(completeTaskAction, INITIAL_STATE);
  const [reopenState, reopenAction] = useActionState(reopenTaskAction, INITIAL_STATE);

  const failed =
    [claimState, completeState, reopenState].find((state) => state.status === "error") ?? null;

  return (
    <div className="app-todo-detail-actions">
      {canClaim ? (
        <ActionForm taskId={taskId} action={claimAction} label={labels.claim} primary />
      ) : null}
      {canComplete ? (
        <ActionForm taskId={taskId} action={completeAction} label={labels.complete} primary />
      ) : null}
      {canReopen ? (
        <ActionForm taskId={taskId} action={reopenAction} label={labels.undo} />
      ) : null}
      <Link className="app-btn app-btn--ghost app-btn--block" href="/app/todo/my">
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
