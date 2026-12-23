"use client";

import { useActionState } from "react";
import { closeSeasonAction, type SeasonState } from "@/app/app/todo/power/actions";

import { ActionRow } from "@/components/ui/action-dock";

const INITIAL_STATE: SeasonState = { status: "idle" };

export interface CloseSeasonLabels {
  close: string;
  hint: string;
  failed: string;
  closed: string;
  owner: string;
  noPower: string;
}

function failureText(state: SeasonState, labels: CloseSeasonLabels): string {
  if (state.failure === "closed") return labels.closed;
  if (state.failure === "owner") return labels.owner;
  if (state.failure === "no_power") return labels.noPower;
  return labels.failed;
}

/**
 * The owner's «Close season». It archives the ranking and opens the next one,
 * so the page refreshes with a zeroed board; a season somebody already closed
 * is refused by the domain and explained here instead of being retried.
 */
export function CloseSeason({ groupId, labels }: { groupId: string; labels: CloseSeasonLabels }) {
  const [state, action, pending] = useActionState(closeSeasonAction, INITIAL_STATE);

  return (
    <form action={action} className="app-todo-form">
      <input type="hidden" name="group" value={groupId} />
      <ActionRow>
        <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
          {labels.close}
        </button>
      </ActionRow>
      <p className="app-todo-section-title">{labels.hint}</p>
      {state.status === "error" ? (
        <p role="alert" className="app-form-error">
          {failureText(state, labels)}
        </p>
      ) : null}
    </form>
  );
}
