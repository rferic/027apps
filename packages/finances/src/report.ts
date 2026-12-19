import { z } from "zod";
import { DomainError } from "@027apps/core/errors.js";
import { FINANCES_CATEGORIES, FINANCES_GROUPS } from "./catalogue.generated";
import { localizedCatalogue } from "./catalogue";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  CONCEPT_SEARCH_SQL,
  conceptSearchTerm,
  movementFilterSql,
  type MovementFilter,
} from "./filters";
import { resolveBankAccountFilter } from "./bank-filter";
import type { FinancesDeps } from "./members.js";
import type { Beneficiary, CostType, Nature, Recurring, Reimbursable } from "./rules.js";

/**
 * Spending report use case (spec §6.7, §11.1, §11.2): totals for a period
 * grouped by category, envelope or beneficiary. Only confirmed movements are
 * read, filtered by active membership, and nothing outside `movements` plus
 * the catalogue/envelope names is selected.
 *
 * Classification of money:
 * - `internal.*` never sums in consumption or income; it has its own block.
 * - `trabajo.*` is work spending, shown in the work block (by category and by
 *   reimbursable), never mixed into personal spending.
 * - `banca.*` is savings/investment, shown in its own block, never consumption.
 * - `income.*` is income, shown in its own block, never mixed into spending.
 * - personal spending is every other category: outflows are positive cost and
 *   a positive movement with `nature = 'refund'` reduces its group's spending.
 *
 * The report also returns the dedicated breakdowns the panel, the CSV export
 * and the mobile clients render without depending on `group_by`: category
 * groups with their leaves, envelopes (never hiding "No envelope"), the five
 * beneficiaries, the twelve monthly buckets of the natural year per envelope,
 * and the work/banca/income/internal blocks. The free `from`/`to` range and the
 * natural-year block accept the same common filters (multiple categories,
 * closed attributes and envelope). Dates are calendar dates (§4.6): the
 * instance time zone only paints the report, never shifts an `occurred_on`.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NATURE = ["one_off", "subscription", "refund", "fee", "transfer"] as const;
const RECURRING = ["yes", "no"] as const;
const COST_TYPE = ["fixed", "variable"] as const;
const BENEFICIARY = ["me", "partner", "children", "household", "others"] as const;
const REIMBURSABLE = ["yes", "pending", "no"] as const;
const BENEFICIARY_ORDER: readonly Beneficiary[] = BENEFICIARY;
const REIMBURSABLE_ORDER: readonly Reimbursable[] = ["yes", "pending", "no"];
/** `monthly_categories` keeps at most the last 24 months ending at `to`. */
export const REPORT_MONTHLY_CATEGORIES_MONTHS = 24;

const CATEGORY_GROUP_BY_LEAF = new Map(
  FINANCES_CATEGORIES.map((category) => [category.key, category.group_key]),
);

/** Catalogue group key of a leaf category, with its prefix as a safe fallback. */
export function categoryGroupKey(categoryKey: string): string {
  return CATEGORY_GROUP_BY_LEAF.get(categoryKey) ?? categoryKey.split(".")[0] ?? "otros";
}

export const REPORT_GROUP_BY = ["category", "envelope", "beneficiary"] as const;
export type ReportGroupBy = (typeof REPORT_GROUP_BY)[number];

const categoryKeySchema = z.string().trim().min(1).max(64);

export const reportQuerySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    group_by: z.enum(REPORT_GROUP_BY).default("category"),
    categories: z.array(categoryKeySchema).min(1).max(FINANCES_CATEGORIES.length).optional(),
    concept: z.string().trim().min(1).max(120).optional(),
    nature: z.enum(NATURE).optional(),
    recurring: z.enum(RECURRING).optional(),
    cost_type: z.enum(COST_TYPE).optional(),
    beneficiary: z.enum(BENEFICIARY).optional(),
    reimbursable: z.enum(REIMBURSABLE).optional(),
    envelope: z.union([z.uuid(), z.literal("none")]).optional(),
    year: z.number().int().min(2000).max(2100).optional(),
    /** Optional group scope; without it the report spans every visible group. */
    account_id: z.uuid().optional(),
    /** Optional bank-account scope inside the group (validated against membership). */
    bank_account_id: z.uuid().optional(),
  })
  .strict()
  .refine((value) => value.from <= value.to, {
    message: "from must not be after to",
    path: ["from"],
  });

export type ReportQueryInput = z.input<typeof reportQuerySchema>;
export type ReportQuery = z.output<typeof reportQuerySchema>;

export interface ReportGroup {
  key: string | null;
  label: string | null;
  amount_minor: number;
  movement_count: number;
}

export interface ReportCategoryTotal {
  category_key: string;
  label: string | null;
  amount_minor: number;
  movement_count: number;
}

export interface ReportCategoryGroup {
  key: string;
  label: string | null;
  amount_minor: number;
  movement_count: number;
  leaves: ReportCategoryTotal[];
}

export interface ReportReimbursableTotal {
  reimbursable: Reimbursable;
  amount_minor: number;
  movement_count: number;
}

/** One row of a personal-spending attribute breakdown, ordered by magnitude. */
export interface ReportAttributeTotal {
  key: string;
  amount_minor: number;
  count: number;
}

export interface ReportSpendingBlock {
  total_minor: number;
  by_category: ReportCategoryTotal[];
}

export interface ReportWorkBlock extends ReportSpendingBlock {
  by_reimbursable: ReportReimbursableTotal[];
}

export interface ReportMonthlyAmount {
  month: string;
  amount_minor: number;
  movement_count: number;
}

export interface ReportEnvelopeYearly {
  key: string | null;
  label: string | null;
  months: ReportMonthlyAmount[];
  total_minor: number;
  movement_count: number;
}

