import { readFileSync } from "node:fs";
import type React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { BudgetsResult } from "@/lib/finances-client";
import { formatMoney } from "@/lib/app/format";
import { financesImportLabels } from "@/lib/app/finances-labels";
import { WidgetCards } from "@/components/app/home/widget-cards";
import { FinancesPwaBudgetsCard } from "./budgets-card";
import { FinancesPwaBudgetsSummary } from "./budgets-summary";
import { ResultStep } from "./review-flow";
type ResultStepProps = React.ComponentProps<typeof ResultStep>;

const messages = JSON.parse(
  readFileSync(new URL("../../../../../../packages/finances/locales/es.json", import.meta.url), "utf8"),
) as TranslationMap;
const catalogue = localizedCatalogue("es");
const tr = (text: string, params?: Record<string, string | number>) =>
  t(text, messages, params);
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";

const budgets: BudgetsResult = {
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
  ],
};

describe("FinancesPwaBudgetsCard", () => {
  it("renders progress, thresholds, remaining/over and editor controls", () => {
    const html = renderToStaticMarkup(
      <FinancesPwaBudgetsCard
        initial={budgets}
        accounts={[{ id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner" }]}
        initialAccountId={ACCOUNT}
        initialMonth="2026-12"
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(html).toContain('data-testid="finances-pwa-budgets"');
    expect(html).toContain("Presupuestos mensuales");
    expect(html).toContain('data-testid="finances-pwa-budget-bar-food"');
    expect(html).toContain('data-status="warning"');
    expect(html).toContain('data-status="exceeded"');
    expect(html).toContain('aria-valuenow="85"');
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain("Aviso");
    expect(html).toContain("Superado");
    expect(html).toContain("Excedido en 20,00\u00a0€");
    expect(html).toContain('data-testid="finances-pwa-budget-add"');
    expect(html).toContain('data-testid="finances-pwa-budget-edit-food"');
    expect(html).toContain('data-testid="finances-pwa-budget-remove-leisure"');
  });

  it("shows the add form, empty state and viewer read-only note", () => {
    const empty = renderToStaticMarkup(
      <FinancesPwaBudgetsCard
        initial={{ ...budgets, budgets: [] }}
        accounts={[{ id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner" }]}
        initialAccountId={ACCOUNT}
        initialMonth="2026-12"
        catalogue={catalogue}
        locale="es"
        messages={messages}
        defaultFormOpen
      />,
    );
    expect(empty).toContain('data-testid="finances-pwa-budget-form"');
    expect(empty).toContain('data-testid="finances-pwa-budget-form-group"');
    expect(empty).toContain('data-testid="finances-pwa-budget-save"');

    const viewer = renderToStaticMarkup(
      <FinancesPwaBudgetsCard
        initial={budgets}
        accounts={[{ id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "viewer" }]}
        initialAccountId={ACCOUNT}
        initialMonth="2026-12"
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(viewer).toContain("Un lector puede ver los presupuestos, pero no cambiarlos.");
    expect(viewer).not.toContain('data-testid="finances-pwa-budget-add"');
    expect(viewer).not.toContain('data-testid="finances-pwa-budget-edit-food"');
    expect(viewer).not.toContain('data-testid="finances-pwa-budget-remove-food"');
  });
});

describe("FinancesPwaBudgetsSummary (PWA report)", () => {
  it("renders read-only progress with a link to the Presupuestos tab and no editing controls", () => {
    const html = renderToStaticMarkup(
      <FinancesPwaBudgetsSummary
        budgets={budgets}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        month="2026-12"
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(html).toContain('data-testid="finances-pwa-budgets-summary"');
    expect(html).toContain("Presupuestos mensuales");
    expect(html).toContain('data-testid="finances-pwa-budget-summary-row-food"');
    expect(html).toContain('data-testid="finances-pwa-budget-summary-row-leisure"');
    expect(html).toContain('data-status="warning"');
    expect(html).toContain('data-status="exceeded"');
    expect(html).toContain('aria-valuenow="85"');
    expect(html).toContain("Aviso");
    expect(html).toContain("Superado");
    expect(html).toContain(
      `href="/app/finances/budgets?account=${ACCOUNT}&amp;bank_account=${BANK}&amp;budget_month=2026-12"`,
    );
    expect(html).toContain("Ver presupuestos");
    expect(html).not.toContain('data-testid="finances-pwa-budget-add"');
    expect(html).not.toContain('data-testid="finances-pwa-budget-edit-food"');
    expect(html).not.toContain('data-testid="finances-pwa-budget-remove-leisure"');
    expect(html).not.toContain('data-testid="finances-pwa-budget-form"');
  });

  it("shows a compact empty hint and the link when no budgets exist", () => {
    const html = renderToStaticMarkup(
      <FinancesPwaBudgetsSummary
        budgets={{ ...budgets, budgets: [] }}
        accountId={ACCOUNT}
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(html).toContain('data-testid="finances-pwa-budgets-summary-empty"');
    expect(html).toContain("Aún no hay presupuestos.");
    expect(html).toContain('data-testid="finances-pwa-budgets-summary-link"');
    expect(html).toContain("Ver presupuestos");
  });
});

describe("PWA import result budget alerts", () => {
  const options = {
    accounts: [
      {
        id: ACCOUNT,
        name: "Familia",
        base_currency: "EUR",
        role: "owner" as const,
        bank_accounts: [
          {
            id: BANK,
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
  const baseProps: ResultStepProps = {
    result: {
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
    },
    accountId: ACCOUNT,
    bankAccountId: BANK,
    options,
    labels: financesImportLabels(tr),
    locale: "es",
    onReset: () => undefined,
  };

  it("lists crossed budgets with percent, status and a link to the budgets", () => {
    const html = renderToStaticMarkup(<ResultStep {...baseProps} />);
    expect(html).toContain('data-testid="finances-pwa-budget-alerts"');
    expect(html).toContain("Avisos de presupuesto");
    expect(html).toContain("Alimentación: 85 % (Aviso)");
    expect(html).toContain("Ocio: 110 % (Superado)");
    expect(html).toContain(
      `/app/finances/budgets?account=${ACCOUNT}&amp;budget_month=2026-12`,
    );
    expect(html).toContain("Ver presupuestos mensuales");
  });

  it("keeps the result clean when no budget was crossed", () => {
    const html = renderToStaticMarkup(
      <ResultStep
        {...baseProps}
        result={{ ...baseProps.result, budget_alerts: [] }}
      />,
    );
    expect(html).not.toContain('data-testid="finances-pwa-budget-alerts"');
    expect(html).not.toContain("Avisos de presupuesto");
  });
});

describe("PWA home Finances widget budgets", () => {
  it("shows a compact top-budget list with warning and exceeded states", () => {
    const html = renderToStaticMarkup(
      <WidgetCards
        widgets={[
          {
            key: "finances.summary",
            moduleKey: "finances",
            title: "Spending",
            type: "summary",
            icon: "wallet",
            order: 10,
            data: { value: "137232", label: "EUR", detail: "2" },
          },
        ]}
        modules={new Map()}
        tr={tr}
        locale="es"
        oweHome={null}
        financesBudgets={budgets}
        catalogue={catalogue}
      />,
    );
    expect(html).toContain('data-testid="finances-home-budgets"');
    expect(html).toContain("Presupuestos mensuales");
    expect(html).toContain('data-testid="finances-home-budget-leisure"');
    expect(html).toContain('data-testid="finances-home-budget-food"');
    expect(html).toContain("app-widget-fin-budget-value--exceeded");
    expect(html).toContain("app-widget-fin-budget-value--warning");
    expect(html).toContain(formatMoney(137232, "EUR", "es"));
  });

  it("hides the budget block when there are no budgets configured", () => {
    const html = renderToStaticMarkup(
      <WidgetCards
        widgets={[
          {
            key: "finances.summary",
            moduleKey: "finances",
            title: "Spending",
            type: "summary",
            icon: "wallet",
            order: 10,
            data: { value: "137232", label: "EUR", detail: "2" },
          },
        ]}
        modules={new Map()}
        tr={tr}
        locale="es"
        oweHome={null}
        financesBudgets={{ ...budgets, budgets: [] }}
        catalogue={catalogue}
      />,
    );
    expect(html).not.toContain('data-testid="finances-home-budgets"');
    expect(html).toContain(formatMoney(137232, "EUR", "es"));
  });
});
