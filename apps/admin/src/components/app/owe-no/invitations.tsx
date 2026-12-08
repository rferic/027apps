"use client";

import { useActionState } from "react";
import type { InvitationState } from "@/app/app/owe-no/actions";

export interface InvitationRow {
  id: string;
  name: string;
  sub: string;
}

export interface InvitationsLabels {
  title: string;
  accept: string;
  decline: string;
  failed: string;
}

const INITIAL: InvitationState = { status: "idle" };

type InvitationAction = (
  state: InvitationState,
  formData: FormData,
) => Promise<InvitationState>;

function InvitationItem({
  invitation,
  labels,
  accept,
  decline,
}: {
  invitation: InvitationRow;
  labels: InvitationsLabels;
  accept: InvitationAction;
  decline: InvitationAction;
}) {
  const [acceptState, acceptAction, accepting] = useActionState(accept, INITIAL);
  const [declineState, declineAction, declining] = useActionState(decline, INITIAL);
  const failed = acceptState.status === "error" || declineState.status === "error";

  return (
    <li className="app-invitation">
      <div className="app-invitation-body">
        <span className="app-group-name">{invitation.name}</span>
        <span className="app-group-sub">{invitation.sub}</span>
      </div>
      <div className="app-invitation-actions">
        <form action={acceptAction}>
          <input type="hidden" name="group" value={invitation.id} />
          <button type="submit" className="app-btn app-btn--primary" disabled={accepting}>
            {labels.accept}
          </button>
        </form>
        <form action={declineAction}>
          <input type="hidden" name="group" value={invitation.id} />
          <button
            type="submit"
            className="app-btn app-btn--ghost"
            disabled={declining}
          >
            {labels.decline}
          </button>
        </form>
      </div>
      {failed ? (
        <p role="alert" className="app-form-error">
          {labels.failed}
        </p>
      ) : null}
    </li>
  );
}

/**
 * The pending invitations, each with Accept and Decline, as the app shows them.
 * Accepting turns the row into a normal group on the next render; declining
 * removes it. Nothing here opens a group the member cannot read yet.
 */
export function Invitations({
  invitations,
  labels,
  accept,
  decline,
}: {
  invitations: readonly InvitationRow[];
  labels: InvitationsLabels;
  accept: InvitationAction;
  decline: InvitationAction;
}) {
  if (invitations.length === 0) return null;
  return (
    <section className="app-owe-pane" aria-label={labels.title}>
      <h2 className="app-settings-heading">{labels.title}</h2>
      <ul role="list" className="app-group-list">
        {invitations.map((invitation) => (
          <InvitationItem
            key={invitation.id}
            invitation={invitation}
            labels={labels}
            accept={accept}
            decline={decline}
          />
        ))}
      </ul>
    </section>
  );
}