export interface ReportYearlyCost {
  year: number;
  from: string;
  to: string;
  envelopes: ReportEnvelopeYearly[];
}

/**
 * One month of the personal-spending evolution by category group. `month` is
 * `YYYY-MM`; months are ascending and zero-filled across the report range
 * (capped to the last 24 months up to `to`). `by_group` uses catalogue group
 * keys ordered by absolute amount descending, omitting groups whose net is 0.
 */
export interface ReportMonthlyCategoryRow {
  month: string;
  total_minor: number;
  by_group: ReportTotalRow[];
}

export interface FinancesReport {
  from: string;
  to: string;
  group_by: ReportGroupBy;
  /** Personal spending: excludes internal.*, trabajo.*, banca.* and income.*. */
  personal_total_minor: number;
  groups: ReportGroup[];
  /** Consumption by category group, each with its leaf subcategories. */
  category_groups: ReportCategoryGroup[];
  /** Consumption by envelope; "No envelope" is always present so totals add up. */
  envelopes: ReportGroup[];
  /** Consumption by beneficiary, all five closed domains in domain order. */
  beneficiaries: ReportGroup[];
  /**
   * Personal spending by the five closed attribute domains, ordered by
   * absolute amount descending. Keys are the closed domain values plus `none`
   * when a movement carries no value; labels are localized client-side.
   */
  by_cost_type?: ReportAttributeTotal[];
  by_nature?: ReportAttributeTotal[];
  by_recurring?: ReportAttributeTotal[];
  by_reimbursable?: ReportAttributeTotal[];
  /** Twelve monthly buckets of the natural year and their total per envelope. */
  yearly: ReportYearlyCost;
  /**
   * Personal spending per month stacked by category group over `from`..`to`,
   * zero-filled and capped to the last 24 months; it follows every active filter.
   */
  monthly_categories?: ReportMonthlyCategoryRow[];
  work: ReportWorkBlock;
  banca: ReportSpendingBlock;
  income: ReportSpendingBlock;
  internal: ReportSpendingBlock;
  currencies: string[];
}

function requireUserId(value: string): string {
  if (!UUID.test(value)) throw new DomainError("validation_failed", "invalid user id");
  return value;
}

function nullableString(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

function toDateOnly(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value ?? "");
  return DATE.test(text) ? text : text.slice(0, 10);
}

interface ReportRow {
  amount_minor: number;
  currency: string;
  category_key: string;
  category_label: string | null;
  group_key: string | null;
  group_label: string | null;
  nature: string;
  recurring: string;
  cost_type: string;
  beneficiary: Beneficiary;
  reimbursable: string;
  envelope_id: string | null;
  envelope_name: string | null;
  occurred_on: string;
}

/** A closed-domain attribute value, or `none` when the row carries no value. */
function attributeKey(value: unknown, allowed: readonly string[]): string {
  const text = value === null || value === undefined ? "" : String(value).trim();
  return allowed.includes(text) ? text : "none";
}

function toRow(row: Record<string, unknown>): ReportRow {
  return {
    amount_minor: Number(row.amount_minor),
    currency: String(row.currency ?? "").trim(),
    category_key: String(row.category_key),
    category_label: nullableString(row.category_label),
    group_key: nullableString(row.group_key),
    group_label: nullableString(row.group_label),
    nature: attributeKey(row.nature, NATURE),
    recurring: attributeKey(row.recurring, RECURRING),
    cost_type: attributeKey(row.cost_type, COST_TYPE),
    beneficiary: String(row.beneficiary) as Beneficiary,
    reimbursable: attributeKey(row.reimbursable, REIMBURSABLE),
    envelope_id: nullableString(row.envelope_id),
    envelope_name: nullableString(row.envelope_name),
    occurred_on: toDateOnly(row.occurred_on),
  };
}

/** Outflow cost minus refunds, as the report formula in spec §6.7 states. */
function spendingOf(row: ReportRow): number {
  return personalSpendContribution(row.amount_minor, row.nature);
}

interface Bucket {
  amount: number;
  count: number;
}

function add(map: Map<string, Bucket>, key: string, amount: number, count = 1): void {
  const current = map.get(key) ?? { amount: 0, count: 0 };
  current.amount += amount;
  current.count += count;
  map.set(key, current);
}

/** Biggest totals first by magnitude; ties broken by localized label, then key. */
function compareMagnitude(
  leftAmount: number,
  rightAmount: number,
): number {
  return Math.abs(rightAmount) - Math.abs(leftAmount);
}

function categoryTotals(
  buckets: Map<string, Bucket>,
  labels: Map<string, string | null>,
): ReportCategoryTotal[] {
  return [...buckets]
    .map(([categoryKey, bucket]) => ({
      category_key: categoryKey,
      label: labels.get(categoryKey) ?? null,
      amount_minor: bucket.amount,
      movement_count: bucket.count,
    }))
    .sort((left, right) => {
      const byAmount = compareMagnitude(left.amount_minor, right.amount_minor);
      if (byAmount !== 0) return byAmount;
      const byLabel = (left.label ?? left.category_key).localeCompare(
        right.label ?? right.category_key,
      );
      return byLabel !== 0 ? byLabel : left.category_key.localeCompare(right.category_key);
    });
}

function attributeTotals(buckets: Map<string, Bucket>): ReportAttributeTotal[] {
  return [...buckets]
    .map(([key, bucket]) => ({
      key,
      amount_minor: bucket.amount,
      count: bucket.count,
    }))
    .sort((left, right) => {
      const byAmount = compareMagnitude(left.amount_minor, right.amount_minor);
      return byAmount !== 0 ? byAmount : left.key.localeCompare(right.key);
    });
}

