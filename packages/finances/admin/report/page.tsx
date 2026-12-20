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
import { listImportOptions, type EnvelopeOption } from "../../src/movements";
import {
  buildFinancesReport,
  localizeReport,
  type FinancesReport,
  type ReportQuery,
  type ReportQueryInput,
} from "../../src/report";
import {
  currentYearInTimeZone,
  parseReportDetail,
  parseReportFilters,
  parseReportYear,
  reportExportQueryString,
  type FinancesReportFilters,
} from "../../src/report-query";

export interface FinancesReportScreenInjection {
  report: FinancesReport;
  /** Active filters exactly as they live in the URL (default dates omitted). */
  filters: FinancesReportFilters;
  /** Effective period the report was built for (defaults to the natural year). */
  period: { from: string; to: string };
  year: number;
  /** Category group or leaf key while drilled into a category, else null. */
  detail: string | null;
  /** Parent group total while drilled into a leaf, for its share of the group. */
  detailParentTotalMinor?: number | null;
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  exportHref: string;
  defaultCurrency: string;
  messages: TranslationMap;
  locale: Locale;
  /** Accounts whose monthly budgets the report's budget section can show. */
  budgetAccounts?: { id: string; name: string; base_currency: string; role: string | null }[];
  budgetAccountId?: string | null;
  budgetMonth?: string;
  budgets?: BudgetsView | null;
  /** Selected group; the report links keep it as `account`. */
  accountId?: string | null;
  /** Selected bank account; the report links keep it as `bank_account`. */
  bankAccountId?: string | null;
}

export interface FinancesReportPageProps {
  context: ModulePageContext;
  Screen?: ComponentType<FinancesReportScreenInjection>;
}

function settingText(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }
  return null;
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

function settingsValue(
  rows: Record<string, unknown>[],
  key: string,
): string | null {
  const row = rows.find((entry) => entry.key === key);
  return row ? settingText(row.value) : null;
}

/**
 * Finances → Report (spec §6.7, §10.1, task 10): consumption total and blocks
 * for the effective period (defaults to the natural year in the instance time
 * zone), the common filters, the category drill-down, the yearly cost per
 * envelope and the CSV export link. The page reads through the module use case
 * with the caller's active membership; the client screen only paints.
 */
