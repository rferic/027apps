import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinancesCategories from "@027apps/finances/admin/categories/page";
import { FinancesCategoriesScreen } from "@/components/finances/categories-screen";

/** Wrapper of the Finances categories page injecting the client screen. */
export default async function FinancesCategoriesPage({ context }: { context: ModulePageContext }) {
  return <FinancesCategories context={context} Screen={FinancesCategoriesScreen} />;
}
