import { describe, expect, it } from "vitest";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { AccountReport } from "@027apps/finances/report.js";
import {
  financesActiveGroupLeaves,
  financesCategoryDetail,
  financesCategoryGroups,
  financesGroupLeaves,
  financesMonthlyTrendSeries,
  financesReportDetail,
} from "./finances-report";

function report(
  byCategory: AccountReport["by_category"],
  personalTotal = 100000,
): AccountReport {
  return {
    account_id: "11111111-1111-4111-8111-111111111111",
    currency: "EUR",
    from: "2026-01-01",
    to: "2026-12-31",
    year: 2026,
    personal_total_minor: personalTotal,
    income_minor: 0,
    transfers_minor: 0,
    by_envelope: [],
    by_category: byCategory,
    by_beneficiary: [],
    yearly_envelopes: [],
    work: { total_minor: 0, by_category: [], reimbursable: { yes: 0, pending: 0, no: 0 }, refunds_minor: 0 },
    savings: { total_minor: 0, by_category: [] },
  };
}

describe("Finances PWA category grouping", () => {
  const catalogue = localizedCatalogue("es");

  it("groups leaf totals by the localized closed catalogue with shares", () => {
    const groups = financesCategoryGroups(
      catalogue,
      report([
        { key: "vehicle.fuel", amount_minor: 60000, count: 3 },
        { key: "vehicle.maintenance", amount_minor: 20000, count: 1 },
        { key: "food.groceries", amount_minor: 20000, count: 2 },
      ]),
    );
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({
      key: "vehicle",
      label: "Vehículo",
      amount_minor: 80000,
    });
    expect(groups[0]!.share).toBeCloseTo(0.8);
    expect(groups[0]!.leaves).toEqual([
      { key: "vehicle.fuel", label: "Combustible", amount_minor: 60000, share: 0.75 },
      { key: "vehicle.maintenance", label: "Taller y mantenimiento", amount_minor: 20000, share: 0.25 },
    ]);
    expect(groups[1]).toMatchObject({
      key: "food",
      label: "Alimentación",
      amount_minor: 20000,
    });
    expect(groups[1]!.share).toBeCloseTo(0.2);
  });

  it("falls back safely for an unknown leaf and ignores zero totals", () => {
    expect(financesCategoryGroups(catalogue, report([], 0))).toEqual([]);
    const groups = financesCategoryGroups(
      catalogue,
      report([{ key: "unknown.thing", amount_minor: 1000, count: 1 }], 0),
    );
    expect(groups[0]).toMatchObject({ key: "unknown", label: "unknown", amount_minor: 1000 });
  });

  it("builds monthly trend series with one group order, positive stacking and an empty flag", () => {
    const series = financesMonthlyTrendSeries([
      {
        month: "2026-01",
        total_minor: 5000,
        by_group: [
          { key: "food", amount_minor: 3000, count: 1 },
          { key: "vehicle", amount_minor: 2000, count: 1 },
        ],
      },
      {
        month: "2026-02",
        total_minor: -500,
        by_group: [
          { key: "food", amount_minor: 4000, count: 1 },
          { key: "vehicle", amount_minor: -4500, count: 1 },
        ],
      },
      { month: "2026-03", total_minor: 0, by_group: [] },
    ]);
    expect(series.empty).toBe(false);
    expect(series.groups).toEqual([
      { key: "food", total_minor: 7000 },
      { key: "vehicle", total_minor: 2000 },
    ]);
    expect(series.max_stack_minor).toBe(5000);
    expect(series.months.map((month) => month.month)).toEqual([
      "2026-01",
      "2026-02",
      "2026-03",
    ]);
    expect(series.months[1]?.segments).toEqual([{ key: "food", amount_minor: 4000 }]);
    expect(series.months[1]?.stack_total_minor).toBe(4000);
    expect(financesMonthlyTrendSeries([]).empty).toBe(true);
    expect(
      financesMonthlyTrendSeries([
        { month: "2026-01", total_minor: 0, by_group: [] },
      ]).empty,
    ).toBe(true);
  });

  it("orders groups by absolute share and breaks ties by label", () => {
    const groups = financesCategoryGroups(
      catalogue,
      report([
        { key: "vehicle.fuel", amount_minor: 1000, count: 1 },
        { key: "vehicle.maintenance", amount_minor: 3000, count: 1 },
        { key: "food.groceries", amount_minor: -2500, count: 2 },
        { key: "food.cafes", amount_minor: 500, count: 1 },
      ]),
    );
    // vehicle 4000 leads; food nets -2000 (magnitude 2000) stays second.
    expect(groups.map((group) => group.key)).toEqual(["vehicle", "food"]);
    expect(groups[0]!.leaves.map((leaf) => leaf.key)).toEqual([
      "vehicle.maintenance",
      "vehicle.fuel",
    ]);
    expect(groups[1]!.leaves.map((leaf) => leaf.key)).toEqual([
      "food.groceries",
      "food.cafes",
    ]);
    // A net refund keeps its negative amount and magnitude ordering.
    const refundGroups = financesCategoryGroups(
      localizedCatalogue("en"),
      report([
        { key: "food.groceries", amount_minor: -3000, count: 2 },
        { key: "vehicle.fuel", amount_minor: 2000, count: 1 },
        { key: "food.cafes", amount_minor: 1000, count: 1 },
      ]),
    );
    const food = refundGroups.find((group) => group.key === "food")!;
    expect(food.amount_minor).toBe(-2000);
    expect(food.leaves.map((leaf) => leaf.key)).toEqual(["food.groceries", "food.cafes"]);
    expect(refundGroups.map((group) => group.key)).toEqual(["food", "vehicle"]);
  });

  it("builds a group detail with every leaf amount and share within the category", () => {
    const detail = financesCategoryDetail(
      localizedCatalogue("en"),
      "vehicle",
      report([
        { key: "vehicle.fuel", amount_minor: 7500, count: 1 },
        { key: "vehicle.maintenance", amount_minor: 2500, count: 1 },
      ]),
    );
    expect(detail).not.toBeNull();
    expect(detail!.label).toBe("Vehicle");
    expect(detail!.amount_minor).toBe(10000);
    const fuel = detail!.leaves.find((leaf) => leaf.key === "vehicle.fuel")!;
    expect(fuel).toMatchObject({ label: "Fuel", amount_minor: 7500 });
    expect(fuel.share).toBeCloseTo(0.75);
    const maintenance = detail!.leaves.find((leaf) => leaf.key === "vehicle.maintenance")!;
    expect(maintenance.share).toBeCloseTo(0.25);
    expect(detail!.leaves.find((leaf) => leaf.key === "vehicle.insurance")?.amount_minor).toBe(0);
  });

  it("narrows detail leaves to the active category filter and returns null for unknown groups", () => {
    expect(financesGroupLeaves(catalogue, "vehicle")).toContain("vehicle.fuel");
    expect(financesActiveGroupLeaves(catalogue, "vehicle", [])).toContain("vehicle.insurance");
    expect(financesActiveGroupLeaves(catalogue, "vehicle", ["vehicle.fuel"])).toEqual([
      "vehicle.fuel",
    ]);
    expect(financesActiveGroupLeaves(catalogue, "vehicle", ["food.groceries"])).toContain(
      "vehicle.fuel",
    );
    const detail = financesCategoryDetail(
      localizedCatalogue("en"),
      "vehicle",
      report([{ key: "vehicle.fuel", amount_minor: 7500, count: 1 }]),
      ["vehicle.fuel"],
    );
    expect(detail!.leaves).toEqual([
      { key: "vehicle.fuel", label: "Fuel", amount_minor: 7500, share: 1 },
    ]);
    expect(financesCategoryDetail(catalogue, "nope", report([]))).toBeNull();
  });

  it("resolves group and leaf detail keys while keeping the active-leaf rule", () => {
    expect(financesReportDetail(catalogue, "vehicle", [])).toEqual({
      kind: "group",
      detailKey: "vehicle",
      groupKey: "vehicle",
      categories: financesGroupLeaves(catalogue, "vehicle"),
    });
    expect(financesReportDetail(catalogue, "vehicle.fuel", [])).toEqual({
      kind: "leaf",
      detailKey: "vehicle.fuel",
      groupKey: "vehicle",
      categories: ["vehicle.fuel"],
    });
    expect(financesReportDetail(catalogue, "vehicle.fuel", ["vehicle.fuel"])).not.toBeNull();
    expect(financesReportDetail(catalogue, "vehicle.fuel", ["vehicle.insurance"])).toBeNull();
    expect(financesReportDetail(catalogue, "vehicle.fuel", ["food.groceries"])).not.toBeNull();
    expect(financesReportDetail(catalogue, "nope", [])).toBeNull();
    expect(financesReportDetail(catalogue, null, [])).toBeNull();
  });
});
