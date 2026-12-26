import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinancesEnvelopes from "@027apps/finances/admin/envelopes/page";
import { FinancesEnvelopesManager } from "@/components/finances/envelopes-manager";

/** Wrapper of the Finances envelopes page injecting the client manager. */
export default async function FinancesEnvelopesPage({ context }: { context: ModulePageContext }) {
  return <FinancesEnvelopes context={context} Manager={FinancesEnvelopesManager} />;
}
