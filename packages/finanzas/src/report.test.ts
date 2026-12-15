import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { buildFinancesReport } from "./report";

const USER = "33333333-3333-4333-8333-333333333333";
const OTHER_USER = "33333333-3333-4333-8333-444444444444";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER_ACCOUNT = "11111111-1111-4111-8111-222222222222";
const ENVELOPE_CAR = "77777777-7777-4777-8777-777777777777";
const ENVELOPE_HOME = "77777777-7777-4777-8777-888888888888";

interface Row {
  [key: string]: unknown;
  amount_minor: number;
  currency?: string;
  category_key: string;
  category_label?: string | null;
  nature: string;
  beneficiary: string;
  reimbursable: string;
  envelope_id: string | null;
  envelope_name?: string | null;
  account_id?: string;
}

function row(overrides: Partial<Row> & { category_key: string; amount_minor: number }): Row {
  return {
    currency: "EUR",
    category_label: overrides.category_key,
    nature: "one_off",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: null,
    envelope_name: null,
    account_id: ACCOUNT,
    ...overrides,
  };
}

/**
 * Confirmed movements that exercise every report rule:
 * - personal: groceries -10000, fuel -8000 (envelope Coche), insurance -12000
 *   (envelope Coche), groceries refund +2000 (envelope Coche), education -5000
 *   (beneficiary children, envelope Casa);
 * - work: travel -3000 (reimbursable yes), meals -1500 (pending), software
 *   -2000 (no);
 * - banca: savings -15000;
 * - income: salary +250000 (beneficiary me);
 * - internal: transfer -50000;
 * - another account's movement that this caller cannot see is never returned
 *   by the membership-scoped fake database.
 */
const USER_ROWS: Row[] = [
  row({
    category_key: "food.groceries",
    amount_minor: -10000,
    envelope_id: ENVELOPE_HOME,
    envelope_name: "Casa",
  }),
  row({
    category_key: "food.groceries",
    amount_minor: 2000,
    nature: "refund",
    envelope_id: ENVELOPE_CAR,
    envelope_name: "Coche",
  }),
  row({
    category_key: "vehicle.fuel",
    amount_minor: -8000,
    envelope_id: ENVELOPE_CAR,
    envelope_name: "Coche",
  }),
  row({
    category_key: "vehicle.insurance",
    amount_minor: -12000,
    envelope_id: ENVELOPE_CAR,
    envelope_name: "Coche",
  }),
  row({
    category_key: "family.education",
    amount_minor: -5000,
    beneficiary: "children",
    envelope_id: ENVELOPE_CAR,
    envelope_name: "Coche",
  }),
  row({ category_key: "otros.varios", amount_minor: -4000 }),
  row({ category_key: "trabajo.travel", amount_minor: -3000, reimbursable: "yes" }),
  row({ category_key: "trabajo.meals", amount_minor: -1500, reimbursable: "pending" }),
  row({ category_key: "trabajo.software", amount_minor: -2000, reimbursable: "no" }),
  row({
    category_key: "banca.savings",
    amount_minor: -15000,
    beneficiary: "me",
    envelope_id: ENVELOPE_HOME,
    envelope_name: "Casa",
  }),
  row({ category_key: "income.salary", amount_minor: 250000, beneficiary: "me" }),
  row({ category_key: "internal.transfer", amount_minor: -50000, nature: "transfer" }),
];

const OTHER_ROWS: Row[] = [
  row({ category_key: "food.restaurants", amount_minor: -99999, account_id: OTHER_ACCOUNT }),
];

function reportDb(byUser: Map<string, Row[]>): {
  db: QueryClient;
  statements: { sql: string; params: unknown[] }[];
} {
  const statements: { sql: string; params: unknown[] }[] = [];
  const db: QueryClient = {
    async query(sql, params = []) {
      statements.push({ sql, params });
      if (!sql.includes("from module_finanzas.movements")) {
        throw new Error(`unexpected query: ${sql}`);
      }
      return { rows: byUser.get(String(params[0])) ?? [] };
    },
  };
  return { db, statements };
}

const userRows = new Map<string, Row[]>([
  [USER, USER_ROWS],
  [OTHER_USER, OTHER_ROWS],
]);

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

