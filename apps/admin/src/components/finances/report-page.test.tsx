import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import FinancesReportPage, {
  type FinancesReportScreenInjection,
} from "@027apps/finances/admin/report/page";
import { currentYearInTimeZone } from "@027apps/finances/report-query.js";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const messages = JSON.parse(
  readFileSync(
    new URL("../../../../../packages/finances/locales/es.json", import.meta.url),
    "utf8",
  ),
) as TranslationMap;

function movementRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    amount_minor: -1000,
    currency: "EUR",
    category_key: "food.groceries",
    category_label: "Groceries",
    group_key: "food",
    group_label: "Food",
    nature: "one_off",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: ENVELOPE,
    envelope_name: "Coche",
    occurred_on: "2026-03-10",
    ...overrides,
  };
}

function fakeDb(
  rows: Record<string, unknown>[] = [movementRow()],
  banks: Record<string, unknown>[] = [
    {
      id: BANK,
      account_id: ACCOUNT,
      name: "Cuenta nómina",
      institution: "Banco",
      kind: "checking",
      currency: "EUR",
      iban_last4: "1234",
    },
  ],
) {
  const statements: { sql: string; params: unknown[] }[] = [];
  const db = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("from module_finances.accounts a")) {
        return {
          rows: [
            { id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner" },
          ],
        };
      }
      if (sql.includes("from module_finances.bank_accounts")) {
        if (Array.isArray(params[0])) return { rows: banks };
        return { rows: banks.filter((bank) => bank.id === params[0]) };
      }
      if (sql.includes("from module_finances.envelopes")) {
        return {
          rows: [{ id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" }],
        };
      }
      if (sql.includes("from module_finances.category_budgets")) {
        return { rows: [] };
      }
      if (sql.includes("from public.settings")) {
        return {
          rows: [
            { key: "finances.default_currency", value: "EUR" },
            { key: "localization.timezone", value: "Europe/Madrid" },
          ],
        };
      }
      if (sql.includes("from module_finances.movements")) {
        const from = String(params[1]);
        const to = String(params[2]);
        const categoriesMatch = /mv\.category_key = any\(\$(\d+)::text\[\]\)/.exec(sql);
        const categories = categoriesMatch
          ? (params[Number(categoriesMatch[1]) - 1] as string[])
          : null;
        return {
          rows: rows.filter(
            (row) =>
              String(row.occurred_on) >= from &&
              String(row.occurred_on) <= to &&
              (categories === null || categories.includes(String(row.category_key))),
          ),
        };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { db, statements };
}

function context(
  db: ReturnType<typeof fakeDb>["db"],
  searchParams: Record<string, string | string[] | undefined> = {},
): ModulePageContext {
  return {
    moduleKey: "finances",
    caller: { kind: "session", userId: USER, role: "admin" },
    locale: "es",
    messages,
    searchParams,
    db,
  };
}

// eslint-disable-next-line complexity
function Capture({ props }: { props: FinancesReportScreenInjection }) {
  return (
    <p>
      {`capture:${props.period.from}/${props.period.to}:${props.year}:${props.detail ?? "none"}:` +
        `${props.filters.categories.join("+")}:${props.report.personal_total_minor}:` +
        `${props.report.category_groups[0]?.label ?? "-"}:${props.envelopes[0]?.name ?? "-"}:` +
        `${props.report.monthly_categories?.length ?? 0}:${props.report.monthly_categories?.[0]?.total_minor ?? 0}:` +
        `${props.defaultCurrency}`}
    </p>
  );
}

describe("Finances report page", () => {
  it("builds the report with parsed filters, filters the yearly block and links the CSV", async () => {
    const { db, statements } = fakeDb();
    const html = renderToStaticMarkup(
      await FinancesReportPage({
        context: context(db, {
          account: ACCOUNT,
          from: "2026-03-01",
          to: "2026-03-31",
          categories: "food,vehicle",
          nature: "one_off",
          year: "2026",
        }),
        Screen: (props) => <Capture props={props} />,
      }),
    );
    expect(html).toContain("capture:2026-03-01/2026-03-31:2026:none:food+vehicle:1000:Alimentación:Coche:1:1000:EUR");
    const periodQuery = statements.find((entry) => entry.params[1] === "2026-03-01")!;
    expect(periodQuery.params).toContainEqual([
      "food.groceries",
      "food.restaurants",
      "food.cafes",
      "vehicle.fuel",
      "vehicle.maintenance",
      "vehicle.insurance",
      "vehicle.taxes",
      "vehicle.parking",
      "vehicle.public",
    ]);
    expect(periodQuery.params).toContain("one_off");
    // The yearly block queries the natural year with the same filters.
    expect(
      statements.some(
        (entry) => entry.params[1] === "2026-01-01" && entry.params[2] === "2026-12-31",
      ),
    ).toBe(true);
  });

  it("drills into a category group with the report filtered to that category", async () => {
    const { db, statements } = fakeDb([
      movementRow(),
      movementRow({
        amount_minor: -500,
        category_key: "vehicle.fuel",
        category_label: "Fuel",
        group_key: "vehicle",
        group_label: "Vehicle",
      }),
    ]);
    let captured: FinancesReportScreenInjection | null = null;
    renderToStaticMarkup(
      await FinancesReportPage({
        context: context(db, { account: ACCOUNT, from: "2026-03-01", to: "2026-03-31", year: "2026", detail: "food" }),
        Screen: (props) => {
          captured = props;
          return <p>{props.detail}</p>;
        },
      }),
    );
    expect(captured).not.toBeNull();
    expect(captured!.detail).toBe("food");
    expect(captured!.filters.categories).toEqual(["food"]);
    expect(captured!.report.personal_total_minor).toBe(1000);
    expect(captured!.report.category_groups.map((group) => group.key)).toEqual(["food"]);
    const exportUrl = new URL(captured!.exportHref, "http://localhost");
    expect(exportUrl.pathname).toBe("/api/v1/finances/report/export");
    expect(exportUrl.searchParams.get("categories")).toBe("food");
    expect(exportUrl.searchParams.get("detail")).toBe("food");
    expect(exportUrl.searchParams.get("from")).toBe("2026-03-01");
    expect(exportUrl.searchParams.get("to")).toBe("2026-03-31");
    expect(
      statements.some(
        (entry) =>
          entry.sql.includes("mv.category_key = any") &&
          entry.params.includes(undefined) === false &&
          entry.params.some((param) => Array.isArray(param) && param.includes("food.groceries")),
      ),
    ).toBe(true);
  });

  it("drills into a leaf subcategory with its report filtered to that leaf and the parent total", async () => {
    const { db } = fakeDb([
      movementRow(),
      movementRow({
        amount_minor: -400,
        category_key: "food.restaurants",
        category_label: "Restaurants",
        group_key: "food",
        group_label: "Food",
      }),
    ]);
    let captured: FinancesReportScreenInjection | null = null;
    renderToStaticMarkup(
      await FinancesReportPage({
        context: context(db, {
          account: ACCOUNT,
          from: "2026-03-01",
          to: "2026-03-31",
          year: "2026",
          detail: "food.groceries",
        }),
        Screen: (props) => {
          captured = props;
          return <p>{props.detail}</p>;
        },
      }),
    );
    expect(captured).not.toBeNull();
    expect(captured!.detail).toBe("food.groceries");
    expect(captured!.filters.categories).toEqual(["food.groceries"]);
    // Leaf report total is only the groceries movement.
    expect(captured!.report.personal_total_minor).toBe(1000);
    expect(captured!.report.category_groups.map((group) => group.key)).toEqual(["food"]);
    // The parent group total covers every food leaf for the leaf's share.
    expect(captured!.detailParentTotalMinor).toBe(1400);
    const exportUrl = new URL(captured!.exportHref, "http://localhost");
    expect(exportUrl.searchParams.get("categories")).toBe("food.groceries");
    expect(exportUrl.searchParams.get("detail")).toBe("food.groceries");
  });

  it("defaults to the natural year in the instance time zone and falls back without a screen", async () => {
    const { db } = fakeDb([]);
    const expectedYear = currentYearInTimeZone("Europe/Madrid");
    const html = renderToStaticMarkup(await FinancesReportPage({ context: context(db, { account: ACCOUNT }) }));
    expect(html).toContain("Informe");
    expect(html).toContain(`${expectedYear}-01-01 → ${expectedYear}-12-31`);

    let captured: FinancesReportScreenInjection | null = null;
    renderToStaticMarkup(
      await FinancesReportPage({
        context: context(db, { account: ACCOUNT }),
        Screen: (props) => {
          captured = props;
          return <p>{props.year}</p>;
        },
      }),
    );
    expect(captured!.year).toBe(expectedYear);
    expect(captured!.period).toEqual({
      from: `${expectedYear}-01-01`,
      to: `${expectedYear}-12-31`,
    });
    expect(captured!.filters).toEqual({
      from: null,
      to: null,
      categories: [],
      concept: null,
      nature: null,
      recurring: null,
      cost_type: null,
      beneficiary: null,
      reimbursable: null,
      envelope: null,
    });
    expect(captured!.exportHref).toContain(
      `from=${expectedYear}-01-01&to=${expectedYear}-12-31`,
    );
  });

  it("scopes report and export to the selected group and bank account", async () => {
    const SECOND_BANK = "22222222-2222-4222-8222-333333333333";
    const { db, statements } = fakeDb([movementRow()], [
      {
        id: BANK,
        account_id: ACCOUNT,
        name: "Cuenta nómina",
        institution: "Banco",
        kind: "checking",
        currency: "EUR",
        iban_last4: "1234",
      },
      {
        id: SECOND_BANK,
        account_id: ACCOUNT,
        name: "Ahorro",
        institution: "Banco",
        kind: "savings",
        currency: "EUR",
        iban_last4: null,
      },
    ]);
    let captured: FinancesReportScreenInjection | null = null;
    renderToStaticMarkup(
      await FinancesReportPage({
        context: context(db, {
          account: ACCOUNT,
          bank_account: SECOND_BANK,
          from: "2026-03-01",
          to: "2026-03-31",
          year: "2026",
        }),
        Screen: (props) => {
          captured = props;
          return <p>{props.bankAccountId}</p>;
        },
      }),
    );
    expect(captured!.accountId).toBe(ACCOUNT);
    expect(captured!.bankAccountId).toBe(SECOND_BANK);
    const periodQuery = statements.find((entry) => entry.params[1] === "2026-03-01")!;
    expect(periodQuery.sql).toContain("mv.account_id = $4::uuid");
    expect(periodQuery.sql).toContain("mv.bank_account_id = $5::uuid");
    expect(periodQuery.params.slice(3, 5)).toEqual([ACCOUNT, SECOND_BANK]);
    const exportUrl = new URL(captured!.exportHref, "http://localhost");
    expect(exportUrl.searchParams.get("account_id")).toBe(ACCOUNT);
    expect(exportUrl.searchParams.get("bank_account_id")).toBe(SECOND_BANK);
  });

  it("loads the requested group's budgets for the month and passes them to the screen", async () => {
    const { db } = fakeDb([]);
    let captured: FinancesReportScreenInjection | null = null;
    renderToStaticMarkup(
      await FinancesReportPage({
        context: context(db, {
          account: ACCOUNT,
          budget_month: "2026-03",
        }),
        Screen: (props) => {
          captured = props;
          return <p>{props.budgetMonth ?? ""}</p>;
        },
      }),
    );
    expect(captured!.budgetAccountId).toBe(ACCOUNT);
    expect(captured!.budgetMonth).toBe("2026-03");
    expect(captured!.budgetAccounts?.map((account) => account.id)).toEqual([ACCOUNT]);
    expect(captured!.budgets).toMatchObject({
      account_id: ACCOUNT,
      currency: "EUR",
      month: "2026-03",
      budgets: [],
    });
  });
});
