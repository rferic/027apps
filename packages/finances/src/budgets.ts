import { z } from "zod";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { FINANCES_GROUPS } from "./catalogue.generated";
import {
  categoryGroupKey,
  categoryKind,
  personalSpendContribution,
} from "./report";
import type { FinancesDeps } from "./members.js";
import { resolveBankAccountFilter } from "./bank-filter";

/**
 * Monthly budgets by category group (migration 1.9.0). A budget belongs to a
 * shared account and one personal-spending category group; the amount is in
 * the account's base currency minor units and must be positive. Only groups
 * whose categories are personal consumption can be budgeted: banca
 * (savings/investment), internal (transfers), income and trabajo (work) are
 * excluded because they never count as personal spending.
 *
 * Progress uses the exact same netting as the report's personal spending:
 * outflows add and a positive movement with `nature = 'refund'` subtracts.
 * Thresholds are 80 % (warning) and 100 % (exceeded), compared on exact
 * integers so 80.0 % is already a warning and 100.0 % already exceeded.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Groups that never take part in personal consumption and cannot be budgeted. */
export const NON_PERSONAL_GROUP_KEYS: readonly string[] = [
  "banca",
  "internal",
  "income",
  "trabajo",
];

/** The closed list of budget-eligible category groups, in catalogue order. */
export const BUDGET_GROUP_KEYS: readonly string[] = [...FINANCES_GROUPS]
  .sort((left, right) => left.sort_order - right.sort_order)
  .map((group) => group.key)
  .filter((key) => !NON_PERSONAL_GROUP_KEYS.includes(key));

const BUDGET_GROUP_SET = new Set(BUDGET_GROUP_KEYS);

export function isBudgetGroupKey(value: string): boolean {
  return BUDGET_GROUP_SET.has(value);
}

export type BudgetStatus = "ok" | "warning" | "exceeded";
export type BudgetAlertStatus = "warning" | "exceeded";

const STATUS_RANK: Record<BudgetStatus, number> = {
  ok: 0,
  warning: 1,
  exceeded: 2,
};

/** Warning at 80 % or more, exceeded at 100 % or more (exact integers). */
export function budgetStatus(amountMinor: number, spentMinor: number): BudgetStatus {
  if (!(amountMinor > 0)) return "ok";
  if (spentMinor >= amountMinor) return "exceeded";
  if (spentMinor * 5 >= amountMinor * 4) return "warning";
  return "ok";
}

/** Whole percentage of the budget spent, rounded to the nearest integer. */
export function budgetPercent(amountMinor: number, spentMinor: number): number {
  if (!(amountMinor > 0)) return 0;
  return Math.round((spentMinor * 100) / amountMinor);
}

export interface BudgetView {
  account_id: string;
  group_key: string;
  amount_minor: number;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface BudgetProgress {
  group_key: string;
  month: string;
  amount_minor: number;
  spent_minor: number;
  remaining_minor: number;
  percent: number;
  status: BudgetStatus;
}

export interface BudgetsView {
  account_id: string;
  currency: string;
  month: string;
  budgets: BudgetProgress[];
}

export interface BudgetAlert {
  group_key: string;
  month: string;
  amount_minor: number;
  spent_minor: number;
  percent: number;
  status: BudgetAlertStatus;
}

export interface BudgetsQuery {
  accountId: string;
  /** `YYYY-MM`; omitted means the current month in the instance time zone. */
  month?: string;
  /** IANA time zone used only when `month` is omitted (fallback UTC). */
  timeZone?: string | null;
  /** Optional bank-account scope for the progress; must belong to `accountId`. */
  bankAccountId?: string | null;
}

export interface ImportedBudgetMovement {
  occurred_on: string;
  amount_minor: number;
  nature: string;
  category_key: string;
}

const budgetAmountSchema = z
  .object({
    amount_minor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  })
  .strict();

function requireId(value: string, name: string): string {
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new DomainError("validation_failed", `invalid ${name}`);
  }
  return value;
}

function requireUserId(value: string): string {
  return requireId(value, "user id");
}

