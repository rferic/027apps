import { redirect } from "next/navigation";
import { EmptyState } from "@/components/app/states";
import {
  FinancesGroupBar,
  FinancesHeader,
  FinancesTabs,
  financesImportHref,
} from "@/components/app/finances/header";
import { FinancesBankAccountFilter } from "@/components/app/finances/bank-filter";
import { FinancesPwaRecurringView } from "@/components/app/finances/recurring-view";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { RecurringView } from "@027apps/finances/recurring.js";
import { loadFinancesImportOptions, loadFinancesRecurring } from "@/lib/app/finances";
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

/** Reads the session, the locale and the recurring series per request. */
export const instant = false;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * `/app/finances/recurring`: recurring expenses and upcoming charges for the
 * selected group with estimated monthly/annual cost and confirm/silence
 * actions. Reads the module use case with the caller's active membership.
 */
// eslint-disable-next-line complexity
export default async function FinancesRecurringPage({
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
  let recurring: RecurringView | null = null;
  if (selected) {
    try {
      recurring = await loadFinancesRecurring(user.id, selected.id, false, selectedBankId);
    } catch {
      recurring = null;
    }
  }
  const accounts = selected
    ? [
        {
          id: selected.id,
          name: selected.name,
          base_currency: selected.base_currency,
          role: selected.role ?? null,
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
        current="recurring"
        accountId={selected?.id ?? null}
        bankAccountId={selectedBankId}
        labels={financesTabLabels(tr)}
      />
      {selected ? (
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
              basePath="/app/finances/recurring"
              query={firstParamRecord(query)}
            />
          ) : null}
        </FinancesGroupBar>
      ) : null}
      {selected === null ? (
        <section className="app-fin-card">
          <EmptyState
            title={tr("No groups yet.")}
            message={tr("Create the first group to start importing statements.")}
          />
        </section>
      ) : (
        <FinancesPwaRecurringView
          key={`${selected.id}:${selectedBankId ?? "all"}`}
          initial={recurring}
          accounts={accounts}
          initialAccountId={selected.id}
          bankAccountId={selectedBankId}
          catalogue={catalogue}
          locale={locale as Locale}
          messages={messages}
        />
      )}
    </div>
  );
}