function groupOf(row: ReportRow, groupBy: ReportGroupBy): { key: string | null; label: string | null } {
  if (groupBy === "category") {
    return { key: row.category_key, label: row.category_label ?? row.category_key };
  }
  if (groupBy === "beneficiary") {
    return { key: row.beneficiary, label: row.beneficiary };
  }
  return {
    key: row.envelope_id,
    label: row.envelope_name ?? "No envelope",
  };
}

function groupKey(key: string | null): string {
  return key ?? "\u0000none";
}

/** Envelope/beneficiary ordering shared by the dedicated breakdowns (magnitude first). */
function compareGroups<T extends { key: string | null }>(
  left: T,
  right: T,
  amountOf: (entry: T) => number,
): number {
  const byAmount = compareMagnitude(amountOf(left), amountOf(right));
  if (byAmount !== 0) return byAmount;
  if (left.key === null && right.key !== null) return 1;
  if (right.key === null && left.key !== null) return -1;
  return (left.key ?? "").localeCompare(right.key ?? "");
}

const LEAF_KEYS = new Set(FINANCES_CATEGORIES.map((category) => category.key));
const GROUP_KEYS = new Set(FINANCES_GROUPS.map((group) => group.key));

/**
 * Expands the multi-category filter into leaf keys. A leaf key selects itself;
 * a group key (used by the report's category drill-down) selects every leaf of
 * that group. Unknown keys fail validation before any query runs.
 */
function expandCategories(input: readonly string[] | undefined): string[] | null {
  if (!input || input.length === 0) return null;
  const leaves = new Set<string>();
  for (const raw of input) {
    const key = raw.trim();
    if (LEAF_KEYS.has(key)) {
      leaves.add(key);
      continue;
    }
    const group = FINANCES_GROUPS.find((entry) => entry.key === key);
    if (group) {
      for (const category of FINANCES_CATEGORIES) {
        if (category.group_key === group.key) leaves.add(category.key);
      }
      continue;
    }
    throw new DomainError("validation_failed", "invalid category key", { category_key: key });
  }
  if (leaves.size === 0) {
    throw new DomainError("validation_failed", "invalid category key");
  }
  return [...leaves];
}

interface PeriodQuery {
  userId: string;
  from: string;
  to: string;
  accountId?: string | null;
  bankAccountId?: string | null;
  filters: {
    categories: string[] | null;
    concept: string | null;
    nature: Nature | null;
    recurring: Recurring | null;
    costType: CostType | null;
    beneficiary: Beneficiary | null;
    reimbursable: Reimbursable | null;
    envelope: string | null;
  };
}

async function fetchReportRows(deps: FinancesDeps, query: PeriodQuery): Promise<ReportRow[]> {
  const params: unknown[] = [query.userId, query.from, query.to];
  const bind = (sql: string, value: unknown): string => {
    params.push(value);
    return sql.replace("$?", `$${params.length}`);
  };
  const conditions = ["mv.occurred_on >= $2::date", "mv.occurred_on <= $3::date"];
  if (query.accountId) {
    conditions.push(bind("mv.account_id = $?::uuid", query.accountId));
  }
  if (query.bankAccountId) {
    conditions.push(bind("mv.bank_account_id = $?::uuid", query.bankAccountId));
  }
  const { filters } = query;
  if (filters.categories) {
    conditions.push(bind("mv.category_key = any($?::text[])", filters.categories));
  }
  if (filters.concept) {
    params.push(filters.concept);
    conditions.push(CONCEPT_SEARCH_SQL.replace("?", `$${params.length}`));
  }
  if (filters.nature) conditions.push(bind("mv.nature = $?", filters.nature));
  if (filters.recurring) conditions.push(bind("mv.recurring = $?", filters.recurring));
  if (filters.costType) conditions.push(bind("mv.cost_type = $?", filters.costType));
  if (filters.beneficiary) conditions.push(bind("mv.beneficiary = $?", filters.beneficiary));
  if (filters.reimbursable) conditions.push(bind("mv.reimbursable = $?", filters.reimbursable));
  if (filters.envelope === "none") {
    conditions.push("mv.envelope_id is null");
  } else if (filters.envelope) {
    conditions.push(bind("mv.envelope_id = $?::uuid", filters.envelope));
  }
  const { rows: rawRows } = await deps.db.query(
    `select mv.amount_minor, mv.currency, mv.category_key, c.label as category_label,
            c.group_key as group_key, cg.label as group_label,
            mv.nature, mv.recurring, mv.cost_type, mv.beneficiary, mv.reimbursable,
            mv.envelope_id, e.name as envelope_name, mv.occurred_on
       from module_finances.movements mv
       join module_finances.members m
         on m.account_id = mv.account_id
        and m.user_id = $1
        and m.state = 'active'
       left join module_finances.categories c on c.key = mv.category_key
       left join module_finances.category_groups cg on cg.key = c.group_key
       left join module_finances.envelopes e
         on e.id = mv.envelope_id and e.account_id = mv.account_id
      where ${conditions.join(" and ")}
      order by mv.occurred_on asc, mv.id asc`,
    params,
  );
  return rawRows.map(toRow);
}

interface CategoryBreakdownBucket {
  label: string | null;
  amount: number;
  count: number;
  leaves: Map<string, Bucket>;
}

function buildCategoryGroups(
  buckets: Map<string, CategoryBreakdownBucket>,
  leafLabels: Map<string, string | null>,
): ReportCategoryGroup[] {
  return [...buckets]
    .map(([key, bucket]) => ({
      key,
      label: bucket.label ?? key,
      amount_minor: bucket.amount,
      movement_count: bucket.count,
      leaves: categoryTotals(bucket.leaves, leafLabels),
    }))
    .sort((left, right) => {
      const byAmount = compareMagnitude(left.amount_minor, right.amount_minor);
      if (byAmount !== 0) return byAmount;
      const byLabel = left.label.localeCompare(right.label);
      return byLabel !== 0 ? byLabel : left.key.localeCompare(right.key);
    });
}

