import { DomainError } from "@027apps/core/errors.js";
import { localizedCatalogue, type LocalizedCatalogue } from "./catalogue";
import type { FinanzasDeps } from "./members";

/**
 * Spending report (spec §6.7, task 12): totals by envelope, category and
 * beneficiary for a date range, the yearly cost per envelope (twelve calendar
 * months), the separate work block and the savings (`banca.*`) and `internal.*`
 * blocks. Personal spending excludes `internal.*`, `trabajo.*`, `banca.*` and
 * `income.*`; refunds reduce the spend of their envelope.
 */

export type ReportGroupBy = "envelope" | "category" | "beneficiary";

export interface ReportEntry {
  key: string | null;
  label: string | null;
  total_minor: number;
}

export interface YearlyEnvelopeRow {
  envelope_id: string | null;
  name: string | null;
  months: number[];
  total_minor: number;
}

export interface FinanceReport {
  account_id: string;
  currency: string;
  from: string;
  to: string;
  group_by: ReportGroupBy;
  year: number;
  personal_total_minor: number;
  income_total_minor: number;
  internal_total_minor: number;
  banca_total_minor: number;
  work_total_minor: number;
  by_envelope: ReportEntry[];
  by_category: ReportEntry[];
  by_beneficiary: ReportEntry[];
  yearly: { year: number; envelopes: YearlyEnvelopeRow[] };
  work: {
    total_minor: number;
    by_category: ReportEntry[];
    by_reimbursable: { yes: number; pending: number; no: number };
    refunds_minor: number;
  };
  banca: { total_minor: number; by_category: ReportEntry[] };
  internal: { total_minor: number; by_category: ReportEntry[] };
}

export interface ReportInput {
  accountId: string;
  from: string;
  to: string;
  year?: number | null;
  groupBy?: ReportGroupBy | null;
  categoryKeys?: string[];
  nature?: string | null;
  recurring?: string | null;
  costType?: string | null;
  beneficiary?: string | null;
  reimbursable?: string | null;
  envelopeId?: string | null;
  locale?: string | null;
}

export interface ReportMovementRow {
  occurred_on: string;
  amount_minor: number;
  category_key: string;
  nature: string;
  beneficiary: string;
  reimbursable: string;
  envelope_id: string | null;
}

export interface ReportEnvelopeRow {
  id: string;
  name: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const NON_PERSONAL = new Set(["internal", "trabajo", "banca", "income"]);
const CLOSED_FILTERS = {
  nature: ["one_off", "subscription", "refund", "fee", "transfer"],
  recurring: ["yes", "no"],
  cost_type: ["fixed", "variable"],
  beneficiary: ["me", "partner", "children", "household", "others"],
  reimbursable: ["yes", "no", "pending"],
} as const;

function requireId(value: string, name: string): string {
  if (!UUID.test(value)) throw new DomainError("validation_failed", `invalid ${name}`);
  return value;
}

function requireDate(value: string, name: string): string {
  if (!DATE_ONLY.test(value)) throw new DomainError("validation_failed", `invalid ${name}`);
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new DomainError("validation_failed", `invalid ${name}`);
  }
  return value;
}

function optionalId(value: string | null | undefined, name: string): string | null {
  if (value === null || value === undefined || value.trim() === "") return null;
  return requireId(value, name);
}

function optionalClosed(
  value: string | null | undefined,
  name: keyof typeof CLOSED_FILTERS,
): string | null {
  if (value === null || value === undefined || value.trim() === "") return null;
  if (!(CLOSED_FILTERS[name] as readonly string[]).includes(value)) {
    throw new DomainError("validation_failed", `invalid ${name}`);
  }
  return value;
}

function groupOf(categoryKey: string): string {
  return categoryKey.split(".")[0] ?? "";
}

/** Positive cents spent by one consumption movement; refunds reduce the spend. */
function spendOf(row: Pick<ReportMovementRow, "amount_minor" | "nature">): number {
  if (row.amount_minor < 0) return -row.amount_minor;
  if (row.amount_minor > 0 && row.nature === "refund") return -row.amount_minor;
  return 0;
}

