import type { LocalizedCatalogue } from "@027apps/finanzas/catalogue.js";
import type { AccountReport } from "@027apps/finanzas/report.js";

/**
 * Two-level category breakdown for the PWA report (owner decision,
 * 2026-12-15): the report API returns leaf-category totals and the localized
 * closed catalogue; the app groups those totals by the catalogue's first-level
 * groups and derives each leaf's share inside its category. The app never
 * bundles category labels: every group and leaf label comes from the
 * localized catalogue.
 */
export interface FinanzasReportLeafSummary {
  key: string;
  label: string;
  amount_minor: number;
  /** Leaf share of its category group total (0 when the group total is 0). */
  share: number;
}

export interface FinanzasReportCategoryGroup {
  key: string;
  label: string;
  amount_minor: number;
  /** Group share of personal spend (0 when personal spend is 0). */
  share: number;
  leaves: FinanzasReportLeafSummary[];
}

function shareOf(amount: number, total: number): number {
  return total === 0 ? 0 : amount / total;
}

function leafGroupKey(
  key: string,
  catalogue: Pick<LocalizedCatalogue, "leaves">,
): string {
  const leaf = catalogue.leaves.find((entry) => entry.key === key);
  return leaf?.group_key ?? key.split(".")[0] ?? "otros";
}

function leafOrder(
  catalogue: Pick<LocalizedCatalogue, "leaves">,
): Map<string, number> {
  return new Map(catalogue.leaves.map((leaf, index) => [leaf.key, index]));
}

function sortedLeaves(
  leaves: FinanzasReportLeafSummary[],
  catalogue: Pick<LocalizedCatalogue, "leaves">,
): FinanzasReportLeafSummary[] {
  const order = leafOrder(catalogue);
  return [...leaves].sort(
    (left, right) =>
      Math.abs(right.amount_minor) - Math.abs(left.amount_minor) ||
      (order.get(left.key) ?? Number.MAX_SAFE_INTEGER) -
        (order.get(right.key) ?? Number.MAX_SAFE_INTEGER) ||
      left.label.localeCompare(right.label),
  );
}

/**
 * The main report's category section: one row per catalogue group with the
 * group total and share of personal spend, carrying its leaf breakdown for the
 * drill-down.
 */
function collectLeafAmounts(
  byCategory: AccountReport["by_category"],
): Map<string, number> {
  const amounts = new Map<string, number>();
  for (const row of byCategory) {
    if (!row.key) continue;
    amounts.set(row.key, (amounts.get(row.key) ?? 0) + row.amount_minor);
  }
  return amounts;
}

function groupLeavesByKey(
  catalogue: Pick<LocalizedCatalogue, "leaves">,
  amounts: Map<string, number>,
): Map<string, FinanzasReportLeafSummary[]> {
  const leafLabels = new Map(catalogue.leaves.map((leaf) => [leaf.key, leaf.label]));
  const groups = new Map<string, FinanzasReportLeafSummary[]>();
  for (const [key, amount] of amounts) {
    const groupKey = leafGroupKey(key, catalogue);
    const leaves = groups.get(groupKey) ?? [];
    leaves.push({
      key,
      label: leafLabels.get(key) ?? key,
      amount_minor: amount,
      share: 0,
    });
    groups.set(groupKey, leaves);
  }
  return groups;
}

function toCategoryGroup(
  catalogue: Pick<LocalizedCatalogue, "groups" | "leaves">,
  groupKey: string,
  rawLeaves: FinanzasReportLeafSummary[],
  personalTotal: number,
): FinanzasReportCategoryGroup {
  const total = rawLeaves.reduce((sum, leaf) => sum + leaf.amount_minor, 0);
  const leaves = sortedLeaves(
    rawLeaves.map((leaf) => ({ ...leaf, share: shareOf(leaf.amount_minor, total) })),
    catalogue,
  );
  const label = catalogue.groups.find((group) => group.key === groupKey)?.label ?? groupKey;
  return {
    key: groupKey,
    label,
    amount_minor: total,
    share: shareOf(total, personalTotal),
    leaves,
  };
}