interface YearlyBucket {
  key: string | null;
  label: string | null;
  months: { amount: number; count: number }[];
  total: number;
  count: number;
}

function emptyYearlyBucket(key: string | null, label: string | null): YearlyBucket {
  return {
    key,
    label,
    months: Array.from({ length: 12 }, () => ({ amount: 0, count: 0 })),
    total: 0,
    count: 0,
  };
}

function monthIndex(occurredOn: string): number | null {
  if (!DATE.test(occurredOn)) return null;
  const month = Number(occurredOn.slice(5, 7));
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  return month - 1;
}

function buildYearlyCost(
  year: number,
  rows: readonly ReportRow[],
): ReportYearlyCost {
  const buckets = new Map<string, YearlyBucket>();
  buckets.set("\u0000none", emptyYearlyBucket(null, "No envelope"));
  for (const row of rows) {
    const category = row.category_key;
    if (
      category.startsWith("internal.") ||
      category.startsWith("trabajo.") ||
      category.startsWith("banca.") ||
      category.startsWith("income.")
    ) {
      continue;
    }
    const spent = spendingOf(row);
    const id = groupKey(row.envelope_id);
    const bucket =
      buckets.get(id) ?? emptyYearlyBucket(row.envelope_id, row.envelope_name ?? "No envelope");
    bucket.total += spent;
    bucket.count += 1;
    const index = monthIndex(row.occurred_on);
    if (index !== null) {
      bucket.months[index]!.amount += spent;
      bucket.months[index]!.count += 1;
    }
    buckets.set(id, bucket);
  }
  const envelopes: ReportEnvelopeYearly[] = [...buckets.values()]
    .map((bucket) => ({
      key: bucket.key,
      label: bucket.label,
      months: bucket.months.map((entry, index) => ({
        month: `${year}-${String(index + 1).padStart(2, "0")}`,
        amount_minor: entry.amount,
        movement_count: entry.count,
      })),
      total_minor: bucket.total,
      movement_count: bucket.count,
    }))
    .sort((left, right) => compareGroups(left, right, (entry) => entry.total_minor));
  return {
    year,
    from: `${year}-01-01`,
    to: `${year}-12-31`,
    envelopes,
  };
}

