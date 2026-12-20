import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { FinancesReport } from "@027apps/finances/report.js";
import {
  emptyReportFilters,
  type FinancesReportFilters,
} from "@027apps/finances/report-query.js";
import type { BudgetsResult } from "@/lib/finances-client";
import { FinancesReportScreen } from "./report-screen";

const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const messages = JSON.parse(
  readFileSync(
    new URL("../../../../../packages/finances/locales/es.json", import.meta.url),
    "utf8",
  ),
) as TranslationMap;

const report: FinancesReport = {
  from: "2026-01-01",
  to: "2026-12-31",
  group_by: "category",
  personal_total_minor: 10000,
  groups: [],
  category_groups: [
    {
      key: "family",
      label: "Familia y educación",
      amount_minor: 4000,
      movement_count: 1,
      leaves: [
        { category_key: "family.education", label: "Educación", amount_minor: 4000, movement_count: 1 },
      ],
    },
    {
      key: "food",
      label: "Alimentación",
      amount_minor: 6000,
      movement_count: 2,
      leaves: [
        { category_key: "food.groceries", label: "Supermercado", amount_minor: 5000, movement_count: 1 },
        { category_key: "food.restaurants", label: "Restaurantes y bares", amount_minor: 1000, movement_count: 1 },
      ],
    },
  ],
  envelopes: [
    { key: ENVELOPE, label: "Coche", amount_minor: 6000, movement_count: 1 },
    { key: null, label: "No envelope", amount_minor: 4000, movement_count: 1 },
  ],
  beneficiaries: [
    { key: "me", label: "me", amount_minor: 0, movement_count: 0 },
    { key: "partner", label: "partner", amount_minor: 0, movement_count: 0 },
    { key: "children", label: "children", amount_minor: 4000, movement_count: 1 },
    { key: "household", label: "household", amount_minor: 6000, movement_count: 1 },
    { key: "others", label: "others", amount_minor: 0, movement_count: 0 },
  ],
  by_cost_type: [
    { key: "fixed", amount_minor: 7000, count: 1 },
    { key: "none", amount_minor: 3000, count: 1 },
  ],
  by_nature: [
    { key: "subscription", amount_minor: 7000, count: 1 },
    { key: "one_off", amount_minor: 3000, count: 1 },
  ],
  by_recurring: [
    { key: "yes", amount_minor: 7000, count: 1 },
    { key: "no", amount_minor: 3000, count: 1 },
  ],
  by_reimbursable: [{ key: "no", amount_minor: 10000, count: 2 }],
  yearly: {
    year: 2026,
    from: "2026-01-01",
    to: "2026-12-31",
    envelopes: [
      {
        key: ENVELOPE,
        label: "Coche",
        months: Array.from({ length: 12 }, (_, index) => ({
          month: `2026-${String(index + 1).padStart(2, "0")}`,
          amount_minor: index === 0 ? 6000 : 0,
          movement_count: index === 0 ? 1 : 0,
        })),
        total_minor: 6000,
        movement_count: 1,
      },
      {
        key: null,
        label: "No envelope",
        months: Array.from({ length: 12 }, (_, index) => ({
          month: `2026-${String(index + 1).padStart(2, "0")}`,
          amount_minor: index === 2 ? 4000 : 0,
          movement_count: index === 2 ? 1 : 0,
        })),
        total_minor: 4000,
        movement_count: 1,
      },
    ],
  },
  work: {
    total_minor: 3000,
    by_category: [
      { category_key: "trabajo.travel", label: "Desplazamientos", amount_minor: 3000, movement_count: 1 },
    ],
    by_reimbursable: [
      { reimbursable: "yes", amount_minor: 3000, movement_count: 1 },
      { reimbursable: "pending", amount_minor: 0, movement_count: 0 },
      { reimbursable: "no", amount_minor: 0, movement_count: 0 },
    ],
  },
  banca: {
    total_minor: 5000,
    by_category: [
      { category_key: "banca.savings", label: "Ahorro", amount_minor: 5000, movement_count: 1 },
    ],
  },
  income: {
    total_minor: 200000,
    by_category: [
      { category_key: "income.salary", label: "Nómina", amount_minor: 200000, movement_count: 1 },
      { category_key: "income.refund", label: "Devoluciones y reembolsos", amount_minor: 1500, movement_count: 1 },
    ],
  },
  internal: {
    total_minor: -10000,
    by_category: [
      {
        category_key: "internal.transfer",
        label: "Traspaso entre cuentas propias",
        amount_minor: -10000,
        movement_count: 1,
      },
    ],
  },
  monthly_categories: [
    {
      month: "2026-01",
      total_minor: 6000,
      by_group: [{ key: "food", amount_minor: 6000, count: 2 }],
    },
    {
      month: "2026-02",
      total_minor: 4000,
      by_group: [{ key: "family", amount_minor: 4000, count: 1 }],
    },
    { month: "2026-03", total_minor: 0, by_group: [] },
  ],
  currencies: ["EUR"],
};

