import { describe, expect, it } from "vitest";
import type { GroupSummary } from "@027apps/owe-no/domain/summary.js";
import { summaryReport } from "./owe-summary";
import type { Translator } from "./types";

/** The English catalog is the key itself; these tests only need placeholders. */
const tr: Translator = (text, params) =>
  params
    ? text.replace(/\{(\w+)\}/g, (match, name: string) => String(params[name] ?? match))
    : text;

function summary(overrides: Partial<GroupSummary> = {}): GroupSummary {
  return {
    month_total: 10000,
    previous_month_total: 8000,
    expenses_total: 30000,
    payments_total: 0,
    category_totals: [
      { name: "Comida", total: 6000 },
      { name: "Transporte", total: 4000 },
    ],
    category_history: [
      { name: "Comida", total: 20000 },
      { name: "Transporte", total: 10000 },
    ],
    people_totals: [
      { member_id: "m-ana", name: "Ana", paid: 10000, consumed: 4000 },
      { member_id: "m-luis", name: "Luis", paid: 0, consumed: 6000 },
    ],
    months: [
      { month: "2026-07", total: 5000, categories: [] },
      { month: "2026-08", total: 0, categories: [] },
      { month: "2026-09", total: 7000, categories: [{ name: "Comida", total: 7000 }] },
      { month: "2026-10", total: 8000, categories: [] },
      { month: "2026-11", total: 8000, categories: [] },
      { month: "2026-12", total: 10000, categories: [{ name: "Comida", total: 6000 }] },
    ],
    first_movement_on: "2026-07-01",
    ...overrides,
  };
}

function report(
  data: GroupSummary,
  balances: [string, number][],
  locale: "en" | "es" = "en",
) {
  return summaryReport({
    summary: data,
    balances: new Map(balances),
    currency: "EUR",
    locale,
    tr,
  });
}

describe("summaryReport", () => {
  it("takes each person's net from the balances, so the row and the tab add up", () => {
    const output = report(summary(), [
      ["m-ana", 1200],
      ["m-luis", -1200],
    ]);

    expect(output.people.map((person) => person.net)).toEqual([1200, -1200]);
    expect(output.people.map((person) => person.netLabel)).toEqual(["+€12.00", "−€12.00"]);
    expect(output.people.map((person) => person.tone)).toEqual(["positive", "negative"]);

    const rowTotal = output.people.reduce((total, person) => total + person.net, 0);
    const balanceTotal = 1200 + -1200;
    expect(rowTotal).toBe(balanceTotal);
  });

  it("keeps the server's month total, equal to the sum of its categories", () => {
    const output = report(summary(), [["m-ana", 0], ["m-luis", 0]]);

    expect(output.monthTotalLabel).toBe("€100.00");
    expect(output.deltaPercent).toBe(25);
    const categoriesTotal = output.categories.reduce(
      (total, category) => total + category.amount,
      0,
    );
    expect(categoriesTotal).toBe(10000);
  });

  it("leaves a category without expenses out instead of drawing a zero", () => {
    const output = report(
      summary({
        category_totals: [
          { name: "Comida", total: 6000 },
          { name: "Transporte", total: 4000 },
          { name: "Sin gastos", total: 0 },
        ],
        category_history: [{ name: "Sin gastos", total: 0 }],
      }),
      [["m-ana", 0]],
    );

    expect(output.categories.map((category) => category.name)).toEqual([
      "Comida",
      "Transporte",
    ]);
    expect(output.historyCategories).toEqual([]);
  });

  it("names an uncategorized spend instead of leaving a blank row", () => {
    const output = report(
      summary({ category_totals: [{ name: "", total: 10000 }], month_total: 10000 }),
      [],
    );

    expect(output.categories[0]).toMatchObject({ key: "none", name: "No category" });
  });

  it("words the six months and the first-month case in the request language", () => {
    const english = report(summary(), [], "en");
    expect(english.months.map((month) => month.label)).toEqual([
      "JUL",
      "AUG",
      "SEP",
      "OCT",
      "NOV",
      "DEC",
    ]);
    expect(english.months[1].fraction).toBe(0);
    expect(english.months[0].amountLabel).toBe("€50.00");
    expect(english.months[3].breakdown).toEqual([]);

    const firstMonth = report(summary({ previous_month_total: 0 }), []);
    expect(firstMonth.deltaPercent).toBeNull();
  });
});
