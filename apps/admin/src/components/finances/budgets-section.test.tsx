import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { BudgetsResult } from "@/lib/finances-client";
import {
  availableBudgetGroups,
  budgetAlertLine,
  budgetBarWidth,
  budgetHomeRows,
  budgetRemainingText,
  budgetSpentText,
} from "@/lib/app/budgets";
import { budgetsScopeKey } from "@027apps/finances/admin/budgets/page";
import { FinancesBudgetsSection } from "./budgets-section";
import { ImportResultStep } from "./import-review";
import type { ConfirmResultView } from "./review-state";

const messages = JSON.parse(
  readFileSync(new URL("../../../../../packages/finances/locales/es.json", import.meta.url), "utf8"),
) as TranslationMap;
const catalogue = localizedCatalogue("es");
const ACCOUNT = "11111111-1111-4111-8111-111111111111";

const tr = (text: string, params?: Record<string, string | number>) => {
  const resolved = messages[text] ?? text;
  if (!params) return resolved;
  return resolved.replace(/\{([^{}]+)\}/g, (match, name: string) =>
    params[name] === undefined ? match : String(params[name]),
  );
};

function budgetsResult(overrides: Partial<BudgetsResult> = {}): BudgetsResult {
  return {
    account_id: ACCOUNT,
    currency: "EUR",
    month: "2026-12",
    budgets: [
      {
        group_key: "food",
        month: "2026-12",
        amount_minor: 50000,
        spent_minor: 42500,
        remaining_minor: 7500,
        percent: 85,
        status: "warning",
      },
      {
        group_key: "leisure",
        month: "2026-12",
        amount_minor: 20000,
        spent_minor: 22000,
        remaining_minor: -2000,
        percent: 110,
        status: "exceeded",
      },
      {
        group_key: "home",
        month: "2026-12",
        amount_minor: 100000,
        spent_minor: 50000,
        remaining_minor: 50000,
        percent: 50,
        status: "ok",
      },
    ],
    ...overrides,
  };
}

