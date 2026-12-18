// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { AccountReport } from "@027apps/finances/report.js";
import { financesReportLabels } from "@/lib/app/finances-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { FinancesReportView } from "./report-view";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const REPORT: AccountReport = {
  account_id: "11111111-1111-4111-8111-111111111111",
  currency: "EUR",
  from: "2026-01-01",
  to: "2026-12-31",
  year: 2026,
  personal_total_minor: 137232,
  income_minor: 248000,
  transfers_minor: 30000,
  by_envelope: [],
  by_category: [],
  by_beneficiary: [],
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
    total_minor: 0,
    by_category: [],
    reimbursable: { yes: 0, pending: 0, no: 0 },
    refunds_minor: 0,
  },
  savings: { total_minor: 0, by_category: [] },
};

let container: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  const element: ReactElement = (
    <FinancesReportView
      report={REPORT}
      catalogue={localizedCatalogue("en")}
      envelopes={[{ id: ENVELOPE, name: "Coche" }]}
      labels={financesReportLabels(pwaTranslator("en"))}
      locale="en"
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

function click(element: HTMLElement) {
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function pressEscape(element: HTMLElement) {
  act(() => {
    element.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
}

describe("FinancesReportView chart interactions", () => {
  it("shows the monthly y-axis and the selected month detail with total and segments", () => {
    const axis = byTestId("finances-report-monthly-axis");
    expect(axis.textContent?.replace(/\u00a0/g, " ")).toContain("€0");
    expect(axis.textContent?.replace(/\u00a0/g, " ")).toContain("€200");

    const month = byTestId("finances-report-monthly-month-2026-01");
    expect(month.tagName).toBe("BUTTON");
    expect(month.getAttribute("aria-pressed")).toBe("false");
    expect(byTestId("finances-report-monthly-detail").textContent).toContain(
      "Tap a month to see its amount.",
    );

    click(month);
    expect(month.getAttribute("aria-pressed")).toBe("true");
    const detail = byTestId("finances-report-monthly-detail");
    expect(detail.textContent).toContain("January 2026");
    expect(byTestId("finances-report-monthly-detail-total").textContent).toContain("€182.70");
    expect(byTestId("finances-report-monthly-detail-segment-vehicle").textContent).toContain(
      "€120.00",
    );
    expect(byTestId("finances-report-monthly-detail-segment-home").textContent).toContain(
      "€62.70",
    );

    // Tapping the selected month again clears it.
    click(month);
    expect(month.getAttribute("aria-pressed")).toBe("false");
    expect(byTestId("finances-report-monthly-detail").textContent).toContain(
      "Tap a month to see its amount.",
    );
  });

  it("previews a month on focus, pins on click and clears with Escape", () => {
    const month = byTestId("finances-report-monthly-month-2026-01");
    act(() => month.focus());
    expect(byTestId("finances-report-monthly-detail").textContent).toContain("January 2026");
    act(() => month.blur());
    expect(byTestId("finances-report-monthly-detail").textContent).toContain(
      "Tap a month to see its amount.",
    );

    click(month);
    expect(month.getAttribute("aria-pressed")).toBe("true");
    pressEscape(month);
    expect(month.getAttribute("aria-pressed")).toBe("false");
    expect(byTestId("finances-report-monthly-detail").textContent).toContain(
      "Tap a month to see its amount.",
    );
  });

  it("shows the yearly envelope scale and month value on click and focus", () => {
    const axis = byTestId(`finances-report-yearly-axis-${ENVELOPE}`);
    expect(axis.textContent?.replace(/\u00a0/g, " ")).toContain("€0");
    expect(axis.textContent?.replace(/\u00a0/g, " ")).toContain("€200");

    const cell = byTestId(`finances-report-yearly-month-${ENVELOPE}-10`);
    expect(cell.tagName).toBe("BUTTON");
    expect(cell.getAttribute("aria-pressed")).toBe("false");
    expect(byTestId(`finances-report-yearly-selected-${ENVELOPE}`).textContent).toContain(
      "Tap a month to see its amount.",
    );

    click(cell);
    expect(cell.getAttribute("aria-pressed")).toBe("true");
    const detail = byTestId(`finances-report-yearly-selected-${ENVELOPE}`);
    expect(detail.textContent).toContain("November 2026");
    expect(detail.textContent).toContain("€182.70");
    expect(byTestId(`finances-report-yearly-clear-${ENVELOPE}`)).toBeTruthy();

    pressEscape(cell);
    expect(cell.getAttribute("aria-pressed")).toBe("false");
    expect(byTestId(`finances-report-yearly-selected-${ENVELOPE}`).textContent).toContain(
      "Tap a month to see its amount.",
    );

    act(() => cell.focus());
    expect(byTestId(`finances-report-yearly-selected-${ENVELOPE}`).textContent).toContain(
      "November 2026",
    );
    act(() => cell.blur());
    expect(byTestId(`finances-report-yearly-selected-${ENVELOPE}`).textContent).toContain(
      "Tap a month to see its amount.",
    );
  });
});
