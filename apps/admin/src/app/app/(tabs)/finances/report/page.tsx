import { EmptyState } from "@/components/app/states";
import { FinancesAccountPicker, FinancesHeader, FinancesTabs } from "@/components/app/finances/header";
import { FinancesFilters } from "@/components/app/finances/filters";
import { FinancesReportView } from "@/components/app/finances/report-view";
import { FinancesPwaBudgetsCard } from "@/components/app/finances/budgets-card";
import { localizedCatalogue, type LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { ImportOptions } from "@027apps/finances/movements.js";
import type { AccountReport } from "@027apps/finances/report.js";
import { loadFinancesBudgets, loadFinancesImportOptions, loadFinancesReport } from "@/lib/app/finances";
import { financesFilterParams, financesYear, financesYearRange, parseFinancesFilters, toModuleFilter, type FinancesFilterValues } from "@/lib/app/finances-filters";
import {
  financesActiveGroupLeaves,
  financesCategoryDetail,
} from "@/lib/app/finances-report";
import {
  financesFilterLabels,
  financesReportLabels,
  financesTabLabels,
  type FinancesTabLabels,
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
): string {
  const params = financesFilterParams(filters, { account: accountId });
  if (categoryKey) params.set("category", categoryKey);
  return `/app/finances/report?${params.toString()}`;
}

function selectedAccount(options: ImportOptions, requested: string | null) {
  return options.accounts.find((account) => account.id === requested) ?? options.accounts[0] ?? null;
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
}): Promise<{
  selected: ImportOptions["accounts"][number] | null;
  report: AccountReport | null;
  selectedEnvelopes: ImportOptions["envelopes"];
  detailLeaves: string[] | null;
}> {
  const { userId, options, filters, requested, catalogue, groupKey } = input;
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
        extraParams={detail ? { category: detail.key } : undefined}
      />
      <FinancesPwaBudgetsCard
        initial={budgets}
        accounts={budgetAccounts}
        initialAccountId={selected.id}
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
          detail ? undefined : (key) => reportHref(filters, selected.id, key)
        }
        detail={detail ? { group: detail, backHref: reportHref(filters, selected.id) } : undefined}
      />
    </>
  );
}

function ReportHead({
  title,
  icon,
  tabs,
  accounts,
  selectedId,
  tr,
}: {
  title: string;
  icon: Awaited<ReturnType<typeof loadModuleIcon>>;
  tabs: FinancesTabLabels;
  accounts: readonly { id: string; name: string; href: string }[];
  selectedId: string | null;
  tr: Translator;
}) {
  return (
    <>
      <FinancesHeader title={title} icon={icon} moduleName={title} backLabel={tr("Back")} />
      <FinancesTabs current="report" accountId={selectedId} labels={tabs} />
      <FinancesAccountPicker label={tr("Groups")} accounts={accounts} selectedId={selectedId} />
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
  const data = await loadReportData({
    userId: user.id,
    options,
    filters,
    requested: firstValue(query.account) ?? null,
    catalogue,
    groupKey,
  });
  const accounts = options.accounts.map((account) => ({
    id: account.id,
    name: account.name,
    href: reportHref(filters, account.id, groupKey),
  }));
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
      );
    } catch {
      budgets = null;
    }
  }
  const budgetMonth = budgets?.month ?? validBudgetMonth ?? "";
  const budgetAccounts = options.accounts.map((account) => ({
    id: account.id,
    name: account.name,
    base_currency: account.base_currency,
    role: account.role ?? null,
  }));
  const messages = getDictionary(locale);
  return (
    <div className="app-page app-fin">
      <ReportHead
        title={appModuleFor(modules, "finances")?.name ?? "Finanzas"}
        icon={icon}
        tabs={financesTabLabels(tr)}
        accounts={accounts}
        selectedId={data.selected?.id ?? null}
        tr={tr}
      />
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
      />
    </div>
  );
}
