import type { ComponentType } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { listAccountsForPanel, type AccountView } from "../../src/accounts";
import { listImports, type ImportView } from "../../src/imports";

export interface FinancesAccountsPanelInjection {
  accounts: AccountView[];
  currencies: string[];
  defaultCurrency: string;
  callerRole: "user" | "admin" | "super_admin";
  messages: TranslationMap;
  locale: Locale;
  variant?: "manage" | "chooser";
}

export interface FinancesOverviewPageProps {
  context: ModulePageContext;
  /** Injected by the panel wrapper: accounts and bank account management. */
  AccountsPanel?: ComponentType<FinancesAccountsPanelInjection>;
}

function formatDay(value: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(
      new Date(`${value}T00:00:00Z`),
    );
  } catch {
    return value;
  }
}

function ChecksumBadge({
  value,
  tr,
}: {
  value: ImportView["checksum_ok"];
  tr: (text: string) => string;
}) {
  if (value === true) {
    return <span className="font-semibold text-success">{tr("OK")}</span>;
  }
  if (value === false) {
    return <span className="font-semibold text-destructive">{tr("Mismatch")}</span>;
  }
  return <span className="text-muted-foreground">{tr("Unverifiable")}</span>;
}

/**
 * Finances overview (spec §10.1): shared accounts and bank accounts, the
 * latest confirmed imports and shortcuts to import. Writes live in the
 * injected client panel and go through the module API.
 */
export default async function FinancesOverviewPage({
  context,
  AccountsPanel,
}: FinancesOverviewPageProps) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const Link = context.linkComponent ?? "a";
  const isPanelAdmin =
    context.caller.role === "admin" || context.caller.role === "super_admin";
  const rawAccount = context.searchParams.account;
  const requestedAccountId =
    typeof rawAccount === "string" ? rawAccount.trim() : "";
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
  const selected =
    accounts.find(
      (account) => account.id === requestedAccountId && (account.is_member || isPanelAdmin),
    ) ?? null;
  const canReadGroupData = selected !== null && selected.is_member;
  const allImports =
    selected !== null && selected.is_member
      ? await listImports({ db: context.db }, context.caller.userId, {
          accountId: selected.id,
        })
      : [];
  const recentImports = allImports.slice(0, 5);
  const currencies = currencyResult.rows
    .map((row) => String(row.code ?? "").trim())
    .filter((code) => code !== "");
  const rawDefault = settingResult.rows[0]?.value;
  const defaultCurrency =
    typeof rawDefault === "string" && rawDefault.trim() !== ""
      ? rawDefault.trim()
      : currencies[0] ?? "EUR";
  if (currencies.length === 0) currencies.push(defaultCurrency);
  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
  const accountHref = (route: string) =>
    selected
      ? `/panel/finances/${route}?account=${encodeURIComponent(selected.id)}`
      : `/panel/finances/${route}`;

  if (selected === null) {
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
            variant="chooser"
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
                {visibleAccounts
                  .map((account) => (
                    <li key={account.id} className="rounded-card border border-border bg-surface p-3">
                      <a
                        href={`/panel/finances?account=${encodeURIComponent(account.id)}`}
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

  return (
    <section aria-labelledby="finances-overview-title" className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <h1 id="finances-overview-title" className="text-base font-bold">
          {tr("Finances overview")}
        </h1>
        <p className="text-xs text-muted-foreground">
          {tr("Shared groups, bank accounts and recent confirmed imports.")}
        </p>
        {canReadGroupData ? (
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={accountHref("import")}
            className="inline-flex min-h-11 items-center rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {tr("Import a statement")}
          </Link>
          <Link
            href={accountHref("imports")}
            className="inline-flex min-h-11 items-center rounded-control border border-border px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {tr("View imports")}
          </Link>
          <Link
            href={accountHref("report")}
            className="inline-flex min-h-11 items-center rounded-control border border-border px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {tr("Report")}
          </Link>
          <Link
            href={accountHref("movements")}
            className="inline-flex min-h-11 items-center rounded-control border border-border px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {tr("Movements")}
          </Link>
          <Link
            href={accountHref("recurring")}
            className="inline-flex min-h-11 items-center rounded-control border border-border px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {tr("Recurring expenses")}
          </Link>
        </div>
        ) : null}
      </header>

      {AccountsPanel ? (
        <AccountsPanel
          accounts={[selected]}
          currencies={currencies}
          defaultCurrency={defaultCurrency}
          callerRole={context.caller.role}
          messages={messages}
          locale={locale}
          variant="manage"
        />
      ) : (
        <section aria-labelledby="finances-accounts-fallback" className="flex flex-col gap-2">
          <h2 id="finances-accounts-fallback" className="text-sm font-bold">
            {tr("Groups")}
          </h2>
          <ul className="flex flex-col gap-2 text-xs">
            <li className="rounded-card border border-border bg-surface p-3">
              <span className="font-semibold">{selected.name}</span> · {selected.base_currency}
            </li>
          </ul>
        </section>
      )}

      {canReadGroupData ? (
      <section aria-labelledby="finances-recent-imports-title" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="finances-recent-imports-title" className="text-sm font-bold">
            {tr("Recent imports")}
          </h2>
          <Link href={accountHref("imports")} className="text-xs font-semibold text-accent hover:underline">
            {tr("View imports")}
          </Link>
        </div>
        {recentImports.length === 0 ? (
          <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
            {tr("No confirmed imports yet.")}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-card border border-border bg-surface p-3">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">{tr("Recent imports")}</caption>
              <thead className="text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th scope="col" className="px-2 py-2">{tr("Period")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Group")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Created")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Skipped")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Checksum")}</th>
                </tr>
              </thead>
              <tbody>
                {recentImports.map((entry) => (
                  <tr key={entry.id} className="border-t border-border">
                    <td className="px-2 py-2 whitespace-nowrap">
                      {formatDay(entry.period_start, locale)} → {formatDay(entry.period_end, locale)}
                    </td>
                    <td className="px-2 py-2">
                      {accountNames.get(entry.account_id) ?? entry.account_id}
                    </td>
                    <td className="px-2 py-2 font-mono tabular-nums">{entry.movements_created}</td>
                    <td className="px-2 py-2 font-mono tabular-nums">{entry.movements_skipped}</td>
                    <td className="px-2 py-2">
                      <ChecksumBadge value={entry.checksum_ok} tr={tr} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      ) : null}
    </section>
  );
}
