import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinanzasMembers from "@027apps/finanzas/admin/members/page";
import { FinanzasMembersManager } from "@/components/finanzas/members-manager";

/** Wrapper of the Finances members page injecting the client manager. */
export default async function FinanzasMembersPage({ context }: { context: ModulePageContext }) {
  return <FinanzasMembers context={context} Manager={FinanzasMembersManager} />;
}
