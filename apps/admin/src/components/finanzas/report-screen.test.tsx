import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finanzas/catalogue.js";
import type { FinancesReport } from "@027apps/finanzas/report.js";
import {
  emptyReportFilters,
  type FinanzasReportFilters,
} from "@027apps/finanzas/report-query.js";
import { FinanzasReportScreen } from "./report-screen";

const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const messages = JSON.parse(
  readFileSync(
    new URL("../../../../../packages/finanzas/locales/es.json", import.meta.url),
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
        label: "Traspaso entre cuentas",
        amount_minor: -10000,
        movement_count: 1,
      },
    ],
  },
  currencies: ["EUR"],
};

function screen(
  overrides: {
    filters?: Partial<FinanzasReportFilters>;
    detail?: string | null;
    exportHref?: string;
  } = {},
) {
  return (
    <FinanzasReportScreen
      report={report}
      filters={{ ...emptyReportFilters(), ...overrides.filters }}
      period={{ from: "2026-01-01", to: "2026-12-31" }}
      year={2026}
      detail={overrides.detail ?? null}
      catalogue={localizedCatalogue("es")}
      envelopes={[{ id: ENVELOPE, account_id: "acc", name: "Coche", color_slot: "teal" }]}
      exportHref={
        overrides.exportHref ??
        "/api/v1/finances/report/export?from=2026-01-01&to=2026-12-31&group_by=category&year=2026"
      }
      defaultCurrency="EUR"
      messages={messages}
      locale="es"
    />
  );
}

describe("Finances report screen", () => {
  it("renders every section with transparent blocks and the CSV export link", () => {
    const html = renderToStaticMarkup(screen());
    expect(html).toContain("Informe");
    expect(html).toContain("Periodo");
    expect(html).toContain('data-testid="finanzas-report-period"');
    expect(html).toContain('data-testid="finanzas-report-export"');
    expect(html).toContain("/api/v1/finances/report/export?from=2026-01-01&amp;to=2026-12-31");
    expect(html).toContain('data-testid="finanzas-report-open-filters"');
    expect(html).toContain('data-testid="finanzas-report-total-personal"');
    expect(html).toContain("100,00");
    expect(html).toContain('data-testid="finanzas-report-total-income"');
    expect(html).toContain('data-testid="finanzas-report-total-work"');
    expect(html).toContain('data-testid="finanzas-report-total-banca"');
    expect(html).toContain('data-testid="finanzas-report-total-internal"');
    // The order of the blocks is consumption, work, banca and internal;
    // income has its own block.
    expect(html.indexOf('data-testid="finanzas-report-work"')).toBeLessThan(
      html.indexOf('data-testid="finanzas-report-banca"'),
    );
    expect(html.indexOf('data-testid="finanzas-report-banca"')).toBeLessThan(
      html.indexOf('data-testid="finanzas-report-internal"'),
    );
    expect(html).toContain("Alimentación");
    expect(html).toContain("Familia y educación");
    expect(html).toContain('data-testid="finanzas-report-envelope-none"');
    expect(html).toContain("Sin sobre");
    expect(html).toContain('data-testid="finanzas-report-yearly"');
    expect(html).toContain('data-testid="finanzas-report-yearly-none"');
    expect(html).toContain('data-testid="finanzas-report-beneficiary-children"');
    expect(html).toContain("Hijos");
    expect(html).toContain("Devoluciones y reembolsos");
    expect(html).toContain("/panel/finanzas/report?categories=food&amp;year=2026&amp;detail=food");
    expect(html).toContain("/panel/finanzas/report?categories=family&amp;year=2026&amp;detail=family");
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
    expect(html).toContain('data-testid="finanzas-report-filter-chips"');
    expect(html).toContain("Alimentación");
    expect(html).toContain("Naturaleza: Puntual");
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
    expect(html).toContain('data-testid="finanzas-report-back"');
    expect(html).toContain("/panel/finanzas/report?year=2026");
    expect(html).toContain('data-testid="finanzas-report-leaf-food.groceries"');
    expect(html).toContain('data-testid="finanzas-report-leaf-food.restaurants"');
    expect(html).toContain("Supermercado");
    expect(html).toContain("Restaurantes y bares");
    expect(html).not.toContain('data-testid="finanzas-report-category-food"');
  });

  it("offers the common filter modal with the grouped catalogue and select all", () => {
    const html = renderToStaticMarkup(screen());
    expect(html).toContain('id="finanzas-report-filters-title"');
    expect(html).toContain('id="finanzas-report-filter-from"');
    expect(html).toContain('id="finanzas-report-filter-to"');
    expect(html).toContain("Seleccionar todo");
    expect(html).toContain('aria-label="Seleccionar todo Alimentación"');
    expect(html).toContain("Supermercado");
    expect(html).toContain('id="finanzas-report-filter-nature"');
    expect(html).toContain('id="finanzas-report-filter-recurring"');
    expect(html).toContain('id="finanzas-report-filter-cost-type"');
    expect(html).toContain('id="finanzas-report-filter-beneficiary"');
    expect(html).toContain('id="finanzas-report-filter-reimbursable"');
    expect(html).toContain('id="finanzas-report-filter-envelope"');
  });
});
