import { EmptyState } from "@/components/app/states";
import { FinanzasAccountPicker, FinanzasHeader, FinanzasTabs } from "@/components/app/finanzas/header";
import { FinanzasFilters } from "@/components/app/finanzas/filters";
import { FinanzasReportView } from "@/components/app/finanzas/report-view";
import { localizedCatalogue, type LocalizedCatalogue } from "@027apps/finanzas/catalogue.js";
import type { ImportOptions } from "@027apps/finanzas/movements.js";
import type { AccountReport } from "@027apps/finanzas/report.js";
import { loadFinanzasImportOptions, loadFinanzasReport } from "@/lib/app/finanzas";
import { finanzasFilterParams, finanzasYear, finanzasYearRange, parseFinanzasFilters, toModuleFilter, type FinanzasFilterValues } from "@/lib/app/finanzas-filters";
import {
  finanzasActiveGroupLeaves,
  finanzasCategoryDetail,
} from "@/lib/app/finanzas-report";
import {
  finanzasFilterLabels,
  finanzasReportLabels,
  finanzasTabLabels,
  type FinanzasTabLabels,
} from "@/lib/app/finanzas-labels";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Locale } from "@027apps/i18n/types.js";
import type { Translator } from "@/lib/app/types";

/** Reads the session, the locale and the report per request. */
export const instant = false;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The report defaults to the current calendar year; a query can narrow or widen it. */
function reportFilters(query: Record<string, string | string[] | undefined>): FinanzasFilterValues {
  const parsed = parseFinanzasFilters(query);
  const defaults = finanzasYearRange(finanzasYear());
  return {
    ...parsed,
    from: parsed.from || defaults.from,
    to: parsed.to || defaults.to,
  };
}

function reportYear(filters: FinanzasFilterValues): number {
  return Number(filters.to.slice(0, 4)) || finanzasYear();
}

function reportHref(
  filters: FinanzasFilterValues,
  accountId: string,
  categoryKey?: string | null,
): string {
  const params = finanzasFilterParams(filters, { account: accountId });
  if (categoryKey) params.set("category", categoryKey);
  return `/app/finanzas/report?${params.toString()}`;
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
  filters: FinanzasFilterValues;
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
    ? finanzasActiveGroupLeaves(catalogue, groupKey, filters.categories)
    : null;
  const moduleFilter = toModuleFilter(filters);
  const report = await loadFinanzasReport(userId, {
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
  groupKey,
  detailLeaves,
}: {
  selected: ImportOptions["accounts"][number] | null;
  report: AccountReport | null;
  selectedEnvelopes: ImportOptions["envelopes"];
  filters: FinanzasFilterValues;
  catalogue: LocalizedCatalogue;
  locale: Locale;
  tr: Translator;
  groupKey: string | null;
  detailLeaves: string[] | null;
}) {
  if (!selected || !report) {
    return (
      <EmptyState
        title={tr("No accounts yet.")}
        message={tr("Create the first shared account to start importing statements.")}
      />
    );
  }
  const detail = groupKey
    ? finanzasCategoryDetail(catalogue, groupKey, report, detailLeaves)
    : null;
  return (
    <>
      <FinanzasFilters
        basePath="/app/finanzas/report"
        accountId={selected.id}
        initial={filters}
        catalogue={catalogue}
        envelopes={selectedEnvelopes}
        labels={finanzasFilterLabels(tr)}
        locale={locale}
        extraParams={detail ? { category: detail.key } : undefined}
      />
      <FinanzasReportView
        report={report}
        catalogue={catalogue}
        envelopes={selectedEnvelopes}
        labels={finanzasReportLabels(tr)}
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
  tabs: FinanzasTabLabels;
  accounts: readonly { id: string; name: string; href: string }[];
  selectedId: string | null;
  tr: Translator;
}) {
  return (
    <>
      <FinanzasHeader title={title} icon={icon} moduleName={title} backLabel={tr("Back")} />
      <FinanzasTabs current="report" accountId={selectedId} labels={tabs} />
      <FinanzasAccountPicker label={tr("Accounts")} accounts={accounts} selectedId={selectedId} />
    </>
  );
}

/** `/app/finanzas/report`: read-only spending report by envelope, category, person, year and work. */
export default async function FinanzasReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAppSession();
  const [query, locale, icon, modules] = await Promise.all([
    searchParams,
    requestLocale(),
    loadModuleIcon("finanzas"),
    loadAppModules(),
  ]);
  const tr = pwaTranslator(locale);
  const catalogue = localizedCatalogue(locale);
  const filters = reportFilters(query);
  const groupKey = detailGroupKey(query, catalogue);
  const options = await loadFinanzasImportOptions(user.id);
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
  return (
    <div className="app-page app-fin">
      <ReportHead
        title={appModuleFor(modules, "finanzas")?.name ?? "Finanzas"}
        icon={icon}
        tabs={finanzasTabLabels(tr)}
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
        groupKey={groupKey}
        detailLeaves={data.detailLeaves}
      />
    </div>
  );
}
