import { describe, expect, it } from "vitest";
import { movementsForRuleLearning } from "./confirm";
import { learnRulesFromConfirmations, type ConfirmedMovement } from "./rules";

function movement(overrides: Partial<ConfirmedMovement> = {}): ConfirmedMovement {
  return {
    id: "m1",
    account_id: "11111111-1111-4111-8111-111111111111",
    bank_account_id: "22222222-2222-4222-8222-222222222222",
    occurred_on: "2026-11-03",
    concept: "COMPRA MERCADONA",
    amount_minor: -4250,
    direction: "debit",
    category_key: "food.groceries",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: null,
    learn_rule: true,
    ...overrides,
  };
}

describe("confirm rule learning per concept", () => {
  it("learns one rule for several confirmed movements of the same concept", () => {
    const rows = [
      movement({ id: "m1", occurred_on: "2026-11-03", amount_minor: -350 }),
      movement({ id: "m2", occurred_on: "2026-11-04", amount_minor: -400 }),
      movement({ id: "m3", occurred_on: "2026-11-05", amount_minor: -500 }),
    ];
    const selected = movementsForRuleLearning(rows);
    const batch = learnRulesFromConfirmations(selected, [], {
      now: "2026-11-08T10:00:00.000Z",
    });
    expect(batch.rules).toHaveLength(1);
    expect(batch.rules[0]).toMatchObject({
      pattern: "mercadona",
      category_key: "food.groceries",
      match: "exact",
      origin: "confirmation",
    });
    expect(batch.results.map((result) => result.action)).toEqual([
      "created",
      "updated",
      "updated",
    ]);
  });

  it("skips learning when movements of one concept carry conflicting destinations", () => {
    const rows = [
      movement({ id: "m1", category_key: "food.groceries" }),
      movement({ id: "m2", category_key: "home.goods" }),
    ];
    const selected = movementsForRuleLearning(rows);
    expect(selected.map((row) => row.learn_rule)).toEqual([false, false]);
    const batch = learnRulesFromConfirmations(selected, [], {
      now: "2026-11-08T10:00:00.000Z",
    });
    expect(batch.rules).toEqual([]);
    expect(batch.results.every((result) => result.action === "none")).toBe(true);
  });

  it("does not learn a rule from rows marked no-record", () => {
    const rows = [
      movement({ id: "m1", learn_rule: false }),
      movement({ id: "m2", learn_rule: false }),
    ];
    const batch = learnRulesFromConfirmations(movementsForRuleLearning(rows), [], {
      now: "2026-11-08T10:00:00.000Z",
      conceptPatterns: [],
    });
    expect(batch.rules).toEqual([]);
    expect(batch.results.every((result) => result.action === "none")).toBe(true);
  });

  it("keeps different directions separate in the rule signature input", () => {
    const debit = movement({ id: "m1", direction: "debit", category_key: "food.groceries" });
    const credit = movement({
      id: "m2",
      direction: "credit",
      amount_minor: 4250,
      category_key: "income.refunds",
    });
    const selected = movementsForRuleLearning([debit, credit]);
    expect(selected.map((row) => row.learn_rule)).toEqual([false, false]);
  });
});
