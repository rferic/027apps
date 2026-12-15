import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinanzasMovements from "@027apps/finanzas/admin/movements/page";
import { FinanzasMovementsScreen } from "@/components/finanzas/movements-screen";

/** Wrapper of the Finances movements page injecting the client screen. */
export default async function FinanzasMovementsPage({ context }: { context: ModulePageContext }) {
  return <FinanzasMovements context={context} Screen={FinanzasMovementsScreen} />;
}
