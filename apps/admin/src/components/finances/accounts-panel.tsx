"use client";

import { useRef, useState, type FormEvent } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { AccountView } from "@027apps/finances/accounts.js";
import { FailureAlert } from "@/components/finances/import-review";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, inputClass } from "@/components/ui/form";
import { Select } from "@/components/ui/select";
import { capitalizeName } from "@/lib/name-case";
import {
  freshIdempotencyKey,
  requestCreateAccount,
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

function sortAccounts(accounts: AccountView[]): AccountView[] {
  return [...accounts].sort((left, right) => {
    const leftArchived = left.archived_at ? 1 : 0;
    const rightArchived = right.archived_at ? 1 : 0;
    if (leftArchived !== rightArchived) return leftArchived - rightArchived;
    return left.name.localeCompare(right.name);
  });
}

function AccountCard({
  account,
  messages,
}: {
  account: AccountView;
  messages: TranslationMap;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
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
      ) : (
        <p className="text-xs text-muted-foreground">
          {activeBanks.map((bank) => bank.name).join(" · ")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={`/panel/finances/movements?account=${encodeURIComponent(account.id)}`}
          data-testid={`finances-enter-group-${account.id}`}
          className="inline-flex min-h-11 items-center rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {tr("Enter group")}
        </a>
      </div>
    </li>
  );
}

/**
 * Shared groups chooser (spec §10.1). Every mutation uses the module's REST
 * API; archived groups stay visible in their own section.
 */
// The single component owns the group chooser and its create-group dialog.
// eslint-disable-next-line complexity
export function FinancesAccountsPanel({
  accounts: initialAccounts,
  currencies,
  defaultCurrency,
  callerRole,
  messages,
}: FinancesAccountsPanelProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const isAdminCaller = callerRole === "admin" || callerRole === "super_admin";
  const [accounts, setAccounts] = useState<AccountView[]>(() => sortAccounts(initialAccounts));
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCurrency, setNewCurrency] = useState(defaultCurrency || currencies[0] || "EUR");
  const [ownerEmail, setOwnerEmail] = useState("");
  const createRef = useRef<HTMLDialogElement>(null);

  const currencyOptions = currencies.length > 0 ? currencies : ["EUR"];
  const active = accounts.filter((account) => account.archived_at === null);
  const archived = accounts.filter((account) => account.archived_at !== null);

  function openCreate() {
    setFailure(null);
    setNotice(null);
    setNewName("");
    setNewCurrency(defaultCurrency || currencyOptions[0] || "EUR");
    setOwnerEmail("");
    createRef.current?.showModal();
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
            <AccountCard key={account.id} account={account} messages={messages} />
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
    </section>
  );
}
