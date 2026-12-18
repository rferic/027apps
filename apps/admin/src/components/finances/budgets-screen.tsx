import type { FinancesBudgetsScreenInjection } from "@027apps/finances/admin/budgets/page";
import { FinancesBudgetsSection } from "@/components/finances/budgets-section";

/**
 * Panel "Presupuestos" tab: full monthly budget management for the selected
 * group, with add/edit/remove for owners and editors and read-only progress
 * for viewers.
 */
export function FinancesBudgetsScreen({
  initial,
  accounts,
  initialAccountId,
  initialMonth,
  bankAccountId = null,
  catalogue,
  locale,
  messages,
}: FinancesBudgetsScreenInjection) {
  return (
    <FinancesBudgetsSection
      initial={initial}
      accounts={accounts}
      initialAccountId={initialAccountId}
      initialMonth={initialMonth}
      bankAccountId={bankAccountId}
      catalogue={catalogue}
      locale={locale}
      messages={messages}
    />
  );
}
