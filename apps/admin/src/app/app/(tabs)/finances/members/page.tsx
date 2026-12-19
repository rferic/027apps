import { redirect } from "next/navigation";
import {
  FinancesGroupBar,
  FinancesHeader,
  FinancesTabs,
  financesImportHref,
} from "@/components/app/finances/header";
import { FinancesMembersManager } from "@/components/app/finances/home-forms";
import { loadFinancesAccounts, loadFinancesMembers } from "@/lib/app/finances";
import { financesHomeLabels, financesTabLabels } from "@/lib/app/finances-labels";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import {
  changeMemberRoleAction,
  inviteMemberAction,
  leaveAccountAction,
  removeMemberAction,
  resetAccountDataAction,
} from "@/app/app/finances/actions";

/** Reads the session, the locale and the selected group's members per request. */
export const instant = false;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** `/app/finances/members`: members, roles, invitations, leaving and group reset. */
export default async function FinancesMembersPage({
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
  const members = await loadFinancesMembers(user.id, selected.id);
  const title = appModuleFor(modules, "finances")?.name ?? "Finanzas";
  const labels = financesHomeLabels(tr);

  return (
    <div className="app-page app-fin">
      <FinancesHeader title={title} icon={icon} moduleName={title} backLabel={tr("Back")} />
      <FinancesTabs
        current="members"
        accountId={selected.id}
        labels={financesTabLabels(tr)}
      />
      <FinancesGroupBar
        groupName={selected.name}
        changeLabel={tr("Change group")}
        importHref={financesImportHref(selected.id)}
        importLabel={tr("Import statement")}
      />
      <FinancesMembersManager
        key={selected.id}
        accountId={selected.id}
        accountName={selected.name}
        viewerUserId={user.id}
        viewerRole={selected.role}
        orphaned={selected.orphaned}
        members={members}
        actions={{
          invite: inviteMemberAction,
          changeRole: changeMemberRoleAction,
          remove: removeMemberAction,
          leave: leaveAccountAction,
          reset: resetAccountDataAction,
        }}
        labels={labels}
      />
    </div>
  );
}
