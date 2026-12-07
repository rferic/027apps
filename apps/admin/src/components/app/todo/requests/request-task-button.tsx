"use client";

import { useActionState } from "react";
import {
  requestTaskAction,
  type RequestState,
} from "@/app/app/todo/requests/actions";

const INITIAL_STATE: RequestState = { status: "idle" };

function SendIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={18}
      height={18}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m4 12 16-8-6 16-2-6-8-2Z" />
    </svg>
  );
}

export interface RequestTaskLabels {
  ask: string;
  asked: string;
  failed: string;
  exists: string;
  unavailable: string;
}

function failureText(state: RequestState, labels: RequestTaskLabels): string {
  if (state.failure === "exists") return labels.exists;
  if (state.failure === "unavailable") return labels.unavailable;
  return labels.failed;
}

/**
 * «Ask for it»: the 66 px action column of the task card. Asking twice is not
 * offered — once the request exists the column reads «Asked» instead of
 * sending the same call again.
 */
export function RequestTaskButton({
  taskId,
  labels,
}: {
  taskId: string;
  labels: RequestTaskLabels;
}) {
  const [state, action] = useActionState(requestTaskAction, INITIAL_STATE);

  if (state.status === "success") {
    return (
      <span className="app-todo-taskaction app-todo-taskaction--asked">
        <SendIcon />
        <span>{labels.asked}</span>
      </span>
    );
  }

  return (
    <form action={action} className="app-todo-taskaction-form">
      <input type="hidden" name="task" value={taskId} />
      <button type="submit" className="app-todo-taskaction">
        <SendIcon />
        <span>{labels.ask}</span>
      </button>
      {state.status === "error" ? (
        <span role="alert" className="app-form-error">
          {failureText(state, labels)}
        </span>
      ) : null}
    </form>
  );
}