function inRange(row: ReportMovementRow, from: string, to: string): boolean {
  return row.occurred_on >= from && row.occurred_on <= to;
}

function addTotal(map: Map<string, number>, key: string, amount: number): void {
  map.set(key, (map.get(key) ?? 0) + amount);
}

function entriesOf(
  totals: Map<string, number>,
  labelFor: (key: string) => string | null,
): ReportEntry[] {
  return [...totals.entries()]
    .filter(([, total]) => total !== 0)
    .map(([key, total]) => ({ key, label: labelFor(key), total_minor: total }))
    .sort((left, right) => right.total_minor - left.total_minor || left.key.localeCompare(right.key));
}

function envelopeEntries(
  totals: Map<string | null, number>,
  envelopeNames: Map<string, string>,
): ReportEntry[] {
  return [...totals.entries()]
    .filter(([, total]) => total !== 0)
    .map(([key, total]) => ({
      key,
      label: key === null ? null : (envelopeNames.get(key) ?? null),
      total_minor: total,
    }))
    .sort(
      (left, right) =>
        right.total_minor - left.total_minor ||
        (left.label ?? "~").localeCompare(right.label ?? "~"),
    );
}

function spendByEnvelope(
  rows: ReportMovementRow[],
  envelopeNames: Map<string, string>,
): { entries: ReportEntry[]; totals: Map<string | null, number> } {
  const totals = new Map<string | null, number>();
  for (const row of rows) {
    if (NON_PERSONAL.has(groupOf(row.category_key))) continue;
    totals.set(row.envelope_id, (totals.get(row.envelope_id) ?? 0) + spendOf(row));
  }
  return { entries: envelopeEntries(totals, envelopeNames), totals };
}

/**
 * Pure report calculation over the loaded movements and envelopes, so the
 * invariants are unit-tested without a database.
 */
