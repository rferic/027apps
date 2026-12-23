"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { MemberRole, MemberView } from "@027apps/finances/service.js";
import type {
  FinancesCreatedAccount,
  FinancesCreatedBankAccount,
  FinancesFormState,
  FinancesWriteFailure,
} from "@/app/app/finances/actions";
import type { FinancesHomeLabels } from "@/lib/app/finances-labels";
import { capitalizeName } from "@/lib/name-case";
import { resetConfirmationMatches, resetSuccessNotice } from "@/lib/finances-reset";
import { DialogActions } from "@/components/ui/action-dock";

export type FinancesSheetAction = (
  state: FinancesFormState,
  formData: FormData,
) => Promise<FinancesFormState>;
type FormAction = FinancesSheetAction;
const INITIAL: FinancesFormState = { status: "idle" };

function normalizeNameFormData(form: HTMLFormElement, fields: readonly string[]): FormData {
  const formData = new FormData(form);
  for (const field of fields) {
    const value = formData.get(field);
    if (typeof value !== "string") continue;
    const normalized = capitalizeName(value);
    formData.set(field, normalized);
    const control = form.elements.namedItem(field);
    if (control instanceof HTMLInputElement) control.value = normalized;
  }
  return formData;
}

function failureMessage(failure: FinancesWriteFailure | undefined, labels: FinancesHomeLabels): string {
  if (failure === "maintenance") return labels.maintenance;
  if (failure === "rate_limited") return labels.rateLimited;
  if (failure === "last_owner") return labels.lastOwner;
  if (failure === "orphaned") return labels.orphanedNotice;
  if (failure === "bank_account_exists") return labels.bankAccountExists;
  if (failure === "currency_mismatch") return labels.currencyMismatch;
  if (failure === "confirmation_mismatch") return labels.confirmationMismatch;
  if (failure === "forbidden" || failure === "not_allowed") return labels.forbidden;
  return labels.failed;
}

function roleLabel(role: MemberRole, labels: FinancesHomeLabels): string {
  if (role === "owner") return labels.owner;
  if (role === "member") return labels.member;
  return labels.viewer;
}

