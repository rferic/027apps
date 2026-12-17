"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { AccountView, BankAccountKind } from "@027apps/finances/accounts.js";
import { FailureAlert } from "@/components/finances/import-review";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, inputClass } from "@/components/ui/form";
import { Select } from "@/components/ui/select";
import { capitalizeName } from "@/lib/name-case";
import { resetConfirmationMatches } from "@/lib/finances-reset";
import {
  freshIdempotencyKey,
  requestAddBankAccount,
  requestArchiveAccount,
  requestCreateAccount,
  requestResetAccountData,
  requestSetBankAccountReminder,
  type FinancesFailure,
} from "@/lib/finances-client";

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface FinancesAccountsPanelProps {
  accounts: AccountView[];
  currencies: string[];
  defaultCurrency: string;
  callerRole: "user" | "admin" | "super_admin";
  messages: TranslationMap;
  locale: Locale;
  /** `chooser` lists the groups with an enter action; `manage` edits one group. */
  variant?: "manage" | "chooser";
}

/** Notice after creating an account: named owner when an admin created it for someone else. */
export function accountCreatedNotice(
  input: { account: AccountView; ownerEmail?: string },
  tr: Translate,
): string {
  const ownerEmail = input.ownerEmail?.trim() ?? "";
  if (ownerEmail !== "" && !input.account.is_member) {
    return tr("Group created for {email}.", { email: ownerEmail });
  }
  return tr("Group created.");
}

function roleLabel(role: AccountView["role"], tr: Translate): string {
  switch (role) {
    case "owner":
      return tr("Owner");
    case "member":
      return tr("Member");
    case "viewer":
      return tr("Viewer");
    default:
      return tr("Not a member");
  }
}

function kindLabel(kind: BankAccountKind, tr: Translate): string {
  switch (kind) {
    case "checking":
      return tr("Checking");
    case "savings":
      return tr("Savings");
    case "card":
      return tr("Card");
    case "cash":
      return tr("Cash");
  }
}

function sortAccounts(accounts: AccountView[]): AccountView[] {
  return [...accounts].sort((left, right) => {
    const leftArchived = left.archived_at ? 1 : 0;
    const rightArchived = right.archived_at ? 1 : 0;
    if (leftArchived !== rightArchived) return leftArchived - rightArchived;
    return left.name.localeCompare(right.name);
  });
}