export function computeReport(input: {
  accountId: string;
  currency: string;
  from: string;
  to: string;
  year: number;
  groupBy: ReportGroupBy;
  movements: ReportMovementRow[];
  envelopes: ReportEnvelopeRow[];
  catalogue: LocalizedCatalogue;
}): FinanceReport {
  const { from, to, year, movements, catalogue } = input;
  const envelopeNames = new Map(input.envelopes.map((envelope) => [envelope.id, envelope.name]));
  const categoryLabel = new Map(catalogue.leaves.map((leaf) => [leaf.key, leaf.label]));
  const rangeRows = movements.filter((row) => inRange(row, from, to));
  const consumption = rangeRows.filter((row) => !NON_PERSONAL.has(groupOf(row.category_key)));

  const personalTotal = consumption.reduce((sum, row) => sum + spendOf(row), 0);

  const envelope = spendByEnvelope(rangeRows, envelopeNames);
  const categoryTotals = new Map<string, number>();
  const beneficiaryTotals = new Map<string, number>();
  for (const row of consumption) {
    addTotal(categoryTotals, row.category_key, spendOf(row));
    addTotal(beneficiaryTotals, row.beneficiary, spendOf(row));
  }

  const incomeTotal = rangeRows
    .filter((row) => groupOf(row.category_key) === "income")
    .reduce((sum, row) => sum + row.amount_minor, 0);

  const internalRows = rangeRows.filter((row) => groupOf(row.category_key) === "internal");
  const internalTotals = new Map<string, number>();
  for (const row of internalRows) {
    addTotal(internalTotals, row.category_key, -row.amount_minor);
  }

  const workRows = rangeRows.filter((row) => groupOf(row.category_key) === "trabajo");
  const workTotals = new Map<string, number>();
  const byReimbursable = { yes: 0, pending: 0, no: 0 };
  for (const row of workRows) {
    const spent = spendOf(row);
    addTotal(workTotals, row.category_key, spent);
    if (row.reimbursable === "yes") byReimbursable.yes += spent;
    else if (row.reimbursable === "pending") byReimbursable.pending += spent;
    else byReimbursable.no += spent;
  }
  const workRefunds = rangeRows
    .filter((row) => row.category_key === "income.refund" && row.amount_minor > 0)
    .reduce((sum, row) => sum + row.amount_minor, 0);

  const bancaRows = rangeRows.filter((row) => groupOf(row.category_key) === "banca");
  const bancaTotals = new Map<string, number>();
  for (const row of bancaRows) {
    addTotal(bancaTotals, row.category_key, spendOf(row));
  }

  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const yearRows = movements.filter(
    (row) => inRange(row, yearStart, yearEnd) && !NON_PERSONAL.has(groupOf(row.category_key)),
  );
  const yearlyRows = new Map<string | null, number[]>();
  for (const row of yearRows) {
    const months = yearlyRows.get(row.envelope_id) ?? Array.from({ length: 12 }, () => 0);
    const month = Number(row.occurred_on.slice(5, 7)) - 1;
    if (month >= 0 && month < 12) months[month] = (months[month] ?? 0) + spendOf(row);
    yearlyRows.set(row.envelope_id, months);
  }
  for (const envelopeRow of input.envelopes) {
    if (!yearlyRows.has(envelopeRow.id)) {
      yearlyRows.set(envelopeRow.id, Array.from({ length: 12 }, () => 0));
    }
  }
  const yearly = [...yearlyRows.entries()]
    .map(([envelopeId, months]) => ({
      envelope_id: envelopeId,
      name: envelopeId === null ? null : (envelopeNames.get(envelopeId) ?? null),
      months,
      total_minor: months.reduce((sum, value) => sum + value, 0),
    }))
    .sort(
      (left, right) =>
        right.total_minor - left.total_minor ||
        (left.name ?? "~").localeCompare(right.name ?? "~"),
    );

  return {
    account_id: input.accountId,
    currency: input.currency,
    from,
    to,
    group_by: input.groupBy,
    year,
    personal_total_minor: personalTotal,
    income_total_minor: incomeTotal,
    internal_total_minor: [...internalTotals.values()].reduce((sum, value) => sum + value, 0),
    banca_total_minor: bancaRows.reduce((sum, row) => sum + spendOf(row), 0),
    work_total_minor: workRows.reduce((sum, row) => sum + spendOf(row), 0),
    by_envelope: envelope.entries,
    by_category: entriesOf(categoryTotals, (key) => categoryLabel.get(key) ?? key),
    by_beneficiary: entriesOf(beneficiaryTotals, () => null),
    yearly: { year, envelopes: yearly },
    work: {
      total_minor: workRows.reduce((sum, row) => sum + spendOf(row), 0),
      by_category: entriesOf(workTotals, (key) => categoryLabel.get(key) ?? key),
      by_reimbursable: byReimbursable,
      refunds_minor: workRefunds,
    },
    banca: {
      total_minor: bancaRows.reduce((sum, row) => sum + spendOf(row), 0),
      by_category: entriesOf(bancaTotals, (key) => categoryLabel.get(key) ?? key),
    },
    internal: {
      total_minor: [...internalTotals.values()].reduce((sum, value) => sum + value, 0),
      by_category: entriesOf(internalTotals, (key) => categoryLabel.get(key) ?? key),
    },
  };
}

