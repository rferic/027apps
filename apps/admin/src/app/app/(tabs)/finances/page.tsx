import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/app/states";
import { FinancesHeader } from "@/components/app/finances/header";
import { NewAccountSheet } from "@/components/app/finances/home-forms";
import { loadFinancesHome } from "@/lib/app/finances";
import { financesHomeLabels } from "@/lib/app/finances-labels";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { MemberRole } from "@027apps/finances/service.js";
import { createAccountAction } from "@/app/app/finances/actions";

/** Reads the session, the locale and the module's accounts per request. */
export const instant = false;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function roleLabel(role: MemberRole, labels: ReturnType<typeof financesHomeLabels>): string {
  if (role === "owner") return labels.owner;
  if (role === "member") return labels.member;
  return labels.viewer;
}

/**
 * `/app/finances`: the caller's group chooser. Entering a group opens its
 * Movimientos tab; a legacy `?account=<groupId>` link redirects there too.
 */
// eslint-disable-next-line complexity
export default async function FinancesGroupsPage({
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
  const home = await loadFinancesHome(user.id);
  const tr = pwaTranslator(locale);
  const title = appModuleFor(modules, "finances")?.name ?? "Finanzas";
  const labels = financesHomeLabels(tr);
  const requested = firstValue(query.account)?.trim() ?? "";
  const requestedAccount = requested
    ? home.accounts.find((account) => account.id === requested) ?? null
    : null;
  if (requestedAccount) {
    const params = new URLSearchParams({ account: requestedAccount.id });
    const bank = firstValue(query.bank_account)?.trim() ?? "";
    if (bank && requestedAccount.bank_accounts.some((candidate) => candidate.id === bank)) {
      params.set("bank_account", bank);
    }
    redirect(`/app/finances/movements?${params.toString()}`);
  }

  return (
    <div className="app-page app-fin">
      <FinancesHeader title={title} icon={icon} moduleName={title} backLabel={tr("Back")} />
      <section className="app-fin-card" data-testid="finances-groups-chooser">
        <div className="app-fin-card-head">
          <h2 className="app-fin-card-title">{tr("Groups")}</h2>
        </div>
        <p className="app-fin-note">
          {tr("Select a group to see its report, movements and budgets.")}
        </p>
        {home.accounts.length === 0 ? (
          <EmptyState title={labels.noAccounts} message={labels.noAccountsHint} />
        ) : (
          <ul role="list" className="app-fin-group-list">
            {home.accounts.map((account) => (
              <li key={account.id}>
                <Link
                  className="app-fin-group-card"
                  href={`/app/finances/movements?account=${encodeURIComponent(account.id)}`}
                  data-testid={`finances-group-${account.id}`}
                >
                  <span className="app-fin-group-card-name">{account.name}</span>
                  <span className="app-fin-note">
                    {account.base_currency} · {roleLabel(account.role, labels)} ·{" "}
                    {labels.bankAccounts}: {account.bank_accounts.length}
                  </span>
                  <span className="app-fin-link-button">{tr("Enter group")}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="app-fin-actions">
          <NewAccountSheet
            action={createAccountAction}
            currencies={home.currencies.enabled}
            labels={labels}
            triggerClassName="app-btn app-btn--primary"
          />
        </div>
      </section>
    </div>
  );
}
