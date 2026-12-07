import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GroupOrder, moveGroupTo, type GroupRow } from "./group-order";

const ROWS: GroupRow[] = [
  {
    id: "g-1",
    name: "🏠 Casa",
    sub: "4 members · EUR",
    balance: "You are owed €12.00",
    tone: "positive",
  },
  {
    id: "g-2",
    name: "Viaje a Cádiz",
    sub: "2 members · EUR",
    balance: "All settled",
    tone: "zero",
  },
];

describe("moveGroupTo", () => {
  it("moves a card to the top and to the bottom", () => {
    expect(moveGroupTo(["a", "b", "c"], "c", 0)).toEqual(["c", "a", "b"]);
    expect(moveGroupTo(["a", "b", "c"], "a", 2)).toEqual(["b", "c", "a"]);
  });

  it("keeps the rest of the order and never duplicates the card", () => {
    expect(moveGroupTo(["a", "b", "c"], "b", 1)).toEqual(["a", "b", "c"]);
    expect(moveGroupTo(["a", "b", "c"], "b", 9)).toEqual(["a", "c", "b"]);
  });
});

describe("GroupOrder", () => {
  it("renders the rows with the emoji in the name and the reorder hint", () => {
    const html = renderToStaticMarkup(
      <GroupOrder
        rows={ROWS}
        labels={{ hint: "Hold and drag to reorder", failed: "Could not save the order." }}
        onReorder={async () => ({ status: "success" })}
      />,
    );

    expect(html).toContain("🏠 Casa");
    expect(html).toContain("Viaje a Cádiz");
    expect(html).toContain('href="/app/owe-no/g-1"');
    expect(html).toContain("Hold and drag to reorder");
    expect(html).toContain("app-reorder-list");
    // No arrow buttons: reordering is hold-and-drag only.
    expect(html).not.toContain("Move up");
    expect(html).not.toContain("Move down");
  });
});
