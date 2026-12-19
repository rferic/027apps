import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { AccountReport } from "@027apps/finances/report.js";
import { financesReportLabels } from "@/lib/app/finances-labels";
import { financesCategoryGroups } from "@/lib/app/finances-report";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { FinancesReportView } from "./report-view";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const REPORT: AccountReport = {
  account_id: ACCOUNT,
  currency: "EUR",
  from: "2026-01-01",
  to: "2026-12-31",
  year: 2026,
  personal_total_minor: 137232,
  income_minor: 248000,
  transfers_minor: 30000,
  by_envelope: [
    { key: ENVELOPE, amount_minor: 18270, count: 2 },
    { key: "none", amount_minor: 118962, count: 5 },
  ],
  by_category: [{ key: "vehicle.fuel", amount_minor: 12000, count: 1 }],
  by_beneficiary: [{ key: "children", amount_minor: 7500, count: 2 }],
  yearly_envelopes: [
    {
      envelope_id: ENVELOPE,
      total_minor: 18270,
      months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 18270, 0],
    },
  ],
  monthly_categories: [
    {
      month: "2026-01",
      total_minor: 18270,
      by_group: [
        { key: "vehicle", amount_minor: 12000, count: 1 },
        { key: "home", amount_minor: 6270, count: 2 },
      ],
    },
    { month: "2026-02", total_minor: 0, by_group: [] },
  ],
  work: {
    total_minor: 1500,
    by_category: [{ key: "trabajo.meals", amount_minor: 1500, count: 1 }],
    reimbursable: { yes: 0, pending: 1500, no: 0 },
    refunds_minor: 1500,
  },
  savings: {
    total_minor: 30000,
    by_category: [{ key: "banca.savings", amount_minor: 30000, count: 1 }],
  },
};

function render(
  props: Partial<ComponentProps<typeof FinancesReportView>> = {},
): string {
  return renderToStaticMarkup(
    <FinancesReportView
      report={REPORT}
      catalogue={localizedCatalogue("en")}
      envelopes={[{ id: ENVELOPE, name: "Coche" }]}
      labels={financesReportLabels(pwaTranslator("en"))}
      locale="en"
      {...props}
    />,
  );
}

