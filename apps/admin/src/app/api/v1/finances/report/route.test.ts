import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";

/**
 * GET /finances/report and /finances/report/export at the door: both require
 * `finances:read`, share the query validation and the use case, localize the
 * catalogue labels and export the same figures with the same filters.
 */

const USER = "33333333-3333-4333-8333-333333333333";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";

const session: Caller = { kind: "session", userId: USER, role: "user" };

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
  statements: [] as { sql: string; params: unknown[] }[],
  rows: [] as Record<string, unknown>[],
  settings: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: {
      db: {
        async query(sql: string, params: unknown[] = []) {
          infra.statements.push({ sql, params });
          if (sql.includes("from public.settings")) return { rows: infra.settings };
          if (sql.includes("from module_finances.bank_accounts")) {
            return {
              rows: params[0] === BANK ? [{ id: BANK, account_id: ACCOUNT }] : [],
            };
          }
          if (sql.includes("from module_finances.movements")) {
            const from = String(params[1]);
            const to = String(params[2]);
            const paramOf = (pattern: RegExp): unknown => {
              const match = pattern.exec(sql);
              return match ? params[Number(match[1]) - 1] : null;
            };
            const categories = paramOf(/mv\.category_key = any\(\$(\d+)::text\[\]\)/) as
              | string[]
              | null;
            const nature = paramOf(/mv\.nature = \$(\d+)/) as string | null;
            const envelope = paramOf(/mv\.envelope_id = \$(\d+)::uuid/) as string | null;
            const noEnvelope = sql.includes("mv.envelope_id is null");
            return {
              rows: infra.rows.filter(
                (row) =>
                  String(row.occurred_on) >= from &&
                  String(row.occurred_on) <= to &&
                  (categories === null || categories.includes(String(row.category_key))) &&
                  (nature === null || row.nature === nature) &&
                  (envelope === null
                    ? !noEnvelope || row.envelope_id === null
                    : row.envelope_id === envelope),
              ),
            };
          }
          throw new Error(`unexpected query: ${sql}`);
        },
      },
    },
  }),
  runInTransaction: vi.fn(),
}));

import { GET as reportRoute } from "./route";
import { GET as exportRoute } from "../report/export/route";