// eslint-disable-next-line complexity
function screen(
  overrides: {
    filters?: Partial<FinancesReportFilters>;
    detail?: string | null;
    detailParentTotalMinor?: number | null;
    exportHref?: string;
    report?: FinancesReport;
    accountId?: string | null;
    bankAccountId?: string | null;
    budgets?: BudgetsResult | null;
  } = {},
) {
  return (
    <FinancesReportScreen
      report={overrides.report ?? report}
      accountId={overrides.accountId ?? null}
      bankAccountId={overrides.bankAccountId ?? null}
      filters={{ ...emptyReportFilters(), ...overrides.filters }}
      period={{ from: "2026-01-01", to: "2026-12-31" }}
      year={2026}
      detail={overrides.detail ?? null}
      detailParentTotalMinor={overrides.detailParentTotalMinor ?? null}
      catalogue={localizedCatalogue("es")}
      envelopes={[{ id: ENVELOPE, account_id: "acc", name: "Coche", color_slot: "teal" }]}
      exportHref={
        overrides.exportHref ??
        "/api/v1/finances/report/export?from=2026-01-01&to=2026-12-31&group_by=category&year=2026"
      }
      defaultCurrency="EUR"
      messages={messages}
      locale="es"
      budgetAccounts={
        overrides.budgets
          ? [{ id: "acc-1", name: "Familia", base_currency: "EUR", role: "owner" }]
          : []
      }
      budgetAccountId={overrides.budgets ? "acc-1" : null}
      budgetMonth={overrides.budgets ? "2026-12" : ""}
      budgets={overrides.budgets ?? null}
    />
  );
}