describe("FinancesReportView", () => {
  it("shows the personal total, the separate blocks and every grouping", () => {
    const html = render();
    expect(html).toContain("Personal spend");
    expect(html).toContain("€1,372.32");
    expect(html).toContain("€2,480.00");
    expect(html).toContain("€300.00");
    expect(html).toContain("€300.00");
    expect(html).toContain("€15.00");
    expect(html).toContain("Spend per envelope");
    expect(html).toContain("Coche");
    expect(html).toContain("No envelope");
    expect(html).toContain("Spend per category");
    expect(html).toContain("Vehicle");
    expect(html).toContain('data-testid="finances-pwa-report-category-icon-vehicle"');
    expect(html).toContain('data-icon="car"');
    expect(html).toContain('data-color-slot="orange"');
    expect(html).toContain("Spend per beneficiary");
    expect(html).toContain("Children");
  });

  it("links every category group to its drill-down detail", () => {
    const html = render({ categoryHref: (key) => `/app/finances/report?category=${key}` });
    expect(html).toContain('data-testid="finances-report-category-vehicle"');
    expect(html).toContain('href="/app/finances/report?category=vehicle"');
    expect(html).toContain("Vehicle");
  });

  it("renders the leaf subcategories with amounts and shares plus the filtered report and back link", () => {
    const catalogue = localizedCatalogue("en");
    const groups = financesCategoryGroups(catalogue, REPORT);
    const html = render({
      detail: {
        group: {
          ...groups[0]!,
          leaves: [
            { key: "vehicle.fuel", label: "Fuel", amount_minor: 9000, share: 0.75 },
            { key: "vehicle.maintenance", label: "Maintenance", amount_minor: 3000, share: 0.25 },
          ],
          amount_minor: 12000,
        },
        backHref: "/app/finances/report?from=2026-01-01&to=2026-12-31",
      },
    });
    expect(html).toContain("Back to report");
    expect(html).toContain('data-testid="finances-report-back"');
    expect(html).toContain("Subcategories");
    expect(html).toContain('data-testid="finances-report-leaf-vehicle.fuel"');
    expect(html).toContain('data-testid="finances-pwa-report-leaf-icon-vehicle.fuel"');
    expect(html).toContain('data-testid="finances-pwa-report-detail-icon-vehicle"');
    expect(html).toContain("Fuel");
    expect(html).toContain("€90.00");
    expect(html).toContain("75%");
    expect(html).toContain("Maintenance");
    expect(html).toContain("25%");
    // The report filtered to the category keeps its blocks but hides the group list.
    expect(html).not.toContain('data-testid="finances-report-category-vehicle"');
    expect(html).toContain("Spend per envelope");
    expect(html).toContain("Work block");
  });

  it("links group detail leaves to the leaf detail and renders the leaf detail with back to the group", () => {
    const catalogue = localizedCatalogue("en");
    const groups = financesCategoryGroups(catalogue, REPORT);
    const detail = render({
      detail: {
        group: {
          ...groups[0]!,
          leaves: [
            { key: "vehicle.fuel", label: "Fuel", amount_minor: 9000, share: 0.75 },
            { key: "vehicle.maintenance", label: "Maintenance", amount_minor: 3000, share: 0.25 },
          ],
          amount_minor: 12000,
        },
        backHref: "/app/finances/report?from=2026-01-01&to=2026-12-31",
      },
      leafHref: (key) => `/app/finances/report?detail=${key}&categories=${key}`,
    });
    expect(detail).toContain('data-testid="finances-report-leaf-link-vehicle.fuel"');
    expect(detail).toContain(
      'href="/app/finances/report?detail=vehicle.fuel&amp;categories=vehicle.fuel"',
    );
    expect(detail).toContain("Back to report");

    const leafHtml = render({
      report: {
        ...REPORT,
        personal_total_minor: 9000,
        by_category: [{ key: "vehicle.fuel", amount_minor: 9000, count: 3 }],
      },
      detailLeaf: {
        key: "vehicle.fuel",
        label: "Fuel",
        groupKey: "vehicle",
        groupLabel: "Vehicle",
        amountMinor: 9000,
        share: 0.75,
        movementCount: 3,
        backHref: "/app/finances/report?category=vehicle",
      },
    });
    expect(leafHtml).toContain('data-testid="finances-report-leaf-detail"');
    expect(leafHtml).toContain('data-testid="finances-pwa-report-leaf-detail-icon-vehicle.fuel"');
    expect(leafHtml).toContain('data-testid="finances-report-leaf-group"');
    expect(leafHtml).toContain("Vehicle");
    expect(leafHtml).toContain("€90.00");
    expect(leafHtml).toContain("75%");
    expect(leafHtml).toContain("3 movements");
    expect(leafHtml).toContain('href="/app/finances/report?category=vehicle"');
    expect(leafHtml).toContain("Back to Vehicle");
    // The report filtered to the leaf renders below and the category list is hidden.
    expect(leafHtml).toContain('data-testid="finances-report-monthly"');
    expect(leafHtml).toContain("Spend per envelope");
    expect(leafHtml).not.toContain('data-testid="finances-report-category-vehicle"');
    // The monthly-trend legend uses the leaf name instead of the parent group.
    const leafLegend = /data-testid="finances-report-monthly-legend"[\s\S]*?<\/ul>/.exec(leafHtml)?.[0] ?? "";
    expect(leafLegend).toContain("Fuel");
    expect(leafLegend).not.toContain("Vehicle");
  });

  it("renders twelve monthly buckets per envelope in the yearly block and the work breakdown", () => {
    const html = render();
    expect(html).toContain("Yearly cost per envelope · 2026");
    expect((html.match(/app-fin-year-col/g) ?? []).length).toBe(12);
    expect(html).toContain("€182.70");
    // Each envelope carries its 0..max axis and interactive month buttons.
    expect(html).toContain(`data-testid="finances-report-yearly-axis-${ENVELOPE}"`);
    expect(html).toContain("€0");
    expect(html).toContain("€200");
    expect(html).toContain(`data-testid="finances-report-yearly-month-${ENVELOPE}-10"`);
    expect(html).toContain('aria-label="November 2026: €182.70"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain(`aria-controls="finances-year-detail-${ENVELOPE}"`);
    expect(html).toContain("Tap a month to see its amount.");
    expect(html).toContain("Work block");
    expect(html).toContain("Meals");
    expect(html).toContain("Reimbursable advance");
    expect(html).toContain("Pending reimbursement");
    expect(html).toContain("Work cost");
    expect(html).toContain("Refunds received");
    expect(html).toContain("€15.00");
  });

  it("draws each category and leaf bar at its real share, not relative to the top row", () => {
    const html = render({
      report: {
        ...REPORT,
        personal_total_minor: 10000,
        by_category: [
          { key: "vehicle.fuel", amount_minor: 6000, count: 1 },
          { key: "vehicle.maintenance", amount_minor: 2000, count: 1 },
          { key: "food.groceries", amount_minor: 2000, count: 1 },
        ],
      },
    });
    // Vehicle is 8000 of 10000 (80%), food 2000 of 10000 (20%).
    expect(html).toMatch(
      /data-testid="finances-report-category-bar-vehicle"[^>]*><span[^>]*style="width:80%"/,
    );
    expect(html).toMatch(
      /data-testid="finances-report-category-bar-food"[^>]*><span[^>]*style="width:20%"/,
    );

    const catalogue = localizedCatalogue("en");
    const groups = financesCategoryGroups(catalogue, {
      ...REPORT,
      personal_total_minor: 10000,
      by_category: [
        { key: "vehicle.fuel", amount_minor: 6000, count: 1 },
        { key: "vehicle.maintenance", amount_minor: 2000, count: 1 },
        { key: "food.groceries", amount_minor: 2000, count: 1 },
      ],
    });
    const detail = render({
      detail: {
        group: groups[0]!,
        backHref: "/app/finances/report",
      },
    });
    // Fuel is 6000 of vehicle's 8000 (75%), maintenance 25%.
    expect(detail).toMatch(
      /data-testid="finances-report-leaf-bar-vehicle.fuel"[^>]*><span[^>]*style="width:75%"/,
    );
    expect(detail).toMatch(
      /data-testid="finances-report-leaf-bar-vehicle.maintenance"[^>]*><span[^>]*style="width:25%"/,
    );
  });

  it("renders the attribute breakdowns with localized labels, shares and bars, plus the envelope hint", () => {
    const html = render({
      report: {
        ...REPORT,
        personal_total_minor: 10000,
        by_cost_type: [
          { key: "fixed", amount_minor: 8000, count: 2 },
          { key: "none", amount_minor: 2000, count: 1 },
        ],
        by_nature: [
          { key: "subscription", amount_minor: 10000, count: 1 },
          { key: "refund", amount_minor: -1000, count: 1 },
        ],
        by_recurring: [{ key: "yes", amount_minor: 10000, count: 1 }],
        by_reimbursable: [{ key: "no", amount_minor: 10000, count: 1 }],
      },
    });
    expect(html).toContain("Spending by cost type");
    expect(html).toContain("Spending by nature");
    expect(html).toContain("Spending by recurrence");
    expect(html).toContain("Spending by reimbursable");
    expect(html).toContain('data-testid="finances-report-attribute-cost-type-fixed"');
    expect(html).toContain("Fixed");
    expect(html).toContain("Not set");
    expect(html).toContain("80%");
    expect(html).toMatch(
      /data-testid="finances-report-attribute-bar-cost-type-fixed"[^>]*><span[^>]*style="width:80%"/,
    );
    // A net refund row keeps its displayed share and fills by magnitude with
    // the negative style.
    expect(html).toContain('data-testid="finances-report-attribute-nature-refund"');
    expect(html).toContain("app-fin-bar-fill-negative");
    expect(html).toContain('data-testid="finances-report-envelope-hint"');
    expect(html).toContain("optional budget pots");
  });

  it("renders the monthly category evolution with stacked bars, legend and accessible data", () => {
    const html = render();
    expect(html).toContain('data-testid="finances-report-monthly"');
    expect(html).toContain("Monthly trend");
    expect(html).toContain("Personal spending per month, stacked by category group.");
    expect(html).toContain('data-testid="finances-report-monthly-month-2026-01"');
    // The monthly chart has a y-axis with compact tick labels and a detail region.
    expect(html).toContain('data-testid="finances-report-monthly-axis"');
    expect(html).toContain('data-testid="finances-report-monthly-axis-0"');
    expect(html).toContain('aria-label="Amount axis: €200"');
    expect(html).toContain('aria-controls="finances-report-monthly-detail"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("Tap a month to see its amount.");
    expect(html).toContain('data-testid="finances-report-monthly-segment-2026-01-vehicle"');
    expect(html).toContain('data-testid="finances-report-monthly-segment-2026-01-home"');
    expect(html).toContain('data-testid="finances-report-monthly-month-2026-02"');
    expect(html).toContain('aria-label="January 2026: €182.70');
    expect(html).toContain('data-testid="finances-report-monthly-legend"');
    expect(html).toContain("Vehicle");
    expect(html).toContain("Home");
    expect(html).toContain("View monthly data");
    expect(html).toContain('data-testid="finances-report-monthly-row-2026-01"');
    // The segments use the catalogue group colour slots.
    expect(html).toMatch(/fin-slot-orange[^>]*data-testid="finances-report-monthly-segment-2026-01-vehicle"|data-testid="finances-report-monthly-segment-2026-01-vehicle"[^>]*fin-slot-orange/);
  });

  it("shows the monthly empty state when the report has no months", () => {
    const html = render({
      report: { ...REPORT, monthly_categories: [] },
    });
    expect(html).toContain('data-testid="finances-report-monthly-empty"');
    expect(html).toContain("No movements in this period.");
    expect(html).not.toContain('data-testid="finances-report-monthly-month-');
  });

  it("shows the empty state for an empty period", () => {
    const html = renderToStaticMarkup(
      <FinancesReportView
        report={{
          ...REPORT,
          personal_total_minor: 0,
          by_envelope: [],
          by_category: [],
          by_beneficiary: [],
          yearly_envelopes: [],
          work: { total_minor: 0, by_category: [], reimbursable: { yes: 0, pending: 0, no: 0 }, refunds_minor: 0 },
          savings: { total_minor: 0, by_category: [] },
        }}
        catalogue={localizedCatalogue("en")}
        envelopes={[]}
        labels={financesReportLabels(pwaTranslator("en"))}
        locale="en"
      />,
    );
    expect(html).toContain("No movements in this period.");
  });
});
