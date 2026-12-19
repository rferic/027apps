import { redirect } from "next/navigation";
import { EmptyState } from "@/components/app/states";
import {
  FinancesGroupBar,
  FinancesHeader,
  FinancesTabs,
  financesImportHref,
} from "@/components/app/finances/header";
import { FinancesBankAccountFilter } from "@/components/app/finances/bank-filter";
import { FinancesFilters } from "@/components/app/finances/filters";
import {
  FinancesReportView,
  type FinancesReportLeafDetail,
} from "@/components/app/finances/report-view";
import { FinancesPwaBudgetsSummary } from "@/components/app/finances/budgets-summary";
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
  financesCategoryDetail,
  financesGroupLeaves,
  financesReportDetail,
  type FinancesReportDetailResolution,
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

function detailKey(
  query: Record<string, string | string[] | undefined>,
  catalogue: LocalizedCatalogue,
): string | null {
  const requested = (firstValue(query.detail) ?? firstValue(query.category))?.trim();
  if (!requested) return null;
  if (catalogue.groups.some((group) => group.key === requested)) return requested;
  return catalogue.leaves.some((leaf) => leaf.key === requested) ? requested : null;
}

/** Leaf detail URL: preserves every active filter and adds detail + categories. */
function leafDetailHref(
  filters: FinancesFilterValues,
  accountId: string,
  leafKey: string,
  bankAccountId?: string | null,
): string {
  const params = financesFilterParams({ ...filters, categories: [leafKey] }, { account: accountId });
  if (bankAccountId) params.set("bank_account", bankAccountId);
  params.set("detail", leafKey);
  return `/app/finances/report?${params.toString()}`;
}

async function loadReportData(input: {
  userId: string;
  options: ImportOptions;
  filters: FinancesFilterValues;
  requested: string | null;
  catalogue: LocalizedCatalogue;
  detail: FinancesReportDetailResolution | null;
  bankAccountId: string | null;
}): Promise<{
  selected: ImportOptions["accounts"][number] | null;
  report: AccountReport | null;
  selectedEnvelopes: ImportOptions["envelopes"];
  detail: FinancesReportDetailResolution | null;
  detailParentTotalMinor: number | null;
}> {
  const { userId, options, filters, requested, catalogue, detail, bankAccountId } = input;
  const selected = selectedAccount(options, requested);
  if (!selected) {
    return {
      selected: null,
      report: null,
      selectedEnvelopes: [],
      detail,
      detailParentTotalMinor: null,
    };
  }
  const detailCategories = detail ? detail.categories : null;
  const moduleFilter = toModuleFilter(filters);
  const baseQuery = {
    ...moduleFilter,
    ...(detailCategories ? { categories: detailCategories } : {}),
    accountId: selected.id,
    ...(bankAccountId ? { bankAccountId } : {}),
    from: filters.from,
    to: filters.to,
    year: reportYear(filters),
  };
  const report = await loadFinancesReport(userId, baseQuery);
  let detailParentTotalMinor: number | null = null;
  if (detail?.kind === "leaf") {
    const parentReport = await loadFinancesReport(userId, {
      ...baseQuery,
      categories: financesGroupLeaves(catalogue, detail.groupKey),
    });
    detailParentTotalMinor = parentReport.personal_total_minor;
  }
  return {
    selected,
    report,
    selectedEnvelopes: options.envelopes.filter((envelope) => envelope.account_id === selected.id),
    detail,
    detailParentTotalMinor,
  };
}

// The report body renders the filters, budgets and group/leaf drill-down state.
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
  resolution,
  detailParentTotalMinor,
  budgets,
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
  resolution: FinancesReportDetailResolution | null;
  detailParentTotalMinor: number | null;
  budgets: BudgetsResult | null;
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
  const detailGroup =
    resolution?.kind === "group"
      ? financesCategoryDetail(catalogue, resolution.groupKey, report, resolution.categories)
      : null;
  let detailLeaf: FinancesReportLeafDetail | undefined;
  if (resolution?.kind === "leaf") {
    const leaf = catalogue.leaves.find((entry) => entry.key === resolution.detailKey);
    const group = catalogue.groups.find((entry) => entry.key === resolution.groupKey);
    if (leaf && group) {
      const row = report.by_category.find((entry) => entry.key === leaf.key);
      const amountMinor = row?.amount_minor ?? report.personal_total_minor;
      const parentTotal = detailParentTotalMinor ?? 0;
      detailLeaf = {
        key: leaf.key,
        label: leaf.label,
        groupKey: group.key,
        groupLabel: group.label,
        amountMinor,
        share: parentTotal === 0 ? 0 : amountMinor / parentTotal,
        movementCount: row?.count ?? 0,
        backHref: reportHref(
          { ...filters, categories: filters.categories.filter((key) => key !== leaf.key) },
          selected.id,
          group.key,
          bankAccountId,
        ),
      };
    }
  }
  const extraParams: Record<string, string> = {};
  if (detailGroup) extraParams.category = detailGroup.key;
  if (detailLeaf) extraParams.detail = detailLeaf.key;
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
      <FinancesPwaBudgetsSummary
        budgets={budgets}
        accountId={selected.id}
        bankAccountId={bankAccountId}
        month={budgetMonth}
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
          resolution
            ? undefined
            : (key) => reportHref(filters, selected.id, key, bankAccountId)
        }
        leafHref={
          detailGroup
            ? (leafKey) => leafDetailHref(filters, selected.id, leafKey, bankAccountId)
            : undefined
        }
        detail={
          detailGroup
            ? {
                group: detailGroup,
                backHref: reportHref(filters, selected.id, null, bankAccountId),
              }
            : undefined
        }
        detailLeaf={detailLeaf}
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
  const detail = detailKey(query, catalogue);
  const resolution = financesReportDetail(catalogue, detail, filters.categories);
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
    detail: resolution,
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
        <FinancesGroupBar
          groupName={data.selected.name}
          changeLabel={tr("Change group")}
          importHref={financesImportHref(data.selected.id, selectedBankId)}
          importLabel={tr("Import statement")}
        >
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
        resolution={data.detail}
        detailParentTotalMinor={data.detailParentTotalMinor}
        budgets={budgets}
        budgetMonth={budgetMonth}
        bankAccountId={selectedBankId}
      />
    </div>
  );
}
