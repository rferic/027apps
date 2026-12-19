import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { AccountReport, ReportMonthlyCategoryRow } from "@027apps/finances/report.js";
import type { Locale } from "@027apps/i18n/types.js";

/**
 * Evenly spaced y-axis ticks from 0 to a rounded maximum at least [maxMinor],
 * with two or three intervals (3–4 labels) using nice 1/2/2.5/5 steps.
 */
export function financesAxisTicks(maxMinor: number): number[] {
  const target = Math.max(1, maxMinor);
  const exponent = Math.floor(Math.log10(target));
  const steps: number[] = [];
  for (let power = exponent - 2; power <= exponent + 1; power += 1) {
    const magnitude = 10 ** power;
    for (const multiplier of [1, 2, 2.5, 5]) {
      const step = multiplier * magnitude;
      if (step >= 1) steps.push(step);
    }
  }
  for (const step of steps.sort((left, right) => left - right)) {
    const intervals = Math.ceil(target / step);
    if (intervals >= 2 && intervals <= 3) {
      const rounded = Math.max(1, Math.round(step));
      return Array.from({ length: intervals + 1 }, (_, index) => rounded * index);
    }
  }
  const fallback = Math.max(1, Math.ceil(target / 2));
  return [0, fallback, fallback * 2];
}

/** Compact axis money ("0 €", "1,5 mil €") using the locale's notation. */
export function formatCompactMoney(
  amountMinor: number,
  currency: string,
  locale: Locale,
): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      notation: "compact",
      minimumFractionDigits: 0,
      maximumFractionDigits: 1,
    }).format(amountMinor / 100);
  } catch {
    return `${amountMinor / 100} ${currency}`;
  }
}

/**
 * Two-level category breakdown for the PWA report (owner decision,
 * 2026-12-15): the report API returns leaf-category totals and the localized
 * closed catalogue; the app groups those totals by the catalogue's first-level
 * groups and derives each leaf's share inside its category. The app never
 * bundles category labels: every group and leaf label comes from the
 * localized catalogue.
 */
export interface FinancesReportLeafSummary {
  key: string;
  label: string;
  amount_minor: number;
  /** Leaf share of its category group total (0 when the group total is 0). */
  share: number;
}

