import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import { FinancesHeader, FinancesTabs } from "@/components/app/finances/header";
import { FinancesImportFlow } from "@/components/app/finances/review-flow";
import { loadFinancesImportOptions } from "@/lib/app/finances";
import { resolveImportAccount } from "@/lib/app/finances-import";
import {
  financesFailureMessages,
  financesImportLabels,
  financesTabLabels,
} from "@/lib/app/finances-labels";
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
export default async function FinancesImportPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string | string[] }>;
}) {
  const user = await requireAppSession();
  const [query, locale, icon, modules] = await Promise.all([
    searchParams,
    requestLocale(),
    loadModuleIcon("finances"),
    loadAppModules(),
  ]);
  const options = await loadFinancesImportOptions(user.id);
  const tr = pwaTranslator(locale);
  const title = appModuleFor(modules, "finances")?.name ?? "Finanzas";
  const requested = firstValue(query.account) ?? null;
  const selectedAccount = resolveImportAccount(options, requested);

  return (
    <div className="app-page app-fin">
      <FinancesHeader title={title} icon={icon} moduleName={title} backLabel={tr("Back")} />
      <FinancesTabs
        current="import"
        accountId={selectedAccount?.id ?? null}
        labels={financesTabLabels(tr)}
      />
      <FinancesImportFlow
        options={options}
        catalogue={localizedCatalogue(locale)}
        locale={locale}
        labels={financesImportLabels(tr)}
        failureMessages={financesFailureMessages(tr)}
        initialAccountId={selectedAccount?.id ?? null}
      />
    </div>
  );
}
