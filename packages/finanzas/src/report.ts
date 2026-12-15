import { z } from "zod";
import { DomainError } from "@027apps/core/errors.js";
import type { FinanzasDeps } from "./members.js";
import type { Beneficiary, Reimbursable } from "./rules.js";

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
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const REPORT_GROUP_BY = ["category", "envelope", "beneficiary"] as const;
export type ReportGroupBy = (typeof REPORT_GROUP_BY)[number];

export const reportQuerySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    group_by: z.enum(REPORT_GROUP_BY),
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

export interface FinancesReport {
  from: string;
  to: string;
  group_by: ReportGroupBy;
  /** Personal spending: excludes internal.*, trabajo.*, banca.* and income.*. */
  personal_total_minor: number;
  groups: ReportGroup[];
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
  nature: string;
  beneficiary: Beneficiary;
  reimbursable: Reimbursable;
  envelope_id: string | null;
  envelope_name: string | null;
}

function toRow(row: Record<string, unknown>): ReportRow {
  return {
    amount_minor: Number(row.amount_minor),
    currency: String(row.currency ?? "").trim(),
    category_key: String(row.category_key),
    category_label: nullableString(row.category_label),
    nature: String(row.nature),
    beneficiary: String(row.beneficiary) as Beneficiary,
    reimbursable: String(row.reimbursable) as Reimbursable,
    envelope_id: nullableString(row.envelope_id),
    envelope_name: nullableString(row.envelope_name),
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
  const { rows: rawRows } = await deps.db.query(
    `select mv.amount_minor, mv.currency, mv.category_key, c.label as category_label,
            mv.nature, mv.beneficiary, mv.reimbursable, mv.envelope_id,
            e.name as envelope_name
       from module_finanzas.movements mv
       join module_finanzas.members m
         on m.account_id = mv.account_id
        and m.user_id = $1
        and m.state = 'active'
       left join module_finanzas.categories c on c.key = mv.category_key
       left join module_finanzas.envelopes e
         on e.id = mv.envelope_id and e.account_id = mv.account_id
      where mv.occurred_on >= $2::date and mv.occurred_on <= $3::date
      order by mv.occurred_on asc, mv.id asc`,
    [normalizedUser, from, to],
  );
  const rows = rawRows.map(toRow);
  const labels = new Map<string, string | null>();
  for (const row of rows) labels.set(row.category_key, row.category_label);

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
  }

  const sortedGroups: ReportGroup[] = [...groups.values()]
    .map((entry) => ({
      key: entry.key,
      label: entry.label,
      amount_minor: entry.amount,
      movement_count: entry.count,
    }))
    .sort((left, right) => {
      const byAmount = right.amount_minor - left.amount_minor;
      if (byAmount !== 0) return byAmount;
      if (left.key === null && right.key !== null) return 1;
      if (right.key === null && left.key !== null) return -1;
      return (left.key ?? "").localeCompare(right.key ?? "");
    });

  const reimbursableOrder: readonly Reimbursable[] = ["yes", "pending", "no"];
  return {
    from,
    to,
    group_by: groupBy,
    personal_total_minor: personalTotal,
    groups: sortedGroups,
    work: {
      total_minor: workTotal,
      by_category: categoryTotals(workByCategory, labels),
      by_reimbursable: reimbursableOrder.map((value) => ({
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
