// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { FinancesReport } from "@027apps/finances/report.js";
import { emptyReportFilters } from "@027apps/finances/report-query.js";
import { FinancesReportScreen } from "./report-screen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const messages = JSON.parse(
  readFileSync(resolve(process.cwd(), "../../packages/finances/locales/es.json"), "utf8"),
) as TranslationMap;

const report: FinancesReport = {
  from: "2026-01-01",
  to: "2026-12-31",
  group_by: "category",
  personal_total_minor: 10000,
  groups: [],
  category_groups: [],
  envelopes: [],
  beneficiaries: [],
  by_cost_type: [],
  by_nature: [],
  by_recurring: [],
  by_reimbursable: [],
  yearly: {
    year: 2026,
    from: "2026-01-01",
    to: "2026-12-31",
    envelopes: [],
  },
  work: {
    total_minor: 0,
    by_category: [],
    by_reimbursable: [],
  },
  banca: { total_minor: 0, by_category: [] },
  income: { total_minor: 0, by_category: [] },
  internal: { total_minor: 0, by_category: [] },
  monthly_categories: [
    {
      month: "2026-01",
      total_minor: 6000,
      by_group: [{ key: "food", amount_minor: 6000, count: 2 }],
    },
    { month: "2026-02", total_minor: 0, by_group: [] },
  ],
  currencies: ["EUR"],
};

let container: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  const element: ReactElement = (
    <FinancesReportScreen
      report={report}
      accountId={null}
      bankAccountId={null}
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
    />
  );
  act(() => root?.render(element));
});

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
    root = null;
  }
  container?.remove();
  container = null;
  document.body.innerHTML = "";
});

function byTestId(testId: string): HTMLElement {
  const node = container?.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  if (!node) throw new Error(`missing test id ${testId}`);
  return node;
}

function normalize(text: string | null | undefined): string {
  return (text ?? "").replace(/\u00a0/g, " ");
}

function click(element: HTMLElement) {
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

describe("FinancesReportScreen monthly trend interactions", () => {
  it("shows axis ticks, pins a month detail with total and segment, and clears with Escape", () => {
    const axis = byTestId("finances-report-monthly-axis");
    expect(normalize(axis.textContent)).toContain("0 €");
    expect(normalize(axis.textContent)).toContain("60 €");

    const month = byTestId("finances-report-monthly-month-2026-01");
    expect(month.tagName).toBe("BUTTON");
    expect(month.getAttribute("aria-pressed")).toBe("false");
    expect(byTestId("finances-report-monthly-detail").textContent).toContain(
      "Toca un mes para ver su importe.",
    );

    click(month);
    expect(month.getAttribute("aria-pressed")).toBe("true");
    expect(byTestId("finances-report-monthly-detail-title").textContent).toContain("enero");
    expect(normalize(byTestId("finances-report-monthly-detail-total").textContent)).toContain(
      "60,00 €",
    );
    expect(
      normalize(byTestId("finances-report-monthly-detail-segment-food").textContent),
    ).toContain("60,00 €");

    act(() => {
      month.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(month.getAttribute("aria-pressed")).toBe("false");
    expect(byTestId("finances-report-monthly-detail").textContent).toContain(
      "Toca un mes para ver su importe.",
    );

    // Re-pin and clear through the close action.
    click(month);
    click(byTestId("finances-report-monthly-detail-close"));
    expect(month.getAttribute("aria-pressed")).toBe("false");
  });

  it("previews a month on focus and clears on blur", () => {
    const month = byTestId("finances-report-monthly-month-2026-01");
    act(() => month.focus());
    expect(byTestId("finances-report-monthly-detail").textContent).toContain("enero");
    act(() => month.blur());
    expect(byTestId("finances-report-monthly-detail").textContent).toContain(
      "Toca un mes para ver su importe.",
    );
  });
});