export function finanzasCategoryGroups(
  catalogue: Pick<LocalizedCatalogue, "groups" | "leaves">,
  report: Pick<AccountReport, "by_category" | "personal_total_minor">,
): FinanzasReportCategoryGroup[] {
  const amounts = collectLeafAmounts(report.by_category);
  const groups = groupLeavesByKey(catalogue, amounts);
  return [...groups.entries()]
    .map(([groupKey, rawLeaves]) =>
      toCategoryGroup(catalogue, groupKey, rawLeaves, report.personal_total_minor),
    )
    .filter(
      (group) =>
        group.amount_minor !== 0 || group.leaves.some((leaf) => leaf.amount_minor !== 0),
    )
    .sort(
      (left, right) =>
        Math.abs(right.amount_minor) - Math.abs(left.amount_minor) ||
        left.label.localeCompare(right.label),
    );
}

/**
 * The leaves of one catalogue group with their amounts from the (already
 * filtered) report and their share within the category. `allowedLeafKeys`
 * narrows the leaves to the active category filter while preserving the other
 * report filters; absent or empty means every leaf of the group.
 */
export function finanzasCategoryDetail(
  catalogue: Pick<LocalizedCatalogue, "groups" | "leaves">,
  groupKey: string,
  report: Pick<AccountReport, "by_category" | "personal_total_minor">,
  allowedLeafKeys?: readonly string[] | null,
): FinanzasReportCategoryGroup | null {
  const group = catalogue.groups.find((entry) => entry.key === groupKey);
  if (!group) return null;
  const allowed =
    allowedLeafKeys && allowedLeafKeys.length > 0 ? new Set(allowedLeafKeys) : null;
  const catalogueLeaves = catalogue.leaves.filter(
    (leaf) =>
      leaf.group_key === groupKey && (allowed === null || allowed.has(leaf.key)),
  );
  if (catalogueLeaves.length === 0) return null;
  const amounts = new Map<string, number>();
  for (const row of report.by_category) {
    if (row.key !== null && row.key !== "") {
      amounts.set(row.key, (amounts.get(row.key) ?? 0) + row.amount_minor);
    }
  }
  const totalFromRows = [...amounts.entries()]
    .filter(([key]) => leafGroupKey(key, catalogue) === groupKey)
    .filter(([key]) => allowed === null || allowed.has(key))
    .reduce((sum, [, amount]) => sum + amount, 0);
  const rawLeaves: FinanzasReportLeafSummary[] = catalogueLeaves.map((leaf) => ({
    key: leaf.key,
    label: leaf.label,
    amount_minor: amounts.get(leaf.key) ?? 0,
    share: 0,
  }));
  const total = rawLeaves.reduce((sum, leaf) => sum + leaf.amount_minor, 0) || totalFromRows;
  const leaves = sortedLeaves(
    rawLeaves.map((leaf) => ({ ...leaf, share: shareOf(leaf.amount_minor, total) })),
    catalogue,
  );
  return {
    key: group.key,
    label: group.label,
    amount_minor: total,
    share: shareOf(total, report.personal_total_minor),
    leaves,
  };
}

/** Leaves of one catalogue group, used by the report page to filter its query. */
export function finanzasGroupLeaves(
  catalogue: Pick<LocalizedCatalogue, "leaves">,
  groupKey: string,
): string[] {
  return catalogue.leaves
    .filter((leaf) => leaf.group_key === groupKey)
    .map((leaf) => leaf.key);
}

/** The group keys selected by the active category filter, if any. */
export function finanzasActiveGroupLeaves(
  catalogue: Pick<LocalizedCatalogue, "leaves">,
  groupKey: string,
  activeCategories: readonly string[],
): string[] {
  const leaves = finanzasGroupLeaves(catalogue, groupKey);
  if (activeCategories.length === 0) return leaves;
  const narrowed = leaves.filter((key) => activeCategories.includes(key));
  return narrowed.length > 0 ? narrowed : leaves;
}
