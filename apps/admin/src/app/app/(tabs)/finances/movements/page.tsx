import Link from "next/link";
import { EmptyState } from "@/components/app/states";
import { FinancesAccountPicker, FinancesHeader, FinancesTabs } from "@/components/app/finances/header";
import { FinancesFilters } from "@/components/app/finances/filters";
import { FinancesMovementsView } from "@/components/app/finances/movements-view";
import { localizedCatalogue, type LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { ImportOptions } from "@027apps/finances/movements.js";
import { loadFinancesImportOptions, loadFinancesMovements } from "@/lib/app/finances";
import {
  financesFilterParams,
  parseFinancesFilters,
  toModuleFilter,
  type FinancesFilterValues,
} from "@/lib/app/finances-filters";
import {
  financesFailureMessages,
  financesFilterLabels,
  financesMovementsLabels,
  financesTabLabels,
  type FinancesTabLabels,
} from "@/lib/app/finances-labels";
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
  filters: FinancesFilterValues,
  accountId: string,
  page = 1,
): string {
  const params = financesFilterParams(filters, { account: accountId, page });
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

function selectedAccount(options: ImportOptions, requested: string | null) {
  return options.accounts.find((account) => account.id === requested) ?? options.accounts[0] ?? null;
}

interface MovementsData {
  selected: ImportOptions["accounts"][number] | null;
  movements: Awaited<ReturnType<typeof loadFinancesMovements>>;
  selectedEnvelopes: ImportOptions["envelopes"];
  totalPages: number;
  listKey: string;
}

async function loadMovementsData(input: {
  userId: string;
  options: ImportOptions;
  filters: FinancesFilterValues;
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
  const movements = await loadFinancesMovements(userId, {
    ...toModuleFilter(filters),
    accountId: selected.id,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  const selectedEnvelopes = options.envelopes.filter(
    (envelope) => envelope.account_id === selected.id,
  );
  const totalPages = Math.max(1, Math.ceil(movements.total / PAGE_SIZE));
  const listKey = `${selected.id}|${page}|${financesFilterParams(filters, {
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
  filters: FinancesFilterValues;
  page: number;
  catalogue: LocalizedCatalogue;
  locale: Locale;
  tr: Translator;
}) {
  const selected = data.selected;
  if (!selected) {
    return (
      <EmptyState
        title={tr("No groups yet.")}
        message={tr("Create the first group to start importing statements.")}
      />
    );
  }
  return (
    <>
      <FinancesFilters
        basePath="/app/finances/movements"
        accountId={selected.id}
        initial={filters}
        catalogue={catalogue}
        envelopes={data.selectedEnvelopes}
        labels={financesFilterLabels(tr)}
        locale={locale}
      />
      <FinancesMovementsView
        key={data.listKey}
        initialMovements={data.movements.movements}
        catalogue={catalogue}
        envelopes={data.selectedEnvelopes}
        labels={financesMovementsLabels(tr)}
        failureMessages={financesFailureMessages(tr)}
        locale={locale}
        writable={selected.role !== "viewer"}
        filters={filters}
        accountId={selected.id}
      />
      <MovementPager
        page={page}
        totalPages={data.totalPages}
        hrefFor={(target) => accountHref("/app/finances/movements", filters, selected.id, target)}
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
  tabs: FinancesTabLabels;
  accounts: readonly { id: string; name: string; href: string }[];
  selectedId: string | null;
  tr: Translator;
}) {
  return (
    <>
      <FinancesHeader title={title} icon={icon} moduleName={title} backLabel={tr("Back")} />
      <FinancesTabs current="movements" accountId={selectedId} labels={tabs} />
      <FinancesAccountPicker label={tr("Groups")} accounts={accounts} selectedId={selectedId} />
    </>
  );
}

/** `/app/finances/movements`: confirmed movements with filters and correction. */
export default async function FinancesMovementsPage({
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
  const filters = parseFinancesFilters(query);
  const page = pageNumber(query.page);
  const options = await loadFinancesImportOptions(user.id);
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
    href: accountHref("/app/finances/movements", filters, account.id),
  }));
  return (
    <div className="app-page app-fin">
      <PageHead
        title={appModuleFor(modules, "finances")?.name ?? "Finanzas"}
        icon={icon}
        tabs={financesTabLabels(tr)}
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
