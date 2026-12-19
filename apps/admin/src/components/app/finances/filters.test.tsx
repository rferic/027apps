import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import { financesFilterLabels } from "@/lib/app/finances-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { emptyFinancesFilters } from "@/lib/app/finances-filters";
import { FinancesFilterSheet } from "./filters";

const tr = pwaTranslator("en");
const labels = financesFilterLabels(tr);

describe("FinancesFilterSheet category picker", () => {
  it("shows each group icon/colour and each leaf icon in the category picker", () => {
    const html = renderToStaticMarkup(
      <FinancesFilterSheet
        initial={emptyFinancesFilters()}
        catalogue={localizedCatalogue("en")}
        envelopes={[]}
        labels={labels}
        locale="en"
        onApply={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(html).toContain("food");
    expect(html).toContain("Food");
    expect(html).toContain("Groceries");
    expect(html).toContain('data-testid="finances-pwa-filter-leaf-icon-food.groceries"');
    expect(html).toContain('data-icon="shopping-cart"');
    expect(html).toContain('data-color-slot="amber"');
    expect(html).toContain('data-icon="utensils"');
    expect(html).toContain('data-testid="finances-filter-last-12-months"');
    expect(html).toContain("Last 12 months");
  });
});
