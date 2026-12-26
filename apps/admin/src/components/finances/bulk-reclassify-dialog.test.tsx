import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { MovementView } from "@027apps/finances/movements.js";
import {
  BULK_ENVELOPE_NONE,
  bulkChangesFromDraft,
  bulkRuleCheckboxEnabled,
  bulkSuccessNotice,
  emptyBulkChangeDraft,
  movementBulkFilters,
} from "@/lib/finances-bulk";
import type { MovementBulkResult } from "@/lib/finances-client";
import { FinancesMovementsScreen } from "./movements-screen";
import { BulkPreviewContent, BulkReclassifyPanel } from "./bulk-reclassify-dialog";

const messages = JSON.parse(
  readFileSync(new URL("../../../../../packages/finances/locales/es.json", import.meta.url), "utf8"),
) as TranslationMap;
const catalogue = localizedCatalogue("es");

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER_ACCOUNT = "11111111-1111-4111-8111-222222222222";
const BANK = "22222222-2222-4222-8222-222222222222";
const MOVEMENT = "44444444-4444-4444-8444-444444444444";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const baseFilters = {
  concept: null,
  from: "2026-11-01",
  to: "2026-11-30",
  categories: ["food.groceries"],
  nature: "one_off",
  recurring: null,
  cost_type: null,
  beneficiary: null,
  reimbursable: null,
  envelope: ENVELOPE,
};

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

function result(overrides: Partial<MovementBulkResult> = {}): MovementBulkResult {
  return {
    dry_run: true,
    matched_count: 2,
    updated_count: 0,
    rule_updated: false,
    distinct_concepts: 1,
    learn_rule_possible: true,
    truncated: false,
    sample: [
      {
        id: MOVEMENT,
        occurred_on: "2026-11-03",
        concept: "COMPRA MERCADONA",
        amount_minor: -4250,
        currency: "EUR",
        category_key: "food.groceries",
        normalized_concept: "mercadona",
      },
    ],
    ...overrides,
  };
}

describe("bulk client helpers", () => {
  it("maps applied filters to the bulk filter payload including envelope none", () => {
    expect(movementBulkFilters(baseFilters)).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
      categories: ["food.groceries"],
      nature: "one_off",
      envelope_id: ENVELOPE,
    });
    expect(movementBulkFilters({ ...baseFilters, envelope: "none" })).toMatchObject({
      no_envelope: true,
    });
    expect(movementBulkFilters({ ...baseFilters, envelope: null })).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
      categories: ["food.groceries"],
      nature: "one_off",
    });
  });

  it("builds a partial correction from the draft and validates empty drafts", () => {
    expect(bulkChangesFromDraft(emptyBulkChangeDraft())).toBeNull();
    expect(
      bulkChangesFromDraft({
        ...emptyBulkChangeDraft(),
        category_key: "home.goods",
        envelope_id: BULK_ENVELOPE_NONE,
        beneficiary: "household",
      }),
    ).toEqual({ category_key: "home.goods", envelope_id: null, beneficiary: "household" });
  });

  it("gates the rule checkbox and formats success notices", () => {
    expect(bulkRuleCheckboxEnabled(result())).toBe(true);
    expect(bulkRuleCheckboxEnabled(result({ distinct_concepts: 2, learn_rule_possible: false }))).toBe(false);
    expect(bulkRuleCheckboxEnabled(result({ matched_count: 0, learn_rule_possible: false }))).toBe(false);
    const tr = (text: string, params?: Record<string, string | number>) =>
      t(text, messages, params);
    expect(bulkSuccessNotice(result({ matched_count: 2, updated_count: 2, rule_updated: true }), tr)).toBe(
      "2 movimientos actualizados. La regla se ha actualizado.",
    );
    expect(bulkSuccessNotice(result({ matched_count: 0 }), tr)).toBe(
      "Ningún movimiento coincide con estos filtros.",
    );
  });
});

