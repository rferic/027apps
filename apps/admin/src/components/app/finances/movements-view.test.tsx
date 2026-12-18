import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { MovementView } from "@027apps/finances/movements.js";
import {
  financesFailureMessages,
  financesMovementsLabels,
} from "@/lib/app/finances-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { FinancesMovementsView } from "./movements-view";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const tr = pwaTranslator("en");
const labels = financesMovementsLabels(tr);
const failureMessages = financesFailureMessages(tr);

const MOVEMENT: MovementView = {
  id: "44444444-4444-4444-8444-444444444444",
  import_id: null,
  account_id: ACCOUNT,
  bank_account_id: BANK,
  occurred_on: "2026-11-04",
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
  created_at: "2026-11-04T10:00:00.000Z",
  updated_at: "2026-11-04T10:00:00.000Z",
};

function render(writable: boolean): string {
  return renderToStaticMarkup(
    <FinancesMovementsView
      initialMovements={[MOVEMENT]}
      catalogue={localizedCatalogue("en")}
      envelopes={[{ id: ENVELOPE, account_id: ACCOUNT, name: "Casa", color_slot: "teal" }]}
      labels={labels}
      failureMessages={failureMessages}
      locale="en"
      writable={writable}
    />,
  );
}

describe("FinancesMovementsView", () => {
  it("paints confirmed movements with category, attributes, envelope and edit action", () => {
    const html = render(true);
    expect(html).toContain("COMPRA MERCADONA");
    expect(html).toContain("Groceries · Casa");
    expect(html).toContain(`data-testid="finances-pwa-movement-icon-${MOVEMENT.id}"`);
    expect(html).toContain('data-icon="shopping-cart"');
    expect(html).toContain('data-color-slot="amber"');
    expect(html).toContain("Regular expense · No · Variable · Household · No");
    expect(html).toContain("€42.50");
    expect(html).toContain(`movement-edit-${MOVEMENT.id}`);
  });

  it("is read-only for a viewer and shows no edit action", () => {
    const html = render(false);
    expect(html).not.toContain(`movement-edit-${MOVEMENT.id}`);
    expect(html).toContain("A viewer can read this group but cannot correct movements.");
  });

  it("shows the empty state without confirmed movements", () => {
    const html = renderToStaticMarkup(
      <FinancesMovementsView
        initialMovements={[]}
        catalogue={localizedCatalogue("en")}
        envelopes={[]}
        labels={labels}
        failureMessages={failureMessages}
        locale="en"
        writable
      />,
    );
    expect(html).toContain("No confirmed movements yet.");
  });
});