/** Totals for a period grouped by category, envelope or beneficiary. */
export async function buildFinancesReport(
  deps: FinancesDeps,
  userId: string,
  rawQuery: ReportQueryInput,
): Promise<FinancesReport> {
  const normalizedUser = requireUserId(userId);
  const parsed = reportQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new DomainError("validation_failed", "Invalid report query", parsed.error.flatten());
  }
  const { from, to, group_by: groupBy } = parsed.data;
  const accountId = parsed.data.account_id ?? null;
  const bankAccountId = parsed.data.bank_account_id ?? null;
  if (bankAccountId) {
    await resolveBankAccountFilter(deps.db, normalizedUser, bankAccountId, accountId);
  }
  const categories = expandCategories(parsed.data.categories);
  const filters: PeriodQuery["filters"] = {
    categories,
    concept: conceptSearchTerm(parsed.data.concept),
    nature: parsed.data.nature ?? null,
    recurring: parsed.data.recurring ?? null,
    costType: parsed.data.cost_type ?? null,
    beneficiary: parsed.data.beneficiary ?? null,
    reimbursable: parsed.data.reimbursable ?? null,
    envelope: parsed.data.envelope ?? null,
  };

  const rawRows = await fetchReportRows(deps, {
    userId: normalizedUser,
    from,
    to,
    accountId,
    bankAccountId,
    filters,
  });
  const rows = rawRows;

  const year = parsed.data.year ?? Number(to.slice(0, 4));
  const yearFrom = `${year}-01-01`;
  const yearTo = `${year}-12-31`;
  const yearlyRows =
    from === yearFrom && to === yearTo
      ? rows
      : await fetchReportRows(deps, {
          userId: normalizedUser,
          from: yearFrom,
          to: yearTo,
          accountId,
          bankAccountId,
          filters,
        });

  const labels = new Map<string, string | null>();
  const leafLabels = new Map<string, string | null>();
  for (const row of rows) {
    labels.set(row.category_key, row.category_label);
    leafLabels.set(row.category_key, row.category_label ?? row.category_key);
  }

  const currencies = [...new Set(rows.map((row) => row.currency).filter((value) => value !== ""))].sort();
  const groups = new Map<string, { key: string | null; label: string | null; amount: number; count: number }>();
  const workByCategory = new Map<string, Bucket>();
  const workByReimbursable = new Map<string, Bucket>([
    ["yes", { amount: 0, count: 0 }],
    ["pending", { amount: 0, count: 0 }],
    ["no", { amount: 0, count: 0 }],
  ]);
  const bancaByCategory = new Map<string, Bucket>();
  const incomeByCategory = new Map<string, Bucket>();
  const internalByCategory = new Map<string, Bucket>();
  const categoryGroups = new Map<string, CategoryBreakdownBucket>();
  const envelopeBuckets = new Map<string, ReportGroup>();
  envelopeBuckets.set("\u0000none", {
    key: null,
    label: "No envelope",
    amount_minor: 0,
    movement_count: 0,
  });
  const beneficiaryBuckets = new Map<string, Bucket>(
    BENEFICIARY_ORDER.map((value) => [value, { amount: 0, count: 0 }]),
  );
  const personalByCostType = new Map<string, Bucket>();
  const personalByNature = new Map<string, Bucket>();
  const personalByRecurring = new Map<string, Bucket>();
  const personalByReimbursable = new Map<string, Bucket>();
  let personalTotal = 0;
  let workTotal = 0;
  let bancaTotal = 0;
  let incomeTotal = 0;
  let internalTotal = 0;

  for (const row of rows) {
    const category = row.category_key;
    if (category.startsWith("internal.")) {
      internalTotal += row.amount_minor;
      add(internalByCategory, category, row.amount_minor);
      continue;
    }
    if (category.startsWith("trabajo.")) {
      const spent = spendingOf(row);
      workTotal += spent;
      add(workByCategory, category, spent);
      add(workByReimbursable, row.reimbursable, spent);
      continue;
    }
    if (category.startsWith("banca.")) {
      const spent = spendingOf(row);
      bancaTotal += spent;
      add(bancaByCategory, category, spent);
      continue;
    }
    if (category.startsWith("income.")) {
      incomeTotal += row.amount_minor;
      add(incomeByCategory, category, row.amount_minor);
      continue;
    }
    const spent = spendingOf(row);
    personalTotal += spent;
    if (row.amount_minor < 0 || (row.amount_minor > 0 && row.nature === "refund")) {
      add(personalByCostType, row.cost_type, spent);
      add(personalByNature, row.nature, spent);
      add(personalByRecurring, row.recurring, spent);
      add(personalByReimbursable, row.reimbursable, spent);
    }
    const grouped = groupOf(row, groupBy);
    const id = groupKey(grouped.key);
    const bucket = groups.get(id) ?? {
      key: grouped.key,
      label: grouped.label,
      amount: 0,
      count: 0,
    };
    bucket.amount += spent;
    bucket.count += 1;
    groups.set(id, bucket);

    const groupKeyOfRow = row.group_key ?? category.split(".")[0] ?? "otros";
    const categoryGroup = categoryGroups.get(groupKeyOfRow) ?? {
      label: row.group_label ?? groupKeyOfRow,
      amount: 0,
      count: 0,
      leaves: new Map<string, Bucket>(),
    };
    categoryGroup.amount += spent;
    categoryGroup.count += 1;
    add(categoryGroup.leaves, category, spent);
    categoryGroups.set(groupKeyOfRow, categoryGroup);

    const envelopeId = groupKey(row.envelope_id);
    const envelopeEntry = envelopeBuckets.get(envelopeId) ?? {
      key: row.envelope_id,
      label: row.envelope_name ?? "No envelope",
      amount_minor: 0,
      movement_count: 0,
    };
    envelopeEntry.amount_minor += spent;
    envelopeEntry.movement_count += 1;
    envelopeBuckets.set(envelopeId, envelopeEntry);

    add(
      beneficiaryBuckets,
      row.beneficiary,
      spent,
    );
  }

  const sortedGroups: ReportGroup[] = [...groups.values()]
    .map((entry) => ({
      key: entry.key,
      label: entry.label,
      amount_minor: entry.amount,
      movement_count: entry.count,
    }))
    .sort((left, right) => compareGroups(left, right, (entry) => entry.amount_minor));

  const envelopes = [...envelopeBuckets.values()].sort((left, right) =>
    compareGroups(left, right, (entry) => entry.amount_minor),
  );
  const beneficiaries: ReportGroup[] = BENEFICIARY_ORDER.map((value) => {
    const bucket = beneficiaryBuckets.get(value) ?? { amount: 0, count: 0 };
    return {
      key: value,
      label: value,
      amount_minor: bucket.amount,
      movement_count: bucket.count,
    };
  });

  return {
    from,
    to,
    group_by: groupBy,
    personal_total_minor: personalTotal,
    groups: sortedGroups,
    category_groups: buildCategoryGroups(categoryGroups, leafLabels),
    envelopes,
    beneficiaries,
    by_cost_type: attributeTotals(personalByCostType),
    by_nature: attributeTotals(personalByNature),
    by_recurring: attributeTotals(personalByRecurring),
    by_reimbursable: attributeTotals(personalByReimbursable),
    yearly: buildYearlyCost(year, yearlyRows),
    monthly_categories: buildMonthlyCategories(rows, from, to),
    work: {
      total_minor: workTotal,
      by_category: categoryTotals(workByCategory, labels),
      by_reimbursable: REIMBURSABLE_ORDER.map((value) => ({
        reimbursable: value,
        amount_minor: workByReimbursable.get(value)?.amount ?? 0,
        movement_count: workByReimbursable.get(value)?.count ?? 0,
      })),
    },
    banca: {
      total_minor: bancaTotal,
      by_category: categoryTotals(bancaByCategory, labels),
    },
    income: {
      total_minor: incomeTotal,
      by_category: categoryTotals(incomeByCategory, labels),
    },
    internal: {
      total_minor: internalTotal,
      by_category: categoryTotals(internalByCategory, labels),
    },
    currencies,
  };
}

/**
 * Replaces catalogue labels with their translation in the requested locale.
 * Envelope names stay user-provided; beneficiary keys stay keys so clients
 * translate the closed domain from their own copy.
 */
