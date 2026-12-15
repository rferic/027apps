import { describe, expect, it } from "vitest";
import {
  activeFinanzasChips,
  emptyFinanzasFilters,
  finanzasFilterParams,
  finanzasYearRange,
  matchesFinanzasFilters,
  parseFinanzasFilters,
  removeFinanzaChip,
  toModuleFilter,
  type FilterableReviewRow,
  type FinanzasFilterValues,
} from "./finanzas-filters";

const ENVELOPE = "77777777-7777-4777-8777-777777777777";

function row(overrides: Partial<FilterableReviewRow> = {}): FilterableReviewRow {
  return {
    occurred_on: "2026-11-04",
    category_key: "food.groceries",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: ENVELOPE,
    ...overrides,
  };
}

describe("finanzas filters", () => {
  it("parses and sanitizes query parameters", () => {
    const parsed = parseFinanzasFilters({
      from: "2026-11-01",
      to: "2026-11-30",
      categories: "vehicle.fuel, food.groceries,vehicle.fuel,",
      nature: "one_off",
      recurring: "sometimes",
      cost_type: "fixed",
      beneficiary: "household",
      reimbursable: "pending",
      envelope: "none",
    });
    expect(parsed).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
      categories: ["food.groceries", "vehicle.fuel"],
      nature: "one_off",
      recurring: "",
      cost_type: "fixed",
      beneficiary: "household",
      reimbursable: "pending",
      envelope: "none",
    });
  });

  it("ignores malformed dates, attributes and envelopes", () => {
    const parsed = parseFinanzasFilters({
      from: "2026-13-01",
      to: "nope",
      nature: "sometimes",
      beneficiary: "nobody",
      envelope: "not-a-uuid",
      categories: "",
    });
    expect(parsed).toEqual(emptyFinanzasFilters());
  });

  it("writes only applied filters in a canonical query", () => {
    const filters: FinanzasFilterValues = {
      from: "2026-01-01",
      to: "2026-12-31",
      categories: ["vehicle.fuel", "food.groceries"],
      nature: "one_off",
      recurring: "",
      cost_type: "",
      beneficiary: "children",
      reimbursable: "",
      envelope: ENVELOPE,
    };
    const params = finanzasFilterParams(filters, { account: ENVELOPE, page: 2 });
    expect(params.get("account")).toBe(ENVELOPE);
    expect(params.get("from")).toBe("2026-01-01");
    expect(params.get("categories")).toBe("food.groceries,vehicle.fuel");
    expect(params.get("nature")).toBe("one_off");
    expect(params.get("beneficiary")).toBe("children");
    expect(params.get("envelope")).toBe(ENVELOPE);
    expect(params.get("recurring")).toBeNull();
    expect(params.get("page")).toBe("2");
    expect(finanzasFilterParams(emptyFinanzasFilters()).toString()).toBe("");
  });

  it("maps the UI filter to the module filter, distinguishing any and no envelope", () => {
    expect(toModuleFilter({ ...emptyFinanzasFilters(), envelope: "none" })).toEqual({
      envelopeId: null,
    });
    expect(toModuleFilter({ ...emptyFinanzasFilters(), categories: ["food.groceries"] })).toEqual({
      categories: ["food.groceries"],
    });
    expect(
      toModuleFilter({ ...emptyFinanzasFilters(), cost_type: "fixed", envelope: ENVELOPE }),
    ).toEqual({ costType: "fixed", envelopeId: ENVELOPE });
    expect(toModuleFilter(emptyFinanzasFilters())).toEqual({});
  });

  it("lists chips and removes one at a time", () => {
    const filters: FinanzasFilterValues = {
      from: "2026-11-01",
      to: "2026-11-30",
      categories: ["food.groceries", "vehicle.fuel"],
      nature: "one_off",
      recurring: "",
      cost_type: "",
      beneficiary: "",
      reimbursable: "",
      envelope: "none",
    };
    expect(activeFinanzasChips(filters)).toEqual([
      { kind: "date_range" },
      { kind: "category", value: "food.groceries" },
      { kind: "category", value: "vehicle.fuel" },
      { kind: "attribute", field: "nature" },
      { kind: "envelope" },
    ]);
    const noFood = removeFinanzaChip(filters, { kind: "category", value: "food.groceries" });
    expect(noFood.categories).toEqual(["vehicle.fuel"]);
    const noDates = removeFinanzaChip(noFood, { kind: "date_range" });
    expect(noDates.from).toBe("");
    expect(noDates.to).toBe("");
    const noNature = removeFinanzaChip(noDates, { kind: "attribute", field: "nature" });
    expect(noNature.nature).toBe("");
    const noEnvelope = removeFinanzaChip(noNature, { kind: "envelope" });
    expect(noEnvelope.envelope).toBe("");
  });

  it("matches review rows against the same filters", () => {
    const filters = {
      ...emptyFinanzasFilters(),
      from: "2026-11-01",
      to: "2026-11-30",
      categories: ["food.groceries"],
      nature: "one_off",
      beneficiary: "household",
      envelope: ENVELOPE,
    };
    expect(matchesFinanzasFilters(row(), filters)).toBe(true);
    expect(matchesFinanzasFilters(row({ occurred_on: "2026-10-31" }), filters)).toBe(false);
    expect(matchesFinanzasFilters(row({ occurred_on: "2026-12-01" }), filters)).toBe(false);
    expect(matchesFinanzasFilters(row({ category_key: "vehicle.fuel" }), filters)).toBe(false);
    expect(matchesFinanzasFilters(row({ category_key: null }), filters)).toBe(false);
    expect(matchesFinanzasFilters(row({ nature: "refund" }), filters)).toBe(false);
    expect(matchesFinanzasFilters(row({ beneficiary: "children" }), filters)).toBe(false);
    expect(matchesFinanzasFilters(row({ envelope_id: null }), filters)).toBe(false);
    expect(
      matchesFinanzasFilters(row({ envelope_id: null }), { ...filters, envelope: "none" }),
    ).toBe(true);
    expect(
      matchesFinanzasFilters(row({ envelope_id: ENVELOPE }), { ...filters, envelope: "" }),
    ).toBe(true);
  });

  it("builds the whole-year default range", () => {
    expect(finanzasYearRange(2026)).toEqual({ from: "2026-01-01", to: "2026-12-31" });
  });
});
