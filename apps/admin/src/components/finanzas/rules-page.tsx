import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinanzasRules from "@027apps/finanzas/admin/rules/page";
import { FinanzasRulesManager } from "@/components/finanzas/rules-manager";

/** Wrapper of the Finances rules page injecting the client manager. */
export default async function FinanzasRulesPage({ context }: { context: ModulePageContext }) {
  return <FinanzasRules context={context} Manager={FinanzasRulesManager} />;
}
