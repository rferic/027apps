import { redirect } from "next/navigation";
import {
  FinancesGroupBar,
  FinancesHeader,
  FinancesTabs,
  financesImportHref,
} from "@/components/app/finances/header";
import { FinancesBankAccountFilter } from "@/components/app/finances/bank-filter";
import { FinancesPwaBudgetsCard } from "@/components/app/finances/budgets-card";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import { currentMonthInTimeZone } from "@027apps/finances/budgets.js";
import {
  loadFinancesBudgets,
  loadFinancesImportOptions,
  loadFinancesTimeZone,
} from "@/lib/app/finances";
import {
  financesBankChoices,
  firstParamRecord,
  resolveFinancesBankFilter,
} from "@/lib/app/finances-bank";
import { financesTabLabels } from "@/lib/app/finances-labels";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import { getDictionary } from "@027apps/i18n/dictionary.js";
import type { Locale } from "@027apps/i18n/types.js";
import type { BudgetsResult } from "@/lib/finances-client";

/** Reads the session, the locale and the selected group's budgets per request. */
export const instant = false;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function validMonth(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed) ? trimmed : null;
}

/** Remount key so changing the bank filter or month reloads the client card. */
export function pwaBudgetsScopeKey(
  accountId: string,
  bankAccountId: string | null,
  month: string,
): string {
  return `${accountId}:${bankAccountId ?? "all"}:${month}`;
}

/**
 * `/app/finances/budgets`: full monthly budgets workspace of the selected group
 * with add/edit/remove for owners and editors, read-only progress for viewers,
 * and the shared bank-account filter when the group has more than one bank.
 */
// eslint-disable-next-line complexity
export default async function FinancesBudgetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAppSession();
  const [query, locale, icon, modules] = await Promise.all([
    searchParams,
    requestLocale(),
    loadModuleIcon("finances"),
    loadAppModules(),
  ]);
  const tr = pwaTranslator(locale);
  const catalogue = localizedCatalogue(locale);
  const options = await loadFinancesImportOptions(user.id);
  const requested = firstValue(query.account) ?? null;
  const selected = requested
    ? options.accounts.find((account) => account.id === requested) ?? null
    : null;
  if (!selected) redirect("/app/finances");
  const banks = financesBankChoices(selected);
  const selectedBankId = resolveFinancesBankFilter(banks, query.bank_account);
  const requestedMonth = validMonth(firstValue(query.budget_month));
  let budgets: BudgetsResult | null = null;
  try {
    budgets = await loadFinancesBudgets(user.id, selected.id, requestedMonth, selectedBankId);
  } catch {
    budgets = null;
  }
  const initialMonth =
    budgets?.month ??
    requestedMonth ??
    currentMonthInTimeZone(await loadFinancesTimeZone());
  const accounts = [
    {
      id: selected.id,
      name: selected.name,
      base_currency: selected.base_currency,
      role: selected.role ?? null,
    },
  ];
  const messages = getDictionary(locale);

  return (
    <div className="app-page app-fin">
      <FinancesHeader
        title={appModuleFor(modules, "finances")?.name ?? "Finanzas"}
        icon={icon}
        moduleName={appModuleFor(modules, "finances")?.name ?? "Finanzas"}
        backLabel={tr("Back")}
      />
      <FinancesTabs
        current="budgets"
        accountId={selected.id}
        bankAccountId={selectedBankId}
        labels={financesTabLabels(tr)}
      />
      <FinancesGroupBar
        groupName={selected.name}
        changeLabel={tr("Change group")}
        importHref={financesImportHref(selected.id, selectedBankId)}
        importLabel={tr("Import statement")}
      >
        {banks.length > 1 ? (
          <FinancesBankAccountFilter
            label={tr("Bank account")}
            allLabel={tr("All bank accounts")}
            banks={banks}
            selectedId={selectedBankId}
            basePath="/app/finances/budgets"
            query={firstParamRecord(query)}
          />
        ) : null}
      </FinancesGroupBar>
      <FinancesPwaBudgetsCard
        key={pwaBudgetsScopeKey(selected.id, selectedBankId, initialMonth)}
        initial={budgets}
        accounts={accounts}
        initialAccountId={selected.id}
        bankAccountId={selectedBankId}
        initialMonth={initialMonth}
        catalogue={catalogue}
        locale={locale as Locale}
        messages={messages}
      />
    </div>
  );
}
