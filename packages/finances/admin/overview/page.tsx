import type { ComponentType } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { listAccountsForPanel, type AccountView } from "../../src/accounts";

export interface FinancesAccountsPanelInjection {
  accounts: AccountView[];
  currencies: string[];
  defaultCurrency: string;
  callerRole: "user" | "admin" | "super_admin";
  messages: TranslationMap;
  locale: Locale;
}

export interface FinancesOverviewPageProps {
  context: ModulePageContext;
  /** Injected by the panel wrapper: groups list and group creation. */
  AccountsPanel?: ComponentType<FinancesAccountsPanelInjection>;
}

/**
 * Finances module home: the shared group chooser. Entering a group opens its
 * Movimientos workspace; the group's bank accounts live in the bank-accounts
 * tab and its members in the members tab. Writes for creating a group live in
 * the injected client panel and go through the module API.
 */
export default async function FinancesOverviewPage({
  context,
  AccountsPanel,
}: FinancesOverviewPageProps) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const isPanelAdmin =
    context.caller.role === "admin" || context.caller.role === "super_admin";
  const [accounts, currencyResult, settingResult] = await Promise.all([
    listAccountsForPanel({ db: context.db }, context.caller.userId, {
      includeAll: isPanelAdmin,
    }),
    context.db.query(
      "select code from public.currencies where enabled = true order by code asc",
    ),
    context.db.query("select value from public.settings where key = 'finances.default_currency'"),
  ]);
  const visibleAccounts = isPanelAdmin
    ? accounts
    : accounts.filter((account) => account.is_member);
  const currencies = currencyResult.rows
    .map((row) => String(row.code ?? "").trim())
    .filter((code) => code !== "");
  const rawDefault = settingResult.rows[0]?.value;
  const defaultCurrency =
    typeof rawDefault === "string" && rawDefault.trim() !== ""
      ? rawDefault.trim()
      : currencies[0] ?? "EUR";
  if (currencies.length === 0) currencies.push(defaultCurrency);

  return (
    <section aria-labelledby="finances-overview-title" className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <h1 id="finances-overview-title" className="text-base font-bold">
          {tr("Choose a group")}
        </h1>
        <p className="text-xs text-muted-foreground">
          {tr("Select a group to see its report, movements and budgets.")}
        </p>
      </header>
      {AccountsPanel ? (
        <AccountsPanel
          accounts={visibleAccounts}
          currencies={currencies}
          defaultCurrency={defaultCurrency}
          callerRole={context.caller.role}
          messages={messages}
          locale={locale}
        />
      ) : (
        <section aria-labelledby="finances-accounts-fallback" className="flex flex-col gap-2">
          <h2 id="finances-accounts-fallback" className="text-sm font-bold">
            {tr("Groups")}
          </h2>
          {visibleAccounts.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {tr("There are no groups yet. Create a group and a bank account first.")}
            </p>
          ) : (
            <ul className="flex flex-col gap-2 text-xs">
              {visibleAccounts.map((account) => (
                <li key={account.id} className="rounded-card border border-border bg-surface p-3">
                  <a
                    href={`/panel/finances/movements?account=${encodeURIComponent(account.id)}`}
                    className="font-semibold text-accent hover:underline"
                  >
                    {account.name}
                  </a>{" "}
                  · {account.base_currency}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </section>
  );
}
