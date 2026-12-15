import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinanzasReport from "@027apps/finanzas/admin/report/page";
import { FinanzasReportScreen } from "@/components/finanzas/report-screen";

/** Wrapper of the Finances report page injecting the client report screen. */
export default async function FinanzasReportPage({ context }: { context: ModulePageContext }) {
  return <FinanzasReport context={context} Screen={FinanzasReportScreen} />;
}
