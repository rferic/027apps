import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinancesBudgets from "@027apps/finances/admin/budgets/page";
import { FinancesBudgetsScreen } from "@/components/finances/budgets-screen";

/** Wrapper of the Finances monthly budgets page injecting the client screen. */
export default async function FinancesBudgetsPage({ context }: { context: ModulePageContext }) {
  return <FinancesBudgets context={context} Screen={FinancesBudgetsScreen} />;
}
