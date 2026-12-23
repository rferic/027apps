"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { foldSearchText } from "@/lib/app/owe-no-form";
import { ActionRow, DialogActions } from "@/components/ui/action-dock";

/**
 * One row of the members tab. The flags decide which actions the creator's
 * sheet offers, following the app's own rules: blocking needs a registered
 * account with a zero balance, linking needs a name without one, and an invited
 * row is cancelled instead of removed.
 */
export interface MemberRow {
  id: string;
  /** Display name, already carrying the app's "· You" suffix for the viewer. */
  name: string;
  /** Email under the name; falls back to the member's state when there is none. */
  subtitle: string;
  balance: string;
  balanceMinor: number;
  tone: "positive" | "negative" | "zero";
  blocked: boolean;
  invited: boolean;
  hasAccount: boolean;
  /** The creator, not the viewer, may open the row's sheet. */
  canManage: boolean;
  canLink: boolean;
  canBlock: boolean;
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
  close: string;
  manage: string;
  revoke: string;
  revokeTitle: string;
  cancelInvitation: string;
  keepExpenses: string;
  keepBalance: string;
  settleFirst: string;
  block: string;
  blockTitle: string;
  blockNote: string;
  unblock: string;
  link: string;
  linkTitle: string;
  linkNote: string;
  leave: string;
  leaveTitle: string;
  leaveNote: string;
  noOtherAccount: string;
  already: string;
  failed: string;
  blocked: string;
  last: string;
}

export interface MemberState {
  status: "idle" | "success" | "error";
  failure?:
    | "failed"
    | "balance"
    | "blocked"
    | "last"
    | "no_other_account"
    | "already"
    | "maintenance"
    | "rate_limited";
}

type MemberAction = (state: MemberState, formData: FormData) => Promise<MemberState>;
type AddAction = MemberAction;

const INITIAL: MemberState = { status: "idle" };

function failureText(failure: MemberState["failure"], labels: MembersLabels): string {
  if (failure === "balance") return labels.settleFirst;
  if (failure === "blocked") return labels.blocked;
  if (failure === "last") return labels.last;
  if (failure === "no_other_account") return labels.noOtherAccount;
  if (failure === "already") return labels.already;
  return labels.failed;
}

/** The sheet's shell: scrim, handle, title and a close button. */
function Sheet({
  title,
  subtitle,
  labels,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  labels: MembersLabels;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="app-sheet-overlay">
      <button
        type="button"
        className="app-sheet-scrim"
        aria-label={labels.cancel}
        onClick={onClose}
      />
      <div role="dialog" aria-modal="true" aria-label={title} className="app-sheet-panel">
        <span className="app-sheet-handle" aria-hidden="true" />
        <h2 className="app-form-title">{title}</h2>
        {subtitle ? <p className="app-sheet-sub">{subtitle}</p> : null}
        {children}
      </div>
    </div>
  );
}

interface ActionFormProps {
  action: MemberAction;
  groupId: string;
  memberId?: string;
  labels: MembersLabels;
  onSuccess: () => void;
  children: ReactNode;
}

/** One server action in a sheet: pending state, failure copy and close on success. */
function ActionForm({ action, groupId, memberId, labels, onSuccess, children }: ActionFormProps) {
  const [state, formAction] = useActionState(action, INITIAL);

  useEffect(() => {
    if (state.status === "success") onSuccess();
  }, [state, onSuccess]);

  return (
    <form action={formAction} className="app-member-action-form">
      <input type="hidden" name="group" value={groupId} />
      {memberId ? <input type="hidden" name="member" value={memberId} /> : null}
      {children}
      {state.status === "error" ? (
        <p role="alert" className="app-form-error">
          {failureText(state.failure, labels)}
        </p>
      ) : null}
    </form>
  );
}

/** Confirming removing an account, or cancelling an invitation. */
function RemoveSheet({
  row,
  groupId,
  labels,
  action,
  onClose,
  onBack,
}: {
  row: MemberRow;
  groupId: string;
  labels: MembersLabels;
  action: MemberAction;
  onClose: () => void;
  onBack: () => void;
}) {
  // `ghost` only applies to an active account with a pending balance; cancelling
  // an invitation ends the access and leaves the expenses in the history.
  const keepsBalance = row.hasAccount && !row.invited && row.balanceMinor !== 0;
  const title = row.invited ? labels.cancelInvitation : labels.revokeTitle;
  return (
    <Sheet title={title} subtitle={row.name} labels={labels} onClose={onClose}>
      <p className="app-member-note">
        {keepsBalance ? labels.keepBalance : labels.keepExpenses}
      </p>
      <ActionForm action={action} groupId={groupId} memberId={row.id} labels={labels} onSuccess={onClose}>
        <DialogActions>
          <button type="button" className="app-btn app-btn--text" onClick={onBack}>
            {labels.cancel}
          </button>
          <button type="submit" className="app-btn app-btn--danger">
            {row.invited ? labels.cancelInvitation : labels.revoke}
          </button>
        </DialogActions>
      </ActionForm>
    </Sheet>
  );
}

