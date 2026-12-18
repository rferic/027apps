import { redirect } from "next/navigation";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import { FinancesGroupBar, FinancesHeader, FinancesTabs } from "@/components/app/finances/header";
import { FinancesImportFlow } from "@/components/app/finances/review-flow";
import { loadFinancesCurrencies, loadFinancesImportOptions } from "@/lib/app/finances";
import {
  financesBankChoices,
  resolveFinancesBankFilter,
} from "@/lib/app/finances-bank";
import {
  financesFailureMessages,
  financesHomeLabels,
  financesImportLabels,
  financesTabLabels,
} from "@/lib/app/finances-labels";
import {
  createAccountAction,
  createBankAccountAction,
} from "@/app/app/finances/actions";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and the import options per request. */
export const instant = false;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** `/app/finances/import`: extraction and the in-memory review. */
// eslint-disable-next-line complexity
export default async function FinancesImportPage({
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
  const [options, currencies] = await Promise.all([
    loadFinancesImportOptions(user.id),
    loadFinancesCurrencies(),
  ]);
  const tr = pwaTranslator(locale);
  const title = appModuleFor(modules, "finances")?.name ?? "Finanzas";
  const requested = firstValue(query.account) ?? null;
  const selectedAccount = requested
    ? options.accounts.find((account) => account.id === requested) ?? null
    : null;
  if (!selectedAccount) redirect("/app/finances");
  const banks = financesBankChoices(selectedAccount);
  const selectedBankId = resolveFinancesBankFilter(banks, query.bank_account);
  const scopedOptions = selectedAccount
    ? {
        accounts: [selectedAccount],
        envelopes: options.envelopes.filter(
          (envelope) => envelope.account_id === selectedAccount.id,
        ),
      }
    : { accounts: [], envelopes: [] };

  return (
    <div className="app-page app-fin">
      <FinancesHeader title={title} icon={icon} moduleName={title} backLabel={tr("Back")} />
      <FinancesImportFlow
        options={scopedOptions}
        catalogue={localizedCatalogue(locale)}
        locale={locale}
        labels={financesImportLabels(tr)}
        homeLabels={financesHomeLabels(tr)}
        currencies={currencies.enabled}
        failureMessages={financesFailureMessages(tr)}
        createAccountAction={createAccountAction}
        createBankAccountAction={createBankAccountAction}
        initialAccountId={selectedAccount?.id ?? null}
        chrome={
          <>
            <FinancesTabs
              current="import"
              accountId={selectedAccount?.id ?? null}
              bankAccountId={selectedBankId}
              labels={financesTabLabels(tr)}
            />
            {selectedAccount ? (
              <FinancesGroupBar groupName={selectedAccount.name} changeLabel={tr("Change group")} />
            ) : null}
          </>
        }
      />
    </div>
  );
}