describe("buildFinancesReport", () => {
  it("totals personal spending by category, excluding internal, work, banca and income", async () => {
    const { db, statements } = reportDb(userRows);
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category",
    });

    expect(report.personal_total_minor).toBe(10000 - 2000 + 8000 + 12000 + 5000 + 4000);
    expect(report.groups).toEqual([
      { key: "vehicle.insurance", label: "vehicle.insurance", amount_minor: 12000, movement_count: 1 },
      { key: "food.groceries", label: "food.groceries", amount_minor: 8000, movement_count: 2 },
      { key: "vehicle.fuel", label: "vehicle.fuel", amount_minor: 8000, movement_count: 1 },
      { key: "family.education", label: "family.education", amount_minor: 5000, movement_count: 1 },
      { key: "otros.varios", label: "otros.varios", amount_minor: 4000, movement_count: 1 },
    ]);

    expect(report.work.total_minor).toBe(6500);
    expect(report.work.by_category.map((entry) => [entry.category_key, entry.amount_minor])).toEqual([
      ["trabajo.travel", 3000],
      ["trabajo.software", 2000],
      ["trabajo.meals", 1500],
    ]);
    expect(report.work.by_reimbursable).toEqual([
      { reimbursable: "yes", amount_minor: 3000, movement_count: 1 },
      { reimbursable: "pending", amount_minor: 1500, movement_count: 1 },
      { reimbursable: "no", amount_minor: 2000, movement_count: 1 },
    ]);

    expect(report.banca.total_minor).toBe(15000);
    expect(report.income.total_minor).toBe(250000);
    expect(report.internal.total_minor).toBe(-50000);
    expect(report.currencies).toEqual(["EUR"]);

    const [statement] = statements;
    expect(statement!.sql).toContain("join module_finanzas.members m");
    expect(statement!.sql).toContain("m.user_id = $1");
    expect(statement!.sql).toContain("m.state = 'active'");
    expect(statement!.sql).toContain("mv.occurred_on >= $2::date");
    expect(statement!.sql).toContain("mv.occurred_on <= $3::date");
    expect(statement!.params).toEqual([USER, "2026-01-01", "2026-12-31"]);
  });

  it("groups personal spending by envelope and keeps movements without an envelope", async () => {
    const { db } = reportDb(userRows);
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "envelope",
    });

    expect(report.personal_total_minor).toBe(37000);
    expect(report.groups).toEqual([
      { key: ENVELOPE_CAR, label: "Coche", amount_minor: 23000, movement_count: 4 },
      { key: ENVELOPE_HOME, label: "Casa", amount_minor: 10000, movement_count: 1 },
      { key: null, label: "No envelope", amount_minor: 4000, movement_count: 1 },
    ]);
    // A movement without an envelope lands in "No envelope" so the totals add
    // up to the personal total instead of hiding spend.
    expect(report.groups.reduce((sum, group) => sum + group.amount_minor, 0)).toBe(
      report.personal_total_minor,
    );
  });

  it("groups personal spending by beneficiary", async () => {
    const { db } = reportDb(userRows);
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "beneficiary",
    });

    expect(report.groups).toEqual([
      { key: "household", label: "household", amount_minor: 32000, movement_count: 5 },
      { key: "children", label: "children", amount_minor: 5000, movement_count: 1 },
    ]);
  });

  it("isolates accounts by membership and keeps report totals matching the rows it may see", async () => {
    const { db } = reportDb(userRows);
    const own = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category",
    });
    const other = await buildFinancesReport({ db }, OTHER_USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category",
    });

    expect(own.personal_total_minor).toBe(37000);
    expect(other.personal_total_minor).toBe(99999);
    expect(other.groups).toEqual([
      { key: "food.restaurants", label: "food.restaurants", amount_minor: 99999, movement_count: 1 },
    ]);
    const ownKeys = own.groups.map((group) => group.key);
    expect(ownKeys).not.toContain("food.restaurants");
  });

  it("returns zeroed blocks for an empty period", async () => {
    const { db } = reportDb(new Map([[USER, []]]));
    const report = await buildFinancesReport({ db }, USER, {
      from: "2027-01-01",
      to: "2027-01-31",
      group_by: "category",
    });
    expect(report).toMatchObject({
      personal_total_minor: 0,
      groups: [],
      work: {
        total_minor: 0,
        by_category: [],
        by_reimbursable: [
          { reimbursable: "yes", amount_minor: 0, movement_count: 0 },
          { reimbursable: "pending", amount_minor: 0, movement_count: 0 },
          { reimbursable: "no", amount_minor: 0, movement_count: 0 },
        ],
      },
      banca: { total_minor: 0, by_category: [] },
      income: { total_minor: 0, by_category: [] },
      internal: { total_minor: 0, by_category: [] },
      currencies: [],
    });
  });

  it("validates dates, group_by and the user id before querying", async () => {
    const { db, statements } = reportDb(userRows);
    expect(
      (await domainError(() =>
        buildFinancesReport({ db }, USER, {
          from: "2026-12-31",
          to: "2026-01-01",
          group_by: "category",
        }),
      )).code,
    ).toBe("validation_failed");
    expect(
      (await domainError(() =>
        buildFinancesReport({ db }, USER, {
          from: "2026-01-01",
          to: "2026-12-31",
          group_by: "not_a_group",
        } as never),
      )).code,
    ).toBe("validation_failed");
    expect(
      (await domainError(() =>
        buildFinancesReport({ db }, "not-a-uuid", {
          from: "2026-01-01",
          to: "2026-12-31",
          group_by: "category",
        }),
      )).code,
    ).toBe("validation_failed");
    expect(statements).toHaveLength(0);
  });

  it("never selects IBAN, connector or extraction data", async () => {
    const { db, statements } = reportDb(userRows);
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category",
    });
    expect(JSON.stringify(report)).not.toMatch(/iban|connector|extract/i);
    expect(statements[0]!.sql).not.toMatch(/iban|ai_connector|extraction|raw/i);
  });
});
