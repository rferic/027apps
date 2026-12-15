import { localizedCatalogue } from "@027apps/finanzas/catalogue.js";
import { FinanzasHeader, FinanzasTabs } from "@/components/app/finanzas/header";
import { FinanzasImportFlow } from "@/components/app/finanzas/review-flow";
import { loadFinanzasImportOptions } from "@/lib/app/finanzas";
import {
  finanzasFailureMessages,
  finanzasImportLabels,
  finanzasTabLabels,
} from "@/lib/app/finanzas-labels";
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

/** `/app/finanzas/import`: extraction and the in-memory review. */
export default async function FinanzasImportPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string | string[] }>;
}) {
  const user = await requireAppSession();
  const [query, locale, icon, modules] = await Promise.all([
    searchParams,
    requestLocale(),
    loadModuleIcon("finanzas"),
    loadAppModules(),
  ]);
  const options = await loadFinanzasImportOptions(user.id);
  const tr = pwaTranslator(locale);
  const title = appModuleFor(modules, "finanzas")?.name ?? "Finanzas";
  const requested = firstValue(query.account) ?? null;
  const selectedAccount =
    options.accounts.find((account) => account.id === requested) ?? options.accounts[0] ?? null;

  return (
    <div className="app-page app-fin">
      <FinanzasHeader title={title} icon={icon} moduleName={title} backLabel={tr("Back")} />
      <FinanzasTabs
        current="import"
        accountId={selectedAccount?.id ?? null}
        labels={finanzasTabLabels(tr)}
      />
      <FinanzasImportFlow
        options={options}
        catalogue={localizedCatalogue(locale)}
        locale={locale}
        labels={finanzasImportLabels(tr)}
        failureMessages={finanzasFailureMessages(tr)}
        initialAccountId={requested}
      />
    </div>
  );
}
