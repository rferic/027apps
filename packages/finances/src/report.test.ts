import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { buildFinancesReport, localizeReport } from "./report";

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
  recurring?: string;
  cost_type?: string;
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
    occurred_on: "2026-01-15",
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
      if (!sql.includes("from module_finances.movements")) {
        throw new Error(`unexpected query: ${sql}`);
      }
      const from = String(params[1]);
      const to = String(params[2]);
      const rows = (byUser.get(String(params[0])) ?? []).filter(
        (entry) =>
          String(entry.occurred_on ?? "2026-01-15") >= from &&
          String(entry.occurred_on ?? "2026-01-15") <= to,
      );
      return { rows };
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
    expect(statement!.sql).toContain("join module_finances.members m");
    expect(statement!.sql).toContain("m.user_id = $1");
    expect(statement!.sql).toContain("m.state = 'active'");
    expect(statement!.sql).not.toMatch(/left join module_finances\.members/i);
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
      by_cost_type: [],
      by_nature: [],
      by_recurring: [],
      by_reimbursable: [],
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

describe("buildFinancesReport breakdowns and filters", () => {
  it("expands group category filters into their leaves and applies common filters to the SQL", async () => {
    const { db, statements } = reportDb(userRows);
    await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category",
      categories: ["food"],
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
      beneficiary: "household",
      reimbursable: "no",
      envelope: ENVELOPE_CAR
    });
    const [statement] = statements;
    expect(statement!.sql).toContain("mv.category_key = any($4::text[])");
    expect(statement!.sql).toContain("mv.nature = $5");
    expect(statement!.sql).toContain("mv.recurring = $6");
    expect(statement!.sql).toContain("mv.cost_type = $7");
    expect(statement!.sql).toContain("mv.beneficiary = $8");
    expect(statement!.sql).toContain("mv.reimbursable = $9");
    expect(statement!.sql).toContain("mv.envelope_id = $10::uuid");
    expect(statement!.params).toEqual([
      USER,
      "2026-01-01",
      "2026-12-31",
      ["food.groceries", "food.restaurants", "food.cafes"],
      "one_off",
      "no",
      "variable",
      "household",
      "no",
      ENVELOPE_CAR
    ]);
  });

  it("filters by no envelope with the common envelope filter", async () => {
    const { db, statements } = reportDb(userRows);
    await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category",
      envelope: "none"
    });
    expect(statements[0]!.sql).toContain("mv.envelope_id is null");
  });

  it("rejects unknown category keys before querying", async () => {
    const { db, statements } = reportDb(userRows);
    const error = await domainError(() =>
      buildFinancesReport({ db }, USER, {
        from: "2026-01-01",
        to: "2026-12-31",
        group_by: "category",
        categories: ["not.a.category"]
      })
    );
    expect(error.code).toBe("validation_failed");
    expect(statements).toHaveLength(0);
  });

  it("returns category groups with leaves, all five beneficiaries and No envelope even when empty", async () => {
    const { db } = reportDb(userRows);
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category"
    });
    expect(report.category_groups.map((group) => group.key)).toEqual([
      "vehicle",
      "food",
      "family",
      "otros"
    ]);
    expect(report.category_groups.find((group) => group.key === "vehicle")).toMatchObject({
      amount_minor: 20000,
      movement_count: 2,
      leaves: [
        { category_key: "vehicle.insurance", amount_minor: 12000, movement_count: 1 },
        { category_key: "vehicle.fuel", amount_minor: 8000, movement_count: 1 }
      ]
    });
    expect(
      report.category_groups
        .flatMap((group) => group.leaves)
        .reduce((sum, leaf) => sum + leaf.amount_minor, 0)
    ).toBe(report.personal_total_minor);

    expect(report.envelopes.map((group) => [group.key, group.amount_minor])).toEqual([
      [ENVELOPE_CAR, 23000],
      [ENVELOPE_HOME, 10000],
      [null, 4000]
    ]);
    expect(report.beneficiaries.map((group) => [group.key, group.amount_minor])).toEqual([
      ["me", 0],
      ["partner", 0],
      ["children", 5000],
      ["household", 32000],
      ["others", 0]
    ]);
    expect(report.beneficiaries.reduce((sum, group) => sum + group.amount_minor, 0)).toBe(
      report.personal_total_minor
    );
  });

  it("always includes the No envelope row in the envelope breakdown even without such movements", async () => {
    const { db } = reportDb(
      new Map([
        [
          USER,
          [
            row({
              category_key: "food.groceries",
              amount_minor: -1000,
              envelope_id: ENVELOPE_HOME,
              envelope_name: "Casa"
            })
          ]
        ]
      ])
    );
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "envelope"
    });
    expect(report.envelopes).toEqual([
      { key: ENVELOPE_HOME, label: "Casa", amount_minor: 1000, movement_count: 1 },
      { key: null, label: "No envelope", amount_minor: 0, movement_count: 0 }
    ]);
    expect(report.envelopes.reduce((sum, entry) => sum + entry.amount_minor, 0)).toBe(
      report.personal_total_minor
    );
  });

  it("builds twelve monthly buckets of the natural year per envelope and subtracts refunds", async () => {
    const periodRows: Row[] = [
      row({
        category_key: "food.groceries",
        amount_minor: -5000,
        occurred_on: "2026-03-10",
        envelope_id: ENVELOPE_HOME,
        envelope_name: "Casa"
      }),
      row({
        category_key: "food.groceries",
        amount_minor: 1000,
        nature: "refund",
        occurred_on: "2026-03-12",
        envelope_id: ENVELOPE_HOME,
        envelope_name: "Casa"
      }),
      row({
        category_key: "vehicle.fuel",
        amount_minor: -3000,
        occurred_on: "2026-12-02",
        envelope_id: ENVELOPE_CAR,
        envelope_name: "Coche"
      }),
      row({
        category_key: "vehicle.fuel",
        amount_minor: -900,
        occurred_on: "2025-12-20",
        envelope_id: ENVELOPE_CAR,
        envelope_name: "Coche"
      }),
      row({
        category_key: "trabajo.travel",
        amount_minor: -2000,
        occurred_on: "2026-03-15",
        reimbursable: "yes"
      }),
      row({
        category_key: "otros.varios",
        amount_minor: -700,
        occurred_on: "2026-07-01"
      })
    ];
    const { db, statements } = reportDb(new Map([[USER, periodRows]]));
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-03-01",
      to: "2026-03-31",
      group_by: "category",
      year: 2026
    });
    // Period query + natural year query used for the yearly block.
    expect(statements).toHaveLength(2);
    expect(statements[1]!.params.slice(0, 3)).toEqual([USER, "2026-01-01", "2026-12-31"]);
    expect(report.yearly.year).toBe(2026);
    expect(report.yearly.from).toBe("2026-01-01");
    expect(report.yearly.to).toBe("2026-12-31");
    const car = report.yearly.envelopes.find((entry) => entry.key === ENVELOPE_CAR)!;
    expect(car.months).toHaveLength(12);
    expect(car.months[0]!.month).toBe("2026-01");
    expect(car.months[11]).toEqual({
      month: "2026-12",
      amount_minor: 3000,
      movement_count: 1
    });
    // The December 2025 movement falls outside the 2026 natural year.
    expect(car.total_minor).toBe(3000);
    const home = report.yearly.envelopes.find((entry) => entry.key === ENVELOPE_HOME)!;
    expect(home.months[2]).toEqual({
      month: "2026-03",
      amount_minor: 4000,
      movement_count: 2
    });
    expect(home.total_minor).toBe(4000);
    const noEnvelope = report.yearly.envelopes.find((entry) => entry.key === null)!;
    expect(noEnvelope.months[6]!.amount_minor).toBe(700);
    expect(noEnvelope.total_minor).toBe(700);
    // Work movements never enter the yearly consumption block.
    expect(report.yearly.envelopes.reduce((sum, entry) => sum + entry.total_minor, 0)).toBe(7700);
  });

  it("reuses the period rows for the yearly block when the period is the full natural year", async () => {
    const { db, statements } = reportDb(userRows);
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category"
    });
    expect(statements).toHaveLength(1);
    expect(report.yearly.envelopes.reduce((sum, entry) => sum + entry.total_minor, 0)).toBe(
      report.personal_total_minor
    );
  });

  it("localizes category group and leaf labels for the requested locale", async () => {
    const { db } = reportDb(userRows);
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category"
    });
    const spanish = localizeReport(report, "es");
    expect(spanish.category_groups.find((group) => group.key === "vehicle")?.label).toBe("Vehículo");
    expect(
      spanish.category_groups
        .find((group) => group.key === "vehicle")
        ?.leaves.find((leaf) => leaf.category_key === "vehicle.insurance")?.label
    ).toBe("Seguro del vehículo");
    expect(spanish.groups.find((group) => group.key === "food.groceries")?.label).toBe(
      "Supermercado"
    );
    expect(spanish.work.by_category.find((entry) => entry.category_key === "trabajo.travel")?.label).toBe(
      "Desplazamientos"
    );
  });

  it("orders category groups and leaves by absolute share, so refunds do not invert the order", async () => {
    const rows: Row[] = [
      row({ category_key: "food.groceries", category_label: "Groceries", amount_minor: -1000 }),
      row({
        category_key: "food.groceries",
        category_label: "Groceries",
        amount_minor: 3000,
        nature: "refund",
      }),
      row({ category_key: "vehicle.fuel", category_label: "Fuel", amount_minor: -1500 }),
      row({ category_key: "family.education", category_label: "Education", amount_minor: -900 }),
    ];
    const { db } = reportDb(new Map([[USER, rows]]));
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category",
    });

    // food is -2000 (magnitude 2000), so it leads the positive 1500 groups;
    // signed ordering would have pushed it last.
    expect(report.category_groups.map((group) => [group.key, group.amount_minor])).toEqual([
      ["food", -2000],
      ["vehicle", 1500],
      ["family", 900],
    ]);

    const leafRows: Row[] = [
      row({ category_key: "vehicle.fuel", category_label: "Fuel", amount_minor: -1000 }),
      row({
        category_key: "vehicle.fuel",
        category_label: "Fuel",
        amount_minor: 3000,
        nature: "refund",
      }),
      row({
        category_key: "vehicle.insurance",
        category_label: "Insurance",
        amount_minor: -1500,
      }),
    ];
    const leafReport = await buildFinancesReport({ db: reportDb(new Map([[USER, leafRows]])).db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category",
    });
    expect(
      leafReport.category_groups
        .find((group) => group.key === "vehicle")
        ?.leaves.map((leaf) => [leaf.category_key, leaf.amount_minor]),
    ).toEqual([
      ["vehicle.fuel", -2000],
      ["vehicle.insurance", 1500],
    ]);
  });

  it("breaks magnitude ties by label and key", async () => {
    const rows: Row[] = [
      row({ category_key: "food.groceries", category_label: "Groceries", amount_minor: -1000 }),
      row({ category_key: "food.restaurants", category_label: "Restaurants", amount_minor: -1000 }),
      row({ category_key: "vehicle.fuel", category_label: "Fuel", amount_minor: -1000 }),
    ];
    const { db } = reportDb(new Map([[USER, rows]]));
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category",
    });
    expect(report.category_groups.map((group) => group.key)).toEqual(["food", "vehicle"]);
    expect(report.category_groups[0]?.leaves.map((leaf) => leaf.category_key)).toEqual([
      "food.groceries",
      "food.restaurants",
    ]);
  });

  it("aggregates personal spending by cost type, nature, recurrence and reimbursable with netting", async () => {
    const rows: Row[] = [
      row({
        category_key: "food.groceries",
        amount_minor: -10000,
        cost_type: "fixed",
        nature: "subscription",
        recurring: "yes",
        reimbursable: "no",
      }),
      row({
        category_key: "food.groceries",
        amount_minor: 2000,
        cost_type: "fixed",
        nature: "refund",
        recurring: "yes",
        reimbursable: "no",
      }),
      row({
        category_key: "vehicle.fuel",
        amount_minor: -3000,
        cost_type: "variable",
        nature: "one_off",
        recurring: "no",
        reimbursable: "no",
      }),
      row({
        category_key: "otros.varios",
        amount_minor: -4000,
        cost_type: "variable",
        nature: "fee",
        recurring: "no",
        reimbursable: undefined,
      }),
      // A positive movement that is not a refund is not spending and never
      // lands in an attribute breakdown.
      row({
        category_key: "otros.varios",
        amount_minor: 500,
        cost_type: "variable",
        nature: "one_off",
        recurring: "no",
        reimbursable: "no",
      }),
      row({
        category_key: "trabajo.travel",
        amount_minor: -7000,
        cost_type: "fixed",
        nature: "one_off",
        recurring: "no",
        reimbursable: "yes",
      }),
    ];
    const { db } = reportDb(new Map([[USER, rows]]));
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category",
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
});

