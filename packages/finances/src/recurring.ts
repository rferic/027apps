import { z } from "zod";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { categoryGroupKey, categoryKind } from "./report";
import type { FinancesDeps } from "./members";
import { resolveBankAccountFilter } from "./bank-filter";

/**
 * Recurring expenses and upcoming charges (migration 1.10.0). The series are
 * derived deterministically from confirmed movements of a shared account; no
 * AI is involved. Only personal-spending outflows take part (the same
 * classification the report uses: `internal.*`, `trabajo.*`, `banca.*` and
 * `income.*` never count), and refunds/income never create or extend a series.
 *
 * Grouping key: the movement's normalized concept (or a normalized fallback
 * from the raw concept). It is stable across reimports and category
 * corrections, so manual overrides in `recurring_series_overrides` survive
 * both. Generic bank concepts (bizum, transferencia, compra, recibo…) are
 * never auto-detected because their payloads are unrelated; they only surface
 * when a movement is marked recurring.
 *
 * Detection rules:
 * - Marked series (`recurring = 'yes'`, `nature = 'subscription'` or the
 *   `leisure.subscriptions` leaf) always surface, even with one occurrence;
 *   their best-effort frequency defaults to monthly when spacing is unknown.
 * - Auto-detected series need at least 2 confirmed occurrences with a
 *   plausible interval and reasonably similar amounts (max <= 2 × min). The
 *   supported frequencies and jitter windows are weekly 7 ± 2 days, biweekly
 *   14 ± 3, monthly 30 ± 7 (calendar months fit), quarterly 91 ± 14 and annual
 *   365 ± 35.
 * - Irregular categories (the `shopping` group and `food.groceries`,
 *   `food.restaurants`, `food.cafes`) are not auto-detected; mark their
 *   movements recurring to surface them.
 *
 * Amounts are in the account base currency minor units (the module stores
 * confirmed movements without FX conversion, like the report and budgets).
 * Average amount is the rounded mean of the occurrences; last amount is the
 * most recent occurrence. Monthly/annual cost normalize by frequency
 * (`periodsPerYear`: weekly 52, biweekly 26, monthly 12, quarterly 4, annual
 * 1): `annual = round(avg × periodsPerYear)` and `monthly = round(annual / 12)`.
 * A price change is flagged when the last amount differs from the average by
 * more than 10 % (`|last - avg| × 10 > avg`), with the direction in
 * `price_trend`.
 *
 * The estimated next date is the last seen date plus one interval (calendar
 * month/year for monthly, quarterly and annual; 7/14 days for weekly and
 * biweekly) and is independent of the wall clock, so the result is
 * deterministic for a given movement set.
 *
 * Overrides: `confirmed`/`muted` live in `recurring_series_overrides` keyed by
 * (account_id, series_key); upsert is idempotent and `status` is resolved on
 * read. Muted series are hidden from the default list (`include_muted` shows
 * them); totals always count non-muted series only. Restoring deletes the row.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SERIES_KEY = /^[a-z0-9]+(?: [a-z0-9]+)*$/;
const MAX_SERIES_KEY = 160;

export const RECURRING_FREQUENCIES = [
  "weekly",
  "biweekly",
  "monthly",
  "quarterly",
  "annual",
] as const;
export type RecurringFrequency = (typeof RECURRING_FREQUENCIES)[number];

export const RECURRING_FREQUENCY_DAYS: Record<RecurringFrequency, number> = {
  weekly: 7,
  biweekly: 14,
  monthly: 30,
  quarterly: 91,
  annual: 365,
};

const FREQUENCY_TOLERANCE_DAYS: Record<RecurringFrequency, number> = {
  weekly: 2,
  biweekly: 3,
  monthly: 7,
  quarterly: 14,
  annual: 35,
};

const FREQUENCY_PERIODS_PER_YEAR: Record<RecurringFrequency, number> = {
  weekly: 52,
  biweekly: 26,
  monthly: 12,
  quarterly: 4,
  annual: 1,
};

/** Minimum confirmed occurrences for an auto-detected (unmarked) series. */
export const RECURRING_MIN_OCCURRENCES = 2;
/** Last amount must differ from the average by strictly more than 10 %. */
export const RECURRING_PRICE_CHANGE_PERCENT = 10;