function nowOf(deps: FinancesDeps): Date {
  return deps.now?.() ?? new Date();
}

function run<T>(deps: FinancesDeps, fn: (db: QueryClient) => Promise<T>): Promise<T> {
  return deps.withTransaction ? deps.withTransaction(fn) : fn(deps.db);
}

function toIso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function nullableString(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

function requireGroupKey(raw: string): string {
  if (typeof raw !== "string" || !isBudgetGroupKey(raw)) {
    throw new DomainError("validation_failed", "The group cannot have a budget", {
      reason: "invalid_group",
      group_key: typeof raw === "string" ? raw : null,
    });
  }
  return raw;
}

/** Parses `YYYY-MM` and returns the calendar month bounds in dates. */
export function parseMonth(raw: string): { month: string; from: string; to: string } {
  const match = typeof raw === "string" ? MONTH.exec(raw) : null;
  if (!match) {
    throw new DomainError("validation_failed", "Invalid month", { reason: "invalid_month" });
  }
  const year = Number(match[1]);
  if (year < 2000 || year > 2100) {
    throw new DomainError("validation_failed", "Invalid month", { reason: "invalid_month" });
  }
  const monthNumber = Number(match[2]);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    month: raw,
    from: `${match[1]}-${match[2]}-01`,
    to: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, "0")}`,
  };
}

/** The current `YYYY-MM` at an instant in an IANA time zone (fallback UTC). */
export function currentMonthInTimeZone(
  timeZone: string | null | undefined,
  now: Date = new Date(),
): string {
  const zone = typeof timeZone === "string" && timeZone.length > 0 ? timeZone : "UTC";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
    }).formatToParts(now);
    const year = parts.find((part) => part.type === "year")?.value;
    const month = parts.find((part) => part.type === "month")?.value;
    if (year && month) return `${year}-${month}`;
  } catch {
    // An invalid zone falls back to UTC instead of the server's local zone.
  }
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

interface AccountAccess {
  account_id: string;
  currency: string;
  role: string;
  archived: boolean;
}

async function assertAccountAccess(
  db: QueryClient,
  userId: string,
  accountId: string,
  options: { write?: boolean } = {},
): Promise<AccountAccess> {
  const { rows } = await db.query(
    `select a.id, a.base_currency, a.archived_at, m.role
       from module_finances.accounts a
       join module_finances.members m
         on m.account_id = a.id
        and m.user_id = $2
        and m.state = 'active'
      where a.id = $1`,
    [accountId, userId],
  );
  const row = rows[0];
  if (!row) throw new DomainError("not_found");
  const role = String(row.role);
  const archived = row.archived_at !== null && row.archived_at !== undefined;
  if (options.write) {
    if (role === "viewer") throw new DomainError("forbidden");
    if (archived) {
      throw new DomainError("conflict", "The account is archived", {
        reason: "account_archived",
      });
    }
  }
  return {
    account_id: String(row.id),
    currency: String(row.base_currency).trim().toUpperCase(),
    role,
    archived,
  };
}

/** Personal spending per category group for the calendar range (report netting). */
async function monthSpendByGroup(
  db: QueryClient,
  accountId: string,
  from: string,
  to: string,
  bankAccountId?: string | null,
): Promise<Map<string, number>> {
  const { rows } = await db.query(
    `select mv.amount_minor, mv.nature, mv.category_key
       from module_finances.movements mv
      where mv.account_id = $1
        and mv.occurred_on >= $2::date
        and mv.occurred_on <= $3::date
        and ($4::uuid is null or mv.bank_account_id = $4::uuid)`,
    [accountId, from, to, bankAccountId ?? null],
  );
  const spent = new Map<string, number>();
  for (const row of rows) {
    const categoryKey = String(row.category_key ?? "");
    if (categoryKind(categoryKey) !== "personal") continue;
    const amount = personalSpendContribution(Number(row.amount_minor), String(row.nature ?? ""));
    if (amount === 0) continue;
    const group = categoryGroupKey(categoryKey);
    spent.set(group, (spent.get(group) ?? 0) + amount);
  }
  return spent;
}

function toBudgetView(row: Record<string, unknown>): BudgetView {
  return {
    account_id: String(row.account_id),
    group_key: String(row.group_key),
    amount_minor: Number(row.amount_minor),
    created_by: nullableString(row.created_by),
    updated_by: nullableString(row.updated_by),
    created_at: toIso(row.created_at) ?? new Date(0).toISOString(),
    updated_at: toIso(row.updated_at) ?? new Date(0).toISOString(),
  };
}

/**
 * Budgets of one shared account with their progress for one calendar month.
 * Any active member (viewer included) may read. Without `month` the current
 * month is resolved in the supplied instance time zone.
 */
export async function listBudgets(
  deps: FinancesDeps,
  userId: string,
  query: BudgetsQuery,
): Promise<BudgetsView> {
  const normalizedUser = requireUserId(userId);
  const accountId = requireId(query?.accountId, "account id");
  const month = parseMonth(
    query.month && query.month.length > 0
      ? query.month
      : currentMonthInTimeZone(query.timeZone, nowOf(deps)),
  );
  const access = await assertAccountAccess(deps.db, normalizedUser, accountId);
  let bankAccountId: string | null = null;
  if (query.bankAccountId) {
    const bank = await resolveBankAccountFilter(
      deps.db,
      normalizedUser,
      query.bankAccountId,
      accountId,
    );
    bankAccountId = bank.id;
  }
  const { rows: budgetRows } = await deps.db.query(
    `select account_id, group_key, amount_minor, created_by, updated_by, created_at, updated_at
       from module_finances.category_budgets
      where account_id = $1`,
    [accountId],
  );
  const order = new Map(BUDGET_GROUP_KEYS.map((key, index) => [key, index]));
  const budgets = budgetRows
    .map(toBudgetView)
    .sort((left, right) => {
      const leftIndex = order.get(left.group_key) ?? Number.MAX_SAFE_INTEGER;
      const rightIndex = order.get(right.group_key) ?? Number.MAX_SAFE_INTEGER;
      return leftIndex - rightIndex || left.group_key.localeCompare(right.group_key);
    });
  const spent = await monthSpendByGroup(
    deps.db,
    accountId,
    month.from,
    month.to,
    bankAccountId,
  );
  return {
    account_id: access.account_id,
    currency: access.currency,
    month: month.month,
    budgets: budgets.map((budget) => {
      const spentMinor = spent.get(budget.group_key) ?? 0;
      return {
        group_key: budget.group_key,
        month: month.month,
        amount_minor: budget.amount_minor,
        spent_minor: spentMinor,
        remaining_minor: budget.amount_minor - spentMinor,
        percent: budgetPercent(budget.amount_minor, spentMinor),
        status: budgetStatus(budget.amount_minor, spentMinor),
      };
    }),
  };
}

export interface UpsertBudgetInput {
  amount_minor: number;
}

/** Creates or replaces the monthly budget of one group (owner or member). */
export async function upsertBudget(
  deps: FinancesDeps,
  userId: string,
  rawAccountId: string,
  rawGroupKey: string,
  rawInput: UpsertBudgetInput,
): Promise<BudgetView> {
  const normalizedUser = requireUserId(userId);
  const accountId = requireId(rawAccountId, "account id");
  const groupKey = requireGroupKey(rawGroupKey);
  const parsed = budgetAmountSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError("validation_failed", "Invalid budget amount", {
      ...parsed.error.flatten(),
      reason: "invalid_amount",
    });
  }
  const nowIso = nowOf(deps).toISOString();
  return run(deps, async (db) => {
    await assertAccountAccess(db, normalizedUser, accountId, { write: true });
    const { rows } = await db.query(
      `insert into module_finances.category_budgets
         (account_id, group_key, amount_minor, created_by, updated_by, created_at, updated_at)
       values ($1, $2, $3, $4, $4, $5, $5)
       on conflict (account_id, group_key) do update
         set amount_minor = excluded.amount_minor,
             updated_by = excluded.updated_by,
             updated_at = excluded.updated_at
       returning account_id, group_key, amount_minor, created_by, updated_by,
                 created_at, updated_at`,
      [accountId, groupKey, parsed.data.amount_minor, normalizedUser, nowIso],
    );
    return toBudgetView(rows[0]!);
  });
}

/** Removes the monthly budget of one group (owner or member); idempotent. */
export async function deleteBudget(
  deps: FinancesDeps,
  userId: string,
  rawAccountId: string,
  rawGroupKey: string,
): Promise<void> {
  const normalizedUser = requireUserId(userId);
  const accountId = requireId(rawAccountId, "account id");
  const groupKey = requireGroupKey(rawGroupKey);
  await run(deps, async (db) => {
    await assertAccountAccess(db, normalizedUser, accountId, { write: true });
    await db.query(
      `delete from module_finances.category_budgets
        where account_id = $1 and group_key = $2`,
      [accountId, groupKey],
    );
  });
}

/**
 * Budgets crossed by a confirmed import, evaluated inside the confirmation
 * transaction against the already-inserted movements. For every calendar month
 * touched by the new rows and every budgeted group, `before` is the month's
 * spend minus the new rows' contribution and `after` is the month's spend with
 * them. An alert is emitted only when the import moves the group to a strictly
 * worse status (ok → warning/exceeded, warning → exceeded): a group already at
 * or above the threshold before the import stays quiet, and a refund that
 * lowers the status never alerts.
 */
export async function budgetAlertsForImport(
  db: QueryClient,
  accountId: string,
  imported: readonly ImportedBudgetMovement[],
): Promise<BudgetAlert[]> {
  if (imported.length === 0) return [];
  const { rows: budgetRows } = await db.query(
    `select group_key, amount_minor
       from module_finances.category_budgets
      where account_id = $1`,
    [accountId],
  );
  if (budgetRows.length === 0) return [];
  const order = new Map(BUDGET_GROUP_KEYS.map((key, index) => [key, index]));
  const budgets = budgetRows
    .map((row) => ({ group_key: String(row.group_key), amount_minor: Number(row.amount_minor) }))
    .sort(
      (left, right) =>
        (order.get(left.group_key) ?? Number.MAX_SAFE_INTEGER) -
          (order.get(right.group_key) ?? Number.MAX_SAFE_INTEGER) ||
        left.group_key.localeCompare(right.group_key),
    );
  const budgetedGroups = new Set(budgets.map((budget) => budget.group_key));

  const delta = new Map<string, number>();
  const touchedMonths = new Set<string>();
  for (const row of imported) {
    const month = row.occurred_on.slice(0, 7);
    if (!MONTH.test(month)) continue;
    if (categoryKind(row.category_key) !== "personal") continue;
    const amount = personalSpendContribution(row.amount_minor, row.nature);
    if (amount === 0) continue;
    const group = categoryGroupKey(row.category_key);
    if (!budgetedGroups.has(group)) continue;
    touchedMonths.add(month);
    const key = `${month}\u0000${group}`;
    delta.set(key, (delta.get(key) ?? 0) + amount);
  }
  if (touchedMonths.size === 0) return [];

  const alerts: BudgetAlert[] = [];
  for (const month of [...touchedMonths].sort()) {
    const bounds = parseMonth(month);
    const spent = await monthSpendByGroup(db, accountId, bounds.from, bounds.to);
    for (const budget of budgets) {
      const added = delta.get(`${month}\u0000${budget.group_key}`);
      if (added === undefined || added === 0) continue;
      const after = spent.get(budget.group_key) ?? 0;
      const before = after - added;
      const beforeStatus = budgetStatus(budget.amount_minor, before);
      const afterStatus = budgetStatus(budget.amount_minor, after);
      if (STATUS_RANK[afterStatus] <= STATUS_RANK[beforeStatus]) continue;
      if (afterStatus === "ok") continue;
      alerts.push({
        group_key: budget.group_key,
        month,
        amount_minor: budget.amount_minor,
        spent_minor: after,
        percent: budgetPercent(budget.amount_minor, after),
        status: afterStatus,
      });
    }
  }
  return alerts;
}
