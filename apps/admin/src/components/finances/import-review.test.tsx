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
  blockingRows,
  buildConfirmPayload,
  canConfirm,
  canContinue,
  createReviewState,
  extractionOutcome,
  hasReviewBlockers,
  nonBlockingRows,
  reviewBlockers,
  reviewReducer,
  reviewSummary,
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
    occurrence: 1,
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
    already_imported_count: 0,
    already_imported_all: false,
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

function buttonTag(html: string, testId: string): string {
  const match = new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>`).exec(html);
  expect(match, `${testId} button`).not.toBeNull();
  return match![0];
}

function confirmTag(html: string): string {
  return buttonTag(html, "finances-import-confirm");
}

function continueTag(html: string): string {
  return buttonTag(html, "finances-review-continue");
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
    expect(html).toContain("Aún no hay grupos. Crea antes un grupo y una cuenta bancaria.");
    expect(html).toContain('data-testid="finances-import-create-account"');
    expect(html).toContain("Crear grupo");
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
    expect(html).toContain("Un lector puede ver este grupo, pero no puede importar extractos.");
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

  it("shows the AI progress hint only while the extraction is running", () => {
    const busyHtml = renderToStaticMarkup(
      <UploadStep
        options={options}
        messages={messages}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        file={null}
        busy
        failure={null}
        onAccountChange={() => {}}
        onBankChange={() => {}}
        onFileChange={() => {}}
        onExtract={() => {}}
      />,
    );
    expect(busyHtml).toContain('role="status" data-testid="finances-extract-hint"');
    expect(busyHtml).toContain(
      "La IA está leyendo el extracto y clasificando los movimientos. Puede tardar un par de minutos; puedes bloquear el móvil y seguirá en curso.",
    );

    const idleHtml = renderToStaticMarkup(
      <UploadStep
        options={options}
        messages={messages}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        file={null}
        busy={false}
        failure={null}
        onAccountChange={() => {}}
        onBankChange={() => {}}
        onFileChange={() => {}}
        onExtract={() => {}}
      />,
    );
    expect(idleHtml).not.toContain('data-testid="finances-extract-hint"');
    expect(idleHtml).not.toContain("La IA está leyendo el extracto");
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

  it("derives blocking rows from selected rows missing category or attributes", () => {
    const complete = row({ row_id: "55555555-5555-4555-8555-555555555551", concept: "COMPLETA" });
    const noCategory = row({
      row_id: "55555555-5555-4555-8555-555555555552",
      concept: "SIN CATEGORIA",
      category_key: null,
    });
    const noAttributes = row({
      row_id: "55555555-5555-4555-8555-555555555553",
      concept: "SIN ATRIBUTOS",
      beneficiary: null,
    });
    const unselected = row({
      row_id: "55555555-5555-4555-8555-555555555554",
      concept: "DESMARCADA",
      category_key: null,
    });
    let state = createReviewState(review({}, [complete, noCategory, noAttributes, unselected]));
    state = reviewReducer(state, { type: "toggleSelected", rowId: unselected.row_id });
    expect(blockingRows(state).map((entry) => entry.concept)).toEqual([
      "SIN CATEGORIA",
      "SIN ATRIBUTOS",
    ]);
    expect(nonBlockingRows(state).map((entry) => entry.concept)).toEqual([
      "COMPLETA",
      "DESMARCADA",
    ]);
    const dropped = reviewReducer(state, { type: "dropRow", rowId: noCategory.row_id });
    expect(blockingRows(dropped).map((entry) => entry.concept)).toEqual(["SIN ATRIBUTOS"]);
  });

  it("shows the in-memory warning and confidence as a chip, never the model percentage", () => {
    const state = reviewReducer(
      createReviewState(review({}, [row({ confidence: "low", model_estimate: 0.93 })])),
      { type: "setStep", step: 2 },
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
    expect(html).toContain("Grupo");
    expect(html).toContain("Cuenta bancaria");
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
  });

  it("blocks Continue on a mismatch until the checksum is acknowledged and never reaches step 2 before ack", () => {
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
    expect(blocked.step).toBe(1);
    const blockedHtml = renderReview(blocked);
    expect(blockedHtml).toContain("Paso 1 de 2 · Bloqueantes");
    expect(blockedHtml).toContain("El extracto no cuadra.");
    expect(blockedHtml).toContain("Dice el extracto");
    expect(blockedHtml).toContain("Da la suma");
    expect(blockedHtml).toContain("He revisado la diferencia");
    expect(blockedHtml).toContain("Acepta el checksum del extracto antes de confirmar.");
    expect(isDisabled(continueTag(blockedHtml))).toBe(true);
    expect(blockedHtml).not.toContain('data-testid="finances-import-confirm"');
    expect(canConfirm(blocked)).toBe(false);
    expect(canContinue(blocked)).toBe(false);
    expect(reviewBlockers(blocked).map((entry) => entry.kind)).toEqual(["checksumAck"]);

    const refused = reviewReducer(blocked, { type: "setStep", step: 2 });
    expect(refused.step).toBe(1);
    expect(refused.stepNotice).toBe("blocked");
    expect(renderReview(refused)).toContain("Resuelve los bloqueantes antes de confirmar.");

    const acknowledged = reviewReducer(blocked, { type: "acknowledge", value: true });
    expect(acknowledged.step).toBe(1);
    expect(canContinue(acknowledged)).toBe(true);
    expect(isDisabled(continueTag(renderReview(acknowledged)))).toBe(false);
    const allowed = reviewReducer(acknowledged, { type: "setStep", step: 2 });
    expect(allowed.step).toBe(2);
    const allowedHtml = renderReview(allowed);
    expect(isDisabled(confirmTag(allowedHtml))).toBe(false);
    expect(buildConfirmPayload(allowed)).toMatchObject({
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
    expect(isDisabled(continueTag(html))).toBe(true);
    expect(reviewReducer(state, { type: "setStep", step: 2 }).step).toBe(1);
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
    const state = reviewReducer(createReviewState(review({}, [first, second])), {
      type: "setStep",
      step: 2,
    });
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
    const html = renderReview(reviewReducer(after, { type: "setStep", step: 2 }));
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

  it("links import budget alerts to the group report with the alerted month", () => {
    const html = renderToStaticMarkup(
      <ImportResultStep
        result={{
          import_id: "44444444-4444-4444-8444-444444444444",
          created: 1,
          currency: "EUR",
          skipped: [],
          budget_alerts: [
            {
              group_key: "food",
              month: "2026-11",
              amount_minor: 50000,
              spent_minor: 42500,
              percent: 85,
              status: "warning",
            },
          ],
        }}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        options={options}
        messages={messages}
        locale="es"
        onReset={() => {}}
      />,
    );
    expect(html).toContain(
      `href="/panel/finances/budgets?account=${ACCOUNT}&amp;budget_month=2026-11"`,
    );
    expect(html).not.toContain("budget_account");
  });

  it("keeps the review and its edits intact when confirmation fails", () => {
    let state = createReviewState(review());
    state = reviewReducer(state, {
      type: "updateRow",
      rowId: state.rows[0]!.row_id,
      patch: { category_key: "vehicle.fuel", beneficiary: "children" },
    });
    state = reviewReducer(state, { type: "setStep", step: 2 });
    state = reviewReducer(state, { type: "startSubmit" });
    state = reviewReducer(state, {
      type: "submitFailed",
      failure: { code: "conflict", reason: "review_expired", requestId: null },
    });
    expect(state.status).toBe("error");
    expect(state.step).toBe(2);
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0]).toMatchObject({
      category_key: "vehicle.fuel",
      beneficiary: "children",
    });
    const html = renderReview(state);
    expect(html).toContain("La revisión ha caducado. Vuelve a subir el extracto.");
    expect(isDisabled(confirmTag(html))).toBe(false);
    const back = reviewReducer(state, { type: "setStep", step: 1 });
    expect(back.rows[0]).toMatchObject({
      category_key: "vehicle.fuel",
      beneficiary: "children",
    });
    const backHtml = renderReview(back);
    expect(backHtml).not.toContain(`data-testid="review-row-${state.rows[0]!.row_id}"`);
    expect(backHtml).toContain("No quedan bloqueantes.");
    const backStep2 = renderReview(reviewReducer(back, { type: "setStep", step: 2 }));
    expect(backStep2).toContain("Combustible");
    expect(backStep2).toContain("children");
  });

  it("returns to step 1 with a visible explanation when a server validation error means blockers remain", () => {
    let state = createReviewState(review());
    state = reviewReducer(state, { type: "setStep", step: 2 });
    state = reviewReducer(state, { type: "startSubmit" });
    state = reviewReducer(state, {
      type: "submitFailed",
      failure: { code: "conflict", reason: "uncategorised_movements", requestId: null },
    });
    expect(state.status).toBe("error");
    expect(state.step).toBe(1);
    expect(state.stepNotice).toBe("blocked");
    const html = renderReview(state);
    expect(html).toContain("Resuelve los bloqueantes antes de confirmar.");
    expect(html).toContain("Algunas filas seleccionadas no tienen categoría.");
    expect(html).toContain('data-testid="finances-review-continue"');
    expect(html).not.toContain('data-testid="finances-import-confirm"');
  });

  it("starts at step 1, lists only the blocking rows and enables Continue once they are resolved", () => {
    const missing = row({ row_id: "55555555-5555-4555-8555-555555555551", category_key: null });
    const other = row({
      row_id: "55555555-5555-4555-8555-555555555552",
      concept: "COCHE",
      category_key: "vehicle.fuel",
    });
    const state = createReviewState(review({}, [missing, other]));
    expect(state.step).toBe(1);
    expect(hasReviewBlockers(state)).toBe(true);
    const html = renderReview(state);
    expect(html).toContain("Paso 1 de 2 · Bloqueantes");
    expect(html).toContain("Filas bloqueantes");
    expect(html).toContain(`data-testid="review-row-${missing.row_id}"`);
    expect(html).not.toContain(`data-testid="review-row-${other.row_id}"`);
    expect(html).toContain("1 filas seleccionadas no tienen categoría.");
    expect(isDisabled(continueTag(html))).toBe(true);
    expect(continueTag(html)).toContain('aria-describedby="finances-review-blockers"');
    expect(html).not.toContain('data-testid="finances-import-confirm"');

    const categorised = reviewReducer(state, {
      type: "updateRow",
      rowId: missing.row_id,
      patch: { category_key: "food.groceries" },
    });
    expect(hasReviewBlockers(categorised)).toBe(false);
    expect(renderReview(categorised)).not.toContain(`data-testid="review-row-${missing.row_id}"`);
    expect(renderReview(categorised)).toContain("No quedan bloqueantes.");
    expect(isDisabled(continueTag(renderReview(categorised)))).toBe(false);

    const removed = reviewReducer(state, { type: "dropRow", rowId: missing.row_id });
    expect(hasReviewBlockers(removed)).toBe(false);
    expect(isDisabled(continueTag(renderReview(removed)))).toBe(false);
  });

  it("shows every non-blocking row in step 2 and none of the blocking rows", () => {
    const missing = row({ row_id: "55555555-5555-4555-8555-555555555551", concept: "SIN CATEGORIA", category_key: null });
    const other = row({
      row_id: "55555555-5555-4555-8555-555555555552",
      concept: "COCHE",
      category_key: "vehicle.fuel",
    });
    let state = createReviewState(review({}, [missing, other]));
    expect(renderReview(state)).not.toContain(`data-testid="review-row-${other.row_id}"`);
    state = reviewReducer(state, {
      type: "updateRow",
      rowId: missing.row_id,
      patch: { category_key: "food.groceries" },
    });
    state = reviewReducer(state, { type: "setStep", step: 2 });
    expect(state.step).toBe(2);
    const html = renderReview(state);
    expect(html).toContain("Paso 2 de 2 · Confirmación");
    expect(html).toContain("Filas a confirmar");
    expect(html).toContain(`data-testid="review-row-${missing.row_id}"`);
    expect(html).toContain(`data-testid="review-row-${other.row_id}"`);
    expect(isDisabled(confirmTag(html))).toBe(false);
  });

  it("shows the empty blocking state at step 1 and every row at step 2 when there are no blockers", () => {
    const state = createReviewState(review());
    const step1 = renderReview(state);
    expect(step1).toContain("No quedan bloqueantes.");
    expect(step1).not.toContain('data-testid="review-row-');
    expect(isDisabled(continueTag(step1))).toBe(false);

    const step2 = reviewReducer(state, { type: "setStep", step: 2 });
    const html = renderReview(step2);
    expect(html).toContain("Filas a confirmar");
    expect(html).toContain(`data-testid="review-row-${state.rows[0]!.row_id}"`);
    expect(isDisabled(confirmTag(html))).toBe(false);
  });

  it("shows every row in step 1 when all rows block and lists them in step 2 once resolved", () => {
    const first = row({ row_id: "55555555-5555-4555-8555-555555555551", concept: "UNO", category_key: null });
    const second = row({ row_id: "55555555-5555-4555-8555-555555555552", concept: "DOS", beneficiary: null });
    let state = createReviewState(review({}, [first, second]));
    const step1 = renderReview(state);
    expect(step1).toContain(`data-testid="review-row-${first.row_id}"`);
    expect(step1).toContain(`data-testid="review-row-${second.row_id}"`);
    expect(isDisabled(continueTag(step1))).toBe(true);

    state = applyActions(state, [
      { type: "updateRow", rowId: first.row_id, patch: { category_key: "food.groceries" } },
      { type: "updateRow", rowId: second.row_id, patch: { beneficiary: "household" } },
      { type: "setStep", step: 2 },
    ]);
    const step2 = renderReview(state);
    expect(step2).toContain("Filas a confirmar");
    expect(step2).toContain(`data-testid="review-row-${first.row_id}"`);
    expect(step2).toContain(`data-testid="review-row-${second.row_id}"`);
    expect(isDisabled(confirmTag(step2))).toBe(false);
  });

  it("keeps step 2 open with a disabled Confirm and an inline reason when an edit creates a blocker", () => {
    const state = reviewReducer(createReviewState(review()), { type: "setStep", step: 2 });
    const id = state.rows[0]!.row_id;
    expect(renderReview(state)).toContain(`data-testid="review-row-${id}"`);

    const edited = reviewReducer(state, {
      type: "updateRow",
      rowId: id,
      patch: { category_key: null },
    });
    expect(edited.step).toBe(2);
    expect(hasReviewBlockers(edited)).toBe(true);
    const html = renderReview(edited);
    expect(html).toContain("Paso 2 de 2 · Confirmación");
    expect(html).toContain("No hay filas que confirmar.");
    expect(html).not.toContain(`data-testid="review-row-${id}"`);
    expect(html).toContain("Resuelve los bloqueantes antes de confirmar.");
    expect(isDisabled(confirmTag(html))).toBe(true);
    expect(html).toContain('data-testid="finances-review-back"');

    const back = reviewReducer(edited, { type: "setStep", step: 1 });
    expect(back.step).toBe(1);
    const backHtml = renderReview(back);
    expect(backHtml).toContain(`data-testid="review-row-${id}"`);
    expect(backHtml).toContain("1 filas seleccionadas no tienen categoría.");
    expect(isDisabled(continueTag(backHtml))).toBe(true);
  });

  it("preserves step 2 edits and learn_rule when going back and keeps confirming the same payload", () => {
    let state = reviewReducer(createReviewState(review()), { type: "setStep", step: 2 });
    const id = state.rows[0]!.row_id;
    state = reviewReducer(state, {
      type: "updateRow",
      rowId: id,
      patch: { beneficiary: "children" },
    });
    state = reviewReducer(state, { type: "toggleLearnRule", rowId: id });
    const payload = buildConfirmPayload(state);
    expect(payload.rows[0]).toMatchObject({ beneficiary: "children", learn_rule: false });
    const back = reviewReducer(state, { type: "setStep", step: 1 });
    expect(back.rows[0]).toMatchObject({ beneficiary: "children", learn_rule: false });
    expect(buildConfirmPayload(back)).toEqual(payload);
    const again = reviewReducer(back, { type: "setStep", step: 2 });
    const html = renderReview(again);
    expect(html).toContain(`data-testid="review-row-${id}"`);
    expect(html).toContain("Filas a confirmar");
    expect(buildConfirmPayload(again)).toEqual(payload);
  });

  it("shows the confirmation summary and the non-blocking rows at step 2 with rules, omitted rows, identical rows and warnings", () => {
    const checksumOk = checksum();
    const first = row({
      row_id: "55555555-5555-4555-8555-555555555551",
      concept: "CAFÉ",
      identical_in_batch: true,
      matched_rule_id: null,
    });
    const second = row({
      row_id: "55555555-5555-4555-8555-555555555552",
      concept: "CAFÉ",
      identical_in_batch: true,
      matched_rule_id: "66666666-6666-4666-8666-666666666666",
    });
    const third = row({
      row_id: "55555555-5555-4555-8555-555555555553",
      concept: "COCHE",
      category_key: "vehicle.fuel",
    });
    let state = createReviewState(
      review(
        {
          checksum: checksumOk,
          checksum_ok: true,
          checksum_ack_required: false,
          dropped_rows: 1,
          warnings: ["deterministic_fallback", "ai_rows_dropped:2", "model note"],
        },
        [first, second, third],
      ),
    );
    state = reviewReducer(state, {
      type: "toggleLearnRule",
      rowId: second.row_id,
    });
    state = reviewReducer(state, { type: "dropRow", rowId: third.row_id });
    // Second row now learns a rule too; 1 row is new and 1 matched an existing rule.
    state = reviewReducer(state, { type: "setStep", step: 2 });
    expect(state.step).toBe(2);
    const html = renderReview(state);
    expect(html).toContain("Paso 2 de 2 · Confirmación");
    expect(html).toContain("Resumen de confirmación");
    expect(html).toContain("Periodo");
    expect(html).toContain("Moneda");
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("Movimientos a crear");
    expect(html).toContain("2 · 2 de 2 seleccionadas");
    expect(html).toContain("Filas omitidas");
    expect(html).toContain("Reglas a aprender o actualizar");
    expect(html).toContain("Filas nuevas");
    expect(html).toContain("Coinciden con una regla existente");
    expect(html).toContain("Filas idénticas");
    expect(html).toContain("Dos movimientos idénticos en este extracto, ¿son correctos?");
    expect(html).toContain("Avisos");
    expect(html).toContain("La IA no pudo interpretar el extracto; se usó el analizador determinista en su lugar.");
    expect(html).toContain("La IA devolvió 2 filas que no se pudieron usar y se omitieron.");
    expect(html).toContain("model note");
    expect(html).toContain("Checksum correcto");
    expect(html).toContain("Filas a confirmar");
    expect(html).toContain(`data-testid="review-row-${first.row_id}"`);
    expect(html).toContain(`data-testid="review-row-${second.row_id}"`);
    expect(html).not.toContain(`data-testid="review-row-${third.row_id}"`);
    expect(html).not.toContain('data-testid="finances-review-continue"');
    expect(html).toContain('data-testid="finances-review-back"');
    expect(isDisabled(confirmTag(html))).toBe(false);
    expect(reviewSummary(state)).toMatchObject({
      selectedCount: 2,
      totalCount: 3,
      omittedCount: 2,
      learnRuleCount: 2,
      newRowCount: 1,
      matchedRuleCount: 1,
      identicalCount: 2,
      highCount: 2,
      mediumCount: 0,
      lowCount: 0,
    });
  });

  it("keeps step 2 edits intact when going back and builds the same payload once", () => {
    let state = createReviewState(review());
    state = reviewReducer(state, {
      type: "updateRow",
      rowId: state.rows[0]!.row_id,
      patch: { category_key: "vehicle.fuel", beneficiary: "children" },
    });
    state = reviewReducer(state, { type: "setStep", step: 2 });
    const payloadAtStep2 = buildConfirmPayload(state);
    const back = reviewReducer(state, { type: "setStep", step: 1 });
    expect(back.step).toBe(1);
    expect(back.rows[0]).toMatchObject({
      category_key: "vehicle.fuel",
      beneficiary: "children",
    });
    expect(buildConfirmPayload(back)).toEqual(payloadAtStep2);
    const again = reviewReducer(back, { type: "setStep", step: 2 });
    expect(again.step).toBe(2);
    expect(buildConfirmPayload(again)).toEqual(payloadAtStep2);

    const submitting = reviewReducer(again, { type: "startSubmit" });
    expect(submitting.status).toBe("submitting");
    expect(renderReview(submitting)).toContain("Confirmando…");
    const confirmed = reviewReducer(submitting, {
      type: "submitSucceeded",
      result: { import_id: "44444444-4444-4444-8444-444444444444", created: 1, skipped: [] },
    });
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.result?.created).toBe(1);
    expect(confirmed.result?.skipped).toEqual([]);
  });

  it("defaults learn_rule from the rule source and toggles it per row", () => {
    const ruleRow = row({ row_id: "55555555-5555-4555-8555-555555555551", matched_rule_id: "66666666-6666-4666-8666-666666666666" });
    const newRow = row({ row_id: "55555555-5555-4555-8555-555555555552", concept: "NUEVO" });
    let state = createReviewState(review({}, [ruleRow, newRow]));
    expect(state.rows.map((entry) => entry.learn_rule)).toEqual([false, true]);
    state = reviewReducer(state, { type: "toggleLearnRule", rowId: newRow.row_id });
    expect(buildConfirmPayload(state).rows.map((entry) => entry.learn_rule)).toEqual([false, false]);
  });

  it("shows the already-imported notice and keeps only new rows and their occurrence in the payload", () => {
    const newRow = row({ row_id: "55555555-5555-4555-8555-555555555551", occurrence: 2 });
    const state = createReviewState(
      review(
        { already_imported_count: 2, already_imported_all: false },
        [newRow],
      ),
    );
    expect(reviewSummary(state).alreadyImportedCount).toBe(2);
    expect(extractionOutcome(state.source)).toMatchObject({ kind: "review" });

    const step1 = renderReview(state);
    expect(step1).toContain('data-testid="finances-already-imported-skipped"');
    expect(step1).toContain("Se omitieron 2 movimientos que ya estaban importados.");

    const step2 = renderReview(reviewReducer(state, { type: "setStep", step: 2 }));
    expect(step2).toContain("Se omitieron 2 movimientos que ya estaban importados.");
    expect(step2).toContain(`data-testid="review-row-${newRow.row_id}"`);
    expect(buildConfirmPayload(state).rows[0]).toMatchObject({ occurrence: 2 });
  });

  it("shows the all-already-imported notice on upload and never opens a review", () => {
    const already = review({
      rows: [],
      row_count: 0,
      already_imported_count: 4,
      already_imported_all: true,
    });
    expect(extractionOutcome(already)).toEqual({
      kind: "already_imported_all",
      count: 4,
    });
    const empty = review({ rows: [], row_count: 0, already_imported_count: 0 });
    expect(extractionOutcome(empty)).toEqual({ kind: "empty" });

    const html = renderToStaticMarkup(
      <UploadStep
        options={options}
        messages={messages}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        file={null}
        busy={false}
        failure={null}
        alreadyImportedAllCount={4}
        onAccountChange={() => {}}
        onBankChange={() => {}}
        onFileChange={() => {}}
        onExtract={() => {}}
      />,
    );
    expect(html).toContain('data-testid="finances-already-imported-all"');
    expect(html).toContain("Este extracto ya fue importado: sus 4 movimientos ya existen.");
    expect(html).not.toContain('data-testid="review-row-');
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
