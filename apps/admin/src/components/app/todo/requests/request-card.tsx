import type { ReactNode } from "react";

export type RequestTone = "pending" | "accepted" | "denied" | "expired";

export interface RequestCardView {
  id: string;
  /** The task, already quoted as the app shows it: «Limpiar el garaje». */
  title: string;
  /** Who asks and in which list, or the list and when it expires. */
  meta: string;
  stateLabel: string;
  tone: RequestTone;
}

/**
 * One row of the inbox, with the mockup's 14/12 card: the task in quotes, one
 * line of context and the answer (or the state it already has). Accepting and
 * denying arrive as client buttons; a resolved request only paints its state.
 */
export function RequestCard({
  request,
  children,
}: {
  request: RequestCardView;
  children?: ReactNode;
}) {
  return (
    <li>
      <div className="app-request">
        <p className="app-request-title">{request.title}</p>
        <p className="app-request-meta">{request.meta}</p>
        <div className="app-request-actions">
          {children ?? (
            <span className={`app-todo-tag app-todo-tag--${request.tone}`}>{request.stateLabel}</span>
          )}
        </div>
      </div>
    </li>
  );
}
