import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinancesReport from "@027apps/finances/admin/report/page";
import { FinancesReportScreen } from "@/components/finances/report-screen";

/** Wrapper of the Finances report page injecting the client report screen. */
export default async function FinancesReportPage({ context }: { context: ModulePageContext }) {
  return <FinancesReport context={context} Screen={FinancesReportScreen} />;
}
