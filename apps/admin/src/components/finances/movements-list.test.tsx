import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { MovementView } from "@027apps/finances/movements.js";
import { MovementsList, movementPatch } from "./movements-list";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const MOVEMENT = "44444444-4444-4444-8444-444444444444";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const messages = JSON.parse(
  readFileSync(
    new URL("../../../../../packages/finances/locales/es.json", import.meta.url),
    "utf8",
  ),
) as TranslationMap;

const movement: MovementView = {
  id: MOVEMENT,
  import_id: null,
  account_id: ACCOUNT,
  bank_account_id: BANK,
  occurred_on: "2026-11-03",
  amount_minor: -4250,
  currency: "EUR",
  concept: "COMPRA MERCADONA",
  normalized_concept: "mercadona",
  category_key: "food.groceries",
  nature: "one_off",
  recurring: "no",
  cost_type: "variable",
  beneficiary: "household",
  reimbursable: "no",
  envelope_id: ENVELOPE,
  matched_rule_id: null,
  occurrence: 1,
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: "2026-12-01T10:00:00.000Z",
};

describe("movements list and edit dialog", () => {
  it("lists confirmed movements with their classification and an edit action", () => {
    const html = renderToStaticMarkup(
      <MovementsList
        initialMovements={[movement]}
        catalogue={localizedCatalogue("es")}
        envelopes={[{ id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" }]}
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Movimientos");
    expect(html).toContain("COMPRA MERCADONA");
    expect(html).toContain("Supermercado");
    expect(html).toContain("Coche");
    expect(html).toContain(`data-testid="movements-list-category-icon-${MOVEMENT}"`);
    expect(html).toContain('data-icon="shopping-cart"');
    expect(html).toContain('data-color-slot="amber"');
    expect(html).toContain(`data-testid="movement-edit-${MOVEMENT}"`);
    expect(html).toContain("Editar");
    expect(html).toContain('id="movements"');
  });

  it("shows the empty message when there are no confirmed movements", () => {
    const html = renderToStaticMarkup(
      <MovementsList
        initialMovements={[]}
        catalogue={localizedCatalogue("es")}
        envelopes={[]}
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Aún no hay movimientos confirmados.");
  });

  it("sends only the seven classification fields in a correction", () => {
    expect(movementPatch(movement)).toEqual({
      category_key: "food.groceries",
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
      beneficiary: "household",
      reimbursable: "no",
      envelope_id: ENVELOPE,
    });
  });
});