export function localizeReport(
  report: FinancesReport,
  locale: string | null | undefined,
): FinancesReport {
  const catalogue = localizedCatalogue(locale);
  const leafLabels = new Map(catalogue.leaves.map((leaf) => [leaf.key, leaf.label]));
  const groupLabels = new Map(catalogue.groups.map((group) => [group.key, group.label]));

  const localizeCategory = (entry: ReportCategoryTotal): ReportCategoryTotal => {
    const label = leafLabels.get(entry.category_key);
    return label === undefined ? entry : { ...entry, label };
  };
  const localizeBlock = (block: ReportSpendingBlock): ReportSpendingBlock => ({
    ...block,
    by_category: block.by_category.map(localizeCategory),
  });
  const localizeGroup = (group: ReportGroup): ReportGroup => {
    if (group.key === null) return group;
    const label = leafLabels.get(group.key);
    return label === undefined ? group : { ...group, label };
  };

  return {
    ...report,
    groups: report.groups.map(localizeGroup),
    category_groups: report.category_groups.map((group) => ({
      ...group,
      label: groupLabels.get(group.key) ?? group.label,
      leaves: group.leaves.map(localizeCategory),
    })),
    work: {
      ...localizeBlock(report.work),
      by_reimbursable: report.work.by_reimbursable.map((entry) => ({ ...entry })),
    },
    banca: localizeBlock(report.banca),
    income: localizeBlock(report.income),
    internal: localizeBlock(report.internal),
  };
}

export interface ReportMovement {
  occurred_on: string;
  amount_minor: number;
  category_key: string;
  nature: Nature;
  recurring: Recurring;
  cost_type: CostType;
  beneficiary: Beneficiary;
  reimbursable: Reimbursable;
  envelope_id: string | null;
}

export interface ReportTotalRow {
  key: string;
  amount_minor: number;
  count: number;
}

export interface EnvelopeYearRow {
  envelope_id: string | null;
  total_minor: number;
  months: number[];
}

export interface WorkReport {
  total_minor: number;
  by_category: ReportTotalRow[];
  reimbursable: Record<Reimbursable, number>;
  refunds_minor: number;
}

export interface SavingsReport {
  total_minor: number;
  by_category: ReportTotalRow[];
}

export interface AccountReport {
  account_id: string;
  currency: string;
  from: string;
  to: string;
  year: number;
  personal_total_minor: number;
  income_minor: number;
  transfers_minor: number;
  by_envelope: ReportTotalRow[];
  by_category: ReportTotalRow[];
  by_beneficiary: ReportTotalRow[];
  /** Personal spending by closed attribute domain, ordered by magnitude. */
  by_cost_type?: ReportTotalRow[];
  by_nature?: ReportTotalRow[];
  by_recurring?: ReportTotalRow[];
  by_reimbursable?: ReportTotalRow[];
  yearly_envelopes: EnvelopeYearRow[];
  monthly_categories?: ReportMonthlyCategoryRow[];
  work: WorkReport;
  savings: SavingsReport;
}

export interface AccountReportQuery extends MovementFilter {
  accountId: string;
  from: string;
  to: string;
  year?: number;
}

type CategoryKind = "personal" | "work" | "savings" | "internal" | "income";

/** Which block a category belongs to, decided by its closed catalogue prefix. */
export function categoryKind(categoryKey: string): CategoryKind {
  if (categoryKey.startsWith("internal.")) return "internal";
  if (categoryKey.startsWith("trabajo.")) return "work";
  if (categoryKey.startsWith("banca.")) return "savings";
  if (categoryKey.startsWith("income.")) return "income";
  return "personal";
}

/** Positive money spent in a block; a refund reduces it, other income ignores it. */
export function personalSpendContribution(amountMinor: number, nature: string): number {
  if (amountMinor < 0) return -amountMinor;
  if (amountMinor > 0 && nature === "refund") return -amountMinor;
  return 0;
}

function isSpendContribution(amountMinor: number, nature: string): boolean {
  return amountMinor < 0 || (amountMinor > 0 && nature === "refund");
}

/** Positive money spent in a block; a refund reduces it, other income ignores it. */
function spendContribution(movement: ReportMovement): number {
  return personalSpendContribution(movement.amount_minor, movement.nature);
}

function isSpendMovement(movement: ReportMovement): boolean {
  return isSpendContribution(movement.amount_minor, movement.nature);
}

interface MonthlyCategorySource {
  occurred_on: string;
  category_key: string;
  amount_minor: number;
  nature: string;
  group_key?: string | null;
}

/** Every `YYYY-MM` from `from` to `to`, capped to the last 24 months up to `to`. */
function monthlyCategoryMonths(from: string, to: string): string[] {
  const start = /^(\d{4})-(\d{2})/.exec(from);
  const end = /^(\d{4})-(\d{2})/.exec(to);
  if (!start || !end) return [];
  const startIndex = Number(start[1]) * 12 + (Number(start[2]) - 1);
  const endIndex = Number(end[1]) * 12 + (Number(end[2]) - 1);
  if (!Number.isFinite(startIndex) || !Number.isFinite(endIndex) || startIndex > endIndex) {
    return [];
  }
  const first = Math.max(startIndex, endIndex - (REPORT_MONTHLY_CATEGORIES_MONTHS - 1));
  const months: string[] = [];
  for (let index = first; index <= endIndex; index += 1) {
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    months.push(`${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`);
  }
  return months;
}

