import { readFileSync } from "node:fs";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type {
  ChecksumResult,
  ReviewRow,
  StatementReview,
} from "@027apps/finances/extraction/types.js";
import type { ImportOptions } from "@027apps/finances/movements.js";
import { failureLabel } from "@/lib/finances-errors";
import {
  ImportResultStep,
  MAX_STATEMENT_BYTES,
  ReviewStep,
  UploadStep,
  FinancesImportReview,
  statementFileFailure,
} from "./import-review";
import {
  applyActions,
  buildConfirmPayload,
  canConfirm,
  createReviewState,
  reviewReducer,
  visibleRows,
  type ReviewState,
} from "./review-state";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const messages = JSON.parse(
  readFileSync(
    new URL("../../../../../packages/finances/locales/es.json", import.meta.url),
    "utf8",
  ),
) as TranslationMap;
const catalogue = localizedCatalogue("es");

const options: ImportOptions = {
  accounts: [
    {
      id: ACCOUNT,
      name: "Familia",
      base_currency: "EUR",
      role: "owner",
      bank_accounts: [
        {
          id: BANK,
          name: "Cuenta nómina",
          institution: "Banco",
          kind: "checking",
          currency: "EUR",
          iban_last4: "1234",
        },
      ],
    },
  ],
  envelopes: [{ id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" }],
};

function checksum(overrides: Partial<ChecksumResult> = {}): ChecksumResult {
  return {
    status: "ok",
    ok: true,
    ack_required: false,
    opening_balance_minor: 250000,
    closing_balance_minor: 383750,
    declared: {
      opening_balance_minor: 250000,
      closing_balance_minor: 383750,
      total_in_minor: 150000,
      total_out_minor: -16250,
      period_start: "2026-11-03",
      period_end: "2026-11-17",
    },
    calculated: { sum_minor: 133750, in_minor: 150000, out_minor: -16250 },
    checks: [
      { key: "balance", declared: 133750, calculated: 133750, difference: 0, ok: true },
    ],
    continuity: { checked: 0, mismatches: 0, ok: null },
    differences: {},
    ...overrides,
  };
}

function row(overrides: Partial<ReviewRow> = {}): ReviewRow {
  return {
    row_id: "55555555-5555-4555-8555-555555555551",
    occurred_on: "2026-11-03",
    amount_minor: -4250,
    direction: "debit",
    concept: "COMPRA MERCADONA",
    normalized_concept: "mercadona",
    normalization_version: 1,
    category_key: "food.groceries",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: null,
    matched_rule_id: null,
    rule_source: "none",
    confidence: "high",
    confidence_reasons: ["rule_matched", "checksum_ok"],
    identical_in_batch: false,
    category_variable: false,
    model_estimate: null,
    balance_after_minor: null,
    ...overrides,
  };
}

function review(overrides: Partial<StatementReview> = {}, rows: ReviewRow[] = [row()]): StatementReview {
  const checksumValue = overrides.checksum ?? checksum();
  return {
    format: "csv",
    account_id: ACCOUNT,
    bank_account_id: BANK,
    period_start: "2026-11-03",
    period_end: "2026-11-17",
    currency: "EUR",
    rows,
    row_count: rows.length,
    checksum: checksumValue,
    checksum_ok: checksumValue.ok,
    checksum_ack_required: checksumValue.ack_required,
    profile: null,
    profile_detected: true,
    warnings: [],
    dropped_rows: 0,
    review_token: "v1.payload.signature",
    token_expires_at: "2026-11-08T12:00:00.000Z",
    ...overrides,
  };
}

function renderReview(state: ReviewState, overrides: Partial<ComponentProps<typeof ReviewStep>> = {}) {
  return renderToStaticMarkup(
    <ReviewStep
      state={state}
      catalogue={catalogue}
      envelopes={options.envelopes}
      options={options}
      messages={messages}
      locale="es"
      onAction={() => {}}
      onConfirm={() => {}}
      onReset={() => {}}
      {...overrides}
    />,
  );
}

function confirmTag(html: string): string {
  const match = /<button[^>]*data-testid="finances-import-confirm"[^>]*>/.exec(html);
  expect(match, "confirm button").not.toBeNull();
  return match![0];
}

function isDisabled(tag: string): boolean {
  return /\sdisabled(?:="")?[\s>]/.test(tag);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Finances import review", () => {
  it("offers creating an account inline when there are no accounts", () => {
    const html = renderToStaticMarkup(
      <FinancesImportReview
        options={{ accounts: [], envelopes: [] }}
        catalogue={catalogue}
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain('data-testid="finances-import-no-accounts"');
    expect(html).toContain("Aún no hay cuentas. Crea antes una cuenta y una cuenta bancaria.");
    expect(html).toContain('data-testid="finances-import-create-account"');
    expect(html).toContain("Crear cuenta");
  });

  it("offers adding a bank account inline and from the selector when the account has none", () => {
    const html = renderToStaticMarkup(
      <FinancesImportReview
        options={{
          ...options,
          accounts: [{ ...options.accounts[0]!, bank_accounts: [] }],
        }}
        catalogue={catalogue}
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain('data-testid="finances-import-add-bank"');
    expect(html).toContain("Añadir cuenta bancaria");
    expect(html).toContain("Sin cuentas bancarias");
    expect(html).toContain("+ Nueva cuenta bancaria");
  });

  it("offers adding another bank account from the selector when one already exists", () => {
    const html = renderToStaticMarkup(
      <FinancesImportReview
        options={options}
        catalogue={catalogue}
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("+ Nueva cuenta bancaria");
    expect(html).not.toContain('data-testid="finances-import-add-bank"');
  });

  it("hides bank-account creation from a viewer and keeps the existing notice", () => {
    const html = renderToStaticMarkup(
      <FinancesImportReview
        options={{
          ...options,
          accounts: [
            { ...options.accounts[0]!, role: "viewer", bank_accounts: [] },
          ],
        }}
        catalogue={catalogue}
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Un lector puede ver esta cuenta, pero no puede importar extractos.");
    expect(html).not.toContain('data-testid="finances-import-add-bank"');
    expect(html).not.toContain("+ Nueva cuenta bancaria");
  });

  it("shows the empty upload state before any statement is extracted", () => {
    const html = renderToStaticMarkup(
      <FinancesImportReview
        options={options}
        catalogue={catalogue}
        messages={messages}
        locale="es"
      />,
    );
    expect(html).toContain("Importar un extracto");
    expect(html).toContain("PDF, CSV o XLSX · máximo 4 MB por extracto");
    expect(html).toContain("Aún no has subido ningún extracto.");
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
    expect(html).not.toContain("Esta revisión vive solo en esta pestaña");
    expect(html).not.toContain('data-testid="review-row');
  });

  it("rejects an oversized file before uploading and explains the 4 MB limit", () => {
    expect(statementFileFailure({ size: MAX_STATEMENT_BYTES })).toBeNull();
    expect(statementFileFailure({ size: MAX_STATEMENT_BYTES + 1 })).toEqual({
      code: "payload_too_large",
      reason: "file_too_large_over_4mb",
      requestId: null,
    });
    expect(
      failureLabel(
        { code: "payload_too_large", reason: "file_too_large_over_4mb", requestId: null },
        messages,
      ),
    ).toBe("El fichero supera los 4 MB. Divídelo por meses o expórtalo en CSV.");
  });

  it("explains the provider reason when extraction fails", () => {
    expect(
      failureLabel({ code: "validation_failed", reason: "pdf_encrypted", requestId: null }, messages),
    ).toContain("El PDF está protegido con contraseña");
    const html = renderToStaticMarkup(
      <UploadStep
        options={options}
        messages={messages}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        file={null}
        busy={false}
        failure={{ code: "validation_failed", reason: "pdf_encrypted", requestId: "req-1" }}
        onAccountChange={() => {}}
        onBankChange={() => {}}
        onFileChange={() => {}}
        onExtract={() => {}}
      />,
    );
    expect(html).toContain("El PDF está protegido con contraseña");
    expect(html).toContain("pdf_encrypted");
    expect(html).toContain("req-1");
  });

  it("shows the in-memory warning and confidence as a chip, never the model percentage", () => {
    const state = createReviewState(
      review({}, [row({ confidence: "low", model_estimate: 0.93 })]),
    );
    const html = renderReview(state);
    expect(html).toContain("Esta revisión vive solo en esta pestaña del navegador.");
    expect(html).toContain("Si cierras o recargas la página, se pierde");
    expect(html).toContain('data-testid="finances-confidence-55555555-5555-4555-8555-555555555551"');
    const chip = /<span[^>]*data-testid="finances-confidence-[^"]*"[^>]*>([^<]*)<\/span>/.exec(html);
    expect(chip?.[1]).toBe("Baja");
    expect(chip?.[1]).not.toContain("%");
    expect(html).toContain("Estimación del modelo: 93%");
  });

  it("shows the destination account and bank account in the review summary", () => {
    const html = renderReview(createReviewState(review()));
    expect(html).toContain('data-testid="finances-import-destination"');
    expect(html).toContain("Destino de la importación");
    expect(html).toContain("Cuenta");
    expect(html).toContain("Cuenta bancaria");
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
  });

  it("blocks confirm on a mismatch until the checksum is acknowledged", () => {
    const mismatch = review({
      checksum: checksum({
        status: "mismatch",
        ok: false,
        ack_required: true,
        checks: [
          { key: "balance", declared: 133750, calculated: 100000, difference: -33750, ok: false },
        ],
        calculated: { sum_minor: 100000, in_minor: 100000, out_minor: 0 },
      }),
    });
    const blocked = createReviewState(mismatch);
    const blockedHtml = renderReview(blocked);
    expect(blockedHtml).toContain("El extracto no cuadra.");
    expect(blockedHtml).toContain("Dice el extracto");
    expect(blockedHtml).toContain("Da la suma");
    expect(blockedHtml).toContain("He revisado la diferencia");
    expect(isDisabled(confirmTag(blockedHtml))).toBe(true);
    expect(canConfirm(blocked)).toBe(false);

    const acknowledged = reviewReducer(blocked, { type: "acknowledge", value: true });
    const allowedHtml = renderReview(acknowledged);
    expect(isDisabled(confirmTag(allowedHtml))).toBe(false);
    expect(buildConfirmPayload(acknowledged)).toMatchObject({
      acknowledge_checksum: true,
      reason: "mismatch",
    });
  });

  it("requires the unverifiable acknowledgement too", () => {
    const unverifiable = review({
      checksum: checksum({
        status: "unverifiable",
        ok: null,
        ack_required: true,
        checks: [],
        continuity: { checked: 0, mismatches: 0, ok: null },
        declared: {
          opening_balance_minor: null,
          closing_balance_minor: null,
          total_in_minor: null,
          total_out_minor: null,
          period_start: null,
          period_end: null,
        },
      }),
    });
    const state = createReviewState(unverifiable);
    const html = renderReview(state);
    expect(html).toContain("El extracto no se puede verificar.");
    expect(html).toContain("El extracto no da saldos ni totales.");
    expect(html).toContain("El banco no permite verificar");
    expect(isDisabled(confirmTag(html))).toBe(true);
    const acked = reviewReducer(state, { type: "acknowledge", value: true });
    expect(buildConfirmPayload(acked)).toMatchObject({
      acknowledge_checksum: true,
      reason: "unverifiable",
    });
  });

  it("warns about identical rows and the shortcut drops one, clearing the warning", () => {
    const first = row({
      row_id: "55555555-5555-4555-8555-555555555551",
      concept: "CAFÉ",
      identical_in_batch: true,
    });
    const second = row({
      row_id: "55555555-5555-4555-8555-555555555552",
      concept: "CAFÉ",
      identical_in_batch: true,
    });
    const state = createReviewState(review({}, [first, second]));
    const html = renderReview(state);
    expect(html).toContain("Dos movimientos idénticos en este extracto, ¿son correctos?");
    expect(html).toContain("Quitar una");

    const afterDrop = reviewReducer(state, {
      type: "dropOneIdentical",
      rowId: first.row_id,
    });
    expect(afterDrop.rows).toHaveLength(1);
    expect(afterDrop.rows[0]!.identical_in_batch).toBe(false);
    const afterHtml = renderReview(afterDrop);
    expect(afterHtml).not.toContain("Dos movimientos idénticos en este extracto, ¿son correctos?");
  });

  it("drops a row from the batch and keeps it out of the confirmation payload", () => {
    const first = row({ row_id: "55555555-5555-4555-8555-555555555551", concept: "MERCADONA" });
    const second = row({ row_id: "55555555-5555-4555-8555-555555555552", concept: "COCHE" });
    const state = createReviewState(review({}, [first, second]));
    const after = reviewReducer(state, { type: "dropRow", rowId: first.row_id });
    expect(after.rows.map((entry) => entry.concept)).toEqual(["COCHE"]);
    const html = renderReview(after);
    expect(html).not.toContain("MERCADONA</span>");
    expect(html).toContain("COCHE");
    expect(buildConfirmPayload(after).rows.map((entry) => entry.row_id)).toEqual([second.row_id]);
  });

  it("filters by confidence and identical rows and accepts all high confidence", () => {
    const high = row({
      row_id: "55555555-5555-4555-8555-555555555551",
      concept: "ALTO",
      confidence: "high",
    });
    const low = row({
      row_id: "55555555-5555-4555-8555-555555555552",
      concept: "BAJO",
      confidence: "low",
    });
    let state = createReviewState(review({}, [high, low]));
    state = reviewReducer(state, { type: "setFilter", filters: { confidence: "high" } });
    expect(visibleRows(state).map((entry) => entry.concept)).toEqual(["ALTO"]);
    state = reviewReducer(state, { type: "acceptHighConfidence" });
    expect(state.rows.map((entry) => [entry.concept, entry.selected])).toEqual([
      ["ALTO", true],
      ["BAJO", false],
    ]);
    state = reviewReducer(state, { type: "selectAll" });
    expect(state.rows.every((entry) => entry.selected)).toBe(true);
  });

  it("confirms 20 rows in one action and shows the created, skipped and movements link", () => {
    const rows = Array.from({ length: 20 }, (_, index) =>
      row({
        row_id: `55555555-5555-4555-8555-5555555555${String(index).padStart(2, "0")}`,
        concept: `MOV ${index + 1}`,
      }),
    );
    const state = applyActions(createReviewState(review({}, rows)), [
      { type: "selectAll" },
      { type: "startSubmit" },
    ]);
    expect(canConfirm(state)).toBe(false);
    const payload = buildConfirmPayload(state);
    expect(payload.rows).toHaveLength(20);
    expect(payload.rows.every((entry) => entry.learn_rule === true)).toBe(true);

    const confirmed = reviewReducer(state, {
      type: "submitSucceeded",
      result: {
        import_id: "44444444-4444-4444-8444-444444444444",
        created: 18,
        skipped: rows.slice(18).map((entry) => ({ row_id: entry.row_id, reason: "already_imported" })),
      },
    });
    expect(confirmed.status).toBe("confirmed");
    const html = renderToStaticMarkup(
      <ImportResultStep
        result={confirmed.result!}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        options={options}
        messages={messages}
        locale="es"
        onReset={() => {}}
      />,
    );
    expect(html).toContain("Importación completada");
    expect(html).toContain("Destino de la importación");
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("Se han creado 18 movimientos.");
    expect(html).toContain("MOV 19");
    expect(html).toContain("Ya importado");
    expect(html).toContain('data-testid="finances-movements-link"');
    expect(html).toContain("/panel/finances/import?account=");
    expect(html).toContain("#movements");
  });

  it("keeps the review and its edits intact when confirmation fails", () => {
    let state = createReviewState(review());
    state = reviewReducer(state, {
      type: "updateRow",
      rowId: state.rows[0]!.row_id,
      patch: { category_key: "vehicle.fuel", beneficiary: "children" },
    });
    state = reviewReducer(state, { type: "startSubmit" });
    state = reviewReducer(state, {
      type: "submitFailed",
      failure: { code: "conflict", reason: "review_expired", requestId: null },
    });
    expect(state.status).toBe("error");
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0]).toMatchObject({
      category_key: "vehicle.fuel",
      beneficiary: "children",
    });
    const html = renderReview(state);
    expect(html).toContain("La revisión ha caducado. Vuelve a subir el extracto.");
    expect(html).toContain("Combustible");
    expect(html).toContain("children");
    expect(isDisabled(confirmTag(html))).toBe(false);
  });

  it("defaults learn_rule from the rule source and toggles it per row", () => {
    const ruleRow = row({ row_id: "55555555-5555-4555-8555-555555555551", matched_rule_id: "66666666-6666-4666-8666-666666666666" });
    const newRow = row({ row_id: "55555555-5555-4555-8555-555555555552", concept: "NUEVO" });
    let state = createReviewState(review({}, [ruleRow, newRow]));
    expect(state.rows.map((entry) => entry.learn_rule)).toEqual([false, true]);
    state = reviewReducer(state, { type: "toggleLearnRule", rowId: newRow.row_id });
    expect(buildConfirmPayload(state).rows.map((entry) => entry.learn_rule)).toEqual([false, false]);
  });

  it("never touches localStorage, sessionStorage or cookies", () => {
    const touched = vi.fn();
    const trap = (name: string, value: unknown) =>
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get() {
          touched(name);
          return value;
        },
      });
    trap("localStorage", {
      getItem: () => { touched("localStorage.getItem"); return null; },
      setItem: () => touched("localStorage.setItem"),
      removeItem: () => touched("localStorage.removeItem"),
    });
    trap("sessionStorage", {
      getItem: () => { touched("sessionStorage.getItem"); return null; },
      setItem: () => touched("sessionStorage.setItem"),
    });
    trap("document", {
      get cookie() {
        touched("document.cookie.get");
        return "";
      },
      set cookie(_value: string) {
        touched("document.cookie.set");
      },
    });
    try {
      let state = createReviewState(review());
      state = reviewReducer(state, { type: "updateRow", rowId: state.rows[0]!.row_id, patch: { beneficiary: "children" } });
      state = reviewReducer(state, { type: "selectAll" });
      buildConfirmPayload(state);
      renderReview(state);
      renderToStaticMarkup(
        <FinancesImportReview options={options} catalogue={catalogue} messages={messages} locale="es" />,
      );
      expect(touched).not.toHaveBeenCalled();
    } finally {
      delete (globalThis as Record<string, unknown>).localStorage;
      delete (globalThis as Record<string, unknown>).sessionStorage;
      delete (globalThis as Record<string, unknown>).document;
    }
  });
});
