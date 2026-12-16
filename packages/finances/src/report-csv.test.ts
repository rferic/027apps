import { describe, expect, it } from "vitest";
import type { FinancesReport } from "./report";
import { formatReportMoney, formatReportPercent, reportSharePercent, reportToCsv } from "./report-csv";

const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const report: FinancesReport = {
  from: "2026-01-01",
  to: "2026-12-31",
  group_by: "category",
  personal_total_minor: 10000,
  groups: [],
  category_groups: [
    {
      key: "food",
      label: "Food",
      amount_minor: 7000,
      movement_count: 2,
      leaves: [
        { category_key: "food.groceries", label: "Groceries", amount_minor: 5000, movement_count: 1 },
        { category_key: "food.cafes", label: "Cafés", amount_minor: 2000, movement_count: 1 }
      ]
    }
  ],
  envelopes: [
    { key: ENVELOPE, label: "Coche, \"familiar\"", amount_minor: 6000, movement_count: 1 },
    { key: null, label: "No envelope", amount_minor: 4000, movement_count: 1 }
  ],
  beneficiaries: [
    { key: "me", label: "me", amount_minor: 0, movement_count: 0 },
    { key: "partner", label: "partner", amount_minor: 0, movement_count: 0 },
    { key: "children", label: "children", amount_minor: 4000, movement_count: 1 },
    { key: "household", label: "household", amount_minor: 6000, movement_count: 1 },
    { key: "others", label: "others", amount_minor: 0, movement_count: 0 }
  ],
  yearly: {
    year: 2026,
    from: "2026-01-01",
    to: "2026-12-31",
    envelopes: [
      {
        key: ENVELOPE,
        label: "Coche, \"familiar\"",
        months: Array.from({ length: 12 }, (_, index) => ({
          month: `2026-${String(index + 1).padStart(2, "0")}`,
          amount_minor: index === 0 ? 6000 : 0,
          movement_count: index === 0 ? 1 : 0
        })),
        total_minor: 6000,
        movement_count: 1
      },
      {
        key: null,
        label: "No envelope",
        months: Array.from({ length: 12 }, (_, index) => ({
          month: `2026-${String(index + 1).padStart(2, "0")}`,
          amount_minor: index === 2 ? 4000 : 0,
          movement_count: index === 2 ? 1 : 0
        })),
        total_minor: 4000,
        movement_count: 1
      }
    ]
  },
  work: {
    total_minor: 3000,
    by_category: [
      { category_key: "trabajo.travel", label: "Travel", amount_minor: 3000, movement_count: 1 }
    ],
    by_reimbursable: [
      { reimbursable: "yes", amount_minor: 3000, movement_count: 1 },
      { reimbursable: "pending", amount_minor: 0, movement_count: 0 },
      { reimbursable: "no", amount_minor: 0, movement_count: 0 }
    ]
  },
  banca: {
    total_minor: 5000,
    by_category: [
      { category_key: "banca.savings", label: "Savings", amount_minor: 5000, movement_count: 1 }
    ]
  },
  income: {
    total_minor: 200000,
    by_category: [
      { category_key: "income.salary", label: "Salary", amount_minor: 200000, movement_count: 1 }
    ]
  },
  internal: {
    total_minor: -10000,
    by_category: [
      {
        category_key: "internal.transfer",
        label: "Transfer between accounts",
        amount_minor: -10000,
        movement_count: 1
      }
    ]
  },
  currencies: ["EUR"]
};

