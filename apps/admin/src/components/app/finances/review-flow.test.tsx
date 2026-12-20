import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { ReviewRow, StatementReview } from "@027apps/finances/extraction/types.js";
import type { ImportOptions } from "@027apps/finances/movements.js";
import {
  applyActions,
  buildConfirmPayload,
  canConfirm,
  canContinue,
  canContinueToIndividual,
  conceptGroupKey,
  createReviewState,
  needsIndividualStep,
  reviewConceptGroups,
  reviewReducer,
  extractionOutcome,
  hasReviewBlockers,
  reviewBlockers,
  reviewSummary,
  type ReviewState,
} from "@/components/finances/review-state";
import {
  financesFailureMessages,
  financesHomeLabels,
  financesImportLabels,
} from "@/lib/app/finances-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";
import {
  FinancesImportFlow,
  ResultStep,
  ReviewStep,
  UploadStep,
  MAX_STATEMENT_BYTES,
  reviewUsesFocusMode,
} from "./review-flow";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const tr = pwaTranslator("en");
const labels = financesImportLabels(tr);
const homeLabels = financesHomeLabels(tr);
const failureMessages = financesFailureMessages(tr);
const catalogue = localizedCatalogue("en");
const noopAction = vi.fn(async () => ({ status: "idle" as const }));

const OPTIONS: ImportOptions = {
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
          institution: "CaixaBank",
          kind: "checking",
          currency: "EUR",
          iban_last4: "4821",
        },
      ],
    },
  ],
  envelopes: [{ id: ENVELOPE, account_id: ACCOUNT, name: "Casa", color_slot: "teal" }],
};

function row(overrides: Partial<ReviewRow> = {}): ReviewRow {
  const concept = overrides.concept ?? "COMPRA MERCADONA";
  const normalized =
    overrides.normalized_concept ?? concept.trim().toLowerCase().replace(/\s+/g, " ");
  return {
    row_id: "55555555-5555-4555-8555-555555555551",
    occurred_on: "2026-11-04",
    amount_minor: -4250,
    direction: "debit",
    concept,
    normalized_concept: normalized,
    normalization_version: 1,
    category_key: "food.groceries",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: ENVELOPE,
    matched_rule_id: null,
    rule_source: "none",
    confidence: "medium",
    confidence_reasons: ["no_rule"],
    identical_in_batch: false,
    occurrence: 1,
    model_estimate: 0.91,
    balance_after_minor: null,
    category_variable: false,
    ...overrides,
  };
}

function reviewState(overrides: Partial<StatementReview> = {}): ReviewState {
  const review: StatementReview = {
    format: "csv",
    account_id: ACCOUNT,
    bank_account_id: BANK,
    period_start: "2026-11-01",
    period_end: "2026-11-30",
    currency: "EUR",
    rows: [
      row(),
      row({ row_id: "55555555-5555-4555-8555-555555555552", identical_in_batch: true }),
      row({
        row_id: "55555555-5555-4555-8555-555555555553",
        identical_in_batch: true,
        concept: "CAFETERIA",
        amount_minor: -420,
      }),
    ],
    row_count: 3,
    checksum: {
      status: "mismatch",
      ok: false,
      ack_required: true,
      opening_balance_minor: 100000,
      closing_balance_minor: 90000,
      declared: {
        opening_balance_minor: 100000,
        closing_balance_minor: 90000,
        total_in_minor: null,
        total_out_minor: -12932,
        period_start: "2026-11-01",
        period_end: "2026-11-30",
      },
      calculated: { sum_minor: -12530, in_minor: 0, out_minor: -12530 },
      checks: [
        { key: "balance", declared: -10000, calculated: -12530, difference: -2530, ok: false },
        { key: "total_out", declared: -12932, calculated: -12530, difference: 402, ok: false },
      ],
      continuity: { checked: 0, mismatches: 0, ok: null },
      differences: { balance: -2530 },
    },
    checksum_ok: false,
    checksum_ack_required: true,
    profile: null,
    profile_detected: false,
    warnings: [],
    dropped_rows: 0,
    already_imported_count: 0,
    already_imported_all: false,
    review_token: "token",
    token_expires_at: "2026-11-04T12:00:00.000Z",
    ...overrides,
  };
  return createReviewState(review);
}

function okReview(overrides: Partial<StatementReview> = {}): ReviewState {
  const base = reviewState();
  return reviewState({
    checksum: {
      ...base.source.checksum,
      status: "ok",
      ok: true,
      ack_required: false,
      checks: [],
    },
    checksum_ok: true,
    checksum_ack_required: false,
    ...overrides,
  });
}

function renderReview(state: ReviewState): string {
  return renderToStaticMarkup(
    <ReviewStep
      state={state}
      catalogue={catalogue}
      envelopes={[{ id: ENVELOPE, account_id: ACCOUNT, name: "Casa", color_slot: "teal" }]}
      options={OPTIONS}
      labels={labels}
      failureMessages={failureMessages}
      locale="en"
      onAction={() => undefined}
      onConfirm={() => undefined}
      onReset={() => undefined}
    />,
  );
}

function renderFlow(options: ImportOptions, initialAccountId?: string | null): string {
  return renderToStaticMarkup(
    <FinancesImportFlow
      options={options}
      catalogue={catalogue}
      locale="en"
      labels={labels}
      homeLabels={homeLabels}
      currencies={["EUR", "USD"]}
      failureMessages={failureMessages}
      createAccountAction={noopAction}
      createBankAccountAction={noopAction}
      initialAccountId={initialAccountId}
    />,
  );
}

