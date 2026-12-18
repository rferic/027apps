import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FinancesBankAccounts from "@027apps/finances/admin/bank-accounts/page";
import { FinancesBankAccountsPanel } from "@/components/finances/bank-accounts-panel";

/** Wrapper of the Finances bank accounts page injecting the client manager. */
export default async function FinancesBankAccountsPage({ context }: { context: ModulePageContext }) {
  return <FinancesBankAccounts context={context} BankAccountsPanel={FinancesBankAccountsPanel} />;
}
