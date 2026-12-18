import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinancesOverview from "@027apps/finances/admin/overview/page";
import { FinancesAccountsPanel } from "@/components/finances/accounts-panel";

/**
 * Wrapper of the Finances group chooser page: injects the panel's client
 * accounts panel while the package page stays free of Next and app code.
 */
export default async function FinancesOverviewPage({ context }: { context: ModulePageContext }) {
  return <FinancesOverview context={context} AccountsPanel={FinancesAccountsPanel} />;
}