export default async function FinancesReportPage({
  context,
  Screen,
}: FinancesReportPageProps) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const catalogue = localizedCatalogue(locale);
  const rawFilters = parseReportFilters(context.searchParams, catalogue);
  const detail = parseReportDetail(context.searchParams, catalogue);
  const detailLeaf = detail
    ? catalogue.leaves.find((leaf) => leaf.key === detail) ?? null
    : null;
  const filters: FinancesReportFilters = detail
    ? { ...rawFilters, categories: [detail] }
    : rawFilters;

  const [{ rows: settingRows }, options] = await Promise.all([
    context.db.query(
      "select key, value from public.settings where key in ('finances.default_currency', 'localization.timezone')",
    ),
    listImportOptions({ db: context.db }, context.caller.userId),
  ]);
  const requestedAccount = searchParam(context.searchParams, "account");
  const selectedAccount =
    options.accounts.find((account) => account.id === requestedAccount) ?? null;
  if (selectedAccount === null) {
    return (
      <section aria-labelledby="finances-report-title" className="flex flex-col gap-2">
        <h1 id="finances-report-title" className="text-base font-bold">
          {tr("Report")}
        </h1>
        <p role="status" className="text-xs text-muted-foreground">
          {tr("Choose a group")}
        </p>
      </section>
    );
  }
  const requestedBank = searchParam(context.searchParams, "bank_account");
  const selectedBankId =
    selectedAccount.bank_accounts.length > 1 &&
    selectedAccount.bank_accounts.some((bank) => bank.id === requestedBank)
      ? requestedBank
      : null;
  const defaultCurrency = settingsValue(settingRows, "finances.default_currency") ?? "EUR";
  const timeZone = settingsValue(settingRows, "localization.timezone");
  const year = parseReportYear(context.searchParams, rawFilters) ?? currentYearInTimeZone(timeZone);

  const defaultFrom = `${year}-01-01`;
  const defaultTo = `${year}-12-31`;
  let from = filters.from ?? defaultFrom;
  let to = filters.to ?? defaultTo;
  if (from > to) {
    from = defaultFrom;
    to = defaultTo;
  }

  const query: ReportQueryInput = {
    from,
    to,
    group_by: "category",
    year,
    account_id: selectedAccount.id,
  };
  if (selectedBankId) query.bank_account_id = selectedBankId;
  if (filters.categories.length > 0) query.categories = filters.categories;
  if (filters.concept) query.concept = filters.concept;
  if (filters.nature) query.nature = filters.nature as NonNullable<ReportQuery["nature"]>;
  if (filters.recurring) {
    query.recurring = filters.recurring as NonNullable<ReportQuery["recurring"]>;
  }
  if (filters.cost_type) {
    query.cost_type = filters.cost_type as NonNullable<ReportQuery["cost_type"]>;
  }
  if (filters.beneficiary) {
    query.beneficiary = filters.beneficiary as NonNullable<ReportQuery["beneficiary"]>;
  }
  if (filters.reimbursable) {
    query.reimbursable = filters.reimbursable as NonNullable<ReportQuery["reimbursable"]>;
  }
  if (filters.envelope) query.envelope = filters.envelope;

  const report = localizeReport(
    await buildFinancesReport({ db: context.db }, context.caller.userId, query),
    locale,
  );
  let detailParentTotalMinor: number | null = null;
  if (detailLeaf) {
    const groupLeaves = catalogue.leaves
      .filter((leaf) => leaf.group_key === detailLeaf.group_key)
      .map((leaf) => leaf.key);
    const parentQuery: ReportQueryInput = { ...query, categories: groupLeaves };
    const parentReport = localizeReport(
      await buildFinancesReport({ db: context.db }, context.caller.userId, parentQuery),
      locale,
    );
    detailParentTotalMinor =
      parentReport.category_groups.find((group) => group.key === detailLeaf.group_key)
        ?.amount_minor ?? 0;
  }
  const exportHref = reportExportQueryString(filters, {
    from,
    to,
    year,
    detail,
    accountId: selectedAccount.id,
    bankAccountId: selectedBankId,
  });

  const budgetAccounts = [
    {
      id: selectedAccount.id,
      name: selectedAccount.name,
      base_currency: selectedAccount.base_currency,
      role: selectedAccount.role,
    },
  ];
  const budgetAccount = budgetAccounts[0]!;
  const requestedBudgetMonth = searchParam(context.searchParams, "budget_month");
  let budgetMonth = currentMonthInTimeZone(timeZone);
  try {
    if (requestedBudgetMonth) budgetMonth = parseMonth(requestedBudgetMonth).month;
  } catch {
    // An invalid month in the URL falls back to the current month.
  }
  const budgets = await listBudgets({ db: context.db }, context.caller.userId, {
    accountId: budgetAccount.id,
    month: budgetMonth,
    timeZone,
    ...(selectedBankId ? { bankAccountId: selectedBankId } : {}),
  });

  if (!Screen) {
    return (
      <section className="flex flex-col gap-2">
        <h1 className="text-base font-bold">{tr("Report")}</h1>
        <p className="text-xs text-muted-foreground">
          {from} → {to}
        </p>
      </section>
    );
  }

  return (
    <Screen
      report={report}
      filters={filters}
      period={{ from, to }}
      year={year}
      detail={detail}
      detailParentTotalMinor={detailParentTotalMinor}
      catalogue={catalogue}
      envelopes={options.envelopes.filter(
        (envelope) => envelope.account_id === selectedAccount.id,
      )}
      exportHref={exportHref}
      defaultCurrency={defaultCurrency}
      messages={messages}
      locale={locale}
      budgetAccounts={budgetAccounts}
      budgetAccountId={budgetAccount.id}
      budgetMonth={budgetMonth}
      budgets={budgets}
      accountId={selectedAccount.id}
      bankAccountId={selectedBankId}
    />
  );
}
