import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import { filterFinancesCatalogue, FinancesCategoriesScreen } from "./categories-screen";

const messages = JSON.parse(
  readFileSync(
    new URL("../../../../../packages/finances/locales/es.json", import.meta.url),
    "utf8",
  ),
) as TranslationMap;

describe("FinancesCategoriesScreen", () => {
  it("lists the 14 groups and 69 leaves with their localized labels, keys, colours and icons", () => {
    const catalogue = localizedCatalogue("es");
    const html = renderToStaticMarkup(
      <FinancesCategoriesScreen catalogue={catalogue} messages={messages} />,
    );
    expect(html).toContain('aria-labelledby="finances-group-home"');
    expect(html).toContain("Hogar");
    expect(html).toContain("Supermercado");
    expect(html).toContain("food.groceries");
    expect(html).toContain("14 grupos · 69 hojas");
    expect(html.match(/data-testid="finances-group-(?!icon)[a-z_]+"/g)).toHaveLength(14);
    expect(html.match(/data-testid="finances-leaf-(?!icon)[a-z_.]+"/g)).toHaveLength(69);
    expect(html).toContain('data-testid="finances-group-icon-home"');
    expect(html).toContain('data-color-slot="teal"');
    expect(html).toContain('data-icon="house"');
    expect(html).toContain('data-testid="finances-leaf-icon-food.groceries"');
    expect(html).toContain('data-icon="shopping-cart"');
    expect(html).toContain("overflow-hidden");
    expect(html).toContain("min-w-0");
  });

  it("searches accent-insensitively by localized label or stable key", () => {
    const catalogue = localizedCatalogue("es");
    const groceries = filterFinancesCatalogue(catalogue, "supermercad");
    expect(groceries.map((entry) => entry.group.key)).toEqual(["food"]);
    expect(groceries[0]?.leaves.map((leaf) => leaf.key)).toEqual(["food.groceries"]);

    const training = filterFinancesCatalogue(catalogue, "formacion");
    expect(training.map((entry) => entry.group.key)).toEqual(["trabajo"]);
    expect(training[0]?.leaves.map((leaf) => leaf.key)).toEqual(["trabajo.training"]);

    const byKey = filterFinancesCatalogue(catalogue, "vehicle.");
    expect(byKey.map((entry) => entry.group.key)).toEqual(["vehicle"]);
    expect(byKey[0]?.leaves).toHaveLength(6);

    const byGroup = filterFinancesCatalogue(catalogue, "hogar");
    expect(byGroup.map((entry) => entry.group.key)).toEqual(["home", "shopping"]);
    expect(byGroup[0]?.leaves).toHaveLength(6);
    expect(byGroup[1]?.leaves.map((leaf) => leaf.key)).toEqual(["shopping.home"]);
    expect(filterFinancesCatalogue(catalogue, "shopping.")[0]?.leaves).toHaveLength(11);

    expect(filterFinancesCatalogue(catalogue, "zzz")).toEqual([]);
  });
});
