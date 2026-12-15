import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinancesRules from "@027apps/finances/admin/rules/page";
import { FinancesRulesManager } from "@/components/finances/rules-manager";

/** Wrapper of the Finances rules page injecting the client manager. */
export default async function FinancesRulesPage({ context }: { context: ModulePageContext }) {
  return <FinancesRules context={context} Manager={FinancesRulesManager} />;
}
