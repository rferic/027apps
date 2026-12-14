import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinanzasImport from "@027apps/finanzas/admin/import/page";
import { FinancesImportReview } from "@/components/finanzas/import-review";
import { MovementsList } from "@/components/finanzas/movements-list";

/**
 * Wrapper of the Finances import page. The package page stays free of Next
 * and of app code; this wrapper injects the panel's client review screen and
 * the movements list with its correction dialog.
 */
export default async function FinanzasImportPage({ context }: { context: ModulePageContext }) {
  return (
    <FinanzasImport
      context={context}
      Review={FinancesImportReview}
      MovementsList={MovementsList}
    />
  );
}
