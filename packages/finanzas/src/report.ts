import { z } from "zod";
import { DomainError } from "@027apps/core/errors.js";
import { FINANZAS_CATEGORIES, FINANZAS_GROUPS } from "./catalogue.generated";
import { localizedCatalogue } from "./catalogue";
import type { FinanzasDeps } from "./members.js";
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

export const REPORT_GROUP_BY = ["category", "envelope", "beneficiary"] as const;
export type ReportGroupBy = (typeof REPORT_GROUP_BY)[number];

const categoryKeySchema = z.string().trim().min(1).max(64);

export const reportQuerySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    group_by: z.enum(REPORT_GROUP_BY).default("category"),
    categories: z.array(categoryKeySchema).min(1).max(60).optional(),
    nature: z.enum(NATURE).optional(),
    recurring: z.enum(RECURRING).optional(),
    cost_type: z.enum(COST_TYPE).optional(),
    beneficiary: z.enum(BENEFICIARY).optional(),
    reimbursable: z.enum(REIMBURSABLE).optional(),
    envelope: z.union([z.uuid(), z.literal("none")]).optional(),
    year: z.number().int().min(2000).max(2100).optional(),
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
  /** Twelve monthly buckets of the natural year and their total per envelope. */
  yearly: ReportYearlyCost;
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
  beneficiary: Beneficiary;
  reimbursable: Reimbursable;
  envelope_id: string | null;
  envelope_name: string | null;
  occurred_on: string;
}

function toRow(row: Record<string, unknown>): ReportRow {
  return {
    amount_minor: Number(row.amount_minor),
    currency: String(row.currency ?? "").trim(),
    category_key: String(row.category_key),
    category_label: nullableString(row.category_label),
    group_key: nullableString(row.group_key),
    group_label: nullableString(row.group_label),
    nature: String(row.nature),
    beneficiary: String(row.beneficiary) as Beneficiary,
    reimbursable: String(row.reimbursable) as Reimbursable,
    envelope_id: nullableString(row.envelope_id),
    envelope_name: nullableString(row.envelope_name),
    occurred_on: toDateOnly(row.occurred_on),
  };
}

/** Outflow cost minus refunds, as the report formula in spec §6.7 states. */
function spendingOf(row: ReportRow): number {
  if (row.amount_minor < 0) return -row.amount_minor;
  if (row.amount_minor > 0 && row.nature === "refund") return -row.amount_minor;
  return 0;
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
    .sort(
      (left, right) =>
        right.amount_minor - left.amount_minor ||
        left.category_key.localeCompare(right.category_key),
    );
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

/** Envelope/beneficiary ordering shared by the dedicated breakdowns. */
function compareGroups<T extends { key: string | null }>(
  left: T,
  right: T,
  amountOf: (entry: T) => number,
): number {
  const byAmount = amountOf(right) - amountOf(left);
  if (byAmount !== 0) return byAmount;
  if (left.key === null && right.key !== null) return 1;
  if (right.key === null && left.key !== null) return -1;
  return (left.key ?? "").localeCompare(right.key ?? "");
}

const LEAF_KEYS = new Set(FINANZAS_CATEGORIES.map((category) => category.key));
const GROUP_KEYS = new Set(FINANZAS_GROUPS.map((group) => group.key));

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
    const group = FINANZAS_GROUPS.find((entry) => entry.key === key);
    if (group) {
      for (const category of FINANZAS_CATEGORIES) {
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
  filters: {
    categories: string[] | null;
    nature: Nature | null;
    recurring: Recurring | null;
    costType: CostType | null;
    beneficiary: Beneficiary | null;
    reimbursable: Reimbursable | null;
    envelope: string | null;
  };
}

async function fetchReportRows(deps: FinanzasDeps, query: PeriodQuery): Promise<ReportRow[]> {
  const params: unknown[] = [query.userId, query.from, query.to];
  const bind = (sql: string, value: unknown): string => {
    params.push(value);
    return sql.replace("$?", `$${params.length}`);
  };
  const conditions = ["mv.occurred_on >= $2::date", "mv.occurred_on <= $3::date"];
  const { filters } = query;
  if (filters.categories) {
    conditions.push(bind("mv.category_key = any($?::text[])", filters.categories));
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
            mv.nature, mv.beneficiary, mv.reimbursable, mv.envelope_id,
            e.name as envelope_name, mv.occurred_on
       from module_finanzas.movements mv
       join module_finanzas.members m
         on m.account_id = mv.account_id
        and m.user_id = $1
        and m.state = 'active'
       left join module_finanzas.categories c on c.key = mv.category_key
       left join module_finanzas.category_groups cg on cg.key = c.group_key
       left join module_finanzas.envelopes e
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
    .sort(
      (left, right) =>
        right.amount_minor - left.amount_minor || left.key.localeCompare(right.key),
    );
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
  deps: FinanzasDeps,
  userId: string,
  rawQuery: ReportQueryInput,
): Promise<FinancesReport> {
  const normalizedUser = requireUserId(userId);
  const parsed = reportQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new DomainError("validation_failed", "Invalid report query", parsed.error.flatten());
  }
  const { from, to, group_by: groupBy } = parsed.data;
  const categories = expandCategories(parsed.data.categories);
  const filters: PeriodQuery["filters"] = {
    categories,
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
    yearly: buildYearlyCost(year, yearlyRows),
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
