import Link from "next/link";
import { EmptyState } from "@/components/app/states";
import { FinanzasAccountPicker, FinanzasHeader, FinanzasTabs } from "@/components/app/finanzas/header";
import { FinanzasFilters } from "@/components/app/finanzas/filters";
import { FinanzasMovementsView } from "@/components/app/finanzas/movements-view";
import { localizedCatalogue, type LocalizedCatalogue } from "@027apps/finanzas/catalogue.js";
import type { ImportOptions } from "@027apps/finanzas/movements.js";
import { loadFinanzasImportOptions, loadFinanzasMovements } from "@/lib/app/finanzas";
import {
  finanzasFilterParams,
  parseFinanzasFilters,
  toModuleFilter,
  type FinanzasFilterValues,
} from "@/lib/app/finanzas-filters";
import {
  finanzasFailureMessages,
  finanzasFilterLabels,
  finanzasMovementsLabels,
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

/** Reads the session, the locale and the filtered movements per request. */
export const instant = false;

const PAGE_SIZE = 25;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function pageNumber(value: string | string[] | undefined): number {
  const parsed = Number(firstValue(value) ?? "");
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function accountHref(
  basePath: string,
  filters: FinanzasFilterValues,
  accountId: string,
  page = 1,
): string {
  const params = finanzasFilterParams(filters, { account: accountId, page });
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

function selectedAccount(options: ImportOptions, requested: string | null) {
  return options.accounts.find((account) => account.id === requested) ?? options.accounts[0] ?? null;
}

interface MovementsData {
  selected: ImportOptions["accounts"][number] | null;
  movements: Awaited<ReturnType<typeof loadFinanzasMovements>>;
  selectedEnvelopes: ImportOptions["envelopes"];
  totalPages: number;
  listKey: string;
}

async function loadMovementsData(input: {
  userId: string;
  options: ImportOptions;
  filters: FinanzasFilterValues;
  requested: string | null;
  page: number;
}): Promise<MovementsData> {
  const { userId, options, filters, requested, page } = input;
  const selected = selectedAccount(options, requested);
  if (!selected) {
    return {
      selected: null,
      movements: { movements: [], total: 0, totals: [] },
      selectedEnvelopes: [],
      totalPages: 1,
      listKey: "none",
    };
  }
  const movements = await loadFinanzasMovements(userId, {
    ...toModuleFilter(filters),
    accountId: selected.id,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  const selectedEnvelopes = options.envelopes.filter(
    (envelope) => envelope.account_id === selected.id,
  );
  const totalPages = Math.max(1, Math.ceil(movements.total / PAGE_SIZE));
  const listKey = `${selected.id}|${page}|${finanzasFilterParams(filters, {
    account: selected.id,
  }).toString()}`;
  return { selected, movements, selectedEnvelopes, totalPages, listKey };
}

function MovementPager({
  page,
  totalPages,
  hrefFor,
  tr,
}: {
  page: number;
  totalPages: number;
  hrefFor: (page: number) => string;
  tr: Translator;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav className="app-fin-pagination" aria-label={tr("Pagination")}>
      {page > 1 ? (
        <Link className="app-btn app-btn--ghost" href={hrefFor(page - 1)}>
          {tr("Previous")}
        </Link>
      ) : (
        <span className="app-btn app-btn--ghost app-fin-disabled">{tr("Previous")}</span>
      )}
      <span className="app-fin-note">
        {page} / {totalPages}
      </span>
      {page < totalPages ? (
        <Link className="app-btn app-btn--ghost" href={hrefFor(page + 1)}>
          {tr("Next")}
        </Link>
      ) : (
        <span className="app-btn app-btn--ghost app-fin-disabled">{tr("Next")}</span>
      )}
    </nav>
  );
}

function MovementsBody({
  data,
  filters,
  page,
  catalogue,
  locale,
  tr,
}: {
  data: MovementsData;
  filters: FinanzasFilterValues;
  page: number;
  catalogue: LocalizedCatalogue;
  locale: Locale;
  tr: Translator;
}) {
  const selected = data.selected;
  if (!selected) {
    return (
      <EmptyState
        title={tr("No accounts yet.")}
        message={tr("Create the first shared account to start importing statements.")}
      />
    );
  }
  return (
    <>
      <FinanzasFilters
        basePath="/app/finanzas/movements"
        accountId={selected.id}
        initial={filters}
        catalogue={catalogue}
        envelopes={data.selectedEnvelopes}
        labels={finanzasFilterLabels(tr)}
        locale={locale}
      />
      <FinanzasMovementsView
        key={data.listKey}
        initialMovements={data.movements.movements}
        catalogue={catalogue}
        envelopes={data.selectedEnvelopes}
        labels={finanzasMovementsLabels(tr)}
        failureMessages={finanzasFailureMessages(tr)}
        locale={locale}
        writable={selected.role !== "viewer"}
      />
      <MovementPager
        page={page}
        totalPages={data.totalPages}
        hrefFor={(target) => accountHref("/app/finanzas/movements", filters, selected.id, target)}
        tr={tr}
      />
    </>
  );
}

function PageHead({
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
      <FinanzasTabs current="movements" accountId={selectedId} labels={tabs} />
      <FinanzasAccountPicker label={tr("Accounts")} accounts={accounts} selectedId={selectedId} />
    </>
  );
}

/** `/app/finanzas/movements`: confirmed movements with filters and correction. */
export default async function FinanzasMovementsPage({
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
  const filters = parseFinanzasFilters(query);
  const page = pageNumber(query.page);
  const options = await loadFinanzasImportOptions(user.id);
  const data = await loadMovementsData({
    userId: user.id,
    options,
    filters,
    requested: firstValue(query.account) ?? null,
    page,
  });
  const accounts = options.accounts.map((account) => ({
    id: account.id,
    name: account.name,
    href: accountHref("/app/finanzas/movements", filters, account.id),
  }));
  return (
    <div className="app-page app-fin">
      <PageHead
        title={appModuleFor(modules, "finanzas")?.name ?? "Finanzas"}
        icon={icon}
        tabs={finanzasTabLabels(tr)}
        accounts={accounts}
        selectedId={data.selected?.id ?? null}
        tr={tr}
      />
      <MovementsBody
        data={data}
        filters={filters}
        page={page}
        catalogue={catalogue}
        locale={locale}
        tr={tr}
      />
    </div>
  );
}
