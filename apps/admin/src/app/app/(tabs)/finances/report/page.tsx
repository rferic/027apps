import { redirect } from "next/navigation";
import { EmptyState } from "@/components/app/states";
import { FinancesGroupBar, FinancesHeader, FinancesTabs } from "@/components/app/finances/header";
import { FinancesBankAccountFilter } from "@/components/app/finances/bank-filter";
import { FinancesFilters } from "@/components/app/finances/filters";
import { FinancesReportView } from "@/components/app/finances/report-view";
import { FinancesPwaBudgetsCard } from "@/components/app/finances/budgets-card";
import { localizedCatalogue, type LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { ImportOptions } from "@027apps/finances/movements.js";
import type { AccountReport } from "@027apps/finances/report.js";
import { loadFinancesBudgets, loadFinancesImportOptions, loadFinancesReport } from "@/lib/app/finances";
import { financesFilterParams, financesYear, financesYearRange, parseFinancesFilters, toModuleFilter, type FinancesFilterValues } from "@/lib/app/finances-filters";
import {
  financesBankChoices,
  firstParamRecord,
  resolveFinancesBankFilter,
} from "@/lib/app/finances-bank";
import {
  financesActiveGroupLeaves,
  financesCategoryDetail,
} from "@/lib/app/finances-report";
import {
  financesFilterLabels,
  financesReportLabels,
  financesTabLabels,
} from "@/lib/app/finances-labels";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import { getDictionary } from "@027apps/i18n/dictionary.js";
import type { Locale } from "@027apps/i18n/types.js";
import type { BudgetsResult } from "@/lib/finances-client";
import type { Translator } from "@/lib/app/types";

/** Reads the session, the locale and the report per request. */
export const instant = false;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The report defaults to the current calendar year; a query can narrow or widen it. */
function reportFilters(query: Record<string, string | string[] | undefined>): FinancesFilterValues {
  const parsed = parseFinancesFilters(query);
  const defaults = financesYearRange(financesYear());
  return {
    ...parsed,
    from: parsed.from || defaults.from,
    to: parsed.to || defaults.to,
  };
}

function reportYear(filters: FinancesFilterValues): number {
  return Number(filters.to.slice(0, 4)) || financesYear();
}

function reportHref(
  filters: FinancesFilterValues,
  accountId: string,
  categoryKey?: string | null,
  bankAccountId?: string | null,
): string {
  const params = financesFilterParams(filters, { account: accountId });
  if (bankAccountId) params.set("bank_account", bankAccountId);
  if (categoryKey) params.set("category", categoryKey);
  return `/app/finances/report?${params.toString()}`;
}

function selectedAccount(options: ImportOptions, requested: string | null) {
  return requested ? options.accounts.find((account) => account.id === requested) ?? null : null;
}

function detailGroupKey(
  query: Record<string, string | string[] | undefined>,
  catalogue: LocalizedCatalogue,
): string | null {
  const requested = firstValue(query.category)?.trim();
  if (!requested) return null;
  return catalogue.groups.some((group) => group.key === requested) ? requested : null;
}

async function loadReportData(input: {
  userId: string;
  options: ImportOptions;
  filters: FinancesFilterValues;
  requested: string | null;
  catalogue: LocalizedCatalogue;
  groupKey: string | null;
  bankAccountId: string | null;
}): Promise<{
  selected: ImportOptions["accounts"][number] | null;
  report: AccountReport | null;
  selectedEnvelopes: ImportOptions["envelopes"];
  detailLeaves: string[] | null;
}> {
  const { userId, options, filters, requested, catalogue, groupKey, bankAccountId } = input;
  const selected = selectedAccount(options, requested);
  if (!selected) {
    return { selected: null, report: null, selectedEnvelopes: [], detailLeaves: null };
  }
  const detailLeaves = groupKey
    ? financesActiveGroupLeaves(catalogue, groupKey, filters.categories)
    : null;
  const moduleFilter = toModuleFilter(filters);
  const report = await loadFinancesReport(userId, {
    ...moduleFilter,
    ...(detailLeaves ? { categories: detailLeaves } : {}),
    accountId: selected.id,
    ...(bankAccountId ? { bankAccountId } : {}),
    from: filters.from,
    to: filters.to,
    year: reportYear(filters),
  });
  return {
    selected,
    report,
    selectedEnvelopes: options.envelopes.filter((envelope) => envelope.account_id === selected.id),
    detailLeaves,
  };
}

// eslint-disable-next-line complexity
function ReportBody({
  selected,
  report,
  selectedEnvelopes,
  filters,
  catalogue,
  locale,
  tr,
  messages,
  groupKey,
  detailLeaves,
  budgets,
  budgetAccounts,
  budgetMonth,
  bankAccountId = null,
}: {
  selected: ImportOptions["accounts"][number] | null;
  report: AccountReport | null;
  selectedEnvelopes: ImportOptions["envelopes"];
  filters: FinancesFilterValues;
  catalogue: LocalizedCatalogue;
  locale: Locale;
  tr: Translator;
  messages: ReturnType<typeof getDictionary>;
  groupKey: string | null;
  detailLeaves: string[] | null;
  budgets: BudgetsResult | null;
  budgetAccounts: { id: string; name: string; base_currency: string; role: string | null }[];
  budgetMonth: string;
  bankAccountId?: string | null;
}) {
  if (!selected || !report) {
    return (
      <EmptyState
        title={tr("No groups yet.")}
        message={tr("Create the first group to start importing statements.")}
      />
    );
  }
  const detail = groupKey
    ? financesCategoryDetail(catalogue, groupKey, report, detailLeaves)
    : null;
  const extraParams: Record<string, string> = {};
  if (detail) extraParams.category = detail.key;
  if (bankAccountId) extraParams.bank_account = bankAccountId;
  const extra = Object.keys(extraParams).length > 0 ? extraParams : undefined;
  return (
    <>
      <FinancesFilters
        basePath="/app/finances/report"
        accountId={selected.id}
        initial={filters}
        catalogue={catalogue}
        envelopes={selectedEnvelopes}
        labels={financesFilterLabels(tr)}
        locale={locale}
        extraParams={extra}
      />
      <FinancesPwaBudgetsCard
        key={`${selected.id}:${bankAccountId ?? "all"}`}
        initial={budgets}
        accounts={budgetAccounts}
        initialAccountId={selected.id}
        bankAccountId={bankAccountId}
        initialMonth={budgetMonth}
        catalogue={catalogue}
        locale={locale}
        messages={messages}
      />
      <FinancesReportView
        report={report}
        catalogue={catalogue}
        envelopes={selectedEnvelopes}
        labels={financesReportLabels(tr)}
        locale={locale}
        categoryHref={
          detail
            ? undefined
            : (key) => reportHref(filters, selected.id, key, bankAccountId)
        }
        detail={
          detail
            ? { group: detail, backHref: reportHref(filters, selected.id, null, bankAccountId) }
            : undefined
        }
      />
    </>
  );
}

/** `/app/finances/report`: read-only spending report by envelope, category, person, year and work. */
// eslint-disable-next-line complexity
export default async function FinancesReportPage({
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
  const filters = reportFilters(query);
  const groupKey = detailGroupKey(query, catalogue);
  const options = await loadFinancesImportOptions(user.id);
  const requestedAccount = firstValue(query.account) ?? null;
  const preview = selectedAccount(options, requestedAccount);
  if (!preview) redirect("/app/finances");
  const banks = financesBankChoices(preview);
  const selectedBankId = resolveFinancesBankFilter(banks, query.bank_account);
  const data = await loadReportData({
    userId: user.id,
    options,
    filters,
    requested: requestedAccount,
    catalogue,
    groupKey,
    bankAccountId: selectedBankId,
  });
  const requestedBudgetMonth = firstValue(query.budget_month)?.trim() ?? "";
  const validBudgetMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedBudgetMonth)
    ? requestedBudgetMonth
    : null;
  let budgets: BudgetsResult | null = null;
  if (data.selected) {
    try {
      budgets = await loadFinancesBudgets(
        user.id,
        data.selected.id,
        validBudgetMonth,
        selectedBankId,
      );
    } catch {
      budgets = null;
    }
  }
  const budgetMonth = budgets?.month ?? validBudgetMonth ?? "";
  const budgetAccounts = data.selected
    ? [
        {
          id: data.selected.id,
          name: data.selected.name,
          base_currency: data.selected.base_currency,
          role: data.selected.role ?? null,
        },
      ]
    : [];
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
        current="report"
        accountId={data.selected?.id ?? null}
        bankAccountId={selectedBankId}
        labels={financesTabLabels(tr)}
      />
      {data.selected ? (
        <FinancesGroupBar groupName={data.selected.name} changeLabel={tr("Change group")}>
          {banks.length > 1 ? (
            <FinancesBankAccountFilter
              label={tr("Bank account")}
              allLabel={tr("All bank accounts")}
              banks={banks}
              selectedId={selectedBankId}
              basePath="/app/finances/report"
              query={firstParamRecord(query)}
            />
          ) : null}
        </FinancesGroupBar>
      ) : null}
      <ReportBody
        selected={data.selected}
        report={data.report}
        selectedEnvelopes={data.selectedEnvelopes}
        filters={filters}
        catalogue={catalogue}
        locale={locale}
        tr={tr}
        messages={messages}
        groupKey={groupKey}
        detailLeaves={data.detailLeaves}
        budgets={budgets}
        budgetAccounts={budgetAccounts}
        budgetMonth={budgetMonth}
        bankAccountId={selectedBankId}
      />
    </div>
  );
}
