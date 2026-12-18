import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinancesMembers from "@027apps/finances/admin/members/page";
import { FinancesMembersManager } from "@/components/finances/members-manager";

/** Wrapper of the Finances members page injecting the client manager. */
export default async function FinancesMembersPage({ context }: { context: ModulePageContext }) {
  return <FinancesMembers context={context} Manager={FinancesMembersManager} />;
}
