import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinanzasOverview from "@027apps/finanzas/admin/overview/page";
import { FinanzasAccountsPanel } from "@/components/finanzas/accounts-panel";

/**
 * Wrapper of the Finances overview page: injects the panel's client accounts
 * panel while the package page stays free of Next and app code.
 */
export default async function FinanzasOverviewPage({ context }: { context: ModulePageContext }) {
  return <FinanzasOverview context={context} AccountsPanel={FinanzasAccountsPanel} />;
}