/** Generic bank concepts that never auto-detect without a recurring mark. */
export const GENERIC_SERIES_KEYS: ReadonlySet<string> = new Set([
  "bizum",
  "bizums",
  "transferencia",
  "transferencias",
  "transfer",
  "transfers",
  "transf",
  "trf",
  "pago",
  "pagos",
  "compra",
  "compras",
  "recibo",
  "recibos",
  "domiciliacion",
  "domiciliaciones",
  "domiciliado",
  "domiciliada",
  "domiciliados",
  "domiciliadas",
  "adeudo",
  "adeudos",
  "cargo",
  "cargos",
  "liquidacion",
  "liquidaciones",
]);

/** Irregular spending leaves that do not auto-detect unless marked. */
const IRREGULAR_AUTO_CATEGORIES: ReadonlySet<string> = new Set([
  "food.groceries",
  "food.restaurants",
  "food.cafes",
]);

/** The subscription leaf always surfaces a series, even with sparse history. */
const SUBSCRIPTION_CATEGORY = "leisure.subscriptions";

export type RecurringSource = "detected" | "marked";
export type RecurringStatus = "detected" | "confirmed" | "muted";
export type RecurringPriceTrend = "stable" | "increase" | "decrease";
export type RecurringOverrideStatus = "confirmed" | "muted";

export interface RecurringDetectionMovement {
  occurred_on: string;
  amount_minor: number;
  nature: string;
  category_key: string;
  normalized_concept: string;
  concept: string;
  recurring: string;
}

export interface RecurringSeriesView {
  series_key: string;
  label: string;
  category_key: string;
  group_key: string;
  source: RecurringSource;
  status: RecurringStatus;
  confirmed: boolean;
  muted: boolean;
  frequency: RecurringFrequency;
  typical_interval_days: number;
  occurrence_count: number;
  first_seen_on: string;
  last_seen_on: string;
  next_estimated_on: string;
  last_amount_minor: number;
  average_amount_minor: number;
  monthly_cost_minor: number;
  annual_cost_minor: number;
  price_changed: boolean;
  price_trend: RecurringPriceTrend;
}

export interface RecurringView {
  account_id: string;
  currency: string;
  monthly_total_minor: number;
  annual_total_minor: number;
  series: RecurringSeriesView[];
}

export interface RecurringQuery {
  accountId: string;
  /** When true, muted series are included in `series` (totals still exclude them). */
  includeMuted?: boolean;
  /** Optional bank-account scope; must belong to `accountId`. */
  bankAccountId?: string | null;
}

export interface RecurringOverrideView {
  account_id: string;
  series_key: string;
  status: RecurringOverrideStatus;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SetRecurringStatusInput {
  status: RecurringOverrideStatus;
}

const statusInputSchema = z
  .object({ status: z.enum(["confirmed", "muted"]) })
  .strict();

function requireId(value: string, name: string): string {
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new DomainError("validation_failed", `invalid ${name}`);
  }
  return value;
}

function requireSeriesKey(raw: string): string {
  const key = typeof raw === "string" ? raw.trim() : "";
  if (key.length === 0 || key.length > MAX_SERIES_KEY || !SERIES_KEY.test(key)) {
    throw new DomainError("validation_failed", "Invalid recurring series key", {
      reason: "invalid_series_key",
    });
  }
  return key;
}

function sanitizeKey(raw: string): string {
  return String(raw ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0)
    .join(" ")
    .slice(0, MAX_SERIES_KEY)
    .trim();
}

/** Stable series key: the normalized concept, or a normalized fallback concept. */
export function recurringSeriesKey(normalizedConcept: string, concept = ""): string {
  const normalized = sanitizeKey(normalizedConcept);
  if (normalized.length > 0) return normalized;
  return sanitizeKey(concept);
}

function toDateOnly(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value ?? "").trim();
  return DATE.test(text) ? text : text.slice(0, 10) || null;
}