describe("Finances PWA import account and bank creation", () => {
  it("offers creating an account inline when there are none", () => {
    const html = renderFlow({ accounts: [], envelopes: [] });
    expect(html).toContain('data-testid="finances-import-no-accounts"');
    expect(html).toContain("There are no groups yet.");
    expect(html).toContain("Create group");
    expect(html).toContain('href="/app/finances"');
    expect(html).not.toContain('data-testid="finances-import-add-bank"');
  });

  it("offers adding a bank account inline when the selected account has none", () => {
    const html = renderFlow({
      accounts: [{ ...OPTIONS.accounts[0]!, bank_accounts: [] }],
      envelopes: OPTIONS.envelopes,
    });
    expect(html).toContain('data-testid="finances-import-add-bank"');
    expect(html).toContain("Add bank account");
    expect(html).toContain("No bank accounts");
    expect(html).toContain("+ New bank account");
    expect(html).toContain("Group");
    expect(html).toContain("Bank account");
  });

  it("offers adding another bank account from the selector when some already exist", () => {
    const html = renderFlow(OPTIONS);
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("+ New bank account");
    expect(html).not.toContain('data-testid="finances-import-add-bank"');
  });

  it("hides bank-account creation from a viewer and keeps the existing notice", () => {
    const html = renderFlow({
      accounts: [{ ...OPTIONS.accounts[0]!, role: "viewer", bank_accounts: [] }],
      envelopes: OPTIONS.envelopes,
    });
    expect(html).toContain("A viewer can read this group but cannot import statements.");
    expect(html).not.toContain('data-testid="finances-import-add-bank"');
    expect(html).not.toContain("+ New bank account");
  });

  it("preselects the account from ?account= and its first bank account", () => {
    const html = renderFlow(OPTIONS, ACCOUNT);
    expect(html).toMatch(/<option value="11111111-1111-4111-8111-111111111111" selected="">Familia<\/option>/);
    expect(html).toMatch(/<option value="22222222-2222-4222-8222-222222222222" selected="">Cuenta nómina · 4821<\/option>/);
  });

  it("shows the AI progress hint only while the extraction is busy", () => {
    function renderUpload(busy: boolean): string {
      return renderToStaticMarkup(
        <UploadStep
          options={OPTIONS}
          accountId={ACCOUNT}
          bankAccountId={BANK}
          file={null}
          oversize={false}
          busy={busy}
          failure={null}
          labels={labels}
          homeLabels={homeLabels}
          currencies={["EUR"]}
          failureMessages={failureMessages}
          createAccountAction={noopAction}
          onAccountCreated={() => undefined}
          onRequestNewBank={() => undefined}
          onAccountChange={() => undefined}
          onBankChange={() => undefined}
          onFileChange={() => undefined}
          onExtract={() => undefined}
        />,
      );
    }

    const busyHtml = renderUpload(true);
    expect(busyHtml).toContain('role="status" data-testid="finances-extract-hint"');
    expect(busyHtml).toContain(
      "AI is reading the statement and classifying the movements. It may take a minute or two; you can lock your phone and it will keep running.",
    );
    const idleHtml = renderUpload(false);
    expect(idleHtml).not.toContain('data-testid="finances-extract-hint"');
    expect(idleHtml).not.toContain("AI is reading the statement");
  });

  it("shows the all-already-imported notice on upload and extracts no review", () => {
    const html = renderToStaticMarkup(
      <UploadStep
        options={OPTIONS}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        file={null}
        oversize={false}
        busy={false}
        failure={null}
        alreadyImportedAllCount={3}
        labels={labels}
        homeLabels={homeLabels}
        currencies={["EUR"]}
        failureMessages={failureMessages}
        createAccountAction={noopAction}
        onAccountCreated={() => undefined}
        onRequestNewBank={() => undefined}
        onAccountChange={() => undefined}
        onBankChange={() => undefined}
        onFileChange={() => undefined}
        onExtract={() => undefined}
      />,
    );
    expect(html).toContain('data-testid="finances-already-imported-all"');
    expect(html).toContain("This statement was already imported: its 3 movements already exist.");

    const review = reviewState().source;
    expect(
      extractionOutcome({
        ...review,
        rows: [],
        row_count: 0,
        already_imported_count: 3,
        already_imported_all: true,
      }),
    ).toEqual({ kind: "already_imported_all", count: 3 });
    expect(
      extractionOutcome({ ...review, rows: [], row_count: 0, already_imported_count: 0 }),
    ).toEqual({ kind: "empty" });
  });
});