const budgetsFixture: BudgetsResult = {
  account_id: "acc-1",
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

describe("Finances report screen", () => {
  it("renders every section with transparent blocks and the CSV export link", () => {
    const html = renderToStaticMarkup(screen());
    expect(html).toContain("Informe");
    expect(html).toContain("Periodo");
    expect(html).toContain('data-testid="finances-report-period"');
    expect(html).toContain('data-testid="finances-report-last-12-months"');
    expect(html).toContain("Últimos 12 meses");
    expect(html).toContain('data-testid="finances-report-export"');
    expect(html).toContain("/api/v1/finances/report/export?from=2026-01-01&amp;to=2026-12-31");
    expect(html).toContain('data-testid="finances-report-open-filters"');
    expect(html).toContain('data-testid="finances-report-total-personal"');
    expect(html).toContain("100,00");
    expect(html).toContain('data-testid="finances-report-total-income"');
    expect(html).toContain('data-testid="finances-report-total-work"');
    expect(html).toContain('data-testid="finances-report-total-banca"');
    expect(html).toContain('data-testid="finances-report-total-internal"');
    // The order of the blocks is consumption, work, banca and internal;
    // income has its own block.
    expect(html.indexOf('data-testid="finances-report-work"')).toBeLessThan(
      html.indexOf('data-testid="finances-report-banca"'),
    );
    expect(html.indexOf('data-testid="finances-report-banca"')).toBeLessThan(
      html.indexOf('data-testid="finances-report-internal"'),
    );
    expect(html).toContain("Alimentación");
    expect(html).toContain("Familia y educación");
    expect(html).toContain('data-testid="finances-report-envelope-none"');
    expect(html).toContain("Sin sobre");
    expect(html).toContain('data-testid="finances-report-yearly"');
    expect(html).toContain('data-testid="finances-report-yearly-none"');
    expect(html).toContain('data-testid="finances-report-beneficiary-children"');
    expect(html).toContain("Hijos");
    expect(html).toContain("Devoluciones y reembolsos");
    expect(html).toContain("/panel/finances/report?categories=food&amp;year=2026&amp;detail=food");
    expect(html).toContain("/panel/finances/report?categories=family&amp;year=2026&amp;detail=family");
  });

  it("shows the budgets summary read-only with a link to the Presupuestos tab", () => {
    const html = renderToStaticMarkup(
      screen({
        accountId: "acc-1",
        bankAccountId: "bank-2",
        budgets: budgetsFixture,
      }),
    );
    expect(html).toContain('data-testid="finances-budgets-summary"');
    expect(html).toContain("Presupuestos mensuales");
    expect(html).toContain('data-testid="finances-budget-summary-row-food"');
    expect(html).toContain('data-testid="finances-budget-summary-row-leisure"');
    expect(html).toContain('data-status="warning"');
    expect(html).toContain('data-status="exceeded"');
    expect(html).toContain('aria-valuenow="85"');
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain("Aviso");
    expect(html).toContain("Superado");
    expect(html).toContain(
      'href="/panel/finances/budgets?account=acc-1&amp;bank_account=bank-2&amp;budget_month=2026-12"',
    );
    expect(html).toContain("Ver presupuestos");
    // The report only summarises budgets: no management controls live here.
    expect(html).not.toContain('data-testid="finances-budget-add"');
    expect(html).not.toContain('data-testid="finances-budget-edit-food"');
    expect(html).not.toContain('data-testid="finances-budget-remove-food"');
    expect(html).not.toContain('data-testid="finances-budget-form"');
  });

  it("shows an empty budgets hint with the link in the report summary", () => {
    const html = renderToStaticMarkup(
      screen({ budgets: { ...budgetsFixture, budgets: [] } }),
    );
    expect(html).toContain('data-testid="finances-budgets-summary-empty"');
    expect(html).toContain("Aún no hay presupuestos.");
    expect(html).toContain('data-testid="finances-budgets-summary-link"');
    expect(html).toContain("Ver presupuestos");
  });

  it("keeps the selected group and bank account in detail and back links", () => {
    const html = renderToStaticMarkup(
      screen({
        detail: "food",
        filters: { categories: ["food"] },
        accountId: "acc-1",
        bankAccountId: "bank-2",
      }),
    );
    expect(html).toContain(
      'href="/panel/finances/report?account=acc-1&amp;bank_account=bank-2&amp;year=2026"',
    );
    expect(html).toContain('data-testid="finances-report-back"');
  });

  it("shows applied filters as removable chips", () => {
    const html = renderToStaticMarkup(
      screen({
        filters: {
          from: "2026-03-01",
          to: "2026-03-31",
          categories: ["food"],
          nature: "one_off",
          recurring: "no",
          cost_type: "variable",
          beneficiary: "children",
          reimbursable: "pending",
          envelope: "none",
        },
      }),
    );
    expect(html).toContain('data-testid="finances-report-filter-chips"');
    expect(html).toContain("Alimentación");
    expect(html).toContain("Naturaleza: Gasto ordinario");
    expect(html).toContain("Beneficiario: Hijos");
    expect(html).toContain("Reembolsable: Pendiente");
    expect(html).toContain("Sin sobre");
    expect(html).toContain("Quitar Alimentación");
  });

  it("drills into a category with its leaf subcategories and back navigation", () => {
    const html = renderToStaticMarkup(
      screen({
        filters: { categories: ["food"] },
        detail: "food",
      }),
    );
    expect(html).toContain("Detalle de la categoría: Alimentación");
    expect(html).toContain('data-testid="finances-report-back"');
    expect(html).toContain("/panel/finances/report?year=2026");
    expect(html).toContain('data-testid="finances-report-leaf-food.groceries"');
    expect(html).toContain('data-testid="finances-report-leaf-food.restaurants"');
    expect(html).toContain("Supermercado");
    expect(html).toContain("Restaurantes y bares");
    expect(html).not.toContain('data-testid="finances-report-category-food"');
  });

  it("links every leaf row to its leaf detail keeping the active filters and selection", () => {
    const html = renderToStaticMarkup(
      screen({
        filters: {
          from: "2026-02-01",
          to: "2026-02-28",
          categories: ["food"],
          nature: "one_off",
        },
        detail: "food",
        accountId: "acc-1",
        bankAccountId: "bank-2",
      }),
    );
    const expected = new URLSearchParams();
    expected.set("account", "acc-1");
    expected.set("bank_account", "bank-2");
    expected.set("from", "2026-02-01");
    expected.set("to", "2026-02-28");
    expected.set("categories", "food.groceries");
    expected.set("nature", "one_off");
    expected.set("year", "2026");
    expected.set("detail", "food.groceries");
    expect(html).toContain('data-testid="finances-report-leaf-link-food.groceries"');
    expect(html).toContain(
      `href="/panel/finances/report?${expected.toString().replace(/&/g, "&amp;")}"`,
    );
    expect(html).toContain('data-testid="finances-report-leaf-link-food.restaurants"');
    expect(html).toContain("detail=food.restaurants");
  });

  it("renders the leaf detail with parent share, count and back to the group detail", () => {
    const leafReport: FinancesReport = {
      ...report,
      personal_total_minor: 5000,
      category_groups: [
        {
          key: "food",
          label: "Alimentación",
          amount_minor: 5000,
          movement_count: 3,
          leaves: [
            {
              category_key: "food.groceries",
              label: "Supermercado",
              amount_minor: 5000,
              movement_count: 3,
            },
          ],
        },
      ],
      monthly_categories: [
        {
          month: "2026-01",
          total_minor: 5000,
          by_group: [{ key: "food", amount_minor: 5000, count: 3 }],
        },
      ],
    };
    const html = renderToStaticMarkup(
      screen({
        report: leafReport,
        filters: { categories: ["food.groceries"], nature: "one_off" },
        detail: "food.groceries",
        detailParentTotalMinor: 6000,
        accountId: "acc-1",
      }),
    );
    expect(html).toContain('data-testid="finances-report-leaf-detail"');
    expect(html).toContain('data-testid="finances-report-leaf-detail-icon-food.groceries"');
    expect(html).toContain("Supermercado");
    expect(html).toContain("Categoría: Alimentación");
    expect(html).toContain("50,00");
    expect(html).toContain("83,3");
    expect(html).toContain("3 movimientos");
    expect(html).toContain("Volver a Alimentación");
    // The monthly-trend legend names the drilled-in subcategory, not its parent group.
    const leafLegend = /data-testid="finances-report-monthly-legend"[\s\S]*?<\/ul>/.exec(html)?.[0] ?? "";
    expect(leafLegend).toContain("Supermercado");
    expect(leafLegend).not.toContain("Alimentación");
    const back = new URLSearchParams();
    back.set("account", "acc-1");
    back.set("categories", "food");
    back.set("nature", "one_off");
    back.set("year", "2026");
    back.set("detail", "food");
    expect(html).toContain(
      `href="/panel/finances/report?${back.toString().replace(/&/g, "&amp;")}"`,
    );
    // The filtered report body renders below the leaf detail, without another category list.
    expect(html).toContain('data-testid="finances-report-monthly-month-2026-01"');
    expect(html).not.toContain('data-testid="finances-report-category-food"');
    expect(html).not.toContain('data-testid="finances-report-category-detail"');
  });

  it("offers the common filter modal with the grouped catalogue and select all", () => {
    const html = renderToStaticMarkup(screen());
    expect(html).toContain('id="finances-report-filters-title"');
    expect(html).toContain('data-testid="finances-report-filter-date-range-trigger"');
    expect(html).toContain('data-testid="finances-report-filter-concept"');
    expect(html).toContain("Seleccionar todo");
    expect(html).toContain('aria-label="Seleccionar todo Alimentación"');
    expect(html).toContain("Supermercado");
    expect(html).toContain('id="finances-report-filter-nature"');
    expect(html).toContain('id="finances-report-filter-recurring"');
    expect(html).toContain('id="finances-report-filter-cost-type"');
    expect(html).toContain('id="finances-report-filter-beneficiary"');
    expect(html).toContain('id="finances-report-filter-reimbursable"');
    expect(html).toContain('id="finances-report-filter-envelope"');
  });

  it("shows the category colour tile and icon in the report rows and drill-down", () => {
    const html = renderToStaticMarkup(
      <FinancesReportScreen
        report={report}
        filters={emptyReportFilters()}
        period={{ from: "2026-01-01", to: "2026-12-31" }}
        year={2026}
        detail={null}
        catalogue={localizedCatalogue("es")}
        envelopes={[{ id: ENVELOPE, account_id: "acc", name: "Coche", color_slot: "teal" }]}
        exportHref="/api/v1/finances/report/export"
        defaultCurrency="EUR"
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain('data-testid="finances-report-category-icon-food"');
    expect(html).toContain('data-color-slot="amber"');
    expect(html).toContain('data-icon="utensils"');
    const detail = renderToStaticMarkup(
      <FinancesReportScreen
        report={report}
        filters={{ ...emptyReportFilters(), categories: ["food"] }}
        period={{ from: "2026-01-01", to: "2026-12-31" }}
        year={2026}
        detail="food"
        catalogue={localizedCatalogue("es")}
        envelopes={[{ id: ENVELOPE, account_id: "acc", name: "Coche", color_slot: "teal" }]}
        exportHref="/api/v1/finances/report/export"
        defaultCurrency="EUR"
        messages={messages}
        locale="es"
      />,
    );
    expect(detail).toContain('data-testid="finances-report-detail-icon-food"');
    expect(detail).toContain('data-testid="finances-report-leaf-icon-food.groceries"');
    expect(detail).toContain('data-icon="shopping-cart"');
  });

  it("orders category rows and leaves by magnitude and draws their share bars", () => {
    const html = renderToStaticMarkup(screen());
    expect(html.indexOf('data-testid="finances-report-category-row-food"')).toBeLessThan(
      html.indexOf('data-testid="finances-report-category-row-family"'),
    );
    // food 6000 of 10000 (60%), family 4000 (40%).
    expect(html).toMatch(
      /data-testid="finances-report-category-bar-food"[^>]*><span[^>]*style="width:60%"/,
    );
    expect(html).toMatch(
      /data-testid="finances-report-category-bar-family"[^>]*><span[^>]*style="width:40%"/,
    );

    const detail = renderToStaticMarkup(
      screen({ filters: { categories: ["food"] }, detail: "food" }),
    );
    expect(detail.indexOf('data-testid="finances-report-leaf-food.groceries"')).toBeLessThan(
      detail.indexOf('data-testid="finances-report-leaf-food.restaurants"'),
    );
    // groceries 5000 of 6000 (83%), restaurants 1000 (17%).
    expect(detail).toMatch(
      /data-testid="finances-report-leaf-bar-food.groceries"[^>]*><span[^>]*style="width:83%"/,
    );
    expect(detail).toMatch(
      /data-testid="finances-report-leaf-bar-food.restaurants"[^>]*><span[^>]*style="width:17%"/,
    );
  });

  it("shows the attribute breakdowns with localized labels and shares plus the envelope hint", () => {
    const html = renderToStaticMarkup(screen());
    expect(html).toContain("Gasto por tipo de coste");
    expect(html).toContain("Gasto por naturaleza");
    expect(html).toContain("Gasto por recurrencia");
    expect(html).toContain("Gasto por reembolsable");
    expect(html).toContain('data-testid="finances-report-attribute-cost-type-fixed"');
    expect(html).toContain("Fijo");
    expect(html).toContain("Sin definir");
    expect(html).toContain("70%");
    expect(html).toMatch(
      /data-testid="finances-report-attribute-bar-cost-type-fixed"[^>]*><span[^>]*style="width:70%"/,
    );
    expect(html).toContain('data-testid="finances-report-envelope-hint"');
    expect(html).toContain("huchas opcionales");
  });

  it("renders the monthly category evolution with stacked bars, legend, accessible labels and data table", () => {
    const html = renderToStaticMarkup(screen());
    expect(html).toContain('data-testid="finances-report-monthly"');
    expect(html).toContain("Evolución mensual");
    expect(html).toContain('data-testid="finances-report-monthly-month-2026-01"');
    // Y-axis ticks, gridlines and the interactive detail region are present.
    expect(html).toContain('data-testid="finances-report-monthly-axis"');
    expect(html).toContain('data-testid="finances-report-monthly-axis-0"');
    expect(html).toContain('aria-controls="finances-report-monthly-detail"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("Toca un mes para ver su importe.");
    expect(html).toContain('data-testid="finances-report-monthly-segment-2026-01-food"');
    expect(html).toContain('data-testid="finances-report-monthly-month-2026-02"');
    expect(html).toContain('data-testid="finances-report-monthly-segment-2026-02-family"');
    // Zero-total months keep their column and label.
    expect(html).toContain('data-testid="finances-report-monthly-month-2026-03"');
    // The month bar is described for screen readers with month, total and segments.
    expect(html).toContain('aria-label="enero de 2026: 60,00');
    expect(html).toContain("Alimentación 60,00");
    expect(html).toContain('data-testid="finances-report-monthly-legend"');
    expect(html).toContain("Alimentación");
    expect(html).toContain("Familia y educación");
    expect(html).toContain("Ver datos mensuales");
    expect(html).toContain('data-testid="finances-report-monthly-row-2026-01"');
    // Segment colours come from the catalogue group palette.
    expect(html).toMatch(/fin-slot-amber[^>]*data-testid="finances-report-monthly-segment-2026-01-food"|data-testid="finances-report-monthly-segment-2026-01-food"[^>]*fin-slot-amber/);
  });

  it("shows the monthly empty state when there are no months or only zero totals", () => {
    const empty = renderToStaticMarkup(
      screen({ report: { ...report, monthly_categories: [] } }),
    );
    expect(empty).toContain('data-testid="finances-report-monthly-empty"');
    expect(empty).toContain("No hay gasto en este periodo.");
    expect(empty).not.toContain('data-testid="finances-report-monthly-month-');

    const zeros = renderToStaticMarkup(
      screen({
        report: {
          ...report,
          monthly_categories: [{ month: "2026-01", total_minor: 0, by_group: [] }],
        },
      }),
    );
    expect(zeros).toContain('data-testid="finances-report-monthly-empty"');
  });
});
