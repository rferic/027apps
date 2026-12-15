import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { localizedCatalogue } from "./catalogue";
import {
  buildReport,
  computeReport,
  type ReportEnvelopeRow,
  type ReportMovementRow,
} from "./report-detail";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const ENVELOPE_2 = "88888888-8888-4888-8888-888888888888";

function movement(overrides: Partial<ReportMovementRow> = {}): ReportMovementRow {
  return {
    occurred_on: "2026-11-03",
    amount_minor: -1000,
    category_key: "food.groceries",
    nature: "one_off",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: ENVELOPE,
    ...overrides,
  };
}

const envelopes: ReportEnvelopeRow[] = [
  { id: ENVELOPE, name: "Casa" },
  { id: ENVELOPE_2, name: "Coche" },
];

describe("finanzas report computation", () => {
  it("computes personal spending by envelope, category and beneficiary, excluding work, savings, internal and income", () => {
    const movements = [
      movement(),
      movement({ amount_minor: 300, nature: "refund", beneficiary: "children" }),
      movement({ category_key: "banca.savings", amount_minor: -50000 }),
      movement({ category_key: "trabajo.software", amount_minor: -20000, reimbursable: "yes" }),
      movement({ category_key: "trabajo.meals", amount_minor: -5000, reimbursable: "no" }),
      movement({ category_key: "income.refund", amount_minor: 8000, nature: "refund" }),
      movement({ category_key: "income.salary", amount_minor: 200000, nature: "one_off" }),
      movement({ category_key: "internal.transfer", amount_minor: -30000, nature: "transfer" }),
      movement({ envelope_id: null, amount_minor: -4000 }),
    ];
    const report = computeReport({
      accountId: ACCOUNT,
      currency: "EUR",
      from: "2026-11-01",
      to: "2026-11-30",
      year: 2026,
      groupBy: "envelope",
      movements,
      envelopes,
      catalogue: localizedCatalogue("es"),
    });

    // 1000 - 300 + 4000: groceries in both envelopes; refund reduces its envelope.
    expect(report.personal_total_minor).toBe(4700);
    expect(report.banca_total_minor).toBe(50000);
    expect(report.work_total_minor).toBe(25000);
    expect(report.internal_total_minor).toBe(30000);
    expect(report.income_total_minor).toBe(208000);

    expect(report.by_envelope).toEqual([
      { key: null, label: null, total_minor: 4000 },
      { key: ENVELOPE, label: "Casa", total_minor: 700 },
    ]);
    expect(report.by_category[0]).toEqual({
      key: "food.groceries",
      label: "Supermercado",
      total_minor: 4700,
    });
    expect(report.by_beneficiary).toEqual([
      { key: "household", label: null, total_minor: 5000 },
      { key: "children", label: null, total_minor: -300 },
    ]);
    expect(report.work).toEqual({
      total_minor: 25000,
      by_category: [
        { key: "trabajo.software", label: "Software", total_minor: 20000 },
        { key: "trabajo.meals", label: "Comidas", total_minor: 5000 },
      ],
      by_reimbursable: { yes: 20000, pending: 0, no: 5000 },
      refunds_minor: 8000,
    });
    expect(report.banca).toEqual({
      total_minor: 50000,
      by_category: [{ key: "banca.savings", label: "Ahorro", total_minor: 50000 }],
    });
    expect(report.internal.by_category).toEqual([
      { key: "internal.transfer", label: "Traspaso entre cuentas", total_minor: 30000 },
    ]);
  });

  it("builds twelve monthly buckets per envelope for the natural year", () => {
    const movements = [
      movement({ occurred_on: "2026-01-10", amount_minor: -1000 }),
      movement({ occurred_on: "2026-11-03", amount_minor: -2500 }),
      movement({ occurred_on: "2025-12-31", amount_minor: -9999 }),
      movement({ occurred_on: "2026-03-05", category_key: "trabajo.travel", amount_minor: -5000 }),
    ];
    const report = computeReport({
      accountId: ACCOUNT,
      currency: "EUR",
      from: "2026-11-01",
      to: "2026-11-30",
      year: 2026,
      groupBy: "category",
      movements,
      envelopes,
      catalogue: localizedCatalogue("en"),
    });

    expect(report.personal_total_minor).toBe(2500);
    expect(report.yearly.year).toBe(2026);
    expect(report.yearly.envelopes).toEqual([
      {
        envelope_id: ENVELOPE,
        name: "Casa",
        months: [1000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2500, 0],
        total_minor: 3500,
      },
      {
        envelope_id: ENVELOPE_2,
        name: "Coche",
        months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        total_minor: 0,
      },
    ]);
  });
});

