import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { localizedCatalogue } from "@027apps/finanzas/catalogue.js";
import type { AccountReport } from "@027apps/finanzas/report.js";
import { finanzasReportLabels } from "@/lib/app/finanzas-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { FinanzasReportView } from "./report-view";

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

function render(): string {
  return renderToStaticMarkup(
    <FinanzasReportView
      report={REPORT}
      catalogue={localizedCatalogue("en")}
      envelopes={[{ id: ENVELOPE, name: "Coche" }]}
      labels={finanzasReportLabels(pwaTranslator("en"))}
      locale="en"
    />,
  );
}

describe("FinanzasReportView", () => {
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
    expect(html).toContain("Fuel");
    expect(html).toContain("Spend per beneficiary");
    expect(html).toContain("Children");
  });

  it("renders twelve monthly buckets per envelope in the yearly block and the work breakdown", () => {
    const html = render();
    expect(html).toContain("Yearly cost per envelope · 2026");
    expect((html.match(/app-fin-year-col/g) ?? []).length).toBe(12);
    expect(html).toContain("€182.70");
    expect(html).toContain("Work block");
    expect(html).toContain("Meals");
    expect(html).toContain("Reimbursable advance");
    expect(html).toContain("Pending reimbursement");
    expect(html).toContain("Work cost");
    expect(html).toContain("Refunds received");
    expect(html).toContain("€15.00");
  });

  it("shows the empty state for an empty period", () => {
    const html = renderToStaticMarkup(
      <FinanzasReportView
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
        labels={finanzasReportLabels(pwaTranslator("en"))}
        locale="en"
      />,
    );
    expect(html).toContain("No movements in this period.");
  });
});
