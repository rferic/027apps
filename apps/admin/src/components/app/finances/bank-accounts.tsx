"use client";

import Link from "next/link";
import { useState } from "react";
import type {
  BankAccountKind,
  FinancesAccountView,
  FinancesBankAccountView,
} from "@027apps/finances/accounts.js";
import {
  FinancesBankReminderToggle,
  NewBankAccountSheet,
  type FinancesSheetAction,
} from "@/components/app/finances/home-forms";
import type { FinancesHomeLabels } from "@/lib/app/finances-labels";

function roleLabel(role: FinancesAccountView["role"], labels: FinancesHomeLabels): string {
  if (role === "owner") return labels.owner;
  if (role === "member") return labels.member;
  return labels.viewer;
}

function kindLabel(kind: BankAccountKind, labels: FinancesHomeLabels): string {
  if (kind === "savings") return labels.savings;
  if (kind === "card") return labels.card;
  if (kind === "cash") return labels.cash;
  return labels.checking;
}

/**
 * `/app/finances/bank-accounts`: the group's bank accounts, with the add-bank
 * flow, the per-bank missing-statement reminder and links back to Movimientos
 * and Informe after a bank is added. A viewer or an orphaned group stays
 * read-only: no add action and the reminder switch is disabled.
 */
export function FinancesBankAccountsManager({
  account,
  createAction,
  reminderAction,
  labels,
}: {
  account: FinancesAccountView;
  createAction: FinancesSheetAction;
  reminderAction: FinancesSheetAction;
  labels: FinancesHomeLabels;
}) {
  const canEdit = account.role !== "viewer" && !account.orphaned;
  const [banks, setBanks] = useState<FinancesBankAccountView[]>(() => account.bank_accounts);
  const [added, setAdded] = useState(false);
  const accountQuery = `account=${encodeURIComponent(account.id)}`;

  function onCreated(created: {
    id: string;
    name: string;
    institution: string | null;
    kind: string;
    currency: string;
    iban_last4: string | null;
  }): void {
    setBanks((current) => [
      ...current,
      {
        id: created.id,
        account_id: account.id,
        name: created.name,
        institution: created.institution,
        kind: created.kind as BankAccountKind,
        currency: created.currency,
        iban_last4: created.iban_last4,
        opening_balance_minor: null,
        statement_reminder_enabled: true,
      },
    ]);
    setAdded(true);
  }

  return (
    <section
      className="app-fin-card"
      aria-labelledby="finances-bank-accounts-title"
      data-testid="finances-bank-accounts"
    >
      <div className="app-fin-card-head">
        <h2 id="finances-bank-accounts-title" className="app-fin-card-title">
          {labels.bankAccounts}
        </h2>
        <span className="app-fin-role-badge">{roleLabel(account.role, labels)}</span>
      </div>
      {account.orphaned ? <p className="app-fin-note">{labels.orphanedNotice}</p> : null}
      {banks.length === 0 ? (
        <p className="app-fin-empty" data-testid="finances-no-bank-accounts">
          {labels.noBankAccounts}
        </p>
      ) : (
        <ul role="list" className="app-fin-bank-list">
          {banks.map((bank) => (
            <li
              key={bank.id}
              data-testid={`finances-bank-${bank.id}`}
              className="app-fin-bank-row app-fin-bank-row--reminder"
            >
              <span className="app-fin-bank-main">
                <span className="app-member-name">{bank.name}</span>
                <span className="app-member-sub">
                  {[bank.institution, kindLabel(bank.kind, labels), bank.currency]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              {bank.iban_last4 ? (
                <span className="app-fin-role-badge">····{bank.iban_last4}</span>
              ) : null}
              <FinancesBankReminderToggle
                key={`${bank.id}-${bank.statement_reminder_enabled}`}
                accountId={account.id}
                bankAccountId={bank.id}
                bankName={bank.name}
                enabled={bank.statement_reminder_enabled}
                disabled={!canEdit}
                action={reminderAction}
                labels={labels}
              />
            </li>
          ))}
        </ul>
      )}
      {added ? (
        <div className="app-fin-actions" role="status" data-testid="finances-bank-account-added">
          <span className="app-fin-note">{labels.bankAccountCreated}</span>
          <Link
            className="app-btn app-btn--ghost"
            href={`/app/finances/report?${accountQuery}`}
          >
            {labels.report}
          </Link>
          <Link
            className="app-btn app-btn--primary"
            href={`/app/finances/movements?${accountQuery}`}
          >
            {labels.movements}
          </Link>
        </div>
      ) : null}
      {canEdit ? (
        <div className="app-fin-actions">
          <NewBankAccountSheet
            key={account.id}
            accountId={account.id}
            baseCurrency={account.base_currency}
            action={createAction}
            labels={labels}
            onCreated={onCreated}
          />
        </div>
      ) : null}
    </section>
  );
}
