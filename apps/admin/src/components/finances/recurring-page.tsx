import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinancesRecurring from "@027apps/finances/admin/recurring/page";
import { FinancesRecurringScreen } from "@/components/finances/recurring-screen";

/** Wrapper of the Finances recurring expenses page injecting the client screen. */
export default async function FinancesRecurringPage({ context }: { context: ModulePageContext }) {
  return <FinancesRecurring context={context} Screen={FinancesRecurringScreen} />;
}
