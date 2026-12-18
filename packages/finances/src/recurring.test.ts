import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  GENERIC_SERIES_KEYS,
  RECURRING_MIN_OCCURRENCES,
  classifyRecurringFrequency,
  clearRecurringStatus,
  detectRecurringSeries,
  listRecurring,
  recurringSeriesKey,
  setRecurringStatus,
  type RecurringDetectionMovement,
  type RecurringOverrideStatus,
} from "./recurring";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER_ACCOUNT = "11111111-1111-4111-8111-222222222222";

interface MovementRow {
  account_id: string;
  bank_account_id?: string;
  occurred_on: string;
  amount_minor: number;
  nature: string;
  category_key: string;
  normalized_concept: string;
  concept: string;
  recurring: string;
}

interface OverrideRow {
  account_id: string;
  series_key: string;
  status: RecurringOverrideStatus;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

interface State {
  movements: MovementRow[];
  overrides: OverrideRow[];
}

function mv(overrides: Partial<MovementRow> = {}): MovementRow {
  return {
    account_id: ACCOUNT,
    occurred_on: "2026-09-15",
    amount_minor: -1299,
    nature: "one_off",
    category_key: "utilities.internet",
    normalized_concept: "netflix",
    concept: "NETFLIX.COM",
    recurring: "no",
    ...overrides,
  };
}

function seed(): State {
  return { movements: [], overrides: [] };
}

function fakeDb(
  state: State,
  options: {
    role?: string | null;
    archived?: boolean;
    currency?: string;
    banks?: { id: string; account_id: string }[];
  } = {},
) {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const client: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("from module_finances.bank_accounts")) {
        const id = String(params[0]);
        return { rows: (options.banks ?? []).filter((bank) => bank.id === id) };
      }
      if (sql.includes("from module_finances.accounts a")) {
        const role = options.role === undefined ? "owner" : options.role;
        return {
          rows: role
            ? [
                {
                  id: ACCOUNT,
                  base_currency: options.currency ?? "eur",
                  archived_at: options.archived ? "2026-12-10T10:00:00.000Z" : null,
                  role,
                },
              ]
            : [],
        };
      }
      if (sql.includes("from module_finances.movements")) {
        const accountId = String(params[0]);
        const bankAccountId = params[1] ? String(params[1]) : null;
        return {
          rows: state.movements.filter(
            (row) =>
              row.account_id === accountId &&
              (bankAccountId === null || row.bank_account_id === bankAccountId),
          ) as unknown as Record<string, unknown>[],
        };
      }
      if (sql.startsWith("select") && sql.includes("from module_finances.recurring_series_overrides")) {
        const accountId = String(params[0]);
        return {
          rows: state.overrides.filter(
            (row) => row.account_id === accountId,
          ) as unknown as Record<string, unknown>[],
        };
      }
      if (sql.includes("insert into module_finances.recurring_series_overrides")) {
        const [accountId, seriesKey, status, actorId, now] = params as [
          string,
          string,
          RecurringOverrideStatus,
          string,
          string,
        ];
        const existing = state.overrides.find(
          (row) => row.account_id === accountId && row.series_key === seriesKey,
        );
        if (existing) {
          existing.status = status;
          existing.updated_by = actorId;
          existing.updated_at = now;
          return { rows: [{ ...existing }] };
        }
        const created: OverrideRow = {
          account_id: accountId,
          series_key: seriesKey,
          status,
          updated_by: actorId,
          created_at: now,
          updated_at: now,
        };
        state.overrides.push(created);
        return { rows: [{ ...created }] };
      }
      if (sql.includes("delete from module_finances.recurring_series_overrides")) {
        const [accountId, seriesKey] = params as [string, string];
        state.overrides = state.overrides.filter(
          (row) => !(row.account_id === accountId && row.series_key === seriesKey),
        );
        return { rows: [] };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { client, statements };
}

async function domainError(run: () => Promise<unknown>): Promise<DomainError> {
  return run().then(
    () => {
      throw new Error("expected a DomainError");
    },
    (error: unknown) => {
      if (error instanceof DomainError) return error;
      throw error;
    },
  );
}

const NOW = new Date("2026-12-17T10:00:00.000Z");
const depsOf = (client: QueryClient, now = NOW) => ({ db: client, now: () => now });

describe("recurring detection", () => {
  it("groups a monthly series with average, next date, monthly and annual totals", () => {
    const series = detectRecurringSeries([
      mv({ occurred_on: "2026-09-15", amount_minor: -1000, normalized_concept: "netflix" }),
      mv({ occurred_on: "2026-10-15", amount_minor: -1000, normalized_concept: "netflix" }),
      mv({ occurred_on: "2026-11-15", amount_minor: -1000, normalized_concept: "netflix" }),
    ]);
    expect(series).toHaveLength(1);
    expect(series[0]).toMatchObject({
      series_key: "netflix",
      label: "NETFLIX.COM",
      source: "detected",
      status: "detected",
      confirmed: false,
      muted: false,
      frequency: "monthly",
      typical_interval_days: 30,
      occurrence_count: 3,
      first_seen_on: "2026-09-15",
      last_seen_on: "2026-11-15",
      next_estimated_on: "2026-12-15",
      last_amount_minor: 1000,
      average_amount_minor: 1000,
      monthly_cost_minor: 1000,
      annual_cost_minor: 12000,
      price_changed: false,
      price_trend: "stable",
    });
  });

  it("averages varying amounts and flags a material price increase", () => {
    const series = detectRecurringSeries([
      mv({ occurred_on: "2026-09-01", amount_minor: -1000, normalized_concept: "gym" }),
      mv({ occurred_on: "2026-10-01", amount_minor: -1000, normalized_concept: "gym" }),
      mv({ occurred_on: "2026-11-01", amount_minor: -1300, normalized_concept: "gym" }),
    ]);
    expect(series).toHaveLength(1);
    // Average 1100, last 1300 is +18.18 % (> 10 %).
    expect(series[0]).toMatchObject({
      average_amount_minor: 1100,
      last_amount_minor: 1300,
      monthly_cost_minor: 1100,
      annual_cost_minor: 13200,
      price_changed: true,
      price_trend: "increase",
    });

    const decrease = detectRecurringSeries([
      mv({ occurred_on: "2026-09-01", amount_minor: -1500, normalized_concept: "gym" }),
      mv({ occurred_on: "2026-10-01", amount_minor: -1500, normalized_concept: "gym" }),
      mv({ occurred_on: "2026-11-01", amount_minor: -1000, normalized_concept: "gym" }),
    ]);
    expect(decrease[0]).toMatchObject({
      average_amount_minor: 1333,
      price_changed: true,
      price_trend: "decrease",
    });

    // Exactly 10 % above the average is not flagged (strictly more than 10 %):
    // 900 and 1100 average 1000 and 1100 is exactly +10 %.
    const boundary = detectRecurringSeries([
      mv({ occurred_on: "2026-09-01", amount_minor: -900, normalized_concept: "gym" }),
      mv({ occurred_on: "2026-10-01", amount_minor: -1100, normalized_concept: "gym" }),
    ]);
    expect(boundary[0]?.average_amount_minor).toBe(1000);
    expect(boundary[0]?.price_changed).toBe(false);
    expect(boundary[0]?.price_trend).toBe("stable");
  });

  it("normalizes weekly, biweekly, quarterly and annual costs", () => {
    const weekly = detectRecurringSeries([
      mv({ occurred_on: "2026-11-02", amount_minor: -700, normalized_concept: "paper", category_key: "home.goods" }),
      mv({ occurred_on: "2026-11-09", amount_minor: -700, normalized_concept: "paper", category_key: "home.goods" }),
      mv({ occurred_on: "2026-11-16", amount_minor: -700, normalized_concept: "paper", category_key: "home.goods" }),
    ]);
    expect(weekly[0]).toMatchObject({
      frequency: "weekly",
      typical_interval_days: 7,
      next_estimated_on: "2026-11-23",
      monthly_cost_minor: 3033,
      annual_cost_minor: 36400,
    });

    const annual = detectRecurringSeries([
      mv({ occurred_on: "2024-03-10", amount_minor: -12000, normalized_concept: "seguro coche", category_key: "vehicle.insurance" }),
      mv({ occurred_on: "2025-03-10", amount_minor: -12000, normalized_concept: "seguro coche", category_key: "vehicle.insurance" }),
      mv({ occurred_on: "2026-03-10", amount_minor: -12000, normalized_concept: "seguro coche", category_key: "vehicle.insurance" }),
    ]);
    expect(annual[0]).toMatchObject({
      frequency: "annual",
      typical_interval_days: 365,
      next_estimated_on: "2027-03-10",
      monthly_cost_minor: 1000,
      annual_cost_minor: 12000,
    });

    const biweekly = detectRecurringSeries([
      mv({ occurred_on: "2026-11-01", amount_minor: -2000, normalized_concept: "limpieza", category_key: "home.repairs" }),
      mv({ occurred_on: "2026-11-15", amount_minor: -2000, normalized_concept: "limpieza", category_key: "home.repairs" }),
      mv({ occurred_on: "2026-11-29", amount_minor: -2000, normalized_concept: "limpieza", category_key: "home.repairs" }),
    ]);
    expect(biweekly[0]).toMatchObject({
      frequency: "biweekly",
      typical_interval_days: 14,
      next_estimated_on: "2026-12-13",
      annual_cost_minor: 52000,
    });

    const quarterly = detectRecurringSeries([
      mv({ occurred_on: "2026-01-15", amount_minor: -9000, normalized_concept: "ibi", category_key: "finance.taxes" }),
      mv({ occurred_on: "2026-04-16", amount_minor: -9000, normalized_concept: "ibi", category_key: "finance.taxes" }),
      mv({ occurred_on: "2026-07-16", amount_minor: -9000, normalized_concept: "ibi", category_key: "finance.taxes" }),
    ]);
    expect(quarterly[0]).toMatchObject({
      frequency: "quarterly",
      next_estimated_on: "2026-10-16",
      monthly_cost_minor: 3000,
      annual_cost_minor: 36000,
    });
  });

  it("tolerates monthly jitter of a few days around the 30-day cadence", () => {
    const series = detectRecurringSeries([
      mv({ occurred_on: "2026-08-28", amount_minor: -2000, normalized_concept: "agua", category_key: "utilities.water" }),
      mv({ occurred_on: "2026-09-26", amount_minor: -2000, normalized_concept: "agua", category_key: "utilities.water" }),
      mv({ occurred_on: "2026-10-27", amount_minor: -2000, normalized_concept: "agua", category_key: "utilities.water" }),
      mv({ occurred_on: "2026-11-25", amount_minor: -2000, normalized_concept: "agua", category_key: "utilities.water" }),
    ]);
    expect(series).toHaveLength(1);
    expect(series[0]?.frequency).toBe("monthly");
    expect(series[0]?.typical_interval_days).toBe(30);
    expect(series[0]?.next_estimated_on).toBe("2026-12-25");

    // Beyond the ±7-day window the series does not auto-detect.
    const irregular = detectRecurringSeries([
      mv({ occurred_on: "2026-01-01", amount_minor: -2000, normalized_concept: "agua", category_key: "utilities.water" }),
      mv({ occurred_on: "2026-03-15", amount_minor: -2000, normalized_concept: "agua", category_key: "utilities.water" }),
    ]);
    expect(irregular).toHaveLength(0);
    expect(classifyRecurringFrequency([73])).toBeNull();
  });

  it("surfaces marked recurring movements with sparse history and best-effort estimates", () => {
    const series = detectRecurringSeries([
      mv({
        occurred_on: "2026-11-30",
        amount_minor: -899,
        category_key: "leisure.subscriptions",
        normalized_concept: "spotify",
        concept: "SPOTIFY",
        recurring: "yes",
      }),
    ]);
    expect(series).toHaveLength(1);
    expect(series[0]).toMatchObject({
      source: "marked",
      frequency: "monthly",
      typical_interval_days: 30,
      occurrence_count: 1,
      last_seen_on: "2026-11-30",
      next_estimated_on: "2026-12-30",
      monthly_cost_minor: 899,
      annual_cost_minor: 10788,
      price_changed: false,
    });

    // A subscription nature marks the series too, and one marked movement
    // among unmarked occurrences promotes the whole series.
    const byNature = detectRecurringSeries([
      mv({
        occurred_on: "2026-10-01",
        amount_minor: -3000,
        nature: "subscription",
        category_key: "leisure.sport",
        normalized_concept: "padel",
        concept: "PADEL CLUB",
      }),
    ]);
    expect(byNature[0]).toMatchObject({ source: "marked", occurrence_count: 1 });
  });

  it("surfaces marked series even with irregular spacing or one-off amounts", () => {
    const series = detectRecurringSeries([
      mv({
        occurred_on: "2026-01-10",
        amount_minor: -500,
        category_key: "food.restaurants",
        normalized_concept: "cena equipo",
        concept: "CENA EQUIPO",
        recurring: "yes",
      }),
      mv({
        occurred_on: "2026-07-20",
        amount_minor: -4000,
        category_key: "food.restaurants",
        normalized_concept: "cena equipo",
        concept: "CENA EQUIPO",
        recurring: "no",
      }),
    ]);
    expect(series).toHaveLength(1);
    expect(series[0]).toMatchObject({
      source: "marked",
      frequency: "monthly",
      occurrence_count: 2,
      last_amount_minor: 4000,
      average_amount_minor: 2250,
      monthly_cost_minor: 2250,
      price_changed: true,
      price_trend: "increase",
    });
  });

  it("excludes non-personal blocks, income, refunds, one-offs and irregular categories", () => {
    const series = detectRecurringSeries([
      // Work, savings, internal and income never count.
      mv({ occurred_on: "2026-09-01", amount_minor: -5000, category_key: "trabajo.software", normalized_concept: "notion" }),
      mv({ occurred_on: "2026-10-01", amount_minor: -5000, category_key: "trabajo.software", normalized_concept: "notion" }),
      mv({ occurred_on: "2026-09-01", amount_minor: -5000, category_key: "banca.savings", normalized_concept: "ahorro" }),
      mv({ occurred_on: "2026-10-01", amount_minor: -5000, category_key: "banca.savings", normalized_concept: "ahorro" }),
      mv({ occurred_on: "2026-09-01", amount_minor: -5000, category_key: "internal.transfer", nature: "transfer", normalized_concept: "traspaso" }),
      mv({ occurred_on: "2026-10-01", amount_minor: -5000, category_key: "internal.transfer", nature: "transfer", normalized_concept: "traspaso" }),
      mv({ occurred_on: "2026-09-01", amount_minor: 200000, category_key: "income.salary", normalized_concept: "nomina" }),
      mv({ occurred_on: "2026-10-01", amount_minor: 200000, category_key: "income.salary", normalized_concept: "nomina" }),
      // A single occurrence is a one-off.
      mv({ occurred_on: "2026-10-10", amount_minor: -4999, normalized_concept: "mueble", category_key: "home.goods" }),
      // Irregular restaurant/grocery/shopping runs need a mark.
      mv({ occurred_on: "2026-09-03", amount_minor: -2500, normalized_concept: "bar pepe", category_key: "food.restaurants" }),
      mv({ occurred_on: "2026-10-03", amount_minor: -2500, normalized_concept: "bar pepe", category_key: "food.restaurants" }),
      mv({ occurred_on: "2026-09-04", amount_minor: -4500, normalized_concept: "mercadona", category_key: "food.groceries" }),
      mv({ occurred_on: "2026-10-04", amount_minor: -4500, normalized_concept: "mercadona", category_key: "food.groceries" }),
      mv({ occurred_on: "2026-09-05", amount_minor: -3000, normalized_concept: "zara", category_key: "shopping.clothing" }),
      mv({ occurred_on: "2026-10-05", amount_minor: -3000, normalized_concept: "zara", category_key: "shopping.clothing" }),
      // Generic bank concepts are never auto-detected.
      mv({ occurred_on: "2026-09-06", amount_minor: -3000, normalized_concept: "bizum", concept: "BIZUM ANA", category_key: "otros.varios" }),
      mv({ occurred_on: "2026-10-06", amount_minor: -3000, normalized_concept: "bizum", concept: "BIZUM ANA", category_key: "otros.varios" }),
      // Wildly different amounts in a non-irregular category are not a stable bill.
      mv({ occurred_on: "2026-09-07", amount_minor: -1000, normalized_concept: "taller", category_key: "vehicle.maintenance" }),
      mv({ occurred_on: "2026-10-07", amount_minor: -5000, normalized_concept: "taller", category_key: "vehicle.maintenance" }),
    ]);
    expect(series).toHaveLength(0);
    expect(RECURRING_MIN_OCCURRENCES).toBe(2);
    expect(GENERIC_SERIES_KEYS.has("bizum")).toBe(true);
  });

  it("keeps the series key stable from normalized_concept with a concept fallback", () => {
    expect(recurringSeriesKey("mercadona")).toBe("mercadona");
    expect(recurringSeriesKey("  Seguro   Coche ", "COMPRA SEGURO")).toBe("seguro coche");
    expect(recurringSeriesKey("", "COMPRA TARJETA  MERCADONA 03/11")).toBe("compra tarjeta mercadona 03 11");
    expect(recurringSeriesKey("", "  ")).toBe("");
  });

  it("applies overrides: confirm, mute, restore, totals exclude muted and order is stable", () => {
    const movements = [
      mv({ occurred_on: "2026-09-15", amount_minor: -1299, normalized_concept: "netflix", concept: "NETFLIX.COM" }),
      mv({ occurred_on: "2026-10-15", amount_minor: -1299, normalized_concept: "netflix", concept: "NETFLIX.COM" }),
      mv({ occurred_on: "2026-09-20", amount_minor: -2000, normalized_concept: "agua", concept: "AGUA", category_key: "utilities.water" }),
      mv({ occurred_on: "2026-10-20", amount_minor: -2000, normalized_concept: "agua", concept: "AGUA", category_key: "utilities.water" }),
      mv({ occurred_on: "2026-09-10", amount_minor: -500, normalized_concept: "luz", concept: "LUZ", category_key: "utilities.electricity" }),
      mv({ occurred_on: "2026-10-10", amount_minor: -500, normalized_concept: "luz", concept: "LUZ", category_key: "utilities.electricity" }),
    ];
    const all = detectRecurringSeries(movements);
    expect(all.map((entry) => entry.series_key)).toEqual(["luz", "netflix", "agua"]);

    const overrides = new Map<string, RecurringOverrideStatus>([
      ["netflix", "confirmed"],
      ["agua", "muted"],
    ]);
    const shaped = detectRecurringSeries(movements, overrides);
    expect(shaped.find((entry) => entry.series_key === "netflix")).toMatchObject({
      status: "confirmed",
      confirmed: true,
      muted: false,
    });
    expect(shaped.find((entry) => entry.series_key === "agua")).toMatchObject({
      status: "muted",
      confirmed: false,
      muted: true,
    });
    expect(shaped.find((entry) => entry.series_key === "luz")).toMatchObject({
      status: "detected",
      confirmed: false,
      muted: false,
    });

    // Determinism: same input, same output.
    expect(detectRecurringSeries([...movements].reverse(), overrides)).toEqual(shaped);
  });
});

describe("recurring use cases", () => {
  it("lists active series by default, includes muted on request, and excludes muted from totals", async () => {
    const state = seed();
    state.movements = [
      mv({ occurred_on: "2026-09-15", amount_minor: -1000, normalized_concept: "netflix", concept: "NETFLIX.COM" }),
      mv({ occurred_on: "2026-10-15", amount_minor: -1000, normalized_concept: "netflix", concept: "NETFLIX.COM" }),
      mv({ occurred_on: "2026-09-20", amount_minor: -2000, normalized_concept: "agua", concept: "AGUA", category_key: "utilities.water" }),
      mv({ occurred_on: "2026-10-20", amount_minor: -2000, normalized_concept: "agua", concept: "AGUA", category_key: "utilities.water" }),
    ];
    state.overrides.push({
      account_id: ACCOUNT,
      series_key: "agua",
      status: "muted",
      updated_by: USER,
      created_at: "2026-12-01T10:00:00.000Z",
      updated_at: "2026-12-01T10:00:00.000Z",
    });
    const { client } = fakeDb(state, { role: "viewer", currency: "eur" });
    const view = await listRecurring(depsOf(client), USER, { accountId: ACCOUNT });
    expect(view).toMatchObject({
      account_id: ACCOUNT,
      currency: "EUR",
      monthly_total_minor: 1000,
      annual_total_minor: 12000,
    });
    expect(view.series.map((entry) => entry.series_key)).toEqual(["netflix"]);
    expect(view.series[0]?.status).toBe("detected");

    const withMuted = await listRecurring(depsOf(client), USER, {
      accountId: ACCOUNT,
      includeMuted: true,
    });
    expect(withMuted.monthly_total_minor).toBe(1000);
    expect(withMuted.annual_total_minor).toBe(12000);
    expect(withMuted.series.map((entry) => [entry.series_key, entry.status])).toEqual([
      ["netflix", "detected"],
      ["agua", "muted"],
    ]);
  });

  it("rejects invalid ids and hides non-members with not_found", async () => {
    const state = seed();
    const { client } = fakeDb(state, { role: null });
    const hidden = await domainError(() =>
      listRecurring(depsOf(client), USER, { accountId: ACCOUNT }),
    );
    expect(hidden.code).toBe("not_found");
    const badUser = await domainError(() =>
      listRecurring(depsOf(client), "not-a-uuid", { accountId: ACCOUNT }),
    );
    expect(badUser.code).toBe("validation_failed");
    const badAccount = await domainError(() =>
      listRecurring(depsOf(client), USER, { accountId: "nope" }),
    );
    expect(badAccount.code).toBe("validation_failed");
  });

  it("filters recurring series by bank account and rejects foreign or malformed banks", async () => {
    const BANK_A = "22222222-2222-4222-8222-222222222222";
    const BANK_B = "22222222-2222-4222-8222-333333333333";
    const state = seed();
    state.movements = [
      mv({ occurred_on: "2026-09-15", normalized_concept: "netflix", concept: "NETFLIX.COM", bank_account_id: BANK_A }),
      mv({ occurred_on: "2026-10-15", normalized_concept: "netflix", concept: "NETFLIX.COM", bank_account_id: BANK_A }),
      mv({ occurred_on: "2026-09-20", normalized_concept: "agua", concept: "AGUA", category_key: "utilities.water", bank_account_id: BANK_B }),
      mv({ occurred_on: "2026-10-20", normalized_concept: "agua", concept: "AGUA", category_key: "utilities.water", bank_account_id: BANK_B }),
    ];
    const { client } = fakeDb(state, {
      role: "member",
      banks: [
        { id: BANK_A, account_id: ACCOUNT },
        { id: BANK_B, account_id: OTHER_ACCOUNT },
      ],
    });
    const view = await listRecurring(depsOf(client), USER, {
      accountId: ACCOUNT,
      bankAccountId: BANK_A,
    });
    expect(view.series.map((entry) => entry.series_key)).toEqual(["netflix"]);

    const foreign = await domainError(() =>
      listRecurring(depsOf(client), USER, {
        accountId: ACCOUNT,
        bankAccountId: BANK_B,
      }),
    );
    expect(foreign.code).toBe("not_found");
    const malformed = await domainError(() =>
      listRecurring(depsOf(client), USER, {
        accountId: ACCOUNT,
        bankAccountId: "not-a-uuid",
      }),
    );
    expect(malformed.code).toBe("validation_failed");
  });

  it("upserts confirm and mute idempotently and restores by deleting the override", async () => {
    const state = seed();
    const { client, statements } = fakeDb(state);
    const confirmed = await setRecurringStatus(depsOf(client), USER, ACCOUNT, "netflix", {
      status: "confirmed",
    });
    expect(confirmed).toMatchObject({
      account_id: ACCOUNT,
      series_key: "netflix",
      status: "confirmed",
      updated_by: USER,
    });
    // Repeating the same call keeps one row.
    const again = await setRecurringStatus(depsOf(client), USER, ACCOUNT, "netflix", {
      status: "confirmed",
    });
    expect(again.status).toBe("confirmed");
    expect(state.overrides).toHaveLength(1);

    const muted = await setRecurringStatus(
      depsOf(client, new Date("2026-12-18T10:00:00.000Z")),
      USER,
      ACCOUNT,
      "netflix",
      { status: "muted" },
    );
    expect(muted).toMatchObject({ status: "muted", updated_at: "2026-12-18T10:00:00.000Z" });
    expect(state.overrides).toHaveLength(1);

    await clearRecurringStatus(depsOf(client), USER, ACCOUNT, "netflix");
    expect(state.overrides).toHaveLength(0);
    // Restoring an already restored series is idempotent.
    await expect(
      clearRecurringStatus(depsOf(client), USER, ACCOUNT, "netflix"),
    ).resolves.toBeUndefined();
    expect(statements.some((entry) => entry.sql.includes("delete from module_finances.recurring_series_overrides"))).toBe(true);
  });

  it("forbids viewers and rejects an archived group or invalid status/keys on writes", async () => {
    for (const [role, code] of [
      ["viewer", "forbidden"],
      [null, "not_found"],
    ] as const) {
      const state = seed();
      const { client } = fakeDb(state, { role });
      const error = await domainError(() =>
        setRecurringStatus(depsOf(client), USER, ACCOUNT, "netflix", { status: "muted" }),
      );
      expect(error.code).toBe(code);
      expect(state.overrides).toHaveLength(0);
    }
    const archivedState = seed();
    const archived = fakeDb(archivedState, { role: "member", archived: true });
    const conflict = await domainError(() =>
      setRecurringStatus(depsOf(archived.client), USER, ACCOUNT, "netflix", { status: "muted" }),
    );
    expect(conflict.code).toBe("conflict");
    expect(conflict.details).toMatchObject({ reason: "account_archived" });

    const state = seed();
    const { client } = fakeDb(state);
    for (const key of ["", "   ", "Netflix", "netflix!", "a".repeat(161)]) {
      const error = await domainError(() =>
        setRecurringStatus(depsOf(client), USER, ACCOUNT, key, { status: "muted" }),
      );
      expect(error.code).toBe("validation_failed");
      expect(error.details).toMatchObject({ reason: "invalid_series_key" });
    }
    const badStatus = await domainError(() =>
      setRecurringStatus(depsOf(client), USER, ACCOUNT, "netflix", {
        status: "deleted" as unknown as RecurringOverrideStatus,
      }),
    );
    expect(badStatus.code).toBe("validation_failed");
    expect(badStatus.details).toMatchObject({ reason: "invalid_status" });
    expect(state.overrides).toHaveLength(0);
  });
});
