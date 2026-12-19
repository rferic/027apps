import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { movementFilterSql, type MovementFilter } from "./filters";
import {
  buildReportFromMovements,
  categoryKind,
  getReport,
  type ReportMovement,
} from "./report";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const ENVELOPE_B = "77777777-7777-4777-8777-888888888888";
const BANK = "22222222-2222-4222-8222-222222222222";
const OTHER_BANK = "22222222-2222-4222-8222-333333333333";

function movement(overrides: Partial<ReportMovement> = {}): ReportMovement {
  return {
    occurred_on: "2026-11-04",
    amount_minor: -4250,
    category_key: "food.groceries",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: ENVELOPE,
    ...overrides,
  };
}

describe("movement filter SQL", () => {
  it("binds every filter as a parameter and never interpolates input", () => {
    const built = movementFilterSql(
      {
        from: "2026-01-01",
        to: "2026-12-31",
        categories: ["food.groceries", "vehicle.fuel"],
        nature: "one_off",
        recurring: "no",
        costType: "variable",
        beneficiary: "household",
        reimbursable: "no",
        envelopeId: ENVELOPE,
      },
      5,
    );
    expect(built.params).toEqual([
      "2026-01-01",
      "2026-12-31",
      ["food.groceries", "vehicle.fuel"],
      "one_off",
      "no",
      "variable",
      "household",
      "no",
      ENVELOPE,
    ]);
    expect(built.sql).toContain("mv.occurred_on >= $5::date");
    expect(built.sql).toContain("mv.category_key = any($7::text[])");
    expect(built.sql).toContain("mv.envelope_id = $13::uuid");
    expect(built.sql).not.toContain("food.groceries");
  });

  it("binds the concept substring search case- and accent-insensitively", () => {
    const built = movementFilterSql({ concept: "  CAFÉ  " }, 2);
    expect(built.params).toEqual(["cafe"]);
    expect(built.sql).toContain("position($2 in translate(lower(mv.concept)");
    expect(() => movementFilterSql({ concept: "x".repeat(121) }, 1)).toThrow(DomainError);
  });

  it("distinguishes any envelope, no envelope and one envelope", () => {
    expect(movementFilterSql({}, 1).sql).toBe("");
    expect(movementFilterSql({ envelopeId: null }, 1).sql).toBe(" and mv.envelope_id is null");
    expect(movementFilterSql({ envelopeId: ENVELOPE }, 1).sql).toBe(
      " and mv.envelope_id = $1::uuid",
    );
  });

  it("filters by bank account with a bound uuid and rejects malformed ids", () => {
    const built = movementFilterSql({ bankAccountId: BANK }, 1);
    expect(built.sql).toBe(" and mv.bank_account_id = $1::uuid");
    expect(built.params).toEqual([BANK]);
    expect(() => movementFilterSql({ bankAccountId: "not-a-uuid" }, 1)).toThrow(DomainError);
  });

  it("rejects malformed dates, domains, ids and categories", () => {
    const filters: MovementFilter[] = [
      { from: "2026-13-01" },
      { to: "not-a-date" },
      { nature: "sometimes" as MovementFilter["nature"] },
      { beneficiary: "nobody" as MovementFilter["beneficiary"] },
      { envelopeId: "not-a-uuid" },
      { bankAccountId: "not-a-uuid" },
      { categories: [""] },
    ];
    for (const filter of filters) {
      expect(() => movementFilterSql(filter, 1)).toThrow(DomainError);
    }
  });
});

