"use client";

import { useActionState, useEffect, useState } from "react";
import { foldSearchText } from "@/lib/app/owe-no-form";

export interface MemberRow {
  id: string;
  /** Display name, already carrying the app's "· You" suffix for the viewer. */
  name: string;
  /** Email under the name; falls back to the member's state when there is none. */
  subtitle: string;
  balance: string;
  tone: "positive" | "negative" | "zero";
  canRevoke: boolean;
}

export interface MemberIdentity {
  id: string;
  display_name: string;
  email: string | null;
}

export interface MembersLabels {
  addPerson: string;
  addTitle: string;
  inviteAccount: string;
  searchAccounts: string;
  noResults: string;
  addName: string;
  name: string;
  save: string;
  cancel: string;
  revoke: string;
  revokeTitle: string;
  keepExpenses: string;
  settleFirst: string;
  failed: string;
  blocked: string;
  last: string;
}

export interface MemberState {
  status: "idle" | "success" | "error";
  failure?: "failed" | "balance" | "blocked" | "last" | "maintenance" | "rate_limited";
}

type AddAction = (state: MemberState, formData: FormData) => Promise<MemberState>;
type RevokeAction = (state: MemberState, formData: FormData) => Promise<MemberState>;

const INITIAL: MemberState = { status: "idle" };

function failureText(failure: MemberState["failure"], labels: MembersLabels): string {
  if (failure === "balance") return labels.settleFirst;
  if (failure === "blocked") return labels.blocked;
  if (failure === "last") return labels.last;
  return labels.failed;
}

function IdentityRow({
  identity,
  groupId,
  action,
  pending,
}: {
  identity: MemberIdentity;
  groupId: string;
  action: (formData: FormData) => void;
  pending: boolean;
}) {
  return (
    <form action={action} className="app-identity-row">
      <input type="hidden" name="group" value={groupId} />
      <input type="hidden" name="invitee" value={identity.id} />
      <input type="hidden" name="name" value={identity.display_name} />
      <button type="submit" className="app-member-row app-member-row--action" disabled={pending}>
        <span className="app-member-avatar" aria-hidden="true">
          {identity.display_name.trim().slice(0, 1).toUpperCase()}
        </span>
        <span className="app-member-info">
          <span className="app-member-name">{identity.display_name}</span>
          {identity.email ? <span className="app-member-sub">{identity.email}</span> : null}
        </span>
      </button>
    </form>
  );
}