function buildMonthlyCategories(
  rows: readonly MonthlyCategorySource[],
  from: string,
  to: string,
): ReportMonthlyCategoryRow[] {
  const months = monthlyCategoryMonths(from, to);
  if (months.length === 0) return [];
  const buckets = new Map<string, { total: number; groups: Map<string, Bucket> }>();
  for (const month of months) buckets.set(month, { total: 0, groups: new Map() });
  for (const row of rows) {
    if (categoryKind(row.category_key) !== "personal") continue;
    if (!isSpendContribution(row.amount_minor, row.nature)) continue;
    const month = row.occurred_on.slice(0, 7);
    const bucket = buckets.get(month);
    if (!bucket) continue;
    const amount = personalSpendContribution(row.amount_minor, row.nature);
    bucket.total += amount;
    const groupKey = row.group_key ?? categoryGroupKey(row.category_key);
    const group = bucket.groups.get(groupKey) ?? { amount: 0, count: 0 };
    group.amount += amount;
    group.count += 1;
    bucket.groups.set(groupKey, group);
  }
  return months.map((month) => {
    const bucket = buckets.get(month)!;
    const by_group: ReportTotalRow[] = [...bucket.groups]
      .filter(([, entry]) => entry.amount !== 0)
      .map(([key, entry]) => ({ key, amount_minor: entry.amount, count: entry.count }))
      .sort((left, right) => {
        const byAmount = compareMagnitude(left.amount_minor, right.amount_minor);
        return byAmount !== 0 ? byAmount : left.key.localeCompare(right.key);
      });
    return { month, total_minor: bucket.total, by_group };
  });
}

class TotalAccumulator {
  private readonly rows = new Map<string, ReportTotalRow>();

  add(key: string, amount: number): void {
    const current = this.rows.get(key);
    if (current) {
      current.amount_minor += amount;
      current.count += 1;
      return;
    }
    this.rows.set(key, { key, amount_minor: amount, count: 1 });
  }

  get(key: string): number {
    return this.rows.get(key)?.amount_minor ?? 0;
  }

  /** Biggest totals first by magnitude; a tie keeps a stable alphabetical key. */
  sorted(): ReportTotalRow[] {
    return [...this.rows.values()].sort((left, right) => {
      const byAmount = compareMagnitude(left.amount_minor, right.amount_minor);
      return byAmount !== 0 ? byAmount : left.key.localeCompare(right.key);
    });
  }
}

function emptyReimbursable(): Record<Reimbursable, number> {
  return { yes: 0, pending: 0, no: 0 };
}

interface Aggregation {
  personalTotal: number;
  income: number;
  transfers: number;
  envelopes: TotalAccumulator;
  categories: TotalAccumulator;
  beneficiaries: TotalAccumulator;
  costTypes: TotalAccumulator;
  natures: TotalAccumulator;
  recurrings: TotalAccumulator;
  reimbursables: TotalAccumulator;
  workTotal: number;
  workCategories: TotalAccumulator;
  workReimbursable: Record<Reimbursable, number>;
  workRefunds: number;
  savingsTotal: number;
  savingsCategories: TotalAccumulator;
}

function accumulateRange(movements: readonly ReportMovement[]): Aggregation {
  const aggregation: Aggregation = {
    personalTotal: 0,
    income: 0,
    transfers: 0,
    envelopes: new TotalAccumulator(),
    categories: new TotalAccumulator(),
    beneficiaries: new TotalAccumulator(),
    costTypes: new TotalAccumulator(),
    natures: new TotalAccumulator(),
    recurrings: new TotalAccumulator(),
    reimbursables: new TotalAccumulator(),
    workTotal: 0,
    workCategories: new TotalAccumulator(),
    workReimbursable: emptyReimbursable(),
    workRefunds: 0,
    savingsTotal: 0,
    savingsCategories: new TotalAccumulator(),
  };
  for (const movement of movements) {
    const kind = categoryKind(movement.category_key);
    if (kind === "personal") {
      if (!isSpendMovement(movement)) continue;
      const amount = spendContribution(movement);
      aggregation.personalTotal += amount;
      aggregation.envelopes.add(movement.envelope_id ?? "none", amount);
      aggregation.categories.add(movement.category_key, amount);
      aggregation.beneficiaries.add(movement.beneficiary, amount);
      aggregation.costTypes.add(attributeKey(movement.cost_type, COST_TYPE), amount);
      aggregation.natures.add(attributeKey(movement.nature, NATURE), amount);
      aggregation.recurrings.add(attributeKey(movement.recurring, RECURRING), amount);
      aggregation.reimbursables.add(attributeKey(movement.reimbursable, REIMBURSABLE), amount);
    } else if (kind === "work") {
      if (isSpendMovement(movement)) {
        const amount = spendContribution(movement);
        aggregation.workTotal += amount;
        aggregation.workCategories.add(movement.category_key, amount);
        aggregation.workReimbursable[movement.reimbursable] += amount;
      }
    } else if (kind === "savings") {
      if (isSpendMovement(movement)) {
        const amount = spendContribution(movement);
        aggregation.savingsTotal += amount;
        aggregation.savingsCategories.add(movement.category_key, amount);
      }
    } else if (kind === "internal") {
      // Signed like the panel/Android report (`internal.total_minor`): an
      // outgoing transfer is negative on every surface.
      aggregation.transfers += movement.amount_minor;
    } else {
      aggregation.income += movement.amount_minor;
      if (movement.category_key === "income.refund") {
        aggregation.workRefunds += movement.amount_minor;
      }
    }
  }
  return aggregation;
}

function yearlyEnvelopes(movements: readonly ReportMovement[]): EnvelopeYearRow[] {
  const rows = new Map<string, EnvelopeYearRow>();
  for (const movement of movements) {
    if (categoryKind(movement.category_key) !== "personal") continue;
    if (!isSpendMovement(movement)) continue;
    const month = Number(movement.occurred_on.slice(5, 7)) - 1;
    if (!Number.isInteger(month) || month < 0 || month > 11) continue;
    const key = movement.envelope_id ?? "none";
    let row = rows.get(key);
    if (!row) {
      row = { envelope_id: movement.envelope_id, total_minor: 0, months: Array(12).fill(0) as number[] };
      rows.set(key, row);
    }
    const amount = spendContribution(movement);
    row.total_minor += amount;
    row.months[month] = (row.months[month] ?? 0) + amount;
  }
  return [...rows.values()].sort(
    (left, right) =>
      compareMagnitude(left.total_minor, right.total_minor) ||
      (left.envelope_id ?? "none").localeCompare(right.envelope_id ?? "none"),
  );
}

