import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { BudgetProgress, BudgetsResult } from "@/lib/finances-client";
import type { Translator } from "@/lib/app/types";

/**
 * Shared budget UI helpers (panel, PWA and the panel's import result). The
 * allowed group keys mirror `BUDGET_GROUP_KEYS` in the Finances package: only
 * personal-spending groups can have a monthly budget.
 */
export const BUDGET_GROUP_KEYS = [
  "home",
  "utilities",
  "food",
  "vehicle",
  "health",
  "family",
  "leisure",
  "shopping",
  "finance",
  "otros",
] as const;

export type BudgetGroupKey = (typeof BUDGET_GROUP_KEYS)[number];

export function isBudgetGroupKey(value: string): value is BudgetGroupKey {
  return (BUDGET_GROUP_KEYS as readonly string[]).includes(value);
}

export interface BudgetGroupChoice {
  key: string;
  label: string;
  icon: string;
  color_slot: string;
}

/** Catalogue groups allowed to carry a budget, in catalogue order. */
export function budgetGroupChoices(catalogue: LocalizedCatalogue): BudgetGroupChoice[] {
  return catalogue.groups
    .filter((group) => isBudgetGroupKey(group.key))
    .map((group) => ({
      key: group.key,
      label: group.label,
      icon: group.icon,
      color_slot: group.color_slot,
    }));
}

/** Groups that have no budget yet, for the add-budget picker. */
export function availableBudgetGroups(
  catalogue: LocalizedCatalogue,
  budgets: readonly Pick<BudgetProgress, "group_key">[],
): BudgetGroupChoice[] {
  const used = new Set(budgets.map((budget) => budget.group_key));
  return budgetGroupChoices(catalogue).filter((group) => !used.has(group.key));
}

export function budgetGroupLabel(
  groupKey: string,
  catalogue: LocalizedCatalogue,
): string {
  return catalogue.groups.find((group) => group.key === groupKey)?.label ?? groupKey;
}

/** Width of a progress bar clamped to 0–100; a negative spend draws nothing. */
export function budgetBarWidth(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  return Math.max(0, Math.min(100, Math.round(percent)));
}

/** Accessible status text for a budget row. */
export function budgetStatusText(
  status: BudgetProgress["status"],
  tr: Translator,
): string {
  if (status === "exceeded") return tr("Exceeded");
  if (status === "warning") return tr("Warning");
  return tr("On track");
}

/** The status line under a budget row: remaining or the amount over budget. */
export function budgetRemainingText(
  budget: Pick<BudgetProgress, "remaining_minor">,
  formatAmount: (minor: number) => string,
  tr: Translator,
): string {
  if (budget.remaining_minor >= 0) {
    return tr("Remaining: {amount}", { amount: formatAmount(budget.remaining_minor) });
  }
  return tr("Over by {amount}", { amount: formatAmount(-budget.remaining_minor) });
}

/** Spent-of-amount line, used on rows and in accessible names. */
export function budgetSpentText(
  budget: Pick<BudgetProgress, "spent_minor" | "amount_minor">,
  formatAmount: (minor: number) => string,
  tr: Translator,
): string {
  return tr("Spent {spent} of {amount}", {
    spent: formatAmount(budget.spent_minor),
    amount: formatAmount(budget.amount_minor),
  });
}

export function budgetAlertLine(
  alert: { group_key: string; percent: number; status: "warning" | "exceeded" },
  catalogue: LocalizedCatalogue,
  tr: Translator,
): string {
  return tr("{group}: {percent}% ({status})", {
    group: budgetGroupLabel(alert.group_key, catalogue),
    percent: alert.percent,
    status: budgetStatusText(alert.status, tr),
  });
}

export interface BudgetHomeSummary {
  account_id: string;
  currency: string;
  month: string;
  budgets: BudgetProgress[];
}

/** The compact top-budget rows shown on the home card (warning/exceeded first). */
export function budgetHomeRows(result: BudgetsResult | null, limit = 3): BudgetProgress[] {
  if (!result || result.budgets.length === 0) return [];
  const rank: Record<BudgetProgress["status"], number> = {
    exceeded: 0,
    warning: 1,
    ok: 2,
  };
  return [...result.budgets]
    .sort(
      (left, right) =>
        rank[left.status] - rank[right.status] ||
        right.percent - left.percent ||
        left.group_key.localeCompare(right.group_key),
    )
    .slice(0, limit);
}