export interface FinancesReportCategoryGroup {
  key: string;
  label: string;
  amount_minor: number;
  /** Group share of personal spend (0 when personal spend is 0). */
  share: number;
  leaves: FinancesReportLeafSummary[];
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

function sortedLeaves(
  leaves: FinancesReportLeafSummary[],
): FinancesReportLeafSummary[] {
  return [...leaves].sort(
    (left, right) =>
      Math.abs(right.amount_minor) - Math.abs(left.amount_minor) ||
      left.label.localeCompare(right.label) ||
      left.key.localeCompare(right.key),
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
): Map<string, FinancesReportLeafSummary[]> {
  const leafLabels = new Map(catalogue.leaves.map((leaf) => [leaf.key, leaf.label]));
  const groups = new Map<string, FinancesReportLeafSummary[]>();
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
  rawLeaves: FinancesReportLeafSummary[],
  personalTotal: number,
): FinancesReportCategoryGroup {
  const total = rawLeaves.reduce((sum, leaf) => sum + leaf.amount_minor, 0);
  const leaves = sortedLeaves(
    rawLeaves.map((leaf) => ({ ...leaf, share: shareOf(leaf.amount_minor, total) })),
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

export function financesCategoryGroups(
  catalogue: Pick<LocalizedCatalogue, "groups" | "leaves">,
  report: Pick<AccountReport, "by_category" | "personal_total_minor">,
): FinancesReportCategoryGroup[] {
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
export function financesCategoryDetail(
  catalogue: Pick<LocalizedCatalogue, "groups" | "leaves">,
  groupKey: string,
  report: Pick<AccountReport, "by_category" | "personal_total_minor">,
  allowedLeafKeys?: readonly string[] | null,
): FinancesReportCategoryGroup | null {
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
  const rawLeaves: FinancesReportLeafSummary[] = catalogueLeaves.map((leaf) => ({
    key: leaf.key,
    label: leaf.label,
    amount_minor: amounts.get(leaf.key) ?? 0,
    share: 0,
  }));
  const total = rawLeaves.reduce((sum, leaf) => sum + leaf.amount_minor, 0) || totalFromRows;
  const leaves = sortedLeaves(
    rawLeaves.map((leaf) => ({ ...leaf, share: shareOf(leaf.amount_minor, total) })),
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
export function financesGroupLeaves(
  catalogue: Pick<LocalizedCatalogue, "leaves">,
  groupKey: string,
): string[] {
  return catalogue.leaves
    .filter((leaf) => leaf.group_key === groupKey)
    .map((leaf) => leaf.key);
}

/** The drill-down target behind a report URL's detail param (group or leaf key). */
export interface FinancesReportDetailResolution {
  kind: "group" | "leaf";
  /** The group or leaf key that identifies the detail view. */
  detailKey: string;
  groupKey: string;
  /** Report categories to fetch for the detail: group leaves or the single leaf. */
  categories: string[];
}

/**
 * Resolves the report detail key against the localized catalogue. A group key
 * opens its leaves narrowed by the active category filter; a leaf key opens
 * that leaf only when the leaf is visible within the filtered group detail.
 */
export function financesReportDetail(
  catalogue: Pick<LocalizedCatalogue, "groups" | "leaves">,
  detailKey: string | null | undefined,
  activeCategories: readonly string[],
): FinancesReportDetailResolution | null {
  if (!detailKey) return null;
  const group = catalogue.groups.find((entry) => entry.key === detailKey);
  if (group) {
    return {
      kind: "group",
      detailKey: group.key,
      groupKey: group.key,
      categories: financesActiveGroupLeaves(catalogue, group.key, activeCategories),
    };
  }
  const leaf = catalogue.leaves.find((entry) => entry.key === detailKey);
  if (!leaf) return null;
  const allowed = financesActiveGroupLeaves(catalogue, leaf.group_key, activeCategories);
  if (!allowed.includes(leaf.key)) return null;
  return {
    kind: "leaf",
    detailKey: leaf.key,
    groupKey: leaf.group_key,
    categories: [leaf.key],
  };
}

/** One positive category-group segment of a monthly bar, bottom-up by group order. */
export interface FinancesMonthlyTrendSegment {
  key: string;
  amount_minor: number;
}

export interface FinancesMonthlyTrendMonth {
  month: string;
  total_minor: number;
  /** Sum of positive group segments that make up the stacked bar. */
  stack_total_minor: number;
  segments: FinancesMonthlyTrendSegment[];
}

export interface FinancesMonthlyTrendSeries {
  months: FinancesMonthlyTrendMonth[];
  /** Category groups with positive spend, biggest across the range first. */
  groups: { key: string; total_minor: number }[];
  /** Largest stacked month; never zero so bars can divide by it. */
  max_stack_minor: number;
  empty: boolean;
}

/**
 * Chart model for the report's `monthly_categories`: the API supplies the
 * ascending zero-filled months and the netting; the view stacks positive
 * category-group segments with one consistent group order across every month.
 */
export function financesMonthlyTrendSeries(
  rows: readonly ReportMonthlyCategoryRow[] | null | undefined,
): FinancesMonthlyTrendSeries {
  const groupTotals = new Map<string, number>();
  const rawMonths = (rows ?? []).map((row) => {
    const segments = row.by_group
      .filter((entry) => entry.amount_minor > 0)
      .map((entry) => ({ key: entry.key, amount_minor: entry.amount_minor }));
    const stackTotal = segments.reduce((sum, entry) => sum + entry.amount_minor, 0);
    for (const segment of segments) {
      groupTotals.set(segment.key, (groupTotals.get(segment.key) ?? 0) + segment.amount_minor);
    }
    return {
      month: row.month,
      total_minor: row.total_minor,
      stack_total_minor: stackTotal,
      segments,
    };
  });
  const groups = [...groupTotals]
    .filter(([, total]) => total !== 0)
    .map(([key, total_minor]) => ({ key, total_minor }))
    .sort(
      (left, right) =>
        right.total_minor - left.total_minor || left.key.localeCompare(right.key),
    );
  const maxStack = rawMonths.reduce(
    (max, month) => Math.max(max, month.stack_total_minor),
    0,
  );
  const months = rawMonths.map((month) => ({
    ...month,
    segments: groups
      .map((group) => month.segments.find((segment) => segment.key === group.key))
      .filter((segment): segment is FinancesMonthlyTrendSegment => segment !== undefined),
  }));
  const empty =
    months.length === 0 ||
    months.every((month) => month.total_minor === 0 && month.stack_total_minor === 0);
  return {
    months,
    groups,
    max_stack_minor: Math.max(1, maxStack),
    empty,
  };
}

/** The group keys selected by the active category filter, if any. */
export function financesActiveGroupLeaves(
  catalogue: Pick<LocalizedCatalogue, "leaves">,
  groupKey: string,
  activeCategories: readonly string[],
): string[] {
  const leaves = financesGroupLeaves(catalogue, groupKey);
  if (activeCategories.length === 0) return leaves;
  const narrowed = leaves.filter((key) => activeCategories.includes(key));
  return narrowed.length > 0 ? narrowed : leaves;
}
