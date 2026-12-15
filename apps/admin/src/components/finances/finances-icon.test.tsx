import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FINANCES_COLOR_SLOTS } from "@027apps/finances/catalogue.js";
import { FinancesCategoryIcon } from "./finances-icon";

describe("FinancesCategoryIcon colour slots", () => {
  it("maps all 14 catalogue slots to their own class without falling back", () => {
    for (const slot of FINANCES_COLOR_SLOTS) {
      const html = renderToStaticMarkup(
        <FinancesCategoryIcon icon="house" colorSlot={slot} testId={`icon-${slot}`} />,
      );
      expect(html, slot).toContain(`data-color-slot="${slot}"`);
      expect(html, slot).toContain(`fin-slot-${slot}`);
      expect(html, slot).toContain(`data-testid="icon-${slot}"`);
      if (slot !== "slate") expect(html, slot).not.toContain("fin-slot fin-slot-slate");
    }
  });

  it("keeps slate as the neutral fallback for an unknown slot", () => {
    const html = renderToStaticMarkup(
      <FinancesCategoryIcon icon="house" colorSlot="not-a-slot" />,
    );
    expect(html).toContain("fin-slot-slate");
  });
});