/** Loads the account movements in the requested range/year and computes the report. */
export async function buildReport(
  deps: FinanzasDeps,
  userId: string,
  raw: ReportInput,
): Promise<FinanceReport> {
  const normalizedUser = requireId(userId, "user id");
  const accountId = requireId(raw.accountId, "account id");
  const from = requireDate(raw.from, "from");
  const to = requireDate(raw.to, "to");
  if (to < from) throw new DomainError("validation_failed", "to must not be before from");
  const year = raw.year ?? Number(to.slice(0, 4));
  if (!Number.isInteger(year) || year < 1900 || year > 9999) {
    throw new DomainError("validation_failed", "invalid year");
  }
  const groupBy: ReportGroupBy =
    raw.groupBy === "category" || raw.groupBy === "beneficiary" ? raw.groupBy : "envelope";
  const envelopeId = optionalId(raw.envelopeId, "envelope id");
  const nature = optionalClosed(raw.nature, "nature");
  const recurring = optionalClosed(raw.recurring, "recurring");
  const costType = optionalClosed(raw.costType, "cost_type");
  const beneficiary = optionalClosed(raw.beneficiary, "beneficiary");
  const reimbursable = optionalClosed(raw.reimbursable, "reimbursable");
  const categoryKeys = (raw.categoryKeys ?? []).map((value) => value.trim()).filter(Boolean);
  if (categoryKeys.some((value) => value.length > 64 || !/^[a-z0-9_.]+$/.test(value))) {
    throw new DomainError("validation_failed", "invalid category");
  }

  const { rows: accountRows } = await deps.db.query(
    `select a.base_currency
       from module_finanzas.accounts a
       join module_finanzas.members m
         on m.account_id = a.id
        and m.user_id = $1
        and m.state = 'active'
      where a.id = $2 and a.archived_at is null
      limit 1`,
    [normalizedUser, accountId],
  );
  if (!accountRows[0]) throw new DomainError("not_found");
  const currency = String(accountRows[0].base_currency).trim();

  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const queryFrom = from < yearStart ? from : yearStart;
  const queryTo = to > yearEnd ? to : yearEnd;
  const params: unknown[] = [normalizedUser, accountId, queryFrom, queryTo];
  const conditions: string[] = [];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    conditions.push(sql.replace("?", `$${params.length}`));
  };
  if (envelopeId) add("mv.envelope_id = ?::uuid", envelopeId);
  if (categoryKeys.length > 0) add("mv.category_key = any(?::text[])", categoryKeys);
  if (nature) add("mv.nature::text = ?", nature);
  if (recurring) add("mv.recurring::text = ?", recurring);
  if (costType) add("mv.cost_type::text = ?", costType);
  if (beneficiary) add("mv.beneficiary::text = ?", beneficiary);
  if (reimbursable) add("mv.reimbursable::text = ?", reimbursable);

  const { rows: movementRows } = await deps.db.query(
    `select mv.occurred_on, mv.amount_minor, mv.category_key, mv.nature,
            mv.beneficiary, mv.reimbursable, mv.envelope_id
       from module_finanzas.movements mv
       join module_finanzas.members m
         on m.account_id = mv.account_id
        and m.user_id = $1
        and m.state = 'active'
      where mv.account_id = $2
        and mv.occurred_on >= $3::date
        and mv.occurred_on <= $4::date
        ${conditions.length > 0 ? `and ${conditions.join(" and ")}` : ""}`,
    params,
  );
  const { rows: envelopeRows } = await deps.db.query(
    `select id, name
       from module_finanzas.envelopes
      where account_id = $1 and archived_at is null
      order by name asc, id asc`,
    [accountId],
  );
  const movements: ReportMovementRow[] = movementRows.map((row) => ({
    occurred_on:
      row.occurred_on instanceof Date
        ? row.occurred_on.toISOString().slice(0, 10)
        : String(row.occurred_on ?? "").slice(0, 10),
    amount_minor: Number(row.amount_minor ?? 0),
    category_key: String(row.category_key),
    nature: String(row.nature),
    beneficiary: String(row.beneficiary),
    reimbursable: String(row.reimbursable),
    envelope_id: row.envelope_id === null || row.envelope_id === undefined ? null : String(row.envelope_id),
  }));
  const envelopes: ReportEnvelopeRow[] = envelopeRows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
  }));
  const catalogue = localizedCatalogue(raw.locale);
  return computeReport({
    accountId,
    currency,
    from,
    to,
    year,
    groupBy,
    movements,
    envelopes,
    catalogue,
  });
}
