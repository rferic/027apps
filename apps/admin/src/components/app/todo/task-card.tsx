"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  completeTaskAction,
  reopenTaskAction,
  type TaskState,
} from "@/app/app/todo/actions";

const INITIAL_STATE: TaskState = { status: "idle" };

export interface TaskTag {
  text: string;
  tone?: "accent" | "warn" | "bad";
}

/** One row of «My tasks», already formatted by the server. */
export interface TaskRow {
  id: string;
  href: string;
  groupName: string;
  title: string;
  done: boolean;
  tags: readonly TaskTag[];
  canComplete: boolean;
  canReopen: boolean;
}

export interface TaskRowLabels {
  complete: string;
  reopen: string;
  failed: string;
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

function StateButton({
  row,
  action,
  label,
}: {
  row: TaskRow;
  action: (formData: FormData) => void;
  label: string;
}) {
  return (
    <form action={action} className="app-todo-state-form">
      <input type="hidden" name="task" value={row.id} />
      <button type="submit" className="app-todo-task-state" aria-label={label}>
        {row.done ? (
          <span className="app-todo-task-check">
            <CheckIcon />
          </span>
        ) : (
          <span className="app-todo-task-ring" />
        )}
      </button>
    </form>
  );
}

/**
 * The compact card of «My tasks». The state circle completes or undoes on the
 * spot; the body opens the task. The server action refreshes the route, so the
 * card changes without a page reload.
 */
export function TaskCard({ row, labels }: { row: TaskRow; labels: TaskRowLabels }) {
  const [completeState, completeAction] = useActionState(completeTaskAction, INITIAL_STATE);
  const [reopenState, reopenAction] = useActionState(reopenTaskAction, INITIAL_STATE);
  const failed =
    completeState.status === "error" || reopenState.status === "error" ? labels.failed : null;

  return (
    <li>
      <div className={`app-todo-task${row.done ? " app-todo-task--done" : ""}`}>
        {row.canComplete ? (
          <StateButton row={row} action={completeAction} label={labels.complete} />
        ) : row.canReopen ? (
          <StateButton row={row} action={reopenAction} label={labels.reopen} />
        ) : (
          <span className="app-todo-state-form" aria-hidden="true" />
        )}
        <Link className="app-todo-task-body" href={row.href}>
          <span className="app-todo-task-group">{row.groupName}</span>
          <span className="app-todo-task-title">{row.title}</span>
          {row.tags.length > 0 ? (
            <span className="app-todo-tags">
              {row.tags.map((tag, index) => (
                <span
                  key={`${tag.text}-${index}`}
                  className={`app-todo-tag${tag.tone ? ` app-todo-tag--${tag.tone}` : ""}`}
                >
                  {tag.text}
                </span>
              ))}
            </span>
          ) : null}
        </Link>
      </div>
      {failed ? (
        <p role="alert" className="app-form-error">
          {failed}
        </p>
      ) : null}
    </li>
  );
}
