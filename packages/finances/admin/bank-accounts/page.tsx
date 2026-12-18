import type { ComponentType } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { listAccountsForPanel, type AccountView } from "../../src/accounts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface FinancesBankAccountsPanelInjection {
  account: AccountView;
  callerRole: "user" | "admin" | "super_admin";
  messages: TranslationMap;
  locale: Locale;
}

export interface FinancesBankAccountsPageProps {
  context: ModulePageContext;
  BankAccountsPanel?: ComponentType<FinancesBankAccountsPanelInjection>;
}

/**
 * Finances → Bank accounts: the group's bank accounts (list, add and the
 * per-bank missing-statement reminder) plus the owner's group actions that
 * used to live on the removed group overview. Bank account writes stay in the
 * injected client panel and go through the module API.
 */
export default async function FinancesBankAccountsPage({
  context,
  BankAccountsPanel,
}: FinancesBankAccountsPageProps) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const isPanelAdmin =
    context.caller.role === "admin" || context.caller.role === "super_admin";
  const accounts = await listAccountsForPanel({ db: context.db }, context.caller.userId, {
    includeAll: isPanelAdmin,
  });
  const rawAccount = context.searchParams.account;
  const requested = typeof rawAccount === "string" && UUID.test(rawAccount) ? rawAccount : null;
  const selected = requested
    ? accounts.find(
        (account) => account.id === requested && (account.is_member || isPanelAdmin),
      ) ?? null
    : null;

  if (!selected) {
    return (
      <section aria-labelledby="finances-bank-accounts-page-title" className="flex flex-col gap-2">
        <h1 id="finances-bank-accounts-page-title" className="text-base font-bold">
          {tr("Bank accounts")}
        </h1>
        <p role="status" className="text-xs text-muted-foreground">
          {tr("Choose a group")}
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="finances-bank-accounts-page-title" className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 id="finances-bank-accounts-page-title" className="text-base font-bold">
          {tr("Bank accounts")}
        </h1>
      </header>
      {BankAccountsPanel ? (
        <BankAccountsPanel
          account={selected}
          callerRole={context.caller.role}
          messages={messages}
          locale={locale}
        />
      ) : (
        <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
          {selected.bank_accounts.length === 0
            ? tr("No bank accounts")
            : selected.bank_accounts.map((bank) => bank.name).join(" · ")}
        </p>
      )}
    </section>
  );
}
