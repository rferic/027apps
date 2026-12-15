import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinancesMovements from "@027apps/finances/admin/movements/page";
import { FinancesMovementsScreen } from "@/components/finances/movements-screen";

/** Wrapper of the Finances movements page injecting the client screen. */
export default async function FinancesMovementsPage({ context }: { context: ModulePageContext }) {
  return <FinancesMovements context={context} Screen={FinancesMovementsScreen} />;
}
