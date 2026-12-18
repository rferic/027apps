import type { ComponentType } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { localizedCatalogue, type LocalizedCatalogue } from "../../src/catalogue";
import {
  currentMonthInTimeZone,
  listBudgets,
  parseMonth,
  type BudgetsView,
} from "../../src/budgets";
import { listImportOptions } from "../../src/movements";

export interface FinancesBudgetsAccountOption {
  id: string;
  name: string;
  base_currency: string;
  role: string | null;
}

export interface FinancesBudgetsScreenInjection {
  initial: BudgetsView | null;
  accounts: FinancesBudgetsAccountOption[];
  initialAccountId: string | null;
  initialMonth: string;
  /** Optional bank-account scope for the progress; reloads keep it. */
  bankAccountId?: string | null;
  catalogue: LocalizedCatalogue;
  messages: TranslationMap;
  locale: Locale;
}

/** Remount key for the budgets tab when its group, bank scope or month changes. */
export function budgetsScopeKey(
  accountId: string,
  bankAccountId: string | null,
  month: string,
): string {
  return `${accountId}:${bankAccountId ?? "all"}:${month}`;
}

export interface FinancesBudgetsPageProps {
  context: ModulePageContext;
  Screen?: ComponentType<FinancesBudgetsScreenInjection>;
}

function searchParam(
  searchParams: Record<string, string | string[] | undefined>,
  key: string,
): string | null {
  const value = searchParams[key];
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  if (Array.isArray(value) && typeof value[0] === "string" && value[0].trim() !== "") {
    return value[0].trim();
  }
  return null;
}

function settingsValue(rows: Record<string, unknown>[], key: string): string | null {
  const row = rows.find((entry) => entry.key === key);
  const value = row?.value;
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/**
 * Finances → Budgets: the full monthly budget workspace of the selected group:
 * progress per personal-spending category group, add/edit/remove for owners and
 * editors and a read-only view for viewers. The month and bank-account scope
 * live in the URL; the client screen refreshes through the module API.
 */
export default async function FinancesBudgetsPage({
  context,
  Screen,
}: FinancesBudgetsPageProps) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const catalogue = localizedCatalogue(locale);
  const options = await listImportOptions({ db: context.db }, context.caller.userId);
  const requested = searchParam(context.searchParams, "account");
  const account = options.accounts.find((entry) => entry.id === requested) ?? null;
  if (!account) {
    return (
      <section aria-labelledby="finances-budgets-title" className="flex flex-col gap-2">
        <h1 id="finances-budgets-title" className="text-base font-bold">
          {tr("Monthly budgets")}
        </h1>
        <p role="status" className="text-xs text-muted-foreground">
          {tr("Choose a group")}
        </p>
      </section>
    );
  }
  const requestedBank = searchParam(context.searchParams, "bank_account");
  const bankAccountId =
    account.bank_accounts.length > 1 &&
    account.bank_accounts.some((bank) => bank.id === requestedBank)
      ? requestedBank
      : null;
  const { rows: settingRows } = await context.db.query(
    "select key, value from public.settings where key = 'localization.timezone'",
  );
  const timeZone = settingsValue(settingRows, "localization.timezone");
  const requestedMonth = searchParam(context.searchParams, "budget_month");
  let month = currentMonthInTimeZone(timeZone);
  try {
    if (requestedMonth) month = parseMonth(requestedMonth).month;
  } catch {
    // An invalid month in the URL falls back to the current month.
  }
  const budgets = await listBudgets({ db: context.db }, context.caller.userId, {
    accountId: account.id,
    month,
    timeZone,
    ...(bankAccountId ? { bankAccountId } : {}),
  });
  const accounts: FinancesBudgetsAccountOption[] = [
    {
      id: account.id,
      name: account.name,
      base_currency: account.base_currency,
      role: account.role ?? null,
    },
  ];

  if (!Screen) {
    return (
      <section className="flex flex-col gap-2">
        <h1 className="text-base font-bold">{tr("Monthly budgets")}</h1>
        <p className="text-xs text-muted-foreground">{tr("Budgets")}</p>
      </section>
    );
  }

  return (
    <Screen
      key={budgetsScopeKey(account.id, bankAccountId, budgets.month)}
      initial={budgets}
      accounts={accounts}
      initialAccountId={account.id}
      initialMonth={budgets.month}
      bankAccountId={bankAccountId}
      catalogue={catalogue}
      messages={messages}
      locale={locale}
    />
  );
}
