import { describe, expect, it } from "vitest";
import {
  isSubscriptionNature,
  normalizeClassificationCoherence,
} from "./coherence";

describe("classification coherence", () => {
  it("leaves non-subscription natures untouched, including one_off with recurring yes", () => {
    const regular = { nature: "one_off", recurring: "yes", cost_type: "variable" };
    const result = normalizeClassificationCoherence(regular);
    expect(result).toBe(regular);
    expect(result).toEqual({ nature: "one_off", recurring: "yes", cost_type: "variable" });
    expect(isSubscriptionNature(regular)).toBe(false);
  });

  it("returns the same reference when a subscription is already coherent", () => {
    const coherent = { nature: "subscription", recurring: "yes", cost_type: "fixed" };
    expect(normalizeClassificationCoherence(coherent)).toBe(coherent);
    expect(isSubscriptionNature(coherent)).toBe(true);
  });

  it("forces recurring yes and fixed cost on a contradictory subscription", () => {
    expect(
      normalizeClassificationCoherence({
        nature: "subscription",
        recurring: "no",
        cost_type: "variable",
      }),
    ).toEqual({ nature: "subscription", recurring: "yes", cost_type: "fixed" });
    expect(
      normalizeClassificationCoherence({
        nature: "subscription",
        recurring: null,
        cost_type: null,
      }),
    ).toEqual({ nature: "subscription", recurring: "yes", cost_type: "fixed" });
  });

  it("forces the transfer nature on an internal.transfer category", () => {
    const row = {
      category_key: "internal.transfer",
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
    };
    expect(normalizeClassificationCoherence(row)).toEqual({
      category_key: "internal.transfer",
      nature: "transfer",
      recurring: "no",
      cost_type: "variable",
    });
    const coherent = { ...row, nature: "transfer" };
    expect(normalizeClassificationCoherence(coherent)).toBe(coherent);
  });

  it("preserves unrelated fields of the classification", () => {
    expect(
      normalizeClassificationCoherence({
        category_key: "leisure.subscriptions",
        nature: "subscription",
        recurring: "no",
        cost_type: "variable",
        beneficiary: "me",
        reimbursable: "no",
      }),
    ).toEqual({
      category_key: "leisure.subscriptions",
      nature: "subscription",
      recurring: "yes",
      cost_type: "fixed",
      beneficiary: "me",
      reimbursable: "no",
    });
  });
});
