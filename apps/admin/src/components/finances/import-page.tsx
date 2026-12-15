import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinancesImport from "@027apps/finances/admin/import/page";
import { FinancesImportReview } from "@/components/finances/import-review";
import { MovementsList } from "@/components/finances/movements-list";

/**
 * Wrapper of the Finances import page. The package page stays free of Next
 * and of app code; this wrapper injects the panel's client review screen and
 * the movements list with its correction dialog.
 */
export default async function FinancesImportPage({ context }: { context: ModulePageContext }) {
  return (
    <FinancesImport
      context={context}
      Review={FinancesImportReview}
      MovementsList={MovementsList}
    />
  );
}
