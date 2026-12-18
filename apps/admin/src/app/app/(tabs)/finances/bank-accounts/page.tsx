import { redirect } from "next/navigation";
import {
  FinancesGroupBar,
  FinancesHeader,
  FinancesTabs,
  financesImportHref,
} from "@/components/app/finances/header";
import { FinancesBankAccountsManager } from "@/components/app/finances/bank-accounts";
import { loadFinancesAccounts } from "@/lib/app/finances";
import { financesHomeLabels, financesTabLabels } from "@/lib/app/finances-labels";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import {
  createBankAccountAction,
  setBankAccountReminderAction,
} from "@/app/app/finances/actions";

/** Reads the session, the locale and the selected group's bank accounts per request. */
export const instant = false;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** `/app/finances/bank-accounts`: manage the selected group's bank accounts. */
export default async function FinancesBankAccountsPage({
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
  const accounts = await loadFinancesAccounts(user.id);
  const requested = firstValue(query.account) ?? null;
  const selected = requested
    ? accounts.find((account) => account.id === requested) ?? null
    : null;
  if (!selected) redirect("/app/finances");
  const title = appModuleFor(modules, "finances")?.name ?? "Finanzas";
  const labels = financesHomeLabels(tr);

  return (
    <div className="app-page app-fin">
      <FinancesHeader title={title} icon={icon} moduleName={title} backLabel={tr("Back")} />
      <FinancesTabs
        current="bank-accounts"
        accountId={selected.id}
        labels={financesTabLabels(tr)}
      />
      <FinancesGroupBar
        groupName={selected.name}
        changeLabel={tr("Change group")}
        importHref={financesImportHref(selected.id)}
        importLabel={tr("Import statement")}
      />
      <FinancesBankAccountsManager
        key={selected.id}
        account={selected}
        createAction={createBankAccountAction}
        reminderAction={setBankAccountReminderAction}
        labels={labels}
      />
    </div>
  );
}