describe("Finances PWA review flow", () => {
  it("caps uploads at 4 MB and carries the exact Spanish pre-upload message", () => {
    expect(MAX_STATEMENT_BYTES).toBe(4 * 1024 * 1024);
    const es = pwaTranslator("es");
    expect(es("The file is over 4 MB. Split it by month or export it as CSV.")).toBe(
      "El fichero supera los 4 MB. Divídelo por meses o expórtalo en CSV.",
    );
  });

  it("starts at step 1 with checksum ack and disabled Continue, and shows rows at step 2", () => {
    const state = reviewState();
    expect(state.step).toBe(1);
    const html = renderReview(state);
    expect(html).toContain("Step 1 of 2 · Blocking issues");
    expect(html).toContain("This review is saved on this device.");
    expect(html).toContain('data-testid="finances-review-progress"');
    expect(html).toContain('data-testid="finances-review-progress-value"');
    expect(html).toContain("67%");
    expect(html).toContain("Does not add up");
    expect(html).toContain("I have reviewed the difference");
    expect(html).toContain("Review the statement check before confirming.");
    expect(html).not.toContain('data-testid="review-row-');
    expect(html).not.toContain("Filters");
    expect(html).toMatch(/data-testid="finances-review-continue"[^>]*disabled/);
    expect(html).toContain('aria-describedby="finances-review-blockers"');
    expect(html).not.toContain('data-testid="finances-import-confirm"');

    const step2 = applyActions(state, [
      { type: "acknowledge", value: true },
      { type: "setStep", step: 2 },
    ]);
    const step2Html = renderReview(step2);
    expect(step2Html).toContain("Step 2 of 2 · Confirmations");
    expect(step2Html).toContain("Two identical movements in this extract, are they correct?");
    expect(step2Html).toContain("Filters");
    expect(step2Html).toContain('data-testid="finances-concept-card-debit:compra mercadona"');
    expect(step2Html).toContain('data-testid="finances-concept-movements-debit:compra mercadona"');
    expect(step2Html).not.toContain('data-testid="review-row-');
  });

  it("shows the skipped already-imported notice with only new rows and sends their occurrence", () => {
    const newRow = row({
      row_id: "55555555-5555-4555-8555-555555555554",
      occurrence: 2,
      identical_in_batch: false,
    });
    const state = reviewState({
      rows: [newRow],
      row_count: 1,
      already_imported_count: 2,
      already_imported_all: false,
    });
    expect(reviewSummary(state).alreadyImportedCount).toBe(2);
    expect(buildConfirmPayload(state).rows[0]).toMatchObject({ occurrence: 2 });

    const step1 = renderReview(state);
    expect(step1).toContain('data-testid="finances-already-imported-skipped"');
    expect(step1).toContain("Skipped 2 movements that were already imported.");
    const step2 = renderReview(
      applyActions(state, [
        { type: "acknowledge", value: true },
        { type: "setStep", step: 2 },
      ]),
    );
    expect(step2).toContain("Skipped 2 movements that were already imported.");
    expect(step2).toContain('data-testid="finances-concept-card-debit:compra mercadona"');
    expect(step2).not.toContain(`data-testid="review-row-${newRow.row_id}"`);
  });

  it("routes variable-category concepts to step 3, disables their rule by default and sends the explicit toggle", () => {
    const base = okReview({
      rows: [row({ category_variable: true, confidence: "medium" })],
      row_count: 1,
    });
    expect(base.rows[0]!.learn_rule).toBe(false);
    expect(buildConfirmPayload(base).rows[0]!.category_variable).toBeUndefined();
    expect(reviewSummary(base).individualCount).toBe(1);
    const step2 = applyActions(base, [{ type: "setStep", step: 2 }]);
    expect(renderReview(step2)).toContain("Step 2 of 3 · Confirmations");
    expect(renderReview(step2)).toContain("Continue to individual movements");
    const step3 = applyActions(step2, [{ type: "setStep", step: 3 }]);
    expect(step3.step).toBe(3);
    const html = renderReview(step3);
    expect(html).toContain("Step 3 of 3 · Individual movements");
    expect(html).toContain("Variable category: it will not be remembered");
    expect(html).toContain("This concept is always this category (remember it)");
    expect(buildConfirmPayload(step3).rows[0]!.learn_rule).toBe(false);
    const es = pwaTranslator("es");
    expect(es("Variable category: it will not be remembered")).toBe(
      "Categoría variable: no se recordará",
    );

    const key = conceptGroupKey(base.rows[0]!);
    const always = applyActions(step3, [
      { type: "setConceptVariable", conceptKey: key, variable: false },
    ]);
    expect(always.step).toBe(2);
    expect(always.rows[0]).toMatchObject({
      category_variable: false,
      category_variable_edited: true,
      learn_rule: true,
    });
    expect(buildConfirmPayload(always).rows[0]!.category_variable).toBe(false);
    expect(renderReview(always)).toContain("Learn rule");

    const normal = okReview({
      rows: [row({ category_variable: false })],
      row_count: 1,
    });
    expect(normal.rows[0]!.learn_rule).toBe(true);
    const normalKey = conceptGroupKey(normal.rows[0]!);
    const marked = applyActions(normal, [
      { type: "setConceptVariable", conceptKey: normalKey, variable: true },
    ]);
    expect(marked.rows[0]).toMatchObject({
      category_variable: true,
      category_variable_edited: true,
      learn_rule: false,
    });
    expect(buildConfirmPayload(marked).rows[0]!.category_variable).toBe(true);
    expect(renderReview(applyActions(marked, [{ type: "setStep", step: 2 }]))).toContain(
      "Continue to individual movements",
    );
  });

  it("enables Continue once the checksum is acknowledged and only then reaches step 2", () => {
    const blocked = reviewState();
    expect(applyActions(blocked, [{ type: "setStep", step: 2 }]).step).toBe(1);
    const state = applyActions(blocked, [{ type: "acknowledge", value: true }]);
    expect(canContinue(state)).toBe(true);
    expect(renderReview(state)).not.toMatch(/data-testid="finances-review-continue"[^>]*disabled/);
    const step2 = applyActions(state, [{ type: "setStep", step: 2 }]);
    expect(step2.step).toBe(2);
    const html = renderReview(step2);
    expect(html).toMatch(/data-testid="finances-import-confirm"/);
    expect(html).not.toMatch(/data-testid="finances-import-confirm"[^>]*disabled/);
  });

  it("shows the uncategorised blocker and keeps Continue disabled until it is resolved", () => {
    const state = reviewState({
      checksum: {
        ...reviewState().source.checksum,
        status: "ok",
        ok: true,
        ack_required: false,
        checks: [],
      },
      checksum_ok: true,
      checksum_ack_required: false,
      rows: [row({ category_key: null })],
    });
    expect(reviewBlockers(state).map((entry) => entry.kind)).toContain("missingCategory");
    const html = renderReview(state);
    expect(html).toContain("1 selected rows have no category.");
    expect(html).toMatch(/data-testid="finances-review-continue"[^>]*disabled/);
    expect(html).not.toContain('data-testid="finances-import-confirm"');

    const categorised = applyActions(state, [
      {
        type: "updateRow",
        rowId: state.rows[0]!.row_id,
        patch: { category_key: "food.groceries" },
      },
    ]);
    expect(hasReviewBlockers(categorised)).toBe(false);
    expect(renderReview(categorised)).not.toMatch(/data-testid="finances-review-continue"[^>]*disabled/);

    const removed = applyActions(state, [{ type: "dropRow", rowId: state.rows[0]!.row_id }]);
    expect(reviewBlockers(removed).map((entry) => entry.kind)).toEqual(["noSelection"]);
    expect(renderReview(removed)).toMatch(/data-testid="finances-review-continue"[^>]*disabled/);
  });

  it("shows only blocking rows in step 1 and every non-blocking row in step 2", () => {
    const missing = row({
      row_id: "55555555-5555-4555-8555-555555555551",
      concept: "SIN CATEGORIA",
      category_key: null,
    });
    const complete = row({
      row_id: "55555555-5555-4555-8555-555555555552",
      concept: "COCHE",
      category_key: "vehicle.fuel",
    });
    let state = okReview({ rows: [missing, complete], row_count: 2 });
    const step1 = renderReview(state);
    expect(step1).toContain("Blocking concepts");
    expect(step1).toContain('data-testid="finances-concept-card-debit:sin categoria"');
    expect(step1).not.toContain('data-testid="finances-concept-card-debit:coche"');
    expect(step1).not.toContain('data-testid="review-row-');
    expect(step1).toMatch(/data-testid="finances-review-continue"[^>]*disabled/);

    const resolved = applyActions(state, [
      {
        type: "updateRow",
        rowId: missing.row_id,
        patch: { category_key: "food.groceries" },
      },
    ]);
    const resolvedHtml = renderReview(resolved);
    expect(resolvedHtml).not.toContain('data-testid="review-row-');
    expect(resolvedHtml).toContain("No blocking issues remain.");
    expect(resolvedHtml).not.toMatch(/data-testid="finances-review-continue"[^>]*disabled/);

    state = applyActions(resolved, [{ type: "setStep", step: 2 }]);
    expect(state.step).toBe(2);
    const step2 = renderReview(state);
    expect(step2).toContain("Concepts to confirm");
    expect(step2).toContain('data-testid="finances-concept-card-debit:sin categoria"');
    expect(step2).toContain('data-testid="finances-concept-card-debit:coche"');
    expect(step2).not.toContain('data-testid="review-row-');
    expect(step2).not.toMatch(/data-testid="finances-import-confirm"[^>]*disabled/);
  });

  it("shows no rows in step 1 and every row in step 2 when there are no blockers", () => {
    const state = okReview();
    const step1 = renderReview(state);
    expect(step1).toContain("No blocking issues remain.");
    expect(step1).not.toContain('data-testid="review-row-');
    expect(step1).not.toMatch(/data-testid="finances-review-continue"[^>]*disabled/);

    const step2 = applyActions(state, [{ type: "setStep", step: 2 }]);
    const html = renderReview(step2);
    expect(html).toContain("Concepts to confirm");
    expect(html).toContain('data-testid="finances-concept-card-debit:compra mercadona"');
    expect(html).toContain('data-testid="finances-concept-movements-debit:compra mercadona"');
    expect(html).not.toContain('data-testid="review-row-');
    expect(html).not.toMatch(/data-testid="finances-import-confirm"[^>]*disabled/);
  });

  it("keeps step 2 open with a disabled Confirm and inline reason when an edit creates a blocker", () => {
    const state = applyActions(okReview({ rows: [row()], row_count: 1 }), [
      { type: "setStep", step: 2 },
    ]);
    const id = state.rows[0]!.row_id;
    expect(renderReview(state)).toContain('data-testid="finances-concept-card-debit:compra mercadona"');

    const edited = applyActions(state, [
      { type: "updateRow", rowId: id, patch: { category_key: null } },
    ]);
    expect(edited.step).toBe(2);
    expect(hasReviewBlockers(edited)).toBe(true);
    const html = renderReview(edited);
    expect(html).toContain("Step 2 of 2 · Confirmations");
    expect(html).toContain("No rows to confirm.");
    expect(html).not.toContain('data-testid="finances-concept-card-');
    expect(html).toContain("Resolve the blocking issues before confirming.");
    expect(html).toMatch(/data-testid="finances-import-confirm"[^>]*disabled/);
    expect(html).toContain('data-testid="finances-review-back"');

    const back = applyActions(edited, [{ type: "setStep", step: 1 }]);
    expect(back.step).toBe(1);
    const backHtml = renderReview(back);
    expect(backHtml).toContain('data-testid="finances-concept-card-debit:compra mercadona"');
    expect(backHtml).toMatch(/data-testid="finances-review-continue"[^>]*disabled/);
  });

  it("preserves step 2 edits and learn_rule when going back and builds the same payload", () => {
    let state = applyActions(okReview(), [{ type: "setStep", step: 2 }]);
    const id = state.rows[0]!.row_id;
    state = applyActions(state, [
      { type: "updateRow", rowId: id, patch: { beneficiary: "children" } },
      { type: "toggleLearnRule", rowId: id },
    ]);
    const payload = buildConfirmPayload(state);
    expect(payload.rows[0]).toMatchObject({ beneficiary: "children", learn_rule: false });
    const back = applyActions(state, [{ type: "setStep", step: 1 }]);
    expect(back.rows[0]).toMatchObject({ beneficiary: "children", learn_rule: false });
    expect(buildConfirmPayload(back)).toEqual(payload);
    const again = applyActions(back, [{ type: "setStep", step: 2 }]);
    expect(renderReview(again)).toContain('data-testid="finances-concept-card-debit:compra mercadona"');
    expect(buildConfirmPayload(again)).toEqual(payload);
  });

  it("skips the checksum blocker when the checksum is ok and shows the summary and non-blocking rows at step 2", () => {
    const base = reviewState({
      checksum: {
        ...reviewState().source.checksum,
        status: "ok",
        ok: true,
        ack_required: false,
        checks: [],
      },
      checksum_ok: true,
      checksum_ack_required: false,
      dropped_rows: 1,
      warnings: ["deterministic_fallback", "ai_rows_dropped:2"],
      rows: [
        row({
          row_id: "55555555-5555-4555-8555-555555555551",
          identical_in_batch: true,
          matched_rule_id: "66666666-6666-4666-8666-666666666666",
        }),
        row({
          row_id: "55555555-5555-4555-8555-555555555552",
          identical_in_batch: true,
          concept: "COMPRA MERCADONA",
          amount_minor: -4250,
        }),
        row({
          row_id: "55555555-5555-4555-8555-555555555553",
          concept: "COCHE",
          category_key: "vehicle.fuel",
        }),
      ],
      row_count: 3,
    });
    expect(reviewBlockers(base)).toEqual([]);
    expect(renderReview(base)).not.toContain("I have reviewed the difference");

    let state = applyActions(base, [{ type: "dropRow", rowId: "55555555-5555-4555-8555-555555555553" }]);
    state = applyActions(state, [{ type: "setStep", step: 2 }]);
    expect(state.step).toBe(2);
    const html = renderReview(state);
    expect(html).toContain("Step 2 of 2 · Confirmations");
    expect(html).toContain("Confirmation summary");
    expect(html).toContain("Period");
    expect(html).toContain("Currency");
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("Movements to create");
    expect(html).toContain("2 · 2 of 2 selected");
    expect(html).toContain("Rows omitted");
    expect(html).toContain("Rules to learn or update");
    expect(html).toContain("New rows");
    expect(html).toContain("Matched to an existing rule");
    expect(html).toContain("Identical rows");
    expect(html).toContain("Two identical movements in this extract, are they correct?");
    expect(html).toContain("Warnings");
    expect(html).toContain("The AI could not interpret the statement; the deterministic parser was used instead.");
    expect(html).toContain("The AI returned 2 rows that could not be used and were dropped.");
    expect(html).toContain("Adds up");
    expect(html).toContain("Concepts to confirm");
    expect(html).toContain('data-testid="finances-concept-card-debit:compra mercadona"');
    expect(html).not.toContain('data-testid="finances-concept-card-debit:coche"');
    expect(html).not.toContain('data-testid="review-row-');
    expect(html).toContain("Filters");
    expect(html).toContain('data-testid="finances-review-back"');
    expect(html).not.toMatch(/data-testid="finances-import-confirm"[^>]*disabled/);
    expect(reviewSummary(state)).toMatchObject({
      selectedCount: 2,
      totalCount: 3,
      omittedCount: 2,
      learnRuleCount: 1,
      identicalCount: 2,
    });
  });

  it("returns to step 1 with edits intact and builds the same confirmation payload", () => {
    const base = applyActions(reviewState(), [
      { type: "updateConcept", conceptKey: "debit:compra mercadona", patch: { beneficiary: "children" } },
      { type: "acknowledge", value: true },
    ]);
    const step2 = applyActions(base, [{ type: "setStep", step: 2 }]);
    const payload = buildConfirmPayload(step2);
    expect(payload.rows[0]!.beneficiary).toBe("children");
    expect(payload.acknowledge_checksum).toBe(true);

    const back = applyActions(step2, [{ type: "setStep", step: 1 }]);
    expect(back.step).toBe(1);
    expect(back.rows[0]!.beneficiary).toBe("children");
    expect(buildConfirmPayload(back)).toEqual(payload);
    const backHtml = renderReview(back);
    expect(backHtml).not.toContain('data-testid="review-row-');
    expect(backHtml).toContain("No blocking issues remain.");

    const again = applyActions(back, [{ type: "setStep", step: 2 }]);
    expect(again.step).toBe(2);
    expect(buildConfirmPayload(again)).toEqual(payload);
    expect(renderReview(again)).toContain(
      'data-testid="finances-concept-card-debit:compra mercadona"',
    );
    const submitting = applyActions(again, [{ type: "startSubmit" }]);
    const html = renderReview(submitting);
    expect(html).toContain("Confirming…");
    expect(html).toMatch(/data-testid="finances-import-confirm"[^>]*aria-busy="true"/);
    const confirmed = applyActions(submitting, [
      { type: "submitSucceeded", result: { import_id: "imp-1", created: 2, skipped: [] } },
    ]);
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.result?.created).toBe(2);
  });

  it("returns to step 1 when a validation failure means blockers remain", () => {
    let state = applyActions(reviewState(), [
      { type: "acknowledge", value: true },
      { type: "setStep", step: 2 },
      { type: "startSubmit" },
    ]);
    state = applyActions(state, [
      { type: "submitFailed", failure: { code: "conflict", reason: "checksum_ack_required", requestId: null } },
    ]);
    expect(state.step).toBe(1);
    expect(state.status).toBe("error");
    const html = renderReview(state);
    expect(html).toContain("Resolve the blocking issues before confirming.");
    expect(html).toContain("Review the statement check first.");
    expect(html).not.toContain('data-testid="finances-import-confirm"');
  });

  it("shows the account and bank account explicitly in the compact review header", () => {
    const html = renderReview(reviewState());
    expect(html).toContain('data-testid="finances-review-header"');
    expect(html).toContain("Review statement");
    expect(html).toContain("Discard review");
    expect(html).toContain('data-testid="finances-review-meta"');
    expect(html).toContain("Familia · Cuenta nómina · Nov 1, 2026 – Nov 30, 2026");
    expect(html).not.toContain('data-testid="finances-import-destination"');
  });

  it("hides the module chrome while a review is active and restores it on upload, result or discard", () => {
    expect(reviewUsesFocusMode(reviewState())).toBe(true);
    expect(reviewUsesFocusMode(applyActions(reviewState(), [{ type: "startSubmit" }]))).toBe(true);
    expect(
      reviewUsesFocusMode({ status: "confirmed" }),
    ).toBe(false);
    expect(reviewUsesFocusMode(null)).toBe(false);

    const uploadHtml = renderToStaticMarkup(
      <FinancesImportFlow
        options={OPTIONS}
        catalogue={catalogue}
        locale="en"
        labels={labels}
        homeLabels={homeLabels}
        currencies={["EUR", "USD"]}
        failureMessages={failureMessages}
        createAccountAction={noopAction}
        createBankAccountAction={noopAction}
        initialAccountId={ACCOUNT}
        chrome={<nav data-testid="finances-module-chrome">Tabs and group</nav>}
      />,
    );
    expect(uploadHtml).toContain('data-testid="finances-module-chrome"');

    const reviewHtml = renderReview(reviewState());
    expect(reviewHtml).toContain('data-testid="finances-review-header"');
    expect(reviewHtml).not.toContain("app-fin-tabs");
    expect(reviewHtml).not.toContain("app-fin-groupbar");
  });

  it("collapses the ok checksum, expands its detail table and keeps the full card when ack is required", () => {
    const ok = okReview();
    const okHtml = renderReview(ok);
    expect(okHtml).toContain('data-testid="finances-checksum-ok"');
    expect(okHtml).toMatch(/<details[^>]*data-testid="finances-checksum-ok"[^>]*>/);
    expect(okHtml).not.toMatch(/<details[^>]*data-testid="finances-checksum-ok"[^>]*open/);
    expect(okHtml).toContain("Statement check: Adds up");
    expect(okHtml).not.toContain('data-testid="finances-acknowledge-checksum"');

    const mismatchHtml = renderReview(reviewState());
    expect(mismatchHtml).toContain('data-testid="finances-checksum-full"');
    expect(mismatchHtml).not.toContain('data-testid="finances-checksum-ok"');
    expect(mismatchHtml).toContain('data-testid="finances-acknowledge-checksum"');
  });

  it("renders compact notes and a one-line blocker summary above the concept cards", () => {
    const state = okReview({
      rows: [row({ category_key: null })],
      row_count: 1,
    });
    const html = renderReview(state);
    expect(html).toContain('data-testid="finances-memory-note"');
    expect(html).toContain("app-fin-compact-note");
    expect(html).toContain('data-testid="finances-review-blockers"');
    expect(html).toMatch(/data-testid="finances-review-blockers"[^>]*class="app-fin-blockers-summary"/);
    expect(html).toContain("1 selected rows have no category.");
    expect(html).not.toContain('data-testid="finances-review-blockers" aria-live="polite" class="app-fin-card"');
    expect(html).toContain('data-testid="finances-concept-card-debit:compra mercadona"');
    expect(html).toContain('data-testid="finances-checksum-ok"');
  });

  it("renders step 2 with a compact summary whose chips stay visible and whose details expand", () => {
    const state = applyActions(
      okReview({ rows: [row()], row_count: 1 }),
      [{ type: "setStep", step: 2 }],
    );
    const html = renderReview(state);
    expect(html).toContain('data-testid="finances-review-summary"');
    expect(html).toContain('data-testid="finances-review-summary-chips"');
    expect(html).toContain("Concepts: 1");
    expect(html).toContain("Movements to create: 1");
    expect(html).toContain('data-testid="finances-review-header"');
    expect(html).toContain('data-testid="finances-review-meta"');
    expect(html).toContain("Period");
    expect(html).toContain('data-testid="finances-concept-card-debit:compra mercadona"');
  });

  it("keeps step 3 compact with the individual movement cards right after the header", () => {
    const state = applyActions(
      okReview({ rows: [row({ category_variable: true })], row_count: 1 }),
      [
        { type: "setStep", step: 2 },
        { type: "setStep", step: 3 },
      ],
    );
    const html = renderReview(state);
    expect(html).toContain('data-testid="finances-review-header"');
    expect(html).toContain("Step 3 of 3 · Individual movements");
    expect(html).toContain('data-testid="finances-memory-note"');
    expect(html).toContain('data-testid="finances-review-meta"');
    expect(html).toContain('data-testid="review-row-55555555-5555-4555-8555-555555555551"');
    expect(html).not.toContain('data-testid="finances-import-destination"');
  });

  it("offers save and exit in the review header without clearing the draft", () => {
    const html = renderToStaticMarkup(
      <ReviewStep
        state={reviewState()}
        catalogue={catalogue}
        envelopes={[{ id: ENVELOPE, account_id: ACCOUNT, name: "Casa", color_slot: "teal" }]}
        options={OPTIONS}
        labels={labels}
        failureMessages={failureMessages}
        locale="en"
        onAction={() => undefined}
        onConfirm={() => undefined}
        onReset={() => undefined}
        exitHref={`/app/finances/movements?account=${ACCOUNT}`}
      />,
    );
    expect(html).toContain('data-testid="finances-review-save-exit"');
    expect(html).toContain("Save and exit");
    expect(html).toContain(`/app/finances/movements?account=${ACCOUNT}`);
  });

  it("renders the result step with the destination, created and skipped counts and a link to the movements screen", () => {
    const html = renderToStaticMarkup(
      <ResultStep
        result={{
          import_id: "imp-1",
          created: 2,
          currency: "EUR",
          skipped: [
            {
              row_id: "55555555-5555-4555-8555-555555555551",
              reason: "already_imported",
              row: {
                ...row(),
                selected: true,
                learn_rule: false,
              },
            },
          ],
        }}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        options={OPTIONS}
        labels={labels}
        locale="en"
        onReset={() => undefined}
      />,
    );
    expect(html).toContain("Import complete");
    expect(html).toContain("Import destination");
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("Created 2 movements.");
    expect(html).toContain("COMPRA MERCADONA");
    expect(html).toContain("Already imported");
    expect(html).toContain(`/app/finances/movements?account=${ACCOUNT}`);
  });
});