const accounts = [
  { id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner" },
];

describe("budget UI helpers", () => {
  it("builds a distinct remount key for each group, bank scope and month", () => {
    expect(budgetsScopeKey("a1", "b1", "2026-12")).toBe("a1:b1:2026-12");
    expect(budgetsScopeKey("a1", null, "2026-12")).toBe("a1:all:2026-12");
    expect(budgetsScopeKey("a1", "b2", "2026-12")).not.toBe(
      budgetsScopeKey("a1", "b1", "2026-12"),
    );
    expect(budgetsScopeKey("a1", "b1", "2026-11")).not.toBe(
      budgetsScopeKey("a1", "b1", "2026-12"),
    );
  });
  it("clamps progress widths and formats remaining and spent text", () => {
    expect(budgetBarWidth(85)).toBe(85);
    expect(budgetBarWidth(140)).toBe(100);
    expect(budgetBarWidth(-20)).toBe(0);
    expect(budgetBarWidth(Number.NaN)).toBe(0);
    const money = (minor: number) => `${(minor / 100).toFixed(2)} EUR`;
    expect(
      budgetRemainingText({ remaining_minor: 7500 }, money, tr),
    ).toBe("Restante: 75.00 EUR");
    expect(
      budgetRemainingText({ remaining_minor: -2000 }, money, tr),
    ).toBe("Excedido en 20.00 EUR");
    expect(
      budgetSpentText({ spent_minor: 42500, amount_minor: 50000 }, money, tr),
    ).toBe("Gastado 425.00 EUR de 500.00 EUR");
    expect(
      budgetAlertLine({ group_key: "food", percent: 85, status: "warning" }, catalogue, tr),
    ).toBe("Alimentación: 85 % (Aviso)");
  });

  it("offers only personal groups without a budget and orders home rows by severity", () => {
    const choices = availableBudgetGroups(catalogue, [{ group_key: "food" }]);
    expect(choices.map((choice) => choice.key)).not.toContain("food");
    expect(choices.map((choice) => choice.key)).not.toContain("banca");
    expect(choices.map((choice) => choice.key)).not.toContain("trabajo");
    expect(choices.map((choice) => choice.key)).toContain("leisure");
    const rows = budgetHomeRows(
      budgetsResult({
        budgets: [
          ...budgetsResult().budgets,
          {
            group_key: "vehicle",
            month: "2026-12",
            amount_minor: 10000,
            spent_minor: 9500,
            remaining_minor: 500,
            percent: 95,
            status: "warning",
          },
        ],
      }),
      3,
    );
    expect(rows.map((row) => row.group_key)).toEqual(["leisure", "vehicle", "food"]);
    expect(budgetHomeRows(null)).toEqual([]);
  });
});

describe("FinancesBudgetsSection (panel)", () => {
  it("renders progress bars with threshold states and editor controls", () => {
    const html = renderToStaticMarkup(
      <FinancesBudgetsSection
        initial={budgetsResult()}
        accounts={accounts}
        initialAccountId={ACCOUNT}
        initialMonth="2026-12"
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(html).toContain('data-testid="finances-budgets"');
    expect(html).toContain("Presupuestos mensuales");
    expect(html).toContain('data-testid="finances-budget-row-food"');
    expect(html).toContain('data-testid="finances-budget-row-leisure"');
    expect(html).toContain('data-status="warning"');
    expect(html).toContain('data-status="exceeded"');
    expect(html).toContain('data-status="ok"');
    expect(html).toContain('aria-valuenow="85"');
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain("Aviso");
    expect(html).toContain("Superado");
    expect(html).toContain("En rango");
    expect(html).toContain("Excedido en 20,00\u00a0€");
    expect(html).toContain('data-testid="finances-budget-add"');
    expect(html).toContain('data-testid="finances-budget-edit-food"');
    expect(html).toContain('data-testid="finances-budget-remove-food"');
    expect(html).toContain('aria-label="Alimentación"');
  });

  it("shows the empty state and the add form for editors", () => {
    const empty = renderToStaticMarkup(
      <FinancesBudgetsSection
        initial={budgetsResult({ budgets: [] })}
        accounts={accounts}
        initialAccountId={ACCOUNT}
        initialMonth="2026-12"
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(empty).toContain('data-testid="finances-budgets-empty"');
    expect(empty).toContain("Aún no hay presupuestos.");
    expect(empty).toContain('data-testid="finances-budget-add"');

    const form = renderToStaticMarkup(
      <FinancesBudgetsSection
        initial={budgetsResult({ budgets: [] })}
        accounts={accounts}
        initialAccountId={ACCOUNT}
        initialMonth="2026-12"
        catalogue={catalogue}
        locale="es"
        messages={messages}
        defaultFormOpen
      />,
    );
    expect(form).toContain('data-testid="finances-budget-form"');
    expect(form).toContain('data-testid="finances-budget-form-group"');
    expect(form).toContain('data-testid="finances-budget-form-amount"');
    expect(form).toContain('data-testid="finances-budget-save"');
    expect(form).toContain("Importe mensual");
  });

  it("gives a viewer read-only progress without edit or add controls", () => {
    const html = renderToStaticMarkup(
      <FinancesBudgetsSection
        initial={budgetsResult()}
        accounts={[{ ...accounts[0]!, role: "viewer" }]}
        initialAccountId={ACCOUNT}
        initialMonth="2026-12"
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(html).toContain("Un lector puede ver los presupuestos, pero no cambiarlos.");
    expect(html).toContain('data-testid="finances-budget-bar-food"');
    expect(html).not.toContain('data-testid="finances-budget-add"');
    expect(html).not.toContain('data-testid="finances-budget-edit-food"');
    expect(html).not.toContain('data-testid="finances-budget-remove-food"');
    expect(html).not.toContain('data-testid="finances-budget-form"');
  });

  it("shows a load error when the server could not read budgets", () => {
    const html = renderToStaticMarkup(
      <FinancesBudgetsSection
        initial={null}
        accounts={accounts}
        initialAccountId={ACCOUNT}
        initialMonth="2026-12"
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(html).toContain("No se pudieron cargar los presupuestos.");
  });
});

describe("panel import result budget alerts", () => {
  const options = {
    accounts: [
      {
        id: ACCOUNT,
        name: "Familia",
        base_currency: "EUR",
        role: "owner" as const,
        bank_accounts: [
          {
            id: "22222222-2222-4222-8222-222222222222",
            name: "Cuenta nómina",
            institution: null,
            kind: "checking" as const,
            currency: "EUR",
            iban_last4: null,
          },
        ],
      },
    ],
    envelopes: [],
  };
  const result: ConfirmResultView = {
    import_id: "44444444-4444-4444-8444-444444444444",
    created: 2,
    currency: "EUR",
    skipped: [],
    budget_alerts: [
      {
        group_key: "food",
        month: "2026-12",
        amount_minor: 50000,
        spent_minor: 42500,
        percent: 85,
        status: "warning",
      },
      {
        group_key: "leisure",
        month: "2026-12",
        amount_minor: 20000,
        spent_minor: 22000,
        percent: 110,
        status: "exceeded",
      },
    ],
  };

  it("lists the crossed budgets with their percent, status and a link to monthly budgets", () => {
    const html = renderToStaticMarkup(
      <ImportResultStep
        result={result}
        accountId={ACCOUNT}
        bankAccountId={options.accounts[0]!.bank_accounts[0]!.id}
        options={options}
        messages={messages}
        locale="es"
        onReset={() => undefined}
      />,
    );
    expect(html).toContain('data-testid="finances-budget-alerts"');
    expect(html).toContain("Avisos de presupuesto");
    expect(html).toContain("Alimentación: 85 % (Aviso)");
    expect(html).toContain("Ocio: 110 % (Superado)");
    expect(html).toContain(`/panel/finances/budgets?account=${ACCOUNT}&amp;budget_month=2026-12`);
    expect(html).toContain("Ver presupuestos mensuales");
    expect(html).toContain("Importación completada");
  });

  it("renders no budget notice when there are no alerts", () => {
    const html = renderToStaticMarkup(
      <ImportResultStep
        result={{ ...result, budget_alerts: [] }}
        accountId={ACCOUNT}
        bankAccountId={options.accounts[0]!.bank_accounts[0]!.id}
        options={options}
        messages={messages}
        locale="es"
        onReset={() => undefined}
      />,
    );
    expect(html).not.toContain('data-testid="finances-budget-alerts"');
    expect(html).not.toContain("Avisos de presupuesto");
  });
});