/** Confirming a block: the account leaves and cannot be invited again. */
function BlockSheet({
  row,
  groupId,
  labels,
  action,
  onClose,
  onBack,
}: {
  row: MemberRow;
  groupId: string;
  labels: MembersLabels;
  action: MemberAction;
  onClose: () => void;
  onBack: () => void;
}) {
  return (
    <Sheet title={labels.blockTitle} subtitle={row.name} labels={labels} onClose={onClose}>
      <p className="app-member-note">{labels.blockNote}</p>
      <ActionForm action={action} groupId={groupId} memberId={row.id} labels={labels} onSuccess={onClose}>
        <DialogActions>
          <button type="button" className="app-btn app-btn--text" onClick={onBack}>
            {labels.cancel}
          </button>
          <button type="submit" className="app-btn app-btn--danger">
            {labels.block}
          </button>
        </DialogActions>
      </ActionForm>
    </Sheet>
  );
}

/** The actions one member's sheet offers, following the app's rules. */
function MemberActions({
  row,
  groupId,
  labels,
  onClose,
  blockMember,
  unblockMember,
  onLink,
  onRemove,
  onBlock,
}: {
  row: MemberRow;
  groupId: string;
  labels: MembersLabels;
  onClose: () => void;
  blockMember: MemberAction;
  unblockMember: MemberAction;
  onLink: () => void;
  onRemove: () => void;
  onBlock: () => void;
}) {
  const settlesFirst = row.balanceMinor !== 0 && !row.blocked && !row.invited;
  return (
    <ul role="list" className="app-sheet-list">
      {settlesFirst ? (
        <li>
          <a
            className="app-action-row"
            href={`/app/owe-no/${groupId}?tab=balances`}
            onClick={onClose}
          >
            <span className="app-action-label">{labels.settleFirst}</span>
          </a>
        </li>
      ) : null}

      {row.blocked ? (
        <li>
          <ActionForm
            action={unblockMember}
            groupId={groupId}
            memberId={row.id}
            labels={labels}
            onSuccess={onClose}
          >
            <button type="submit" className="app-action-row">
              <span className="app-action-label">{labels.unblock}</span>
            </button>
          </ActionForm>
        </li>
      ) : null}

      {row.canLink ? (
        <li>
          <button type="button" className="app-action-row" onClick={onLink}>
            <span className="app-action-label">{labels.link}</span>
          </button>
        </li>
      ) : null}

      {row.canRevoke ? (
        <li>
          <button
            type="button"
            className="app-action-row app-action-row--danger"
            onClick={onRemove}
          >
            <span className="app-action-label">
              {row.invited ? labels.cancelInvitation : labels.revoke}
            </span>
          </button>
        </li>
      ) : null}

      {row.canBlock ? (
        <li>
          <button
            type="button"
            className="app-action-row app-action-row--danger"
            onClick={onBlock}
          >
            <span className="app-action-label">{labels.block}</span>
          </button>
        </li>
      ) : null}
    </ul>
  );
}

/**
 * The sheet of one member, mirroring the app's: settle first when a balance is
 * pending, link a name without an account, block a registered account with a
 * zero balance, lift a block, or cancel an invitation / remove the member.
 */
function MemberSheet({
  row,
  groupId,
  labels,
  onClose,
  blockMember,
  unblockMember,
  revokeMember,
  onLink,
}: {
  row: MemberRow;
  groupId: string;
  labels: MembersLabels;
  onClose: () => void;
  blockMember: MemberAction;
  unblockMember: MemberAction;
  revokeMember: MemberAction;
  onLink: () => void;
}) {
  const [confirm, setConfirm] = useState<"remove" | "block" | null>(null);
  const back = () => setConfirm(null);

  if (confirm === "remove") {
    return (
      <RemoveSheet
        row={row}
        groupId={groupId}
        labels={labels}
        action={revokeMember}
        onClose={onClose}
        onBack={back}
      />
    );
  }

  if (confirm === "block") {
    return (
      <BlockSheet
        row={row}
        groupId={groupId}
        labels={labels}
        action={blockMember}
        onClose={onClose}
        onBack={back}
      />
    );
  }

  return (
    <Sheet title={row.name} subtitle={row.subtitle} labels={labels} onClose={onClose}>
      <MemberActions
        row={row}
        groupId={groupId}
        labels={labels}
        onClose={onClose}
        blockMember={blockMember}
        unblockMember={unblockMember}
        onLink={onLink}
        onRemove={() => setConfirm("remove")}
        onBlock={() => setConfirm("block")}
      />
      <DialogActions>
        <button type="button" className="app-btn app-btn--text" onClick={onClose}>
          {labels.close}
        </button>
      </DialogActions>
    </Sheet>
  );
}