describe("panel bulk reclassification", () => {
  it("shows the bulk action to an owner/member and passes the applied filters to the panel", () => {
    const html = renderToStaticMarkup(
      <FinancesMovementsScreen
        movements={[movement]}
        total={1}
        totals={[]}
        page={1}
        pages={1}
        filters={baseFilters}
        catalogue={catalogue}
        envelopes={[{ id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" }]}
        bankAccounts={{}}
        messages={messages}
        locale="es"
        accounts={[
          { id: ACCOUNT, name: "Familia", role: "owner" },
          { id: OTHER_ACCOUNT, name: "Personal", role: "member" },
        ]}
      />,
    );
    expect(html).toContain('data-testid="finances-open-bulk"');
    expect(html).toContain("Acción en lote");
    expect(html).toContain("Aplicar cambios a los movimientos filtrados");
    expect(html).toContain('data-testid="finances-open-filters"');
  });

  it("hides the bulk action for a viewer", () => {
    const html = renderToStaticMarkup(
      <FinancesMovementsScreen
        movements={[movement]}
        total={1}
        totals={[]}
        page={1}
        pages={1}
        filters={baseFilters}
        catalogue={catalogue}
        envelopes={[]}
        bankAccounts={{}}
        messages={messages}
        locale="es"
        accounts={[{ id: ACCOUNT, name: "Familia", role: "viewer" }]}
      />,
    );
    expect(html).not.toContain('data-testid="finances-open-bulk"');
    expect(html).toContain('data-testid="finances-open-filters"');
  });

  it("renders step 1 with leave-unchanged fields and a group selector when needed", () => {
    const html = renderToStaticMarkup(
      <BulkReclassifyPanel
        accounts={[
          { id: ACCOUNT, name: "Familia", role: "owner" },
          { id: OTHER_ACCOUNT, name: "Personal", role: "member" },
        ]}
        initialAccountId={ACCOUNT}
        filters={baseFilters}
        catalogue={catalogue}
        envelopes={[{ id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" }]}
        messages={messages}
        locale="es"
        onCancel={() => undefined}
        onApplied={() => undefined}
      />,
    );
    expect(html).toContain("Reclasificación en lote");
    expect(html).toContain("Paso 1 de 2 · Elige los cambios");
    expect(html).toContain("Dejar sin cambios");
    expect(html).toContain("Vista previa de los cambios");
    expect(html).toContain('id="finances-bulk-account"');
    expect(html).toContain('id="finances-bulk-category"');
    expect(html).toContain('id="finances-bulk-envelope"');
    expect(html).toContain('data-testid="finances-bulk-preview"');
    expect(html).toContain("Personal");
  });

  it("previews the count, sample and enabled rule checkbox for one concept", () => {
    const html = renderToStaticMarkup(
      <BulkPreviewContent
        preview={result()}
        learnRule={false}
        busy={false}
        failure={null}
        catalogue={catalogue}
        messages={messages}
        locale="es"
        onLearnRuleChange={() => undefined}
        onBack={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(html).toContain("Se actualizarán 2 movimientos");
    expect(html).toContain("COMPRA MERCADONA");
    expect(html).toContain("Actualizar también la regla de este comercio");
    expect(html).toContain("La regla se aplicará a todos los movimientos con este concepto y a las importaciones futuras.");
    expect(html).toMatch(/data-testid="finances-bulk-learn-rule"[^>]*></);
    expect(html).not.toMatch(/data-testid="finances-bulk-learn-rule"[^>]*disabled/);
    expect(html).toMatch(/data-testid="finances-bulk-confirm"[^>]*>Aplicar a 2 movimientos/);
  });

  it("disables the rule checkbox with the provided message when several concepts are matched", () => {
    const html = renderToStaticMarkup(
      <BulkPreviewContent
        preview={result({ distinct_concepts: 2, learn_rule_possible: false })}
        learnRule={false}
        busy={false}
        failure={null}
        catalogue={catalogue}
        messages={messages}
        locale="es"
        onLearnRuleChange={() => undefined}
        onBack={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(html).toMatch(/data-testid="finances-bulk-learn-rule"[^>]*disabled/);
    expect(html).toContain(
      "Los movimientos filtrados tienen varios conceptos; acota el filtro a un comercio para actualizar su regla",
    );
  });

  it("shows the zero-match warning and disables confirmation", () => {
    const html = renderToStaticMarkup(
      <BulkPreviewContent
        preview={result({ matched_count: 0, distinct_concepts: 0, learn_rule_possible: false, sample: [] })}
        learnRule={false}
        busy={false}
        failure={null}
        catalogue={catalogue}
        messages={messages}
        locale="es"
        onLearnRuleChange={() => undefined}
        onBack={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(html).toContain("Se actualizarán 0 movimientos");
    expect(html).toContain('data-testid="finances-bulk-zero"');
    expect(html).toMatch(/data-testid="finances-bulk-confirm"[^>]*disabled/);
  });

  it("shows server failures inline in the preview", () => {
    const html = renderToStaticMarkup(
      <BulkPreviewContent
        preview={result()}
        learnRule={false}
        busy={false}
        failure={{ code: "validation_failed", reason: "multiple_concepts", requestId: "req-1" }}
        catalogue={catalogue}
        messages={messages}
        locale="es"
        onLearnRuleChange={() => undefined}
        onBack={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(html).toContain('data-testid="finances-failure"');
    expect(html).toContain(
      "Los movimientos filtrados tienen varios conceptos. Acota el filtro a un comercio.",
    );
    expect(html).toContain("req-1");
  });
});
