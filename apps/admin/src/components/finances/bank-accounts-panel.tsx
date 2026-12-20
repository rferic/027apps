"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { AccountView, BankAccountKind, BankAccountView } from "@027apps/finances/accounts.js";
import { FailureAlert } from "@/components/finances/import-review";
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
  requestResetAccountData,
  requestSetBankAccountReminder,
  type FinancesFailure,
} from "@/lib/finances-client";

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface FinancesBankAccountsPanelProps {
  account: AccountView;
  callerRole: "user" | "admin" | "super_admin";
  messages: TranslationMap;
  locale: Locale;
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

/**
 * Group-level bank account management: lists the active bank accounts (name,
 * institution, kind, currency, masked last four and the per-bank
 * missing-statement reminder), adds bank accounts and keeps the owner's group
 * actions (clear imported data and archive group) reachable now that the group
 * overview is gone. The API supports listing, adding and the reminder switch;
 * no unsupported rename/archive/delete bank operation is invented here.
 */
// The single component owns the add-bank, reset and archive dialogs.
// eslint-disable-next-line complexity
export function FinancesBankAccountsPanel({
  account,
  messages,
}: FinancesBankAccountsPanelProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const router = useRouter();
  const [banks, setBanks] = useState<BankAccountView[]>(() =>
    account.bank_accounts.filter((bank) => bank.archived_at === null),
  );
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bankName, setBankName] = useState("");
  const [bankInstitution, setBankInstitution] = useState("");
  const [bankKind, setBankKind] = useState<BankAccountKind>("checking");
  const [bankLast4, setBankLast4] = useState("");
  const [resetConfirm, setResetConfirm] = useState("");
  const bankRef = useRef<HTMLDialogElement>(null);
  const resetRef = useRef<HTMLDialogElement>(null);
  const archiveRef = useRef<HTMLDialogElement>(null);

  const canWrite = account.is_member && account.role !== "viewer";
  const canArchive = account.is_member && account.role === "owner";
  const canChange = canWrite && account.archived_at === null && !account.orphaned;

  function openBank() {
    setFailure(null);
    setNotice(null);
    setBankName("");
    setBankInstitution("");
    setBankKind("checking");
    setBankLast4("");
    bankRef.current?.showModal();
  }

  function openReset() {
    setFailure(null);
    setNotice(null);
    setResetConfirm("");
    resetRef.current?.showModal();
  }

  function openArchive() {
    setFailure(null);
    setNotice(null);
    archiveRef.current?.showModal();
  }

  async function submitBank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
    const result = await requestAddBankAccount(account.id, payload, freshIdempotencyKey());
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setBanks((current) =>
      [...current, result.value].sort((left, right) => left.name.localeCompare(right.name)),
    );
    setNotice(tr("Bank account added."));
    bankRef.current?.close();
  }

  async function toggleReminder(
    bank: BankAccountView,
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
    setBanks((current) =>
      current.map((candidate) => (candidate.id === bank.id ? result.value : candidate)),
    );
  }

  async function confirmReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetConfirmationMatches(account.name, resetConfirm)) return;
    setBusy(true);
    setFailure(null);
    const result = await requestResetAccountData(
      account.id,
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
    router.refresh();
  }

  async function confirmArchive() {
    setBusy(true);
    setFailure(null);
    const result = await requestArchiveAccount(account.id, freshIdempotencyKey());
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    archiveRef.current?.close();
    router.push("/panel/finances");
    router.refresh();
  }

  const groupQuery = `account=${encodeURIComponent(account.id)}`;

  return (
    <section aria-labelledby="finances-bank-accounts-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="finances-bank-accounts-title" className="text-sm font-bold">
            {tr("Bank accounts")}
          </h2>
          <span className="text-[11px] text-muted-foreground">
            {account.base_currency} · {roleLabel(account.role, tr)}
            {account.orphaned ? ` · ${tr("No active owner")}` : ""}
          </span>
        </div>
        {canChange ? (
          <Button
            type="button"
            className="min-h-11"
            data-testid={`finances-add-bank-${account.id}`}
            onClick={openBank}
          >
            {tr("Add bank account")}
          </Button>
        ) : null}
      </div>

      {notice ? (
        <p role="status" className="rounded-control border border-border bg-muted px-3 py-2 text-xs">
          {notice}
        </p>
      ) : null}
      {failure ? <FailureAlert failure={failure} messages={messages} /> : null}

      {banks.length === 0 ? (
        <p
          role="status"
          data-testid="finances-no-bank-accounts"
          className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground"
        >
          {tr("No bank accounts")}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {banks.map((bank) => (
            <li
              key={bank.id}
              data-testid={`finances-bank-${bank.id}`}
              className="flex flex-col gap-2 rounded-control border border-border bg-surface px-3 py-2 text-xs"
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
                  disabled={!canChange || busy}
                  aria-label={`${tr("Missing statement reminder")} · ${bank.name}`}
                  onChange={(event) => void toggleReminder(bank, event.target.checked)}
                />
                <span>{tr("Missing statement reminder")}</span>
              </label>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <a
          href={`/panel/finances/movements?${groupQuery}`}
          data-testid="finances-bank-accounts-goto-movements"
          className="inline-flex min-h-11 items-center rounded-control border border-border px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {tr("Movements")}
        </a>
        <a
          href={`/panel/finances/report?${groupQuery}`}
          data-testid="finances-bank-accounts-goto-report"
          className="inline-flex min-h-11 items-center rounded-control border border-border px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {tr("Report")}
        </a>
      </div>

      {canArchive && account.archived_at === null ? (
        <section aria-labelledby="finances-group-actions-title" className="flex flex-col gap-2">
          <h2 id="finances-group-actions-title" className="text-sm font-semibold text-muted-foreground">
            {tr("Group")}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              data-testid={`finances-reset-account-${account.id}`}
              onClick={openReset}
            >
              {tr("Clear imported data")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              data-testid={`finances-archive-account-${account.id}`}
              onClick={openArchive}
            >
              {tr("Archive group")}
            </Button>
          </div>
        </section>
      ) : null}

      <Dialog ref={bankRef} labelledBy="finances-add-bank-title" onClose={() => setFailure(null)}>
        <form onSubmit={submitBank} className="flex flex-col gap-3">
          <h2 id="finances-add-bank-title" className="text-sm font-bold">
            {tr("Add bank account")}
            <span className="ml-2 text-xs font-normal text-muted-foreground">{account.name}</span>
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
              inputMode="numeric"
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
              { name: account.name },
            )}
          </p>
          <FormField
            id="finances-reset-confirm"
            label={tr("Type {name} to confirm", { name: account.name })}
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
              disabled={busy || !resetConfirmationMatches(account.name, resetConfirm)}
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
              { name: account.name },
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
