import { z } from "zod";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { FinanzasDeps } from "./members.js";
import { movementFilterSql, type MovementFilter } from "./filters";
import type {
  Beneficiary,
  CostType,
  Nature,
  Recurring,
  Reimbursable,
} from "./rules.js";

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
  yearly_envelopes: EnvelopeYearRow[];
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
function spendContribution(movement: ReportMovement): number {
  if (movement.amount_minor < 0) return -movement.amount_minor;
  if (movement.amount_minor > 0 && movement.nature === "refund") return -movement.amount_minor;
  return 0;
}

function isSpendMovement(movement: ReportMovement): boolean {
  return movement.amount_minor < 0 || (movement.amount_minor > 0 && movement.nature === "refund");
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

  /** Biggest totals first; a tie keeps a stable alphabetical key. */
  sorted(): ReportTotalRow[] {
    return [...this.rows.values()].sort(
      (left, right) =>
        right.amount_minor - left.amount_minor || left.key.localeCompare(right.key),
    );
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
      aggregation.transfers += -movement.amount_minor;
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
      right.total_minor - left.total_minor ||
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
    yearly_envelopes: yearlyEnvelopes(input.yearMovements),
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
       from module_finanzas.movements mv
       join module_finanzas.members m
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
       from module_finanzas.accounts a
       join module_finanzas.members m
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
  deps: FinanzasDeps,
  userId: string,
  query: AccountReportQuery,
): Promise<AccountReport> {
  const normalizedUser = requireId(userId, "user id");
  const accountId = requireId(query.accountId, "account id");
  const from = isoDate(query.from, "from");
  const to = isoDate(query.to, "to");
  const year = reportYear({ ...query, from, to });
  const currency = await accountCurrency(deps.db, normalizedUser, accountId);
  const yearFrom = `${year}-01-01`;
  const yearTo = `${year}-12-31`;
  const [movements, yearMovements] = await Promise.all([
    queryMovements(deps.db, normalizedUser, accountId, { ...query, from, to }),
    queryMovements(deps.db, normalizedUser, accountId, { ...query, from: yearFrom, to: yearTo }),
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