function fakeDb(options: {
  account?: Record<string, unknown> | null;
  movements?: Record<string, unknown>[];
  envelopes?: Record<string, unknown>[];
} = {}) {
  const statements: { sql: string; params: unknown[] }[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("from module_finanzas.accounts")) {
        const account = options.account === undefined ? { base_currency: "EUR" } : options.account;
        return { rows: account ? [account] : [] };
      }
      if (sql.includes("from module_finanzas.movements")) {
        return { rows: options.movements ?? [] };
      }
      if (sql.includes("from module_finanzas.envelopes")) {
        return { rows: options.envelopes ?? [] };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { db, statements };
}

describe("buildReport access and filters", () => {
  it("filters by account membership and applies the range and attribute filters", async () => {
    const { db, statements } = fakeDb({
      movements: [
        {
          occurred_on: new Date("2026-11-03T00:00:00Z"),
          amount_minor: "-1000",
          category_key: "food.groceries",
          nature: "one_off",
          beneficiary: "household",
          reimbursable: "no",
          envelope_id: ENVELOPE,
        },
      ],
      envelopes: [{ id: ENVELOPE, name: "Casa" }],
    });
    const report = await buildReport(
      { db },
      USER,
      {
        accountId: ACCOUNT,
        from: "2026-11-01",
        to: "2026-11-30",
        categoryKeys: ["food.groceries", "food.restaurants"],
        nature: "one_off",
        beneficiary: "household",
        locale: "es",
      },
    );
    expect(report.personal_total_minor).toBe(1000);
    expect(report.yearly.envelopes[0]?.total_minor).toBe(1000);
    const movementQuery = statements.find((entry) => entry.sql.includes("from module_finanzas.movements"));
    expect(movementQuery?.sql).toContain("mv.category_key = any($5::text[])");
    expect(movementQuery?.params).toEqual([
      USER,
      ACCOUNT,
      "2026-01-01",
      "2026-12-31",
      ["food.groceries", "food.restaurants"],
      "one_off",
      "household",
    ]);
  });

  it("is not_found without active membership and rejects malformed input", async () => {
    const hidden = fakeDb({ account: null });
    await expect(
      buildReport({ db: hidden.db }, USER, { accountId: ACCOUNT, from: "2026-01-01", to: "2026-12-31" }),
    ).rejects.toMatchObject({ code: "not_found" });
    const { db } = fakeDb();
    for (const input of [
      { accountId: "not-a-uuid", from: "2026-01-01", to: "2026-12-31" },
      { accountId: ACCOUNT, from: "not-a-date", to: "2026-12-31" },
      { accountId: ACCOUNT, from: "2026-12-31", to: "2026-01-01" },
      { accountId: ACCOUNT, from: "2026-01-01", to: "2026-12-31", nature: "bad" },
      { accountId: ACCOUNT, from: "2026-01-01", to: "2026-12-31", year: 1200 },
    ]) {
      const error = await buildReport({ db }, USER, input as Parameters<typeof buildReport>[2]).then(
        () => null,
        (caught: unknown) => caught,
      );
      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).code).toBe("validation_failed");
    }
  });
});