function request(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost/api/v1/finances${path}`, { headers });
}

function movement(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    amount_minor: -1000,
    currency: "EUR",
    category_key: "food.groceries",
    category_label: "Groceries",
    group_key: "food",
    group_label: "Food",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: ENVELOPE,
    envelope_name: "Coche",
    occurred_on: "2026-03-10",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["finances:read", "finances:read_write"];
  infra.statements = [];
  infra.settings = [];
  infra.rows = [
    movement({}),
    movement({
      category_key: "food.groceries",
      amount_minor: 500,
      nature: "refund",
      occurred_on: "2026-03-11",
    }),
    movement({
      category_key: "family.education",
      category_label: "Education",
      group_key: "family",
      group_label: "Family and education",
      amount_minor: -2000,
      cost_type: "fixed",
      recurring: "yes",
      beneficiary: "children",
      envelope_id: null,
      envelope_name: null,
    }),
    movement({
      category_key: "trabajo.travel",
      category_label: "Travel",
      group_key: "trabajo",
      group_label: "Work",
      amount_minor: -3000,
      reimbursable: "yes",
      envelope_id: null,
      envelope_name: null,
    }),
    movement({
      category_key: "banca.savings",
      category_label: "Savings",
      group_key: "banca",
      group_label: "Savings and investment",
      amount_minor: -4000,
      envelope_id: null,
      envelope_name: null,
    }),
    movement({
      category_key: "internal.transfer",
      category_label: "Transfer between accounts",
      group_key: "internal",
      group_label: "Internal",
      amount_minor: -5000,
      nature: "transfer",
      envelope_id: null,
      envelope_name: null,
    }),
    movement({
      category_key: "income.salary",
      category_label: "Salary",
      group_key: "income",
      group_label: "Income",
      amount_minor: 100000,
      envelope_id: null,
      envelope_name: null,
    }),
  ];
});

describe("GET /finances/report", () => {
  it("requires finances:read and validates the query before touching the database", async () => {
    infra.caller = { kind: "anon" };
    expect((await reportRoute(request("/report?from=2026-01-01&to=2026-12-31"))).status).toBe(401);
    infra.caller = session;
    infra.scopes = null;
    expect((await reportRoute(request("/report?from=2026-01-01&to=2026-12-31"))).status).toBe(403);
    infra.scopes = ["finances:read"];
    expect((await reportRoute(request("/report?from=2026-01-01"))).status).toBe(400);
    expect(
      (await reportRoute(request("/report?from=2026-01-01&to=2026-12-31&year=26"))).status,
    ).toBe(400);
    expect(
      (await reportRoute(request("/report?from=2026-12-31&to=2026-01-01"))).status,
    ).toBe(400);
    expect(infra.statements).toHaveLength(0);
  });

  it("forwards account_id and bank_account_id and validates a foreign bank", async () => {
    const response = await reportRoute(
      request(`/report?from=2026-03-01&to=2026-03-31&account_id=${ACCOUNT}&bank_account_id=${BANK}`),
    );
    expect(response.status).toBe(200);
    const movementStatement = infra.statements.find((entry) =>
      entry.sql.includes("from module_finances.movements"),
    )!;
    expect(movementStatement.sql).toContain("mv.account_id = $4::uuid");
    expect(movementStatement.sql).toContain("mv.bank_account_id = $5::uuid");
    expect(movementStatement.params.slice(3)).toEqual([ACCOUNT, BANK]);

    infra.statements = [];
    const foreign = await reportRoute(
      request(
        `/report?from=2026-03-01&to=2026-03-31&account_id=${ACCOUNT}&bank_account_id=22222222-2222-4222-8222-333333333333`,
      ),
    );
    expect(foreign.status).toBe(404);
    const malformed = await reportRoute(request("/report?from=2026-03-01&to=2026-03-31&bank_account_id=nope"));
    expect(malformed.status).toBe(400);
  });

  it("returns localized totals and deep breakdowns, excluding internal, work, banca and income", async () => {
    const response = await reportRoute(
      request("/report?from=2026-03-01&to=2026-03-31&year=2026", {
        "accept-language": "es-ES,es;q=0.9",
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    const body = (await response.json()) as {
      personal_total_minor: number;
      category_groups: { key: string; label: string; leaves: { category_key: string; label: string }[] }[];
      envelopes: { key: string | null; label: string | null; amount_minor: number }[];
      beneficiaries: { key: string | null; amount_minor: number }[];
      by_cost_type: { key: string; amount_minor: number; count: number }[];
      by_nature: { key: string; amount_minor: number; count: number }[];
      by_recurring: { key: string; amount_minor: number; count: number }[];
      by_reimbursable: { key: string; amount_minor: number; count: number }[];
      yearly: { year: number; envelopes: unknown[] };
      work: { total_minor: number; by_reimbursable: { reimbursable: string; amount_minor: number }[] };
      banca: { total_minor: number };
      internal: { total_minor: number };
      income: { total_minor: number };
    };
    expect(body.personal_total_minor).toBe(2500);
    expect(body.category_groups.map((group) => [group.key, group.label])).toEqual([
      ["family", "Familia y educación"],
      ["food", "Alimentación"],
    ]);
    expect(
      body.category_groups
        .find((group) => group.key === "food")
        ?.leaves.find((leaf) => leaf.category_key === "food.groceries")?.label,
    ).toBe("Supermercado");
    expect(body.envelopes.map((entry) => [entry.key, entry.amount_minor])).toEqual([
      [null, 2000],
      [ENVELOPE, 500],
    ]);
    expect(body.beneficiaries.find((entry) => entry.key === "children")?.amount_minor).toBe(2000);
    expect(body.by_cost_type).toEqual([
      { key: "fixed", amount_minor: 2000, count: 1 },
      { key: "variable", amount_minor: 500, count: 2 },
    ]);
    expect(body.by_nature).toEqual([
      { key: "one_off", amount_minor: 3000, count: 2 },
      { key: "refund", amount_minor: -500, count: 1 },
    ]);
    expect(body.by_recurring).toEqual([
      { key: "yes", amount_minor: 2000, count: 1 },
      { key: "no", amount_minor: 500, count: 2 },
    ]);
    expect(body.by_reimbursable).toEqual([
      { key: "no", amount_minor: 2500, count: 3 },
    ]);
    expect(body.yearly.year).toBe(2026);
    expect(body.yearly.envelopes).toHaveLength(2);
    expect(body.work.total_minor).toBe(3000);
    expect(body.work.by_reimbursable[0]).toMatchObject({ reimbursable: "yes", amount_minor: 3000 });
    expect(body.banca.total_minor).toBe(4000);
    expect(body.internal.total_minor).toBe(-5000);
    expect(body.income.total_minor).toBe(100000);
  });

  it("forwards the common filters and expands group categories into leaves", async () => {
    const response = await reportRoute(
      request(
        "/report?from=2026-03-01&to=2026-03-31&categories=food,family&nature=one_off&envelope=none&year=2026",
        { "accept-language": "es-ES,es;q=0.9" },
      ),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      personal_total_minor: number;
      category_groups: { key: string; label: string; leaves: { category_key: string; label: string }[] }[];
      envelopes: { key: string | null; label: string | null }[];
      beneficiaries: { key: string | null; amount_minor: number }[];
      yearly: { year: number; envelopes: unknown[] };
      work: { total_minor: number; by_reimbursable: { reimbursable: string; amount_minor: number }[] };
      banca: { total_minor: number };
      internal: { total_minor: number };
      income: { total_minor: number };
    };
    expect(body.personal_total_minor).toBe(2000);
    expect(body.category_groups.map((group) => [group.key, group.label])).toEqual([
      ["family", "Familia y educación"]
    ]);
    expect(body.category_groups[0]?.leaves[0]).toMatchObject({
      category_key: "family.education",
      label: "Educación",
      amount_minor: 2000
    });
    expect(body.envelopes.map((entry) => entry.key)).toEqual([null]);
    expect(body.work.total_minor).toBe(0);
    expect(body.banca.total_minor).toBe(0);
    expect(body.internal.total_minor).toBe(0);
    expect(body.income.total_minor).toBe(0);

    const periodQuery = infra.statements.find((statement) => statement.params[1] === "2026-03-01")!;
    expect(periodQuery.sql).toContain("join module_finances.members m");
    expect(periodQuery.sql).toContain("mv.category_key = any($4::text[])");
    expect(periodQuery.sql).toContain("mv.nature = $5");
    expect(periodQuery.sql).toContain("mv.envelope_id is null");
    expect(periodQuery.params).toEqual([
      USER,
      "2026-03-01",
      "2026-03-31",
      ["food.groceries", "food.restaurants", "food.cafes", "family.education", "family.childcare", "family.extracurriculars", "family.pets", "family.care"],
      "one_off",
    ]);
  });
});

describe("GET /finances/report/export", () => {
  it("returns a CSV attachment with the same filters and figures as the JSON report", async () => {
    const query = "/report/export?from=2026-03-01&to=2026-03-31&categories=food&year=2026";
    infra.scopes = ["finances:read"];
    const response = await exportRoute(request(query, { "accept-language": "es" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="finances-report-2026-03-01_2026-03-31.csv"',
    );
    const csv = await response.text();
    expect(csv).toContain("section,period,year,month,group_key,group_label");
    expect(csv).toContain("category_group,2026-03-01/2026-03-31,,,food,Alimentación");
    expect(csv).toContain("category_leaf,2026-03-01/2026-03-31,,,food,Alimentación,food.groceries,Supermercado");
    expect(csv.split("\n").some((line) => line.startsWith("total,") && line.includes("Personal spending,500,"))).toBe(true);
    expect(csv).toContain("yearly_envelope,2026-01-01/2026-12-31,2026,2026-03,");
    const csvQuery = infra.statements.find((statement) => statement.params[1] === "2026-03-01")!;
    expect(csvQuery.params).toEqual([
      USER,
      "2026-03-01",
      "2026-03-31",
      ["food.groceries", "food.restaurants", "food.cafes"],
    ]);
  });

  it("requires finances:read and falls back to the module default currency for an empty period", async () => {
    infra.scopes = null;
    expect((await exportRoute(request("/report/export?from=2026-01-01&to=2026-01-31"))).status).toBe(
      403,
    );
    infra.scopes = ["finances:read"];
    infra.rows = [];
    infra.settings = [{ key: "finances.default_currency", value: "USD" }];
    const response = await exportRoute(request("/report/export?from=2026-01-01&to=2026-01-31"));
    expect(response.status).toBe(200);
    const csv = await response.text();
    expect(csv).toContain("Personal spending");
    expect(infra.statements.some((statement) => statement.sql.includes("finances.default_currency"))).toBe(
      true,
    );
  });
});