function parseDateParts(value: string): { year: number; month: number; day: number } {
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  return { year, month, day };
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function utcOf(value: string): Date {
  const { year, month, day } = parseDateParts(value);
  return new Date(Date.UTC(year, month - 1, day));
}

function daysBetween(from: string, to: string): number {
  return Math.round((utcOf(to).getTime() - utcOf(from).getTime()) / 86_400_000);
}

function addDays(value: string, days: number): string {
  const date = utcOf(value);
  date.setUTCDate(date.getUTCDate() + days);
  return formatUtcDate(date);
}

function addMonths(value: string, months: number): string {
  const { year, month, day } = parseDateParts(value);
  const targetIndex = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(targetIndex / 12);
  const targetMonthIndex = targetIndex - targetYear * 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const date = new Date(
    Date.UTC(targetYear, targetMonthIndex, Math.min(day, lastDay)),
  );
  return formatUtcDate(date);
}

function nextDateAfter(lastSeen: string, frequency: RecurringFrequency): string {
  if (frequency === "weekly") return addDays(lastSeen, 7);
  if (frequency === "biweekly") return addDays(lastSeen, 14);
  if (frequency === "monthly") return addMonths(lastSeen, 1);
  if (frequency === "quarterly") return addMonths(lastSeen, 3);
  return addMonths(lastSeen, 12);
}

function medianOf(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle]!;
  return (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * Classifies the gaps of a series when every gap fits one frequency's jitter
 * window. Returns null when the spacing does not match any supported cadence.
 */
export function classifyRecurringFrequency(
  gaps: readonly number[],
): { frequency: RecurringFrequency; intervalDays: number } | null {
  if (gaps.length === 0) return null;
  const median = medianOf(gaps);
  let best: { frequency: RecurringFrequency; distance: number } | null = null;
  for (const frequency of RECURRING_FREQUENCIES) {
    const nominal = RECURRING_FREQUENCY_DAYS[frequency];
    const tolerance = FREQUENCY_TOLERANCE_DAYS[frequency];
    if (Math.abs(median - nominal) > tolerance) continue;
    if (!gaps.every((gap) => Math.abs(gap - nominal) <= tolerance)) continue;
    const distance = Math.abs(median - nominal);
    if (best === null || distance < best.distance) {
      best = { frequency, distance };
    }
  }
  if (best === null) return null;
  return {
    frequency: best.frequency,
    intervalDays: Math.round(median),
  };
}

function isMarkedMovement(movement: RecurringDetectionMovement): boolean {
  return (
    movement.recurring === "yes" ||
    movement.nature === "subscription" ||
    movement.category_key === SUBSCRIPTION_CATEGORY
  );
}

function eligibleMovement(movement: RecurringDetectionMovement): boolean {
  if (categoryKind(movement.category_key) !== "personal") return false;
  // Only outflows are occurrences; refunds and income never create a series.
  if (typeof movement.amount_minor !== "number" || !(movement.amount_minor < 0)) return false;
  return DATE.test(movement.occurred_on);
}

function mostFrequent(values: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let winner = values[0] ?? "";
  let winnerCount = -1;
  for (const [value, count] of counts) {
    if (count > winnerCount || (count === winnerCount && value < winner)) {
      winner = value;
      winnerCount = count;
    }
  }
  return winner;
}

function compareOccurrences(
  left: RecurringDetectionMovement,
  right: RecurringDetectionMovement,
): number {
  if (left.occurred_on !== right.occurred_on) {
    return left.occurred_on < right.occurred_on ? -1 : 1;
  }
  if (left.amount_minor !== right.amount_minor) {
    return left.amount_minor - right.amount_minor;
  }
  return String(left.concept).localeCompare(String(right.concept));
}

function buildSeries(
  seriesKey: string,
  occurrences: readonly RecurringDetectionMovement[],
  overrides: ReadonlyMap<string, RecurringOverrideStatus>,
): RecurringSeriesView | null {
  if (occurrences.length === 0) return null;
  const marked = occurrences.some(isMarkedMovement);
  const categoryKey = mostFrequent(occurrences.map((entry) => entry.category_key));
  const uniqueDates = [...new Set(occurrences.map((entry) => entry.occurred_on))].sort();
  const gaps: number[] = [];
  for (let index = 1; index < uniqueDates.length; index += 1) {
    gaps.push(daysBetween(uniqueDates[index - 1]!, uniqueDates[index]!));
  }
  const classified = classifyRecurringFrequency(gaps);

  if (!marked) {
    if (occurrences.length < RECURRING_MIN_OCCURRENCES) return null;
    if (uniqueDates.length < 2) return null;
    if (GENERIC_SERIES_KEYS.has(seriesKey)) return null;
    if (
      categoryGroupKey(categoryKey) === "shopping" ||
      IRREGULAR_AUTO_CATEGORIES.has(categoryKey)
    ) {
      return null;
    }
    // Wildly variable amounts are not a stable recurring charge.
    const costs = occurrences.map((entry) => -entry.amount_minor);
    const min = Math.min(...costs);
    const max = Math.max(...costs);
    if (min <= 0 || max > min * 2) return null;
    if (classified === null) return null;
  }

  const frequency: RecurringFrequency = classified?.frequency ?? "monthly";
  const nominalDays = RECURRING_FREQUENCY_DAYS[frequency];

  const costs = occurrences.map((entry) => -entry.amount_minor);
  const averageAmount = Math.round(
    costs.reduce((sum, amount) => sum + amount, 0) / costs.length,
  );
  const ordered = [...occurrences].sort(compareOccurrences);
  const latest = ordered[ordered.length - 1]!;
  const first = ordered[0]!;
  const lastAmount = -latest.amount_minor;

  const annualCost = Math.round(averageAmount * FREQUENCY_PERIODS_PER_YEAR[frequency]);
  const monthlyCost = Math.round(annualCost / 12);

  const diff = lastAmount - averageAmount;
  const priceChanged =
    averageAmount > 0 && Math.abs(diff) * 100 > averageAmount * RECURRING_PRICE_CHANGE_PERCENT;
  const priceTrend: RecurringPriceTrend = !priceChanged
    ? "stable"
    : diff > 0
      ? "increase"
      : "decrease";

  const override = overrides.get(seriesKey);
  const status: RecurringStatus =
    override === "confirmed" ? "confirmed" : override === "muted" ? "muted" : "detected";

  return {
    series_key: seriesKey,
    label: String(latest.concept).trim(),
    category_key: categoryKey,
    group_key: categoryGroupKey(categoryKey),
    source: marked ? "marked" : "detected",
    status,
    confirmed: status === "confirmed",
    muted: status === "muted",
    frequency,
    typical_interval_days: nominalDays,
    occurrence_count: occurrences.length,
    first_seen_on: first.occurred_on,
    last_seen_on: latest.occurred_on,
    next_estimated_on: nextDateAfter(latest.occurred_on, frequency),
    last_amount_minor: lastAmount,
    average_amount_minor: averageAmount,
    monthly_cost_minor: monthlyCost,
    annual_cost_minor: annualCost,
    price_changed: priceChanged,
    price_trend: priceTrend,
  };
}

/**
 * Pure detection over confirmed movements of one account. Deterministic:
 * the same input and overrides always yield the same series in the same order
 * (estimated next date ascending, then monthly cost descending, series key).
 */
export function detectRecurringSeries(
  movements: readonly RecurringDetectionMovement[],
  overrides: ReadonlyMap<string, RecurringOverrideStatus> = new Map(),
): RecurringSeriesView[] {
  const groups = new Map<string, RecurringDetectionMovement[]>();
  for (const movement of movements) {
    if (!eligibleMovement(movement)) continue;
    const key = recurringSeriesKey(movement.normalized_concept, movement.concept);
    if (key.length === 0) continue;
    const bucket = groups.get(key);
    if (bucket) bucket.push(movement);
    else groups.set(key, [movement]);
  }
  const series: RecurringSeriesView[] = [];
  for (const [key, occurrences] of groups) {
    const built = buildSeries(key, occurrences, overrides);
    if (built) series.push(built);
  }
  series.sort((left, right) => {
    if (left.next_estimated_on !== right.next_estimated_on) {
      return left.next_estimated_on < right.next_estimated_on ? -1 : 1;
    }
    if (left.monthly_cost_minor !== right.monthly_cost_minor) {
      return right.monthly_cost_minor - left.monthly_cost_minor;
    }
    return left.series_key.localeCompare(right.series_key);
  });
  return series;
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

function toMovement(row: Record<string, unknown>): RecurringDetectionMovement | null {
  const occurredOn = toDateOnly(row.occurred_on);
  if (!occurredOn) return null;
  return {
    occurred_on: occurredOn,
    amount_minor: Number(row.amount_minor),
    nature: String(row.nature ?? ""),
    category_key: String(row.category_key ?? ""),
    normalized_concept: String(row.normalized_concept ?? ""),
    concept: String(row.concept ?? ""),
    recurring: String(row.recurring ?? "no"),
  };
}

function toOverrideView(row: Record<string, unknown>): RecurringOverrideView {
  const status = String(row.status) === "confirmed" ? "confirmed" : "muted";
  return {
    account_id: String(row.account_id),
    series_key: String(row.series_key),
    status,
    updated_by: nullableString(row.updated_by),
    created_at: toIso(row.created_at) ?? new Date(0).toISOString(),
    updated_at: toIso(row.updated_at) ?? new Date(0).toISOString(),
  };
}

/**
 * Recurring series of one shared account derived from all confirmed
 * movements. Any active member (viewer included) may read. Without
 * `includeMuted` muted series are hidden; totals always exclude muted series.
 */
export async function listRecurring(
  deps: FinancesDeps,
  userId: string,
  query: RecurringQuery,
): Promise<RecurringView> {
  const normalizedUser = requireId(userId, "user id");
  const accountId = requireId(query?.accountId, "account id");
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
  const [{ rows: movementRows }, { rows: overrideRows }] = await Promise.all([
    deps.db.query(
      `select occurred_on, amount_minor, nature, category_key,
              normalized_concept, concept, recurring
         from module_finances.movements
        where account_id = $1
          and ($2::uuid is null or bank_account_id = $2::uuid)`,
      [accountId, bankAccountId],
    ),
    deps.db.query(
      `select account_id, series_key, status, updated_by, created_at, updated_at
         from module_finances.recurring_series_overrides
        where account_id = $1`,
      [accountId],
    ),
  ]);
  const overrides = new Map<string, RecurringOverrideStatus>();
  for (const row of overrideRows) {
    const status = String(row.status);
    if (status === "confirmed" || status === "muted") {
      overrides.set(String(row.series_key), status);
    }
  }
  const movements = movementRows
    .map(toMovement)
    .filter((entry): entry is RecurringDetectionMovement => entry !== null);
  const all = detectRecurringSeries(movements, overrides);
  const active = all.filter((series) => !series.muted);
  const monthlyTotal = active.reduce((sum, series) => sum + series.monthly_cost_minor, 0);
  const annualTotal = active.reduce((sum, series) => sum + series.annual_cost_minor, 0);
  const includeMuted = query.includeMuted === true;
  return {
    account_id: access.account_id,
    currency: access.currency,
    monthly_total_minor: monthlyTotal,
    annual_total_minor: annualTotal,
    series: includeMuted ? all : active,
  };
}

/** Creates or replaces the manual status of one series (owner or member). */
export async function setRecurringStatus(
  deps: FinancesDeps,
  userId: string,
  rawAccountId: string,
  rawSeriesKey: string,
  rawInput: SetRecurringStatusInput,
): Promise<RecurringOverrideView> {
  const normalizedUser = requireId(userId, "user id");
  const accountId = requireId(rawAccountId, "account id");
  const seriesKey = requireSeriesKey(rawSeriesKey);
  const parsed = statusInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError("validation_failed", "Invalid recurring status", {
      reason: "invalid_status",
    });
  }
  const nowIso = nowOf(deps).toISOString();
  return run(deps, async (db) => {
    await assertAccountAccess(db, normalizedUser, accountId, { write: true });
    const { rows } = await db.query(
      `insert into module_finances.recurring_series_overrides
         (account_id, series_key, status, updated_by, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $5)
       on conflict (account_id, series_key) do update
         set status = excluded.status,
             updated_by = excluded.updated_by,
             updated_at = excluded.updated_at
       returning account_id, series_key, status, updated_by, created_at, updated_at`,
      [accountId, seriesKey, parsed.data.status, normalizedUser, nowIso],
    );
    return toOverrideView(rows[0]!);
  });
}

/** Restores a series to detected by removing its override (owner or member). */
export async function clearRecurringStatus(
  deps: FinancesDeps,
  userId: string,
  rawAccountId: string,
  rawSeriesKey: string,
): Promise<void> {
  const normalizedUser = requireId(userId, "user id");
  const accountId = requireId(rawAccountId, "account id");
  const seriesKey = requireSeriesKey(rawSeriesKey);
  await run(deps, async (db) => {
    await assertAccountAccess(db, normalizedUser, accountId, { write: true });
    await db.query(
      `delete from module_finances.recurring_series_overrides
        where account_id = $1 and series_key = $2`,
      [accountId, seriesKey],
    );
  });
}
