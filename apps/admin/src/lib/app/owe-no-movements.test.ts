import { describe, expect, it } from "vitest";
import { movementListReducer, type MovementRow } from "./owe-no-movements";

function row(id: string): MovementRow {
  return {
    id,
    kind: "expense",
    description: id,
    amountLabel: "€1.00",
    dateLabel: "Dec 8, 2026",
    payerLabel: "Paid by Ana",
    editable: true,
    amountInput: "1,00",
    occurredOn: "2026-12-08",
    paidById: "m-1",
    participantIds: ["m-1"],
    split: "equal",
    exactAmounts: {},
    categoryId: null,
  };
}

describe("movementListReducer", () => {
  it("appends a page without repeating a row already loaded", () => {
    const next = movementListReducer(
      { extra: [row("mv-1")], more: true },
      { type: "append", rows: [row("mv-1"), row("mv-2")], hasMore: false },
    );

    expect(next.extra.map((movement) => movement.id)).toEqual(["mv-1", "mv-2"]);
    expect(next.more).toBe(false);
  });

  it("drops the extra pages after a write, so stale rows cannot be edited or stay deleted", () => {
    const stale = { extra: [row("mv-page-2")], more: true };

    const next = movementListReducer(stale, { type: "mutated", hasMore: false });

    expect(next.extra).toEqual([]);
    expect(next.more).toBe(false);
  });
});