function AddMemberSheet({
  groupId,
  identities,
  labels,
  action,
  onClose,
}: {
  groupId: string;
  identities: readonly MemberIdentity[];
  labels: MembersLabels;
  action: AddAction;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (state.status === "success") onClose();
  }, [state, onClose]);

  const wanted = foldSearchText(query.trim());
  const matches =
    wanted === ""
      ? identities
      : identities.filter(
          (identity) =>
            foldSearchText(identity.display_name).includes(wanted) ||
            foldSearchText(identity.email ?? "").includes(wanted),
        );

  return (
    <div className="app-sheet-overlay">
      <button
        type="button"
        className="app-sheet-scrim"
        aria-label={labels.cancel}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={labels.addTitle}
        className="app-sheet-panel"
      >
        <span className="app-sheet-handle" aria-hidden="true" />
        <h2 className="app-form-title">{labels.addTitle}</h2>

        {identities.length > 0 ? (
          <section className="app-field">
            <h3 className="app-field-label">{labels.inviteAccount}</h3>
            <input
              type="search"
              className="app-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={labels.searchAccounts}
              aria-label={labels.searchAccounts}
              autoComplete="off"
            />
            <div className="app-identity-list">
              {matches.map((identity) => (
                <IdentityRow
                  key={identity.id}
                  identity={identity}
                  groupId={groupId}
                  action={formAction}
                  pending={pending}
                />
              ))}
              {matches.length === 0 ? (
                <p className="app-member-sub">{labels.noResults}</p>
              ) : null}
            </div>
          </section>
        ) : null}

        <form action={formAction} className="app-field app-add-name-form">
          <h3 className="app-field-label">{labels.addName}</h3>
          <input type="hidden" name="group" value={groupId} />
          <label className="app-field">
            <span className="app-field-label">{labels.name}</span>
            <input
              name="name"
              className="app-input"
              type="text"
              required
              maxLength={80}
              autoComplete="off"
            />
          </label>
          <div className="app-form-actions">
            <button type="button" className="app-btn app-btn--ghost" onClick={onClose}>
              {labels.cancel}
            </button>
            <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
              {labels.save}
            </button>
          </div>
        </form>

        {state.status === "error" ? (
          <p role="alert" className="app-form-error">
            {failureText(state.failure, labels)}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function RevokeSheet({
  row,
  groupId,
  labels,
  action,
  onClose,
}: {
  row: MemberRow;
  groupId: string;
  labels: MembersLabels;
  action: RevokeAction;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL);

  useEffect(() => {
    if (state.status === "success") onClose();
  }, [state, onClose]);

  return (
    <div className="app-sheet-overlay">
      <button
        type="button"
        className="app-sheet-scrim"
        aria-label={labels.cancel}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={labels.revokeTitle}
        className="app-sheet-panel"
      >
        <span className="app-sheet-handle" aria-hidden="true" />
        <h2 className="app-form-title">{labels.revokeTitle}</h2>
        <p className="app-page-sub">{row.name}</p>
        <p className="app-member-note">{labels.keepExpenses}</p>
        <form action={formAction} className="app-form-actions">
          <input type="hidden" name="group" value={groupId} />
          <input type="hidden" name="member" value={row.id} />
          <button type="button" className="app-btn app-btn--ghost" onClick={onClose}>
            {labels.cancel}
          </button>
          <button type="submit" className="app-btn app-btn--danger" disabled={pending}>
            {labels.revoke}
          </button>
        </form>
        {state.status === "error" ? (
          <p role="alert" className="app-form-error">
            {failureText(state.failure, labels)}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The members tab: a single 16 px card of 52 px rows, the account email under
 * the name (the app shows it there too), the balance in its semantic color and,
 * for the creator, the sheet that invites or revokes. Revoking keeps every
 * expense; it only ends the account's access.
 */
export function MembersPanel({
  groupId,
  isCreator,
  rows,
  identities,
  labels,
  addMember,
  revokeMember,
}: {
  groupId: string;
  isCreator: boolean;
  rows: readonly MemberRow[];
  identities: readonly MemberIdentity[];
  labels: MembersLabels;
  addMember: AddAction;
  revokeMember: RevokeAction;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const [revoking, setRevoking] = useState<MemberRow | null>(null);

  return (
    <section className="app-owe-pane">
      {isCreator ? (
        <div className="app-members-actions">
          <button
            type="button"
            className="app-btn app-btn--ghost"
            onClick={() => setAddOpen(true)}
          >
            {labels.addPerson}
          </button>
        </div>
      ) : null}

      <ul role="list" className="app-member-list">
        {rows.map((row) => (
          <li key={row.id} className="app-member-item">
            <div className="app-member-row">
              <span className="app-member-avatar" aria-hidden="true">
                {row.name.trim().slice(0, 1).toUpperCase()}
              </span>
              <span className="app-member-info">
                <span className="app-member-name">{row.name}</span>
                <span className="app-member-sub">{row.subtitle}</span>
              </span>
              {row.balance ? (
                <span className={`app-member-balance app-balance--${row.tone}`}>
                  {row.balance}
                </span>
              ) : null}
              {row.canRevoke ? (
                <button
                  type="button"
                  className="app-member-more"
                  aria-label={`${labels.revoke}: ${row.name}`}
                  onClick={() => setRevoking(row)}
                >
                  <span aria-hidden="true">⋯</span>
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      {addOpen ? (
        <AddMemberSheet
          groupId={groupId}
          identities={identities}
          labels={labels}
          action={addMember}
          onClose={() => setAddOpen(false)}
        />
      ) : null}

      {revoking ? (
        <RevokeSheet
          row={revoking}
          groupId={groupId}
          labels={labels}
          action={revokeMember}
          onClose={() => setRevoking(null)}
        />
      ) : null}
    </section>
  );
}