// eslint-disable-next-line complexity
function AccountCard({
  account,
  messages,
  busy,
  chooser,
  onAddBank,
  onArchive,
  onReset,
  onToggleReminder,
}: {
  account: AccountView;
  messages: TranslationMap;
  busy: boolean;
  chooser: boolean;
  onAddBank: (account: AccountView) => void;
  onArchive: (account: AccountView) => void;
  onReset: (account: AccountView) => void;
  onToggleReminder: (account: AccountView, bank: AccountView["bank_accounts"][number], enabled: boolean) => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const canWrite = account.is_member && account.role !== "viewer";
  const canArchive = account.is_member && account.role === "owner";
  const activeBanks = account.bank_accounts.filter((bank) => bank.archived_at === null);
  return (
    <li
      data-testid={`finances-account-${account.id}`}
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-bold">{account.name}</h3>
          <span className="text-[11px] text-muted-foreground">
            {account.base_currency} · {roleLabel(account.role, tr)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {account.orphaned ? <Badge variant="warning">{tr("No active owner")}</Badge> : null}
          {account.archived_at ? <Badge variant="neutral">{tr("Archived")}</Badge> : null}
        </div>
      </div>
      {activeBanks.length === 0 ? (
        <p className="text-xs text-muted-foreground">{tr("No bank accounts")}</p>
      ) : chooser ? (
        <p className="text-xs text-muted-foreground">
          {activeBanks.map((bank) => bank.name).join(" · ")}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {activeBanks.map((bank) => (
            <li
              key={bank.id}
              data-testid={`finances-bank-${bank.id}`}
              className="flex flex-col gap-2 rounded-control border border-border bg-background px-3 py-2 text-xs"
            >
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{bank.name}</span>
                <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
                  {bank.institution ? <span>{bank.institution}</span> : null}
                  <span>{kindLabel(bank.kind, tr)}</span>
                  <span>{bank.currency}</span>
                  {bank.iban_last4 ? <span>···{bank.iban_last4}</span> : null}
                </span>
              </span>
              <label className="flex min-h-9 items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  data-testid={`finances-bank-reminder-${bank.id}`}
                  className="h-4 w-4 accent-accent"
                  checked={bank.statement_reminder_enabled}
                  disabled={!canWrite || account.archived_at !== null || busy}
                  aria-label={`${tr("Missing statement reminder")} · ${bank.name}`}
                  onChange={(event) =>
                    onToggleReminder(account, bank, event.target.checked)
                  }
                />
                <span>{tr("Missing statement reminder")}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {chooser ? (
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/panel/finances?account=${encodeURIComponent(account.id)}`}
            data-testid={`finances-enter-group-${account.id}`}
            className="inline-flex min-h-11 items-center rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {tr("Enter group")}
          </a>
        </div>
      ) : canWrite && !account.archived_at ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            data-testid={`finances-add-bank-${account.id}`}
            onClick={() => onAddBank(account)}
          >
            {tr("Add bank account")}
          </Button>
          {canArchive ? (
            <>
              <Button
                type="button"
                variant="destructive"
                className="min-h-11"
                data-testid={`finances-reset-account-${account.id}`}
                onClick={() => onReset(account)}
              >
                {tr("Clear imported data")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="min-h-11"
                data-testid={`finances-archive-account-${account.id}`}
                onClick={() => onArchive(account)}
              >
                {tr("Archive group")}
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/**
 * Shared accounts and bank accounts panel (spec §10.1). Every mutation uses
 * the module's REST API; archived accounts stay visible in their own section.
 */
// The single component owns the three dialogs and their pending/error state.
// eslint-disable-next-line complexity
export function FinancesAccountsPanel({
  accounts: initialAccounts,
  currencies,
  defaultCurrency,
  callerRole,
  messages,
  variant = "manage",
}: FinancesAccountsPanelProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const router = useRouter();
  const isAdminCaller = callerRole === "admin" || callerRole === "super_admin";
  const [accounts, setAccounts] = useState<AccountView[]>(() => sortAccounts(initialAccounts));
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCurrency, setNewCurrency] = useState(defaultCurrency || currencies[0] || "EUR");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [bankTarget, setBankTarget] = useState<AccountView | null>(null);
  const [bankName, setBankName] = useState("");
  const [bankInstitution, setBankInstitution] = useState("");
  const [bankKind, setBankKind] = useState<BankAccountKind>("checking");
  const [bankLast4, setBankLast4] = useState("");
  const [archiveTarget, setArchiveTarget] = useState<AccountView | null>(null);
  const [resetTarget, setResetTarget] = useState<AccountView | null>(null);
  const [resetConfirm, setResetConfirm] = useState("");
  const createRef = useRef<HTMLDialogElement>(null);
  const bankRef = useRef<HTMLDialogElement>(null);
  const archiveRef = useRef<HTMLDialogElement>(null);
  const resetRef = useRef<HTMLDialogElement>(null);

  const currencyOptions = currencies.length > 0 ? currencies : ["EUR"];
  const active = accounts.filter((account) => account.archived_at === null);
  const archived = accounts.filter((account) => account.archived_at !== null);

  function refresh(next: AccountView) {
    setAccounts((current) => sortAccounts(current.map((entry) => (entry.id === next.id ? next : entry))));
  }

  function openCreate() {
    setFailure(null);
    setNotice(null);
    setNewName("");
    setNewCurrency(defaultCurrency || currencyOptions[0] || "EUR");
    setOwnerEmail("");
    createRef.current?.showModal();
  }

  function openBank(account: AccountView) {
    setFailure(null);
    setNotice(null);
    setBankTarget(account);
    setBankName("");
    setBankInstitution("");
    setBankKind("checking");
    setBankLast4("");
    bankRef.current?.showModal();
  }

  function openArchive(account: AccountView) {
    setFailure(null);
    setNotice(null);
    setArchiveTarget(account);
    archiveRef.current?.showModal();
  }

  function openReset(account: AccountView) {
    setFailure(null);
    setNotice(null);
    setResetTarget(account);
    setResetConfirm("");
    resetRef.current?.showModal();
  }

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    const requestedOwner = isAdminCaller ? ownerEmail.trim() : "";
    const normalizedName = capitalizeName(newName);
    setNewName(normalizedName);
    const result = await requestCreateAccount(
      {
        name: normalizedName,
        base_currency: newCurrency,
        ...(requestedOwner !== "" ? { owner_email: requestedOwner } : {}),
      },
      freshIdempotencyKey(),
    );
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setAccounts((current) => sortAccounts([...current, result.value]));
    setNotice(accountCreatedNotice({ account: result.value, ownerEmail: requestedOwner }, tr));
    createRef.current?.close();
  }

  async function submitBank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bankTarget) return;
    setBusy(true);
    setFailure(null);
    const normalizedName = capitalizeName(bankName);
    const normalizedInstitution = capitalizeName(bankInstitution);
    setBankName(normalizedName);
    setBankInstitution(normalizedInstitution);
    const payload = {
      name: normalizedName,
      kind: bankKind,
      ...(normalizedInstitution !== "" ? { institution: normalizedInstitution } : {}),
      ...(bankLast4.trim() !== "" ? { iban_last4: bankLast4.trim() } : {}),
    };
    const result = await requestAddBankAccount(bankTarget.id, payload, freshIdempotencyKey());
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setAccounts((current) =>
      sortAccounts(
        current.map((entry) =>
          entry.id === bankTarget.id
            ? { ...entry, bank_accounts: [...entry.bank_accounts, result.value] }
            : entry,
        ),
      ),
    );
    setNotice(tr("Bank account added."));
    bankRef.current?.close();
  }

  async function toggleReminder(
    account: AccountView,
    bank: AccountView["bank_accounts"][number],
    enabled: boolean,
  ): Promise<void> {
    setBusy(true);
    setFailure(null);
    const result = await requestSetBankAccountReminder(account.id, bank.id, enabled);
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setAccounts((current) =>
      sortAccounts(
        current.map((entry) =>
          entry.id === account.id
            ? {
                ...entry,
                bank_accounts: entry.bank_accounts.map((candidate) =>
                  candidate.id === bank.id ? result.value : candidate,
                ),
              }
            : entry,
        ),
      ),
    );
  }

  async function confirmArchive() {
    if (!archiveTarget) return;
    setBusy(true);
    setFailure(null);
    const result = await requestArchiveAccount(archiveTarget.id, freshIdempotencyKey());
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    refresh(result.value);
    setNotice(tr("Group archived."));
    archiveRef.current?.close();
  }

  async function confirmReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetTarget) return;
    if (!resetConfirmationMatches(resetTarget.name, resetConfirm)) return;
    setBusy(true);
    setFailure(null);
    const result = await requestResetAccountData(
      resetTarget.id,
      resetConfirm.trim(),
      freshIdempotencyKey(),
    );
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setNotice(
      tr(
        "Imported data cleared: {movements} movements and {imports} imports deleted.",
        {
          movements: result.value.deleted.movements,
          imports: result.value.deleted.imports,
        },
      ),
    );
    resetRef.current?.close();
    setResetConfirm("");
    setResetTarget(null);
    router.refresh();
  }

  return (
    <section aria-labelledby="finances-accounts-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="finances-accounts-title" className="text-sm font-bold">
          {tr("Groups")}
        </h2>
        <Button type="button" className="min-h-11" data-testid="finances-new-account" onClick={openCreate}>
          {tr("New group")}
        </Button>
      </div>

      {notice ? (
        <p role="status" className="rounded-control border border-border bg-muted px-3 py-2 text-xs">
          {notice}
        </p>
      ) : null}
      {failure ? <FailureAlert failure={failure} messages={messages} /> : null}

      {active.length === 0 ? (
        <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
          {tr("There are no groups yet. Create a group and a bank account first.")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {active.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              messages={messages}
              busy={busy}
              chooser={variant === "chooser"}
              onAddBank={openBank}
              onArchive={openArchive}
              onReset={openReset}
              onToggleReminder={(target, bank, enabled) => void toggleReminder(target, bank, enabled)}
            />
          ))}
        </ul>
      )}

      {archived.length > 0 ? (
        <section aria-labelledby="finances-archived-title" className="flex flex-col gap-2">
          <h2 id="finances-archived-title" className="text-sm font-semibold text-muted-foreground">
            {tr("Archived groups")}
          </h2>
          <ul className="flex flex-col gap-2">
            {archived.map((account) => (
              <li
                key={account.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border bg-surface px-4 py-3 text-xs"
              >
                <span className="font-semibold">{account.name}</span>
                <span className="flex items-center gap-2 text-muted-foreground">
                  <span>{account.base_currency}</span>
                  <Badge variant="neutral">{tr("Archived")}</Badge>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Dialog ref={createRef} labelledBy="finances-new-account-title" onClose={() => setFailure(null)}>
        <form onSubmit={submitCreate} className="flex flex-col gap-3">
          <h2 id="finances-new-account-title" className="text-sm font-bold">
            {tr("New group")}
          </h2>
          <FormField id="finances-account-name" label={tr("Name")}>
            <input
              id="finances-account-name"
              className={inputClass}
              value={newName}
              maxLength={80}
              required
              autoCapitalize="words"
              onBlur={(event) => setNewName(capitalizeName(event.target.value))}
              onChange={(event) => setNewName(event.target.value)}
            />
          </FormField>
          <FormField id="finances-account-currency" label={tr("Currency")}>
            <Select
              id="finances-account-currency"
              value={newCurrency}
              onChange={(event) => setNewCurrency(event.target.value)}
            >
              {currencyOptions.map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </Select>
          </FormField>
          {isAdminCaller ? (
            <FormField
              id="finances-account-owner-email"
              label={tr("Owner (email)")}
              hint={tr(
                "Leave empty to make yourself the owner; enter another person's email to create the group in their name.",
              )}
            >
              <input
                id="finances-account-owner-email"
                data-testid="finances-account-owner-email"
                type="email"
                className={inputClass}
                value={ownerEmail}
                maxLength={320}
                aria-describedby="finances-account-owner-email-hint"
                onChange={(event) => setOwnerEmail(event.target.value)}
              />
            </FormField>
          ) : (
            <p
              data-testid="finances-account-owner-note"
              className="text-xs text-muted-foreground"
            >
              {tr(
                "You will be the owner of this group; you can invite more people in Members.",
              )}
            </p>
          )}
          {failure ? <FailureAlert failure={failure} messages={messages} /> : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={() => createRef.current?.close()}
              disabled={busy}
            >
              {tr("Cancel")}
            </Button>
            <Button type="submit" className="min-h-11" disabled={busy} aria-busy={busy}>
              {busy ? tr("Saving…") : tr("Create group")}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog ref={bankRef} labelledBy="finances-add-bank-title" onClose={() => setFailure(null)}>
        <form onSubmit={submitBank} className="flex flex-col gap-3">
          <h2 id="finances-add-bank-title" className="text-sm font-bold">
            {tr("Add bank account")}
            {bankTarget ? (
              <span className="ml-2 text-xs font-normal text-muted-foreground">{bankTarget.name}</span>
            ) : null}
          </h2>
          <FormField id="finances-bank-name" label={tr("Name")}>
            <input
              id="finances-bank-name"
              className={inputClass}
              value={bankName}
              maxLength={80}
              required
              autoCapitalize="words"
              onBlur={(event) => setBankName(capitalizeName(event.target.value))}
              onChange={(event) => setBankName(event.target.value)}
            />
          </FormField>
          <FormField id="finances-bank-institution" label={tr("Institution")}>
            <input
              id="finances-bank-institution"
              className={inputClass}
              value={bankInstitution}
              maxLength={80}
              autoCapitalize="words"
              onBlur={(event) => setBankInstitution(capitalizeName(event.target.value))}
              onChange={(event) => setBankInstitution(event.target.value)}
            />
          </FormField>
          <FormField id="finances-bank-kind" label={tr("Type")}>
            <Select
              id="finances-bank-kind"
              value={bankKind}
              onChange={(event) => setBankKind(event.target.value as BankAccountKind)}
            >
              <option value="checking">{tr("Checking")}</option>
              <option value="savings">{tr("Savings")}</option>
              <option value="card">{tr("Card")}</option>
              <option value="cash">{tr("Cash")}</option>
            </Select>
          </FormField>
          <FormField id="finances-bank-last4" label={tr("IBAN last 4 digits")}>
            <input
              id="finances-bank-last4"
              className={inputClass}
              value={bankLast4}
              maxLength={4}
              onChange={(event) => setBankLast4(event.target.value)}
            />
          </FormField>
          {failure ? <FailureAlert failure={failure} messages={messages} /> : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={() => bankRef.current?.close()}
              disabled={busy}
            >
              {tr("Cancel")}
            </Button>
            <Button type="submit" className="min-h-11" disabled={busy} aria-busy={busy}>
              {busy ? tr("Saving…") : tr("Add bank account")}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        ref={resetRef}
        labelledBy="finances-reset-account-title"
        onClose={() => {
          setFailure(null);
          setResetConfirm("");
        }}
      >
        <form onSubmit={confirmReset} className="flex flex-col gap-3">
          <h2 id="finances-reset-account-title" className="text-sm font-bold">
            {tr("Clear imported data")}
          </h2>
          <p className="text-xs text-muted-foreground">
            {tr(
              "This permanently deletes all movements and import history of {name}, including movements linked to rules and their audit decisions. The group, members, bank accounts, envelopes, rules and settings are kept.",
              { name: resetTarget?.name ?? "" },
            )}
          </p>
          <FormField
            id="finances-reset-confirm"
            label={tr("Type {name} to confirm", { name: resetTarget?.name ?? "" })}
          >
            <input
              id="finances-reset-confirm"
              data-testid="finances-reset-confirm"
              className={inputClass}
              value={resetConfirm}
              maxLength={80}
              autoComplete="off"
              onChange={(event) => setResetConfirm(event.target.value)}
            />
          </FormField>
          {failure ? <FailureAlert failure={failure} messages={messages} /> : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={() => resetRef.current?.close()}
              disabled={busy}
            >
              {tr("Cancel")}
            </Button>
            <Button
              type="submit"
              variant="destructive"
              className="min-h-11"
              data-testid="finances-confirm-reset-account"
              disabled={
                busy ||
                !resetTarget ||
                !resetConfirmationMatches(resetTarget.name, resetConfirm)
              }
              aria-busy={busy}
            >
              {busy ? tr("Clearing…") : tr("Clear imported data")}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        ref={archiveRef}
        labelledBy="finances-archive-account-title"
        onClose={() => setFailure(null)}
      >
        <div className="flex flex-col gap-3">
          <h2 id="finances-archive-account-title" className="text-sm font-bold">
            {tr("Archive group")}
          </h2>
          <p className="text-xs text-muted-foreground">
            {tr(
              "Archive {name}? Its movements and imports stay saved, but the group moves to the archived section.",
              { name: archiveTarget?.name ?? "" },
            )}
          </p>
          {failure ? <FailureAlert failure={failure} messages={messages} /> : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={() => archiveRef.current?.close()}
              disabled={busy}
            >
              {tr("Cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              data-testid="finances-confirm-archive-account"
              onClick={() => void confirmArchive()}
              disabled={busy}
              aria-busy={busy}
            >
              {busy ? tr("Saving…") : tr("Archive group")}
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}
