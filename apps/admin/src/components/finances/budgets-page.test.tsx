import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import FinancesBudgetsPage, {
  type FinancesBudgetsScreenInjection,
} from "@027apps/finances/admin/budgets/page";
import { currentMonthInTimeZone } from "@027apps/finances/budgets.js";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK_A = "22222222-2222-4222-8222-222222222222";
const BANK_B = "22222222-2222-4222-8222-333333333333";

const messages = JSON.parse(
  readFileSync(
    new URL("../../../../../packages/finances/locales/es.json", import.meta.url),
    "utf8",
  ),
) as TranslationMap;

function bankRow(id: string, name: string): Record<string, unknown> {
  return {
    id,
    account_id: ACCOUNT,
    name,
    institution: "Banco",
    kind: "checking",
    currency: "EUR",
    iban_last4: null,
  };
}

function fakeDb(options: { banks?: Record<string, unknown>[]; budgets?: Record<string, unknown>[] } = {}) {
  const banks = options.banks ?? [bankRow(BANK_A, "Cuenta nómina")];
  const statements: { sql: string; params: unknown[] }[] = [];
  const db = {
    // eslint-disable-next-line complexity
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("from public.settings")) {
        return { rows: [{ key: "localization.timezone", value: "Europe/Madrid" }] };
      }
      if (sql.includes("from module_finances.accounts a")) {
        return {
          rows: [
            {
              id: ACCOUNT,
              name: "Familia",
              base_currency: "EUR",
              role: "owner",
              archived_at: null,
            },
          ],
        };
      }
      if (sql.includes("from module_finances.bank_accounts")) {
        if (Array.isArray(params[0])) return { rows: banks };
        return { rows: banks.filter((bank) => bank.id === params[0]) };
      }
      if (sql.includes("from module_finances.envelopes")) {
        return { rows: [] };
      }
      if (sql.includes("from module_finances.category_budgets")) {
        return {
          rows:
            options.budgets ?? [
              {
                account_id: ACCOUNT,
                group_key: "food",
                amount_minor: 50000,
                created_by: USER,
                updated_by: USER,
                created_at: "2026-12-01T10:00:00.000Z",
                updated_at: "2026-12-01T10:00:00.000Z",
              },
            ],
        };
      }
      if (sql.includes("from module_finances.movements mv")) {
        const bankId = params[3] ? String(params[3]) : null;
        const amount = bankId === BANK_B ? -20000 : -4250;
        return {
          rows: [
            {
              amount_minor: amount,
              nature: "one_off",
              category_key: "food.groceries",
              bank_account_id: bankId ?? BANK_A,
            },
          ],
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

describe("FinancesBudgetsPage (panel)", () => {
  it("loads the selected group's budgets for the requested month and bank account", async () => {
    const { db, statements } = fakeDb({
      banks: [bankRow(BANK_A, "Cuenta nómina"), bankRow(BANK_B, "Ahorro")],
    });
    let captured: FinancesBudgetsScreenInjection | null = null;
    renderToStaticMarkup(
      await FinancesBudgetsPage({
        context: context(db, {
          account: ACCOUNT,
          bank_account: BANK_B,
          budget_month: "2026-03",
        }),
        Screen: (props) => {
          captured = props;
          return <p>{props.initialMonth}</p>;
        },
      }),
    );
    expect(captured).not.toBeNull();
    expect(captured!.initialAccountId).toBe(ACCOUNT);
    expect(captured!.initialMonth).toBe("2026-03");
    expect(captured!.bankAccountId).toBe(BANK_B);
    expect(captured!.accounts.map((entry) => entry.id)).toEqual([ACCOUNT]);
    expect(captured!.initial).toMatchObject({
      account_id: ACCOUNT,
      currency: "EUR",
      month: "2026-03",
      budgets: [
        {
          group_key: "food",
          amount_minor: 50000,
          spent_minor: 20000,
          remaining_minor: 30000,
          percent: 40,
          status: "ok",
        },
      ],
    });
    const movementQuery = statements.find((entry) => entry.sql.includes("from module_finances.movements mv"));
    expect(movementQuery?.params).toEqual([ACCOUNT, "2026-03-01", "2026-03-31", BANK_B]);
  });

  it("ignores a bank filter when the group has one bank account", async () => {
    const { db, statements } = fakeDb({ banks: [bankRow(BANK_A, "Cuenta nómina")] });
    let captured: FinancesBudgetsScreenInjection | null = null;
    renderToStaticMarkup(
      await FinancesBudgetsPage({
        context: context(db, { account: ACCOUNT, bank_account: BANK_B }),
        Screen: (props) => {
          captured = props;
          return <p>{props.initialMonth}</p>;
        },
      }),
    );
    expect(captured!.bankAccountId).toBeNull();
    const movementQuery = statements.find((entry) => entry.sql.includes("from module_finances.movements mv"));
    expect(movementQuery?.params[3]).toBeNull();
  });

  it("falls back to the current month in the instance time zone for an invalid month", async () => {
    const { db } = fakeDb();
    let captured: FinancesBudgetsScreenInjection | null = null;
    renderToStaticMarkup(
      await FinancesBudgetsPage({
        context: context(db, { account: ACCOUNT, budget_month: "not-a-month" }),
        Screen: (props) => {
          captured = props;
          return <p>{props.initialMonth}</p>;
        },
      }),
    );
    expect(captured!.initialMonth).toBe(currentMonthInTimeZone("Europe/Madrid"));
  });

  it("asks for a group when no valid account is selected", async () => {
    const { db, statements } = fakeDb();
    const html = renderToStaticMarkup(
      await FinancesBudgetsPage({ context: context(db, { account: "unknown" }) }),
    );
    expect(html).toContain("Presupuestos mensuales");
    expect(html).toContain("Elige un grupo");
    expect(html).not.toContain("category_budgets");
    expect(statements.some((entry) => entry.sql.includes("category_budgets"))).toBe(false);
  });

  it("renders a fallback heading without an injected screen", async () => {
    const { db } = fakeDb();
    const html = renderToStaticMarkup(
      await FinancesBudgetsPage({ context: context(db, { account: ACCOUNT }) }),
    );
    expect(html).toContain("Presupuestos mensuales");
    expect(html).toContain("Presupuestos");
  });
});
