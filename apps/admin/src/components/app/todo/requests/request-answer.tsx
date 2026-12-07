"use client";

import { useActionState } from "react";
import {
  acceptRequestAction,
  denyRequestAction,
  type RequestState,
} from "@/app/app/todo/requests/actions";

const INITIAL_STATE: RequestState = { status: "idle" };

export interface RequestAnswerLabels {
  accept: string;
  deny: string;
  failed: string;
  expired: string;
  notAssignee: string;
}

function failureText(state: RequestState, labels: RequestAnswerLabels): string {
  if (state.failure === "expired") return labels.expired;
  if (state.failure === "not_assignee") return labels.notAssignee;
  return labels.failed;
}

/**
 * The holder's two answers. Each is its own server action: accepting hands the
 * task over and denying keeps it, and the page refreshes with the new state of
 * the row (and of the requester's «I asked»).
 */
export function RequestAnswer({
  requestId,
  labels,
}: {
  requestId: string;
  labels: RequestAnswerLabels;
}) {
  const [acceptState, acceptAction] = useActionState(acceptRequestAction, INITIAL_STATE);
  const [denyState, denyAction] = useActionState(denyRequestAction, INITIAL_STATE);
  const failed =
    acceptState.status === "error"
      ? failureText(acceptState, labels)
      : denyState.status === "error"
        ? failureText(denyState, labels)
        : null;

  return (
    <>
      <form action={acceptAction}>
        <input type="hidden" name="request" value={requestId} />
        <button type="submit" className="app-request-action">
          {labels.accept}
        </button>
      </form>
      <form action={denyAction}>
        <input type="hidden" name="request" value={requestId} />
        <button type="submit" className="app-request-action">
          {labels.deny}
        </button>
      </form>
      {failed ? (
        <p role="alert" className="app-form-error">
          {failed}
        </p>
      ) : null}
    </>
  );
}