/** Pure aggregation of the two queried slices: the free range and the year. */
export function buildReportFromMovements(input: {
  accountId: string;
  currency: string;
  from: string;
  to: string;
  year: number;
  movements: readonly ReportMovement[];
  yearMovements: readonly ReportMovement[];
}): AccountReport {
  const range = accumulateRange(input.movements);
  return {
    account_id: input.accountId,
    currency: input.currency,
    from: input.from,
    to: input.to,
    year: input.year,
    personal_total_minor: range.personalTotal,
    income_minor: range.income,
    transfers_minor: range.transfers,
    by_envelope: range.envelopes.sorted(),
    by_category: range.categories.sorted(),
    by_beneficiary: range.beneficiaries.sorted(),
    by_cost_type: range.costTypes.sorted(),
    by_nature: range.natures.sorted(),
    by_recurring: range.recurrings.sorted(),
    by_reimbursable: range.reimbursables.sorted(),
    yearly_envelopes: yearlyEnvelopes(input.yearMovements),
    monthly_categories: buildMonthlyCategories(input.movements, input.from, input.to),
    work: {
      total_minor: range.workTotal,
      by_category: range.workCategories.sorted(),
      reimbursable: range.workReimbursable,
      refunds_minor: range.workRefunds,
    },
    savings: {
      total_minor: range.savingsTotal,
      by_category: range.savingsCategories.sorted(),
    },
  };
}

function requireId(value: string, name: string, code: "validation_failed" | "not_found" = "validation_failed"): string {
  if (!UUID.test(value)) throw new DomainError(code, `invalid ${name}`);
  return value;
}

function isoDate(value: string, name: string): string {
  if (!DATE.test(value)) {
    throw new DomainError("validation_failed", `invalid ${name}`, { reason: `invalid_${name}` });
  }
  return value;
}

function reportYear(query: AccountReportQuery): number {
  const year = query.year ?? Number(query.to.slice(0, 4));
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new DomainError("validation_failed", "invalid report year", { reason: "invalid_year" });
  }
  return year;
}

function toReportMovement(row: Record<string, unknown>): ReportMovement {
  return {
    occurred_on: row.occurred_on instanceof Date
      ? row.occurred_on.toISOString().slice(0, 10)
      : String(row.occurred_on ?? "").slice(0, 10),
    amount_minor: Number(row.amount_minor),
    category_key: String(row.category_key),
    nature: String(row.nature) as Nature,
    recurring: String(row.recurring) as Recurring,
    cost_type: String(row.cost_type) as CostType,
    beneficiary: String(row.beneficiary) as Beneficiary,
    reimbursable: String(row.reimbursable) as Reimbursable,
    envelope_id: row.envelope_id === null || row.envelope_id === undefined ? null : String(row.envelope_id),
  };
}

const MOVEMENT_COLUMNS = `
  mv.occurred_on, mv.amount_minor, mv.category_key, mv.nature, mv.recurring,
  mv.cost_type, mv.beneficiary, mv.reimbursable, mv.envelope_id
`;


async function queryMovements(
  db: QueryClient,
  userId: string,
  accountId: string,
  filter: MovementFilter,
): Promise<ReportMovement[]> {
  const extra = movementFilterSql(filter, 3);
  const { rows } = await db.query(
    `select ${MOVEMENT_COLUMNS}
       from module_finances.movements mv
       join module_finances.members m
         on m.account_id = mv.account_id
        and m.user_id = $1
        and m.state = 'active'
      where mv.account_id = $2${extra.sql}
      order by mv.occurred_on asc, mv.id asc`,
    [userId, accountId, ...extra.params],
  );
  return rows.map(toReportMovement);
}

async function accountCurrency(
  db: QueryClient,
  userId: string,
  accountId: string,
): Promise<string> {
  const { rows } = await db.query(
    `select a.base_currency
       from module_finances.accounts a
       join module_finances.members m
         on m.account_id = a.id
        and m.user_id = $2
        and m.state = 'active'
      where a.id = $1
      limit 1`,
    [accountId, userId],
  );
  if (!rows[0]) throw new DomainError("not_found");
  return String(rows[0].base_currency).trim().toUpperCase();
}

/**
 * Builds the report of one shared account over `from`..`to` and a calendar
 * year. The caller must be an active member of the account (any role).
 */
export async function getReport(
  deps: FinancesDeps,
  userId: string,
  query: AccountReportQuery,
): Promise<AccountReport> {
  const normalizedUser = requireId(userId, "user id");
  const accountId = requireId(query.accountId, "account id");
  const from = isoDate(query.from, "from");
  const to = isoDate(query.to, "to");
  const year = reportYear({ ...query, from, to });
  const currency = await accountCurrency(deps.db, normalizedUser, accountId);
  let scoped = query;
  if (query.bankAccountId) {
    const bank = await resolveBankAccountFilter(
      deps.db,
      normalizedUser,
      query.bankAccountId,
      accountId,
    );
    scoped = { ...query, bankAccountId: bank.id };
  }
  const yearFrom = `${year}-01-01`;
  const yearTo = `${year}-12-31`;
  const [movements, yearMovements] = await Promise.all([
    queryMovements(deps.db, normalizedUser, accountId, { ...scoped, from, to }),
    queryMovements(deps.db, normalizedUser, accountId, { ...scoped, from: yearFrom, to: yearTo }),
  ]);
  return buildReportFromMovements({
    accountId,
    currency,
    from,
    to,
    year,
    movements,
    yearMovements,
  });
}