function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index]!;
    if (quoted) {
      if (char === '"' && csv[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  return rows;
}

describe("report CSV export", () => {
  const csv = reportToCsv(report, { locale: "en", currency: "EUR" });
  const [header, ...rows] = parseCsv(csv);
  const bySection = (section: string) =>
    rows.filter((entry) => entry[header!.indexOf("section")] === section);
  const cell = (entry: string[], column: string) => entry[header!.indexOf(column)];

  it("writes the stable columns and every figure of the report", () => {
    expect(header).toEqual([
      "section",
      "period",
      "year",
      "month",
      "group_key",
      "group_label",
      "category_key",
      "category_label",
      "envelope_id",
      "envelope_label",
      "beneficiary",
      "reimbursable",
      "label",
      "amount_minor",
      "amount",
      "share_percent"
    ]);
    expect(bySection("total").map((entry) => [cell(entry, "label"), cell(entry, "amount_minor")])).toEqual([
      ["Personal spending", "10000"],
      ["Work", "3000"],
      ["Banca", "5000"],
      ["Income", "200000"],
      ["Internal", "-10000"]
    ]);
    expect(bySection("category_group")).toHaveLength(1);
    expect(bySection("category_group").map((entry) => [
      cell(entry, "group_key"),
      cell(entry, "label"),
      cell(entry, "amount_minor")
    ])).toEqual([["food", "Food", "7000"]]);
    expect(bySection("category_leaf").map((entry) => [
      cell(entry, "category_key"),
      cell(entry, "category_label"),
      cell(entry, "amount_minor"),
      cell(entry, "share_percent")
    ])).toEqual([
      ["food.groceries", "Groceries", "5000", "50"],
      ["food.cafes", "Cafés", "2000", "20"]
    ]);
    expect(bySection("envelope").map((entry) => [
      cell(entry, "envelope_id"),
      cell(entry, "envelope_label"),
      cell(entry, "amount_minor")
    ])).toEqual([
      [ENVELOPE, 'Coche, "familiar"', "6000"],
      ["none", "No envelope", "4000"]
    ]);
    expect(bySection("beneficiary")).toHaveLength(5);
    expect(
      bySection("beneficiary").find((entry) => cell(entry, "beneficiary") === "children")?.[
        header!.indexOf("amount_minor")
      ]
    ).toBe("4000");
    expect(bySection("yearly_envelope")).toHaveLength(24);
    expect(
      bySection("yearly_envelope")
        .filter((entry) => cell(entry, "year") === "2026" && cell(entry, "envelope_label") === "Coche, \"familiar\"")
        .map((entry) => [cell(entry, "month"), cell(entry, "amount_minor")])
    ).toContainEqual(["2026-01", "6000"]);
    expect(bySection("yearly_envelope_total").map((entry) => [
      cell(entry, "envelope_label"),
      cell(entry, "amount_minor")
    ])).toEqual([
      ['Coche, "familiar"', "6000"],
      ["No envelope", "4000"]
    ]);
    expect(bySection("work_category").map((entry) => [
      cell(entry, "category_key"),
      cell(entry, "amount_minor")
    ])).toEqual([["trabajo.travel", "3000"]]);
    expect(bySection("work_reimbursable").map((entry) => [
      cell(entry, "reimbursable"),
      cell(entry, "amount_minor")
    ])).toEqual([
      ["yes", "3000"],
      ["pending", "0"],
      ["no", "0"]
    ]);
    expect(bySection("banca_category").map((entry) => cell(entry, "amount_minor"))).toEqual(["5000"]);
    expect(bySection("income_category").map((entry) => cell(entry, "amount_minor"))).toEqual(["200000"]);
    expect(bySection("internal_category").map((entry) => cell(entry, "amount_minor"))).toEqual(["-10000"]);
  });

  it("quotes commas and quotes, and formats amounts by locale and currency", () => {
    expect(csv).toContain('"Coche, ""familiar"""');
    expect(csv).toContain(formatReportMoney(10000, "EUR", "en"));
    expect(formatReportMoney(10000, "EUR", "es")).toMatch(/100,00/);
    expect(formatReportMoney(10000, "ZZZ", "en")).toContain("100.00");
    expect(formatReportMoney(10000, "ZZZ", "en")).toContain("ZZZ");
    expect(reportSharePercent(5000, 10000)).toBe(50);
    expect(reportSharePercent(250, 1000)).toBe(25);
    expect(reportSharePercent(500, 0)).toBe(0);
    expect(formatReportPercent(50, "es")).toBe("50%");
    expect(formatReportPercent(12.5, "en")).toBe("12.5%");
  });
});


describe("report CSV formula neutralisation", () => {
  it("prefixes formula triggers in text cells and leaves numeric amount cells intact", () => {
    const hostile: FinancesReport = {
      ...report,
      envelopes: [
        { key: ENVELOPE, label: '=HYPERLINK("http://evil","x")', amount_minor: 100, movement_count: 1 },
        { key: null, label: "+SUM(A1)", amount_minor: 200, movement_count: 1 },
      ],
    };
    const csv = reportToCsv(hostile, { locale: "en", currency: "EUR" });
    const [header, ...rows] = parseCsv(csv);
    const labelIndex = header!.indexOf("envelope_label");
    const sectionIndex = header!.indexOf("section");
    const envelopeRows = rows.filter((entry) => entry[sectionIndex] === "envelope");
    expect(envelopeRows.map((entry) => entry[labelIndex])).toContain(
      `'=HYPERLINK("http://evil","x")`,
    );
    expect(envelopeRows.map((entry) => entry[labelIndex])).toContain("'+SUM(A1)");
    const amountMinorIndex = header!.indexOf("amount_minor");
    const internalRow = rows.find((entry) => entry[sectionIndex] === "total" && entry[header!.indexOf("label")] === "Internal");
    expect(internalRow?.[amountMinorIndex]).toBe("-10000");
  });
});