describe("buildFinancesReport monthly category evolution", () => {
  it("zero-fills the report range and aggregates personal spending by category group with refunds", async () => {
    const { db } = reportDb(userRows);
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category",
    });

    const months = report.monthly_categories ?? [];
    expect(months.map((entry) => entry.month)).toEqual([
      "2026-01",
      "2026-02",
      "2026-03",
      "2026-04",
      "2026-05",
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(months[0]).toEqual({
      month: "2026-01",
      total_minor: 37000,
      by_group: [
        { key: "vehicle", amount_minor: 20000, count: 2 },
        { key: "food", amount_minor: 8000, count: 2 },
        { key: "family", amount_minor: 5000, count: 1 },
        { key: "otros", amount_minor: 4000, count: 1 },
      ],
    });
    expect(months.slice(1).every((entry) => entry.total_minor === 0 && entry.by_group.length === 0)).toBe(
      true,
    );
  });

  it("uses the filtered range rows, not the calendar year, and leaves the yearly block intact", async () => {
    const rows: Row[] = [
      row({
        category_key: "food.groceries",
        amount_minor: -1000,
        occurred_on: "2026-03-10",
        envelope_id: ENVELOPE_HOME,
        envelope_name: "Casa",
      }),
      row({
        category_key: "vehicle.fuel",
        amount_minor: -2000,
        occurred_on: "2026-11-10",
        envelope_id: ENVELOPE_CAR,
        envelope_name: "Coche",
      }),
    ];
    const { db } = reportDb(new Map([[USER, rows]]));
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-11-01",
      to: "2026-11-30",
      group_by: "category",
      year: 2026,
    });

    expect(report.monthly_categories).toEqual([
      {
        month: "2026-11",
        total_minor: 2000,
        by_group: [{ key: "vehicle", amount_minor: 2000, count: 1 }],
      },
    ]);
    expect(report.yearly.envelopes.reduce((sum, entry) => sum + entry.total_minor, 0)).toBe(3000);
  });

  it("applies the active filters to the monthly evolution and caps it at 24 months", async () => {
    const rows: Row[] = [
      row({
        category_key: "leisure.subscriptions",
        amount_minor: -1000,
        nature: "subscription",
        recurring: "yes",
        occurred_on: "2024-01-15",
      }),
      row({
        category_key: "leisure.subscriptions",
        amount_minor: -1500,
        nature: "subscription",
        recurring: "yes",
        occurred_on: "2025-01-15",
      }),
      row({
        category_key: "leisure.subscriptions",
        amount_minor: -2500,
        nature: "subscription",
        recurring: "yes",
        occurred_on: "2026-12-15",
      }),
      row({
        category_key: "food.groceries",
        amount_minor: -9000,
        nature: "one_off",
        recurring: "no",
        occurred_on: "2026-12-16",
      }),
    ];
    const statements: { sql: string; params: unknown[] }[] = [];
    const db: QueryClient = {
      async query(sql, params = []) {
        statements.push({ sql, params });
        if (!sql.includes("from module_finances.movements")) {
          throw new Error(`unexpected query: ${sql}`);
        }
        const from = String(params[1]);
        const to = String(params[2]);
        const natureMatch = /mv\.nature = \$(\d+)/.exec(sql);
        const wantedNature = natureMatch ? params[Number(natureMatch[1]) - 1] : null;
        return {
          rows: rows.filter(
            (entry) =>
              String(entry.occurred_on) >= from &&
              String(entry.occurred_on) <= to &&
              (wantedNature === null || entry.nature === wantedNature),
          ),
        };
      },
    };
    const report = await buildFinancesReport({ db }, USER, {
      from: "2020-01-01",
      to: "2026-12-31",
      group_by: "category",
      nature: "subscription",
    });

    expect(statements[0]!.params).toEqual([USER, "2020-01-01", "2026-12-31", "subscription"]);
    const months = report.monthly_categories ?? [];
    expect(months).toHaveLength(24);
    expect(months[0]?.month).toBe("2025-01");
    expect(months[0]?.total_minor).toBe(1500);
    expect(months.at(-1)?.month).toBe("2026-12");
    expect(months.at(-1)).toEqual({
      month: "2026-12",
      total_minor: 2500,
      by_group: [{ key: "leisure", amount_minor: 2500, count: 1 }],
    });
    expect(months.some((entry) => entry.month === "2024-01")).toBe(false);
    expect(months[1]?.total_minor).toBe(0);
    expect(months[1]?.by_group).toEqual([]);
  });

  it("scopes the report to a group and a bank account and rejects a foreign bank", async () => {
    const BANK = "22222222-2222-4222-8222-222222222222";
    const OTHER_BANK = "22222222-2222-4222-8222-333333333333";
    const rows = [
      {
        ...row({ category_key: "food.groceries", amount_minor: -1000 }),
        occurred_on: "2026-01-15",
        bank_account_id: BANK,
      },
      {
        ...row({ category_key: "vehicle.fuel", amount_minor: -8000 }),
        occurred_on: "2026-01-15",
        bank_account_id: OTHER_BANK,
      },
    ];
    const statements: { sql: string; params: unknown[] }[] = [];
    const db: QueryClient = {
      async query(sql, params = []) {
        statements.push({ sql, params });
        if (sql.includes("from module_finances.bank_accounts")) {
          return params[0] === BANK
            ? { rows: [{ id: BANK, account_id: ACCOUNT }] }
            : { rows: [] };
        }
        if (!sql.includes("from module_finances.movements")) {
          throw new Error(`unexpected query: ${sql}`);
        }
        const paramOf = (pattern: RegExp): unknown => {
          const match = pattern.exec(sql);
          return match ? params[Number(match[1]) - 1] : null;
        };
        const from = String(params[1]);
        const to = String(params[2]);
        const account = paramOf(/mv\.account_id = \$(\d+)::uuid/) as string | null;
        const bank = paramOf(/mv\.bank_account_id = \$(\d+)::uuid/) as string | null;
        return {
          rows: rows.filter(
            (entry) =>
              String(entry.occurred_on) >= from &&
              String(entry.occurred_on) <= to &&
              (account === null || entry.account_id === account) &&
              (bank === null || entry.bank_account_id === bank),
          ),
        };
      },
    };
    const report = await buildFinancesReport({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      group_by: "category",
      account_id: ACCOUNT,
      bank_account_id: BANK,
    });
    expect(report.personal_total_minor).toBe(1000);
    expect(report.groups).toEqual([
      { key: "food.groceries", label: "food.groceries", amount_minor: 1000, movement_count: 1 },
    ]);
    const movementStatement = statements.find((entry) =>
      entry.sql.includes("from module_finances.movements"),
    )!;
    expect(movementStatement.sql).toContain("mv.account_id = $4::uuid");
    expect(movementStatement.sql).toContain("mv.bank_account_id = $5::uuid");
    expect(movementStatement.params.slice(3)).toEqual([ACCOUNT, BANK]);

    await expect(
      buildFinancesReport({ db }, USER, {
        from: "2026-01-01",
        to: "2026-12-31",
        group_by: "category",
        account_id: ACCOUNT,
        bank_account_id: OTHER_BANK,
      }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});