function SheetShell({
  title,
  closeLabel,
  onClose,
  children,
}: {
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="app-sheet-overlay">
      <button type="button" className="app-sheet-scrim" aria-label={closeLabel} onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={title} className="app-sheet-panel">
        <span className="app-sheet-handle" aria-hidden="true" />
        <h2 className="app-form-title">{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** Creates a shared account; the caller becomes its first owner. */
export function NewAccountSheet({
  action,
  currencies,
  labels,
  triggerLabel,
  triggerClassName = "app-btn app-btn--ghost",
  onCreated,
}: {
  action: FormAction;
  currencies: readonly string[];
  labels: FinancesHomeLabels;
  triggerLabel?: string;
  triggerClassName?: string;
  onCreated?: (account: FinancesCreatedAccount) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<FinancesFormState>(INITIAL);

  function close(): void {
    if (pending) return;
    setOpen(false);
    setState(INITIAL);
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const formData = normalizeNameFormData(event.currentTarget, ["name"]);
    startTransition(async () => {
      const result = await action(INITIAL, formData);
      if (result.status === "success") {
        setOpen(false);
        setState(INITIAL);
        if (result.createdAccount) onCreated?.(result.createdAccount);
      } else {
        setState(result);
      }
    });
  }

  return (
    <>
      <button type="button" className={triggerClassName} onClick={() => setOpen(true)}>
        {triggerLabel ?? labels.newAccount}
      </button>
      {open ? (
        <SheetShell title={labels.newAccount} closeLabel={labels.cancel} onClose={close}>
          <form className="app-fin-form" onSubmit={submit}>
            <label className="app-fin-field">
              <span className="app-field-label">{labels.name}</span>
              <input
                name="name"
                className="app-input"
                type="text"
                required
                maxLength={80}
                autoComplete="off"
                autoCapitalize="words"
                onBlur={(event) => {
                  event.currentTarget.value = capitalizeName(event.currentTarget.value);
                }}
              />
            </label>
            <label className="app-fin-field">
              <span className="app-field-label">{labels.currency}</span>
              <select
                name="currency"
                className="app-input app-fin-select"
                defaultValue={currencies[0] ?? "EUR"}
              >
                {currencies.map((currency) => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ))}
              </select>
            </label>
            {state.status === "error" ? (
              <p role="alert" className="app-form-error">
                {failureMessage(state.failure, labels)}
              </p>
            ) : null}
            <DialogActions>
              <button type="button" className="app-btn app-btn--text" onClick={close} disabled={pending}>
                {labels.cancel}
              </button>
              <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
                {labels.create}
              </button>
            </DialogActions>
          </form>
        </SheetShell>
      ) : null}
    </>
  );
}

/**
 * Per-bank missing-statement reminder switch. Optimistically flips, calls the
 * server action and rolls back with the localized error when it fails.
 */
export function FinancesBankReminderToggle({
  accountId,
  bankAccountId,
  bankName,
  enabled,
  disabled = false,
  action,
  labels,
}: {
  accountId: string;
  bankAccountId: string;
  bankName: string;
  enabled: boolean;
  disabled?: boolean;
  action: FormAction;
  labels: FinancesHomeLabels;
}) {
  const [pending, startTransition] = useTransition();
  const [checked, setChecked] = useState(enabled);
  const [failed, setFailed] = useState(false);

  function change(next: boolean): void {
    if (disabled || pending) return;
    setChecked(next);
    setFailed(false);
    const formData = new FormData();
    formData.set("account", accountId);
    formData.set("bank", bankAccountId);
    formData.set("enabled", next ? "true" : "false");
    startTransition(async () => {
      const result = await action(INITIAL, formData);
      if (result.status !== "success") {
        setChecked(!next);
        setFailed(true);
      }
    });
  }

  return (
    <div className="app-fin-field">
      <label className="app-fin-reminder-toggle">
        <input
          type="checkbox"
          className="app-fin-checkbox"
          data-testid={`finances-bank-reminder-${bankAccountId}`}
          checked={checked}
          disabled={disabled || pending}
          aria-label={`${labels.statementReminder} · ${bankName}`}
          onChange={(event) => change(event.target.checked)}
        />
        <span className="app-field-label">{labels.statementReminder}</span>
      </label>
      {failed ? (
        <p role="alert" className="app-form-error">
          {labels.failed}
        </p>
      ) : null}
    </div>
  );
}

/** Adds a bank account in the shared account's base currency. */
export function NewBankAccountSheet({
  accountId,
  baseCurrency,
  action,
  labels,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
  triggerLabel,
  triggerClassName = "app-btn app-btn--ghost",
  onCreated,
}: {
  accountId: string;
  baseCurrency: string;
  action: FormAction;
  labels: FinancesHomeLabels;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  triggerLabel?: string;
  triggerClassName?: string;
  onCreated?: (bankAccount: FinancesCreatedBankAccount) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<FinancesFormState>(INITIAL);

  function setOpen(next: boolean): void {
    if (onOpenChange) onOpenChange(next);
    else setInternalOpen(next);
  }

  function close(): void {
    if (pending) return;
    setOpen(false);
    setState(INITIAL);
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const formData = normalizeNameFormData(event.currentTarget, ["name", "institution"]);
    startTransition(async () => {
      const result = await action(INITIAL, formData);
      if (result.status === "success") {
        setOpen(false);
        setState(INITIAL);
        if (result.createdBankAccount) onCreated?.(result.createdBankAccount);
      } else {
        setState(result);
      }
    });
  }

  return (
    <>
      {hideTrigger ? null : (
        <button type="button" className={triggerClassName} onClick={() => setOpen(true)}>
          {triggerLabel ?? labels.addBankAccount}
        </button>
      )}
      {open ? (
        <SheetShell title={labels.addBankAccount} closeLabel={labels.cancel} onClose={close}>
          <form className="app-fin-form" onSubmit={submit}>
            <input type="hidden" name="account" value={accountId} />
            <label className="app-fin-field">
              <span className="app-field-label">{labels.name}</span>
              <input
                name="name"
                className="app-input"
                type="text"
                required
                maxLength={80}
                autoComplete="off"
                autoCapitalize="words"
                onBlur={(event) => {
                  event.currentTarget.value = capitalizeName(event.currentTarget.value);
                }}
              />
            </label>
            <label className="app-fin-field">
              <span className="app-field-label">{labels.institution}</span>
              <input
                name="institution"
                className="app-input"
                type="text"
                maxLength={80}
                autoComplete="off"
                autoCapitalize="words"
                onBlur={(event) => {
                  event.currentTarget.value = capitalizeName(event.currentTarget.value);
                }}
              />
            </label>
            <div className="app-fin-field-row">
              <label className="app-fin-field">
                <span className="app-field-label">{labels.kind}</span>
                <select name="kind" className="app-input app-fin-select" defaultValue="checking">
                  <option value="checking">{labels.checking}</option>
                  <option value="savings">{labels.savings}</option>
                  <option value="card">{labels.card}</option>
                  <option value="cash">{labels.cash}</option>
                </select>
              </label>
              <label className="app-fin-field">
                <span className="app-field-label">{labels.currency}</span>
                <input name="currency" className="app-input" type="text" value={baseCurrency} readOnly />
              </label>
            </div>
            <label className="app-fin-field">
              <span className="app-field-label">{labels.ibanLast4}</span>
              <input
                name="iban_last4"
                className="app-input"
                type="text"
                inputMode="numeric"
                maxLength={4}
                pattern="[A-Za-z0-9]{4}"
                autoComplete="off"
              />
            </label>
            {state.status === "error" ? (
              <p role="alert" className="app-form-error">
                {failureMessage(state.failure, labels)}
              </p>
            ) : null}
            <DialogActions>
              <button type="button" className="app-btn app-btn--text" onClick={close} disabled={pending}>
                {labels.cancel}
              </button>
              <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
                {labels.create}
              </button>
            </DialogActions>
          </form>
        </SheetShell>
      ) : null}
    </>
  );
}

function MemberRowItem({
  member,
  isSelf,
  canEdit,
  pending,
  labels,
  onSubmitRole,
  onRemove,
}: {
  member: MemberView;
  isSelf: boolean;
  canEdit: boolean;
  pending: boolean;
  labels: FinancesHomeLabels;
  onSubmitRole: (event: FormEvent<HTMLFormElement>) => void;
  onRemove: () => void;
}) {
  const name = member.display_name || member.email || "—";
  return (
    <li className="app-member-item app-fin-member-item">
      <div className="app-member-row">
        <span className="app-member-avatar" aria-hidden="true">
          {name.trim().slice(0, 1).toUpperCase()}
        </span>
        <span className="app-member-info">
          <span className="app-member-name">
            {name}
            {isSelf ? ` · ${labels.you}` : ""}
          </span>
          <span className="app-member-sub">{member.email ?? roleLabel(member.role, labels)}</span>
        </span>
        {isSelf || !canEdit ? (
          <span className="app-fin-role-badge">{roleLabel(member.role, labels)}</span>
        ) : null}
      </div>
      {canEdit ? (
        <div className="app-fin-member-controls">
          <form className="app-fin-member-role" onSubmit={onSubmitRole}>
            <label className="app-fin-field app-fin-field--inline">
              <span className="app-field-label">{labels.role}</span>
              <select
                name="role"
                className="app-input app-fin-select"
                defaultValue={member.role}
                aria-label={`${labels.role} · ${name}`}
              >
                <option value="owner">{labels.owner}</option>
                <option value="member">{labels.member}</option>
                <option value="viewer">{labels.viewer}</option>
              </select>
            </label>
            <button type="submit" className="app-btn app-btn--ghost app-fin-compact" disabled={pending}>
              {labels.saveRole}
            </button>
          </form>
          <button
            type="button"
            className="app-fin-link-button app-fin-link-button--danger"
            disabled={pending}
            onClick={onRemove}
          >
            {labels.remove}
          </button>
        </div>
      ) : null}
    </li>
  );
}

/**
 * Members and roles of one shared account. An owner invites by email, changes
 * roles and removes members; owner/member may leave; the last owner is
 * protected by the module and the refusal is shown in place.
 */
// The component owns member actions, the invite form and the reset-data sheet.
// eslint-disable-next-line complexity
export function FinancesMembersManager({
  accountId,
  accountName,
  viewerUserId,
  viewerRole,
  orphaned,
  members,
  actions,
  labels,
  initialResetOpen = false,
}: {
  accountId: string;
  accountName: string;
  viewerUserId: string;
  viewerRole: MemberRole;
  orphaned: boolean;
  members: readonly MemberView[];
  actions: {
    invite: FormAction;
    changeRole: FormAction;
    remove: FormAction;
    leave: FormAction;
    reset: FormAction;
  };
  labels: FinancesHomeLabels;
  initialResetOpen?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<FinancesWriteFailure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<MemberRole>("member");
  const [resetOpen, setResetOpen] = useState(initialResetOpen);
  const [resetText, setResetText] = useState("");
  const isOwner = viewerRole === "owner" && !orphaned;
  const canLeave = viewerRole !== "viewer" && !orphaned;

  function run(action: FormAction, formData: FormData, onSuccess?: () => void): void {
    setFailure(null);
    setNotice(null);
    startTransition(async () => {
      const result = await action(INITIAL, formData);
      if (result.status === "success") {
        setNotice(onSuccess ? labels.genericInvite : null);
        onSuccess?.();
      } else {
        setFailure(result.failure ?? "failed");
      }
    });
  }

  function submitInvite(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const formData = new FormData();
    formData.set("account", accountId);
    formData.set("email", email);
    formData.set("role", inviteRole);
    run(actions.invite, formData, () => setEmail(""));
  }

  function submitRole(event: FormEvent<HTMLFormElement>, memberId: string): void {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set("account", accountId);
    formData.set("member", memberId);
    run(actions.changeRole, formData);
  }

  function submitMember(action: FormAction, memberId?: string): void {
    const formData = new FormData();
    formData.set("account", accountId);
    if (memberId) formData.set("member", memberId);
    run(action, formData);
  }

  function openReset(): void {
    setFailure(null);
    setNotice(null);
    setResetText("");
    setResetOpen(true);
  }

  function closeReset(): void {
    if (pending) return;
    setResetOpen(false);
    setResetText("");
    setFailure(null);
  }

  function submitReset(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (pending || !resetConfirmationMatches(accountName, resetText)) return;
    const formData = new FormData();
    formData.set("account", accountId);
    formData.set("confirm", resetText.trim());
    setFailure(null);
    setNotice(null);
    startTransition(async () => {
      const result = await actions.reset(INITIAL, formData);
      if (result.status === "success") {
        setResetOpen(false);
        setResetText("");
        setNotice(resetSuccessNotice(labels.clearImportedDataSuccess, result.deleted ?? { movements: 0, imports: 0 }));
      } else {
        setFailure(result.failure ?? "failed");
      }
    });
  }

  return (
    <section className="app-fin-card">
      <h2 className="app-fin-card-title">{labels.members}</h2>
      {orphaned ? <p className="app-fin-note">{labels.orphanedNotice}</p> : null}
      <ul role="list" className="app-member-list app-fin-member-list">
        {members.map((member) => {
          const isSelf = member.user_id === viewerUserId;
          return (
            <MemberRowItem
              key={member.id}
              member={member}
              isSelf={isSelf}
              canEdit={isOwner && !isSelf}
              pending={pending}
              labels={labels}
              onSubmitRole={(event) => submitRole(event, member.id)}
              onRemove={() => submitMember(actions.remove, member.id)}
            />
          );
        })}
      </ul>

      {isOwner ? (
        <form className="app-fin-form app-fin-invite" onSubmit={submitInvite}>
          <h3 className="app-field-label">{labels.inviteMember}</h3>
          <div className="app-fin-field-row">
            <label className="app-fin-field">
              <span className="app-field-label">{labels.email}</span>
              <input
                type="email"
                className="app-input"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                maxLength={320}
                autoComplete="off"
              />
            </label>
            <label className="app-fin-field app-fin-field--role">
              <span className="app-field-label">{labels.role}</span>
              <select
                className="app-input app-fin-select"
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value as MemberRole)}
              >
                <option value="member">{labels.member}</option>
                <option value="viewer">{labels.viewer}</option>
                <option value="owner">{labels.owner}</option>
              </select>
            </label>
          </div>
          <div className="app-fin-actions">
            <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
              {labels.inviteMember}
            </button>
          </div>
        </form>
      ) : !orphaned ? (
        <p className="app-fin-note">{labels.membersReadOnly}</p>
      ) : null}

      {isOwner ? (
        <div className="app-fin-actions">
          <button
            type="button"
            className="app-fin-link-button app-fin-link-button--danger"
            disabled={pending}
            onClick={openReset}
          >
            {labels.clearImportedData}
          </button>
        </div>
      ) : null}

      {canLeave ? (
        <button
          type="button"
          className="app-fin-link-button app-fin-link-button--danger app-fin-leave"
          disabled={pending}
          onClick={() => submitMember(actions.leave)}
        >
          {labels.leaveAccount}
        </button>
      ) : null}

      {notice ? (
        <p role="status" className="app-fin-note">
          {notice}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="app-form-error">
          {failureMessage(failure, labels)}
        </p>
      ) : null}

      {resetOpen ? (
        <SheetShell title={labels.clearImportedData} closeLabel={labels.cancel} onClose={closeReset}>
          <p className="app-fin-note">
            {labels.clearImportedDataBody.replace("{name}", accountName)}
          </p>
          <form className="app-fin-form" onSubmit={submitReset}>
            <label className="app-fin-field">
              <span className="app-field-label">
                {labels.clearImportedDataConfirmLabel.replace("{name}", accountName)}
              </span>
              <input
                className="app-input"
                type="text"
                value={resetText}
                onChange={(event) => setResetText(event.target.value)}
                maxLength={80}
                autoComplete="off"
                required
              />
            </label>
            {failure ? (
              <p role="alert" className="app-form-error">
                {failureMessage(failure, labels)}
              </p>
            ) : null}
            <DialogActions>
              <button
                type="button"
                className="app-btn app-btn--text"
                onClick={closeReset}
                disabled={pending}
              >
                {labels.cancel}
              </button>
              <button
                type="submit"
                className="app-btn app-btn--danger"
                disabled={pending || !resetConfirmationMatches(accountName, resetText)}
              >
                {pending ? labels.clearing : labels.clearImportedData}
              </button>
            </DialogActions>
          </form>
        </SheetShell>
      ) : null}
    </section>
  );
}
