import { describe, expect, it } from "vitest";
import { localizedCatalogue } from "@027apps/finanzas/catalogue.js";
import type { AccountReport } from "@027apps/finanzas/report.js";
import {
  finanzasActiveGroupLeaves,
  finanzasCategoryDetail,
  finanzasCategoryGroups,
  finanzasGroupLeaves,
} from "./finanzas-report";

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

describe("Finanzas PWA category grouping", () => {
  const catalogue = localizedCatalogue("es");

  it("groups leaf totals by the localized closed catalogue with shares", () => {
    const groups = finanzasCategoryGroups(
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
    expect(finanzasCategoryGroups(catalogue, report([], 0))).toEqual([]);
    const groups = finanzasCategoryGroups(
      catalogue,
      report([{ key: "unknown.thing", amount_minor: 1000, count: 1 }], 0),
    );
    expect(groups[0]).toMatchObject({ key: "unknown", label: "unknown", amount_minor: 1000 });
  });

  it("builds a group detail with every leaf amount and share within the category", () => {
    const detail = finanzasCategoryDetail(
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
    expect(finanzasGroupLeaves(catalogue, "vehicle")).toContain("vehicle.fuel");
    expect(finanzasActiveGroupLeaves(catalogue, "vehicle", [])).toContain("vehicle.insurance");
    expect(finanzasActiveGroupLeaves(catalogue, "vehicle", ["vehicle.fuel"])).toEqual([
      "vehicle.fuel",
    ]);
    expect(finanzasActiveGroupLeaves(catalogue, "vehicle", ["food.groceries"])).toContain(
      "vehicle.fuel",
    );
    const detail = finanzasCategoryDetail(
      localizedCatalogue("en"),
      "vehicle",
      report([{ key: "vehicle.fuel", amount_minor: 7500, count: 1 }]),
      ["vehicle.fuel"],
    );
    expect(detail!.leaves).toEqual([
      { key: "vehicle.fuel", label: "Fuel", amount_minor: 7500, share: 1 },
    ]);
    expect(finanzasCategoryDetail(catalogue, "nope", report([]))).toBeNull();
  });
});