/** The link sheet: pick the account that owns the name, keeping the history. */
function LinkSheet({
  groupId,
  memberId,
  identities,
  labels,
  action,
  onClose,
}: {
  groupId: string;
  memberId: string;
  identities: readonly MemberIdentity[];
  labels: MembersLabels;
  action: MemberAction;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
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
    <Sheet title={labels.linkTitle} subtitle={labels.linkNote} labels={labels} onClose={onClose}>
      <ActionForm action={action} groupId={groupId} memberId={memberId} labels={labels} onSuccess={onClose}>
        <input
          type="search"
          className="app-input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={labels.searchAccounts}
          aria-label={labels.searchAccounts}
          autoComplete="off"
        />
        {matches.length === 0 ? (
          <p className="app-member-note">{labels.noResults}</p>
        ) : (
          <ul role="list" className="app-sheet-list">
            {matches.map((identity) => (
              <li key={identity.id}>
                <button
                  type="submit"
                  name="account"
                  value={identity.id}
                  className="app-member-row app-member-row--action"
                >
                  <span className="app-member-avatar" aria-hidden="true">
                    {identity.display_name.trim().slice(0, 1).toUpperCase()}
                  </span>
                  <span className="app-member-info">
                    <span className="app-member-name">{identity.display_name}</span>
                    {identity.email ? (
                      <span className="app-member-sub">{identity.email}</span>
                    ) : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </ActionForm>
      <DialogActions>
        <button type="button" className="app-btn app-btn--text" onClick={onClose}>
          {labels.cancel}
        </button>
      </DialogActions>
    </Sheet>
  );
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
          <DialogActions>
            <button type="button" className="app-btn app-btn--text" onClick={onClose}>
              {labels.cancel}
            </button>
            <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
              {labels.save}
            </button>
          </DialogActions>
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

function LeaveSheet({
  groupId,
  labels,
  action,
  onClose,
}: {
  groupId: string;
  labels: MembersLabels;
  action: MemberAction;
  onClose: () => void;
}) {
  return (
    <Sheet title={labels.leaveTitle} subtitle={labels.leaveNote} labels={labels} onClose={onClose}>
      <ActionForm action={action} groupId={groupId} labels={labels} onSuccess={onClose}>
        <DialogActions>
          <button type="button" className="app-btn app-btn--text" onClick={onClose}>
            {labels.cancel}
          </button>
          <button type="submit" className="app-btn app-btn--danger">
            {labels.leave}
          </button>
        </DialogActions>
      </ActionForm>
    </Sheet>
  );
}

/**
 * The members tab: a single 16 px card of 52 px rows, the account email under
 * the name (the app shows it there too), the balance in its semantic color and,
 * for the creator, one sheet per member with the app's actions: settle first,
 * link a name without an account, block or unblock an account, cancel an
 * invitation or remove the member. Every active member can leave the group.
 * Revoking keeps every expense; it only ends the account's access.
 */
export function MembersPanel({
  groupId,
  isCreator,
  canLeave,
  rows,
  identities,
  labels,
  addMember,
  revokeMember,
  blockMember,
  unblockMember,
  linkMember,
  leaveGroup,
}: {
  groupId: string;
  isCreator: boolean;
  canLeave: boolean;
  rows: readonly MemberRow[];
  identities: readonly MemberIdentity[];
  labels: MembersLabels;
  addMember: AddAction;
  revokeMember: MemberAction;
  blockMember: MemberAction;
  unblockMember: MemberAction;
  linkMember: MemberAction;
  leaveGroup: MemberAction;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const [managing, setManaging] = useState<MemberRow | null>(null);
  const [linking, setLinking] = useState<MemberRow | null>(null);
  const [leaving, setLeaving] = useState(false);

  return (
    <section className="app-owe-pane">
      {isCreator ? (
        <ActionRow className="app-members-actions">
          <button
            type="button"
            className="app-btn app-btn--primary"
            onClick={() => setAddOpen(true)}
          >
            {labels.addPerson}
          </button>
        </ActionRow>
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
              {row.canManage ? (
                <button
                  type="button"
                  className="app-member-more"
                  aria-label={`${labels.manage}: ${row.name}`}
                  onClick={() => setManaging(row)}
                >
                  <span aria-hidden="true">⋯</span>
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      {canLeave ? (
        <button
          type="button"
          className="app-member-leave"
          onClick={() => setLeaving(true)}
        >
          {labels.leave}
        </button>
      ) : null}

      {addOpen ? (
        <AddMemberSheet
          groupId={groupId}
          identities={identities}
          labels={labels}
          action={addMember}
          onClose={() => setAddOpen(false)}
        />
      ) : null}

      {managing ? (
        <MemberSheet
          row={managing}
          groupId={groupId}
          labels={labels}
          onClose={() => setManaging(null)}
          blockMember={blockMember}
          unblockMember={unblockMember}
          revokeMember={revokeMember}
          onLink={() => {
            setLinking(managing);
            setManaging(null);
          }}
        />
      ) : null}

      {linking ? (
        <LinkSheet
          groupId={groupId}
          memberId={linking.id}
          identities={identities}
          labels={labels}
          action={linkMember}
          onClose={() => setLinking(null)}
        />
      ) : null}

      {leaving ? (
        <LeaveSheet
          groupId={groupId}
          labels={labels}
          action={leaveGroup}
          onClose={() => setLeaving(false)}
        />
      ) : null}
    </section>
  );
}