describe("Finances PWA concept review", () => {
  const id = (n: number) => `55555555-5555-4555-8555-5555555555${String(n).padStart(2, "0")}`;

  it("groups by normalised concept and direction with count, total and confidence", () => {
    const state = okReview({
      rows: [
        row({ row_id: id(1), concept: "COMPRA MERCADONA", normalized_concept: "mercadona", amount_minor: -1000, confidence: "high" }),
        row({ row_id: id(2), concept: "MERCADONA S.L.", normalized_concept: "mercadona", amount_minor: -2500, confidence: "low" }),
        row({
          row_id: id(3),
          concept: "ABONO MERCADONA",
          normalized_concept: "mercadona",
          direction: "credit",
          amount_minor: 500,
          category_key: "income.refund",
          confidence: "medium",
        }),
      ],
      row_count: 3,
    });
    const groups = reviewConceptGroups(state);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ key: "debit:mercadona", count: 2, totalMinor: -3500, confidence: "low" });
    expect(groups[1]).toMatchObject({ key: "credit:mercadona", count: 1, totalMinor: 500 });
    const html = renderReview(applyActions(state, [{ type: "setStep", step: 2 }]));
    expect(html).toContain("COMPRA MERCADONA");
    expect(html).toContain("ABONO MERCADONA");
    expect(html).toContain("Movements: 2");
    expect(html).toContain("See movements");
    expect(html).toContain("Learn rule");
  });

  it("resolves a blocking concept from one card and routes mixed proposals individually", () => {
    const first = row({ row_id: id(1), concept: "SIN CATEGORIA", normalized_concept: "sin categoria", category_key: null, nature: null, recurring: null, cost_type: null, beneficiary: null, reimbursable: null });
    const second = row({ row_id: id(2), concept: "SIN CATEGORIA", normalized_concept: "sin categoria", category_key: null, nature: null, recurring: null, cost_type: null, beneficiary: null, reimbursable: null });
    let state = okReview({ rows: [first, second], row_count: 2 });
    const key = conceptGroupKey(first);
    const step1 = renderReview(state);
    expect(step1).toContain("Blocking concepts");
    expect(step1).toContain("Concept: SIN CATEGORIA");
    expect(step1).toMatch(/data-testid="finances-review-continue"[^>]*disabled/);
    state = applyActions(state, [
      { type: "updateConcept", conceptKey: key, patch: { category_key: "food.groceries" } },
    ]);
    expect(state.rows.every((entry) => entry.category_key === "food.groceries")).toBe(true);
    expect(hasReviewBlockers(state)).toBe(false);
    expect(renderReview(state)).not.toMatch(/data-testid="finances-review-continue"[^>]*disabled/);

    const mixed = okReview({
      rows: [
        row({ row_id: id(1), category_key: "food.groceries" }),
        row({ row_id: id(2), category_key: "vehicle.fuel" }),
      ],
      row_count: 2,
    });
    expect(reviewBlockers(mixed).map((entry) => entry.kind)).toContain("mixedProposal");
    const mixedHtml = renderReview(mixed);
    expect(mixedHtml).toContain("Mixed proposals: apply one classification to all or resolve them individually.");
    expect(mixedHtml).toContain("Apply this classification to all");
    expect(mixedHtml).toContain("Resolve individually");
    const individual = applyActions(mixed, [
      { type: "individualizeConcept", conceptKey: "debit:compra mercadona" },
      { type: "setStep", step: 2 },
      { type: "setStep", step: 3 },
    ]);
    expect(individual.step).toBe(3);
    expect(buildConfirmPayload(individual).rows.every((entry) => entry.learn_rule === false)).toBe(true);
    expect(renderReview(individual)).toContain("Step 3 of 3 · Individual movements");
  });

  it("edits every row of a concept card and shows an existing rule without re-learning by default", () => {
    const ruleId = "66666666-6666-4666-8666-666666666666";
    let state = okReview({
      rows: [
        row({ row_id: id(1), matched_rule_id: ruleId }),
        row({ row_id: id(2), matched_rule_id: ruleId }),
      ],
      row_count: 2,
    });
    expect(state.rows.every((entry) => entry.learn_rule === false)).toBe(true);
    expect(reviewSummary(state)).toMatchObject({ conceptCount: 1, learnRuleCount: 0, matchedRuleCount: 1 });
    state = applyActions(state, [
      { type: "setStep", step: 2 },
      { type: "updateConcept", conceptKey: "debit:compra mercadona", patch: { beneficiary: "children" } },
    ]);
    expect(state.rows.every((entry) => entry.beneficiary === "children")).toBe(true);
    expect(buildConfirmPayload(state).rows.every((entry) => entry.learn_rule === false)).toBe(true);
    const html = renderReview(state);
    expect(html).toContain("Existing rule");
    expect(html).toContain("Concepts to confirm");
    expect(html).toContain("Total");

    const updated = reviewReducer(state, {
      type: "toggleConceptLearnRule",
      conceptKey: "debit:compra mercadona",
    });
    expect(updated.rows.every((entry) => entry.learn_rule === true)).toBe(true);
    expect(reviewSummary(updated).learnRuleCount).toBe(1);
    expect(buildConfirmPayload(updated).rows.every((entry) => entry.learn_rule === true)).toBe(true);
  });

  it("shows adaptive 2/2, 2/3 and 3/3 steps, skips step 3 when empty and preserves edits going back", () => {
    const simple = applyActions(okReview({ rows: [row()], row_count: 1 }), [
      { type: "setStep", step: 2 },
    ]);
    expect(needsIndividualStep(simple)).toBe(false);
    expect(renderReview(simple)).toContain("Step 2 of 2 · Confirmations");
    expect(renderReview(simple)).toContain('data-testid="finances-import-confirm"');
    expect(reviewReducer(simple, { type: "setStep", step: 3 }).step).toBe(2);

    const two = okReview({
      rows: [
        row({ row_id: id(1), amount_minor: -1000 }),
        row({ row_id: id(2), amount_minor: -2000 }),
      ],
      row_count: 2,
    });
    const key = "debit:compra mercadona";
    let state = applyActions(two, [
      { type: "setStep", step: 2 },
      { type: "updateConcept", conceptKey: key, patch: { beneficiary: "children" } },
      { type: "toggleConceptLearnRule", conceptKey: key },
    ]);
    expect(state.rows.every((entry) => entry.learn_rule === false)).toBe(true);
    const step2 = renderReview(state);
    expect(step2).toContain("Step 2 of 3 · Confirmations");
    expect(step2).toContain("Continue to individual movements");
    expect(step2).not.toContain('data-testid="finances-import-confirm"');
    expect(canContinueToIndividual(state)).toBe(true);

    state = applyActions(state, [{ type: "setStep", step: 3 }]);
    expect(state.step).toBe(3);
    const step3 = renderReview(state);
    expect(step3).toContain("Step 3 of 3 · Individual movements");
    expect(step3).toContain("Movements reviewed individually do not learn a rule.");
    expect(step3).toContain("Do not remember");
    expect(step3).toContain(`data-testid="review-row-${id(1)}"`);
    expect(step3).toContain(`data-testid="review-row-${id(2)}"`);
    expect(buildConfirmPayload(state).rows.every((entry) => entry.learn_rule === false)).toBe(true);

    const edited = reviewReducer(state, {
      type: "updateRow",
      rowId: id(1),
      patch: { category_key: "vehicle.fuel" },
    });
    const back = reviewReducer(edited, { type: "setStep", step: 2 });
    expect(back.rows[0]).toMatchObject({ category_key: "vehicle.fuel", beneficiary: "children" });
    const again = reviewReducer(back, { type: "setStep", step: 3 });
    expect(again.rows[0]).toMatchObject({ category_key: "vehicle.fuel", beneficiary: "children" });

    const consistent = applyActions(two, [
      { type: "setStep", step: 2 },
      { type: "updateConcept", conceptKey: key, patch: { beneficiary: "children" } },
      { type: "toggleConceptLearnRule", conceptKey: key },
      { type: "setStep", step: 3 },
      { type: "toggleConceptLearnRule", conceptKey: key },
    ]);
    expect(consistent.step).toBe(2);
    expect(consistent.rows.every((entry) => entry.learn_rule && entry.beneficiary === "children")).toBe(true);
    expect(renderReview(consistent)).toContain("Concepts to confirm");
  });

  it("routes variable concepts to step 3 and validates selected movements only", () => {
    const missing = row({
      row_id: id(1),
      concept: "BIZUM A MARIA",
      normalized_concept: "bizum a maria",
      category_variable: true,
      category_key: null,
      nature: null,
      recurring: null,
      cost_type: null,
      beneficiary: null,
      reimbursable: null,
    });
    const complete = row({
      row_id: id(2),
      concept: "BIZUM A MARIA",
      normalized_concept: "bizum a maria",
      category_variable: true,
    });
    let state = okReview({ rows: [missing, complete], row_count: 2 });
    expect(hasReviewBlockers(state)).toBe(false);
    expect(needsIndividualStep(state)).toBe(true);
    state = applyActions(state, [
      { type: "setStep", step: 2 },
      { type: "setStep", step: 3 },
    ]);
    expect(state.step).toBe(3);
    expect(canConfirm(state)).toBe(false);
    const html = renderReview(state);
    expect(html).toContain("Variable category: it will not be remembered");
    expect(html).toContain("This concept is always this category (remember it)");
    expect(html).toContain("Resolve these movements individually before confirming.");
    expect(html).toMatch(/data-testid="finances-import-confirm"[^>]*disabled/);

    const resolved = reviewReducer(state, {
      type: "updateRow",
      rowId: id(1),
      patch: { category_key: "food.groceries" },
    });
    expect(canConfirm(resolved)).toBe(true);
    expect(buildConfirmPayload(resolved).rows.every((entry) => entry.learn_rule === false)).toBe(true);
    const excluded = reviewReducer(resolved, { type: "toggleSelected", rowId: id(1) });
    expect(buildConfirmPayload(excluded).rows.map((entry) => entry.row_id)).toEqual([id(2)]);
    expect(renderReview(excluded)).not.toContain(`data-testid="review-row-${id(1)}"`);
  });

  it("step 3 pending view shows only movements missing classification with clear badges", () => {
    const missing = row({
      row_id: id(1),
      concept: "BIZUM A MARIA",
      normalized_concept: "bizum a maria",
      category_variable: true,
      category_key: null,
      nature: null,
      recurring: null,
      cost_type: null,
      beneficiary: null,
      reimbursable: null,
    });
    const missingAttributes = row({
      row_id: id(3),
      concept: "BIZUM A MARIA",
      normalized_concept: "bizum a maria",
      category_variable: true,
      nature: null,
    });
    const complete = row({
      row_id: id(2),
      concept: "BIZUM A MARIA",
      normalized_concept: "bizum a maria",
      category_variable: true,
    });
    const state = applyActions(okReview({ rows: [missing, missingAttributes, complete], row_count: 3 }), [
      { type: "setStep", step: 2 },
      { type: "setStep", step: 3 },
    ]);
    const html = renderReview(state);
    expect(html).toContain("Pending (2)");
    expect(html).toContain("All (3)");
    expect(html).toContain('data-testid="finances-individual-pending-jump"');
    expect(html).toContain(`data-testid="review-row-${id(1)}"`);
    expect(html).toContain(`data-testid="review-row-${id(3)}"`);
    expect(html).not.toContain(`data-testid="review-row-${id(2)}"`);
    expect(html).toContain(`data-testid="finances-row-missing-${id(1)}"`);
    expect(html).toContain(`data-testid="finances-row-missing-${id(3)}"`);
    expect(html).toContain("Missing category");
    expect(html).toContain("Missing attributes");
    expect(html).toContain("app-fin-movement--pending");
  });

  it("shows pending step 3 groups first and exposes a concept-level edit action", () => {
    const missing = row({
      row_id: id(1),
      concept: "BIZUM A MARIA",
      normalized_concept: "bizum a maria",
      category_variable: true,
      category_key: null,
      nature: null,
      recurring: null,
      cost_type: null,
      beneficiary: null,
      reimbursable: null,
    });
    const complete = row({
      row_id: id(2),
      concept: "COMPRA MERCADONA",
      normalized_concept: "compra mercadona",
      category_variable: true,
    });
    const state = applyActions(okReview({ rows: [missing, complete], row_count: 2 }), [
      { type: "setStep", step: 2 },
      { type: "setStep", step: 3 },
    ]);
    const html = renderReview(state);
    expect(html).toContain('data-testid="finances-individual-pending"');
    expect(html).toContain("Resolve these movements individually before confirming. (1)");
    expect(html).toContain('data-testid="finances-individual-show-pending"');
    expect(html).toContain('data-testid="finances-individual-show-all"');
    expect(html).toContain("Pending (1)");
    expect(html).toContain("All (2)");
    expect(html).toContain('data-testid="finances-individual-edit-debit:bizum a maria"');
    expect(html).toContain('data-testid="finances-individual-group-debit:bizum a maria"');
    expect(html).not.toContain('data-testid="finances-individual-group-debit:compra mercadona"');
  });

  it("shows the fallback notice on steps 1, 2 and 3 only when the deterministic fallback warning is present", () => {
    const notice =
      "The AI could not interpret the statement; the basic parser was used instead, so categories may be missing.";
    const fallback = okReview({ warnings: ["deterministic_fallback"] });
    const plain = okReview();

    const step1 = renderReview(fallback);
    expect(step1).toContain('data-testid="finances-review-fallback-warning"');
    expect(step1).toContain(notice);
    expect(renderReview(plain)).not.toContain('data-testid="finances-review-fallback-warning"');

    const step2 = renderReview(applyActions(fallback, [{ type: "setStep", step: 2 }]));
    expect(step2).toContain('data-testid="finances-review-fallback-warning"');
    expect(step2).toContain(notice);
    expect(
      renderReview(applyActions(plain, [{ type: "setStep", step: 2 }])),
    ).not.toContain('data-testid="finances-review-fallback-warning"');

    const variableFallback = okReview({
      rows: [row({ category_variable: true })],
      row_count: 1,
      warnings: ["deterministic_fallback"],
    });
    const step3 = renderReview(
      applyActions(variableFallback, [
        { type: "setStep", step: 2 },
        { type: "setStep", step: 3 },
      ]),
    );
    expect(step3).toContain("Step 3 of 3 · Individual movements");
    expect(step3).toContain('data-testid="finances-review-fallback-warning"');
    expect(step3).toContain(notice);
    const plainVariable = okReview({
      rows: [row({ category_variable: true })],
      row_count: 1,
    });
    expect(
      renderReview(
        applyActions(plainVariable, [
          { type: "setStep", step: 2 },
          { type: "setStep", step: 3 },
        ]),
      ),
    ).not.toContain('data-testid="finances-review-fallback-warning"');
  });
});