describe("buildReportFromMovements", () => {
  it("classifies categories into personal, work, savings, internal and income", () => {
    expect(categoryKind("food.groceries")).toBe("personal");
    expect(categoryKind("internal.transfer")).toBe("internal");
    expect(categoryKind("trabajo.meals")).toBe("work");
    expect(categoryKind("banca.savings")).toBe("savings");
    expect(categoryKind("income.salary")).toBe("income");
  });

  it("sums personal consumption, subtracts refunds and keeps every other block apart", () => {
    const report = buildReportFromMovements({
      accountId: ACCOUNT,
      currency: "EUR",
      from: "2026-01-01",
      to: "2026-12-31",
      year: 2026,
      movements: [
        movement(),
        movement({ occurred_on: "2026-11-05", amount_minor: -1250, category_key: "food.cafes" }),
        // A refund returns money to the envelope; it is not income.
        movement({ occurred_on: "2026-11-06", amount_minor: 500, nature: "refund" }),
        movement({
          occurred_on: "2026-11-07",
          amount_minor: -1500,
          category_key: "trabajo.meals",
          reimbursable: "pending",
          beneficiary: "me",
          envelope_id: null,
        }),
        movement({
          occurred_on: "2026-11-08",
          amount_minor: -30000,
          category_key: "banca.savings",
          nature: "transfer",
          envelope_id: null,
        }),
        movement({
          occurred_on: "2026-11-09",
          amount_minor: -10000,
          category_key: "internal.transfer",
          nature: "transfer",
          envelope_id: null,
        }),
        movement({
          occurred_on: "2026-11-10",
          amount_minor: 248000,
          category_key: "income.salary",
          envelope_id: null,
        }),
        movement({
          occurred_on: "2026-11-11",
          amount_minor: 1500,
          category_key: "income.refund",
          nature: "refund",
          envelope_id: null,
        }),
      ],
      yearMovements: [],
    });

    expect(report.personal_total_minor).toBe(4250 + 1250 - 500);
    expect(report.by_envelope).toEqual([
      { key: ENVELOPE, amount_minor: 5000, count: 3 },
    ]);
    expect(report.by_category).toEqual([
      { key: "food.groceries", amount_minor: 3750, count: 2 },
      { key: "food.cafes", amount_minor: 1250, count: 1 },
    ]);
    expect(report.by_beneficiary).toEqual([
      { key: "household", amount_minor: 5000, count: 3 },
    ]);
    expect(report.work).toEqual({
      total_minor: 1500,
      by_category: [{ key: "trabajo.meals", amount_minor: 1500, count: 1 }],
      reimbursable: { yes: 0, pending: 1500, no: 0 },
      refunds_minor: 1500,
    });
    expect(report.savings).toEqual({
      total_minor: 30000,
      by_category: [{ key: "banca.savings", amount_minor: 30000, count: 1 }],
    });
    expect(report.transfers_minor).toBe(-10000);
    expect(report.income_minor).toBe(249500);
  });

  it("aggregates personal spending by cost type, nature, recurrence and reimbursable", () => {
    const report = buildReportFromMovements({
      accountId: ACCOUNT,
      currency: "EUR",
      from: "2026-01-01",
      to: "2026-12-31",
      year: 2026,
      movements: [
        movement({
          amount_minor: -10000,
          cost_type: "fixed",
          nature: "subscription",
          recurring: "yes",
          reimbursable: "no",
        }),
        movement({
          occurred_on: "2026-11-05",
          amount_minor: 2000,
          cost_type: "fixed",
          nature: "refund",
          recurring: "yes",
          reimbursable: "no",
        }),
        movement({
          occurred_on: "2026-11-06",
          amount_minor: -3000,
          category_key: "vehicle.fuel",
          cost_type: "variable",
          nature: "one_off",
          recurring: "no",
          reimbursable: "no",
        }),
        movement({
          occurred_on: "2026-11-07",
          amount_minor: -4000,
          category_key: "otros.varios",
          cost_type: "variable",
          nature: "fee",
          recurring: "no",
          reimbursable: null as never,
        }),
        // A positive movement that is not a refund never counts as spending.
        movement({
          occurred_on: "2026-11-08",
          amount_minor: 500,
          category_key: "otros.varios",
          cost_type: "variable",
          nature: "one_off",
          recurring: "no",
        }),
      ],
      yearMovements: [],
    });

    expect(report.personal_total_minor).toBe(8000 + 3000 + 4000);
    expect(report.by_cost_type).toEqual([
      { key: "fixed", amount_minor: 8000, count: 2 },
      { key: "variable", amount_minor: 7000, count: 2 },
    ]);
    expect(report.by_nature).toEqual([
      { key: "subscription", amount_minor: 10000, count: 1 },
      { key: "fee", amount_minor: 4000, count: 1 },
      { key: "one_off", amount_minor: 3000, count: 1 },
      { key: "refund", amount_minor: -2000, count: 1 },
    ]);
    expect(report.by_recurring).toEqual([
      { key: "yes", amount_minor: 8000, count: 2 },
      { key: "no", amount_minor: 7000, count: 2 },
    ]);
    expect(report.by_reimbursable).toEqual([
      { key: "no", amount_minor: 11000, count: 3 },
      { key: "none", amount_minor: 4000, count: 1 },
    ]);
  });

  it("orders breakdowns by absolute magnitude so a net refund does not sink last", () => {
    const report = buildReportFromMovements({
      accountId: ACCOUNT,
      currency: "EUR",
      from: "2026-01-01",
      to: "2026-12-31",
      year: 2026,
      movements: [
        movement({ amount_minor: -1000, category_key: "food.groceries" }),
        movement({
          occurred_on: "2026-11-05",
          amount_minor: 3000,
          nature: "refund",
          category_key: "food.groceries",
        }),
        movement({
          occurred_on: "2026-11-06",
          amount_minor: -1500,
          category_key: "vehicle.fuel",
        }),
      ],
      yearMovements: [],
    });
    expect(report.by_category).toEqual([
      { key: "food.groceries", amount_minor: -2000, count: 2 },
      { key: "vehicle.fuel", amount_minor: 1500, count: 1 },
    ]);
  });

  it("returns empty attribute breakdowns for an empty range", () => {
    const report = buildReportFromMovements({
      accountId: ACCOUNT,
      currency: "EUR",
      from: "2026-01-01",
      to: "2026-01-31",
      year: 2026,
      movements: [],
      yearMovements: [],
    });
    expect(report.by_cost_type).toEqual([]);
    expect(report.by_nature).toEqual([]);
    expect(report.by_recurring).toEqual([]);
    expect(report.by_reimbursable).toEqual([]);
  });

  it("zero-fills months across the range and aggregates personal spending by group with refund netting", () => {
    const report = buildReportFromMovements({
      accountId: ACCOUNT,
      currency: "EUR",
      from: "2026-10-01",
      to: "2027-02-28",
      year: 2026,
      movements: [
        movement({ occurred_on: "2026-11-04", amount_minor: -4250 }),
        movement({ occurred_on: "2026-11-05", amount_minor: -1250, category_key: "food.cafes" }),
        // A refund nets against its category group's month.
        movement({ occurred_on: "2026-11-06", amount_minor: 500, nature: "refund" }),
        movement({ occurred_on: "2026-11-07", amount_minor: -3000, category_key: "vehicle.fuel" }),
        // Work, savings, internal and income never appear in personal evolution.
        movement({ occurred_on: "2026-11-08", amount_minor: -700, category_key: "trabajo.meals" }),
        movement({ occurred_on: "2026-11-09", amount_minor: -9000, category_key: "banca.savings" }),
        movement({ occurred_on: "2026-11-10", amount_minor: -5000, category_key: "internal.transfer" }),
        movement({ occurred_on: "2026-11-11", amount_minor: 248000, category_key: "income.salary" }),
        // A positive movement that is not a refund is not spending.
        movement({ occurred_on: "2026-11-12", amount_minor: 600, nature: "one_off", category_key: "otros.varios" }),
        movement({ occurred_on: "2027-01-15", amount_minor: -2000, category_key: "home.rent" }),
      ],
      yearMovements: [],
    });

    expect(report.monthly_categories?.map((entry) => entry.month)).toEqual([
      "2026-10",
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
    expect(report.monthly_categories?.map((entry) => entry.total_minor)).toEqual([
      0, 8000, 0, 2000, 0,
    ]);
    expect(report.monthly_categories?.[0]).toEqual({
      month: "2026-10",
      total_minor: 0,
      by_group: [],
    });
    expect(report.monthly_categories?.[1]).toEqual({
      month: "2026-11",
      total_minor: 8000,
      by_group: [
        { key: "food", amount_minor: 5000, count: 3 },
        { key: "vehicle", amount_minor: 3000, count: 1 },
      ],
    });
    expect(report.monthly_categories?.[3]).toEqual({
      month: "2027-01",
      total_minor: 2000,
      by_group: [{ key: "home", amount_minor: 2000, count: 1 }],
    });
  });

  it("orders monthly groups by magnitude, omits net-zero groups and breaks ties by key", () => {
    const report = buildReportFromMovements({
      accountId: ACCOUNT,
      currency: "EUR",
      from: "2026-05-01",
      to: "2026-05-31",
      year: 2026,
      movements: [
        movement({ occurred_on: "2026-05-01", amount_minor: -1000 }),
        movement({ occurred_on: "2026-05-02", amount_minor: 1000, nature: "refund" }),
        movement({ occurred_on: "2026-05-03", amount_minor: -4000, category_key: "vehicle.fuel" }),
        movement({ occurred_on: "2026-05-04", amount_minor: -1500, category_key: "otros.varios" }),
        movement({ occurred_on: "2026-05-05", amount_minor: -1500, category_key: "leisure.events" }),
      ],
      yearMovements: [],
    });

    expect(report.monthly_categories).toEqual([
      {
        month: "2026-05",
        total_minor: 7000,
        by_group: [
          { key: "vehicle", amount_minor: 4000, count: 1 },
          { key: "leisure", amount_minor: 1500, count: 1 },
          { key: "otros", amount_minor: 1500, count: 1 },
        ],
      },
    ]);
  });

  it("keeps the last 24 months ending at to when the range is longer", () => {
    const report = buildReportFromMovements({
      accountId: ACCOUNT,
      currency: "EUR",
      from: "2020-01-01",
      to: "2026-12-31",
      year: 2026,
      movements: [
        movement({ occurred_on: "2024-06-10", amount_minor: -1000 }),
        movement({ occurred_on: "2025-01-10", amount_minor: -2000 }),
        movement({ occurred_on: "2026-12-10", amount_minor: -3000 }),
      ],
      yearMovements: [],
    });

    const months = report.monthly_categories ?? [];
    expect(months).toHaveLength(24);
    expect(months[0]?.month).toBe("2025-01");
    expect(months.at(-1)?.month).toBe("2026-12");
    expect(months[0]?.total_minor).toBe(2000);
    expect(months.at(-1)?.total_minor).toBe(3000);
    expect(months.some((entry) => entry.month === "2024-06")).toBe(false);
  });

  it("keeps the no-envelope bucket and builds twelve monthly buckets per envelope", () => {
    const yearMovements = [
      movement({ occurred_on: "2026-01-15", amount_minor: -1000, envelope_id: ENVELOPE }),
      movement({ occurred_on: "2026-01-20", amount_minor: -500, envelope_id: ENVELOPE }),
      movement({ occurred_on: "2026-03-01", amount_minor: -2000, envelope_id: ENVELOPE_B }),
      movement({ occurred_on: "2026-03-02", amount_minor: -300, envelope_id: null }),
      movement({ occurred_on: "2026-02-01", amount_minor: -9999, category_key: "trabajo.meals", envelope_id: ENVELOPE }),
    ];
    const report = buildReportFromMovements({
      accountId: ACCOUNT,
      currency: "EUR",
      from: "2026-01-01",
      to: "2026-03-31",
      year: 2026,
      movements: [movement({ envelope_id: null })],
      yearMovements,
    });
    expect(report.by_envelope).toEqual([{ key: "none", amount_minor: 4250, count: 1 }]);
    expect(report.yearly_envelopes).toEqual([
      {
        envelope_id: ENVELOPE_B,
        total_minor: 2000,
        months: [0, 0, 2000, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      },
      {
        envelope_id: ENVELOPE,
        total_minor: 1500,
        months: [1500, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      },
      {
        envelope_id: null,
        total_minor: 300,
        months: [0, 0, 300, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      },
    ]);
  });
});

describe("getReport", () => {
  it("reads the account currency and queries the range and the year with the filters", async () => {
    const statements: { sql: string; params: unknown[] }[] = [];
    const db: QueryClient = {
      async query(sql: string, params: unknown[] = []) {
        statements.push({ sql, params });
        if (sql.includes("select a.base_currency")) {
          return { rows: [{ base_currency: "EUR" }] };
        }
        if (sql.includes("from module_finances.movements")) {
          return {
            rows: [
              {
                occurred_on: "2026-11-04",
                amount_minor: "-4250",
                category_key: "food.groceries",
                nature: "subscription",
                recurring: "yes",
                cost_type: "variable",
                beneficiary: "household",
                reimbursable: "no",
                envelope_id: ENVELOPE,
              },
            ],
          };
        }
        throw new Error(`unexpected query: ${sql}`);
      },
    };
    const report = await getReport({ db }, USER, {
      accountId: ACCOUNT,
      from: "2026-11-01",
      to: "2026-11-30",
      categories: ["food.groceries"],
      nature: "subscription",
      recurring: "yes",
      costType: "variable",
      beneficiary: "household",
      reimbursable: "no",
      envelopeId: ENVELOPE,
    });
    expect(report.currency).toBe("EUR");
    expect(report.year).toBe(2026);
    expect(report.personal_total_minor).toBe(4250);
    expect(report.monthly_categories).toEqual([
      {
        month: "2026-11",
        total_minor: 4250,
        by_group: [{ key: "food", amount_minor: 4250, count: 1 }],
      },
    ]);
    const movementQueries = statements
      .filter((entry) => entry.sql.includes("from module_finances.movements"));
    expect(movementQueries).toHaveLength(2);
    expect(movementQueries[0]!.params).toEqual([
      USER,
      ACCOUNT,
      "2026-11-01",
      "2026-11-30",
      ["food.groceries"],
      "subscription",
      "yes",
      "variable",
      "household",
      "no",
      ENVELOPE,
    ]);
    expect(movementQueries[1]!.params).toEqual([
      USER,
      ACCOUNT,
      "2026-01-01",
      "2026-12-31",
      ["food.groceries"],
      "subscription",
      "yes",
      "variable",
      "household",
      "no",
      ENVELOPE,
    ]);
  });

  it("scopes getReport to a bank account of the group and rejects foreign or malformed banks", async () => {
    const statements: { sql: string; params: unknown[] }[] = [];
    const db: QueryClient = {
      async query(sql, params = []) {
        statements.push({ sql, params });
        if (sql.includes("select a.base_currency")) {
          return { rows: [{ base_currency: "EUR" }] };
        }
        if (sql.includes("from module_finances.bank_accounts")) {
          return params[0] === BANK
            ? { rows: [{ id: BANK, account_id: ACCOUNT }] }
            : { rows: [] };
        }
        if (sql.includes("from module_finances.movements")) {
          return {
            rows: [
              {
                occurred_on: "2026-11-04",
                amount_minor: "-4250",
                category_key: "food.groceries",
                nature: "one_off",
                recurring: "no",
                cost_type: "variable",
                beneficiary: "household",
                reimbursable: "no",
                envelope_id: ENVELOPE,
              },
            ],
          };
        }
        throw new Error(`unexpected query: ${sql}`);
      },
    };
    const report = await getReport({ db }, USER, {
      accountId: ACCOUNT,
      bankAccountId: BANK,
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(report.personal_total_minor).toBe(4250);
    const movementQueries = statements.filter((entry) =>
      entry.sql.includes("from module_finances.movements"),
    );
    expect(movementQueries).toHaveLength(2);
    expect(movementQueries[0]!.sql).toContain("mv.bank_account_id = $5::uuid");
    expect(movementQueries[0]!.params[4]).toBe(BANK);
    expect(movementQueries[1]!.params[4]).toBe(BANK);

    await expect(
      getReport({ db }, USER, {
        accountId: ACCOUNT,
        bankAccountId: OTHER_BANK,
        from: "2026-11-01",
        to: "2026-11-30",
      }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      getReport({ db }, USER, {
        accountId: ACCOUNT,
        bankAccountId: "not-a-uuid",
        from: "2026-11-01",
        to: "2026-11-30",
      }),
    ).rejects.toMatchObject({ code: "validation_failed" });
  });

  it("rejects a malformed account or date and a hidden account", async () => {
    const db: QueryClient = {
      async query() {
        return { rows: [] };
      },
    };
    await expect(
      getReport({ db }, USER, { accountId: "nope", from: "2026-01-01", to: "2026-01-31" }),
    ).rejects.toMatchObject({ code: "validation_failed" });
    await expect(
      getReport({ db }, USER, { accountId: ACCOUNT, from: "bad", to: "2026-01-31" }),
    ).rejects.toMatchObject({ code: "validation_failed" });
    await expect(
      getReport({ db }, USER, { accountId: ACCOUNT, from: "2026-01-01", to: "2026-01-31" }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});
