import { describe, expect, it } from "vitest";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type {
  ChecksumResult,
  ReviewRow,
  StatementReview,
} from "@027apps/finances/extraction/types.js";
import { applyFinancesClassificationPatch } from "@/components/app/finances/classification-fields";
import { financesClassificationLabels } from "@/lib/app/finances-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";
import {
  applyActions,
  applyRowPatch,
  blockingConceptGroups,
  buildConfirmPayload,
  confirmableConceptGroups,
  createReviewState,
  invalidIndividualRows,
  needsIndividualStep,
  normalizeClassificationCoherence,
  reviewBlockers,
  reviewConceptGroups,
  reviewProgress,
  reviewReducer,
  reviewSummary,
  type ReviewRowDraft,
} from "./review-state";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";

function checksum(): ChecksumResult {
  return {
    status: "ok",
    ok: true,
    ack_required: false,
    opening_balance_minor: 0,
    closing_balance_minor: 0,
    declared: {
      opening_balance_minor: 0,
      closing_balance_minor: 0,
      total_in_minor: null,
      total_out_minor: null,
      period_start: "2026-11-01",
      period_end: "2026-11-30",
    },
    calculated: { sum_minor: 0, in_minor: 0, out_minor: 0 },
    checks: [],
    continuity: { checked: 0, mismatches: 0, ok: null },
    differences: {},
  };
}

function row(overrides: Partial<ReviewRow> = {}): ReviewRow {
  const concept = overrides.concept ?? "NETFLIX";
  return {
    row_id: "55555555-5555-4555-8555-555555555551",
    occurred_on: "2026-11-03",
    amount_minor: -1299,
    direction: "debit",
    concept,
    normalized_concept: concept.toLowerCase(),
    normalization_version: 1,
    category_key: "leisure.subscriptions",
    nature: "subscription",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: null,
    matched_rule_id: null,
    rule_source: "none",
    confidence: "medium",
    confidence_reasons: ["no_rule"],
    identical_in_batch: false,
    occurrence: 1,
    category_variable: false,
    model_estimate: null,
    balance_after_minor: null,
    ...overrides,
  };
}

function review(rows: ReviewRow[]): StatementReview {
  return {
    format: "csv",
    account_id: ACCOUNT,
    bank_account_id: BANK,
    period_start: "2026-11-01",
    period_end: "2026-11-30",
    currency: "EUR",
    rows,
    row_count: rows.length,
    checksum: checksum(),
    checksum_ok: true,
    checksum_ack_required: false,
    profile: null,
    profile_detected: false,
    warnings: [],
    dropped_rows: 0,
    already_imported_count: 0,
    already_imported_all: false,
    review_token: "token",
    token_expires_at: "2026-12-15T12:00:00Z",
  };
}

describe("subscription coherence in the review state", () => {
  it("normalises a contradictory AI or legacy subscription proposal before display", () => {
    const state = createReviewState(review([row()]));
    expect(state.rows[0]).toMatchObject({
      nature: "subscription",
      recurring: "yes",
      cost_type: "fixed",
    });
    // Fully coherent values keep the same reference and untouched values.
    const coherent = {
      nature: "subscription",
      recurring: "yes",
      cost_type: "fixed",
    } as const;
    expect(normalizeClassificationCoherence(coherent)).toBe(coherent);
    const regular = { nature: "one_off", recurring: "yes", cost_type: "variable" } as const;
    expect(normalizeClassificationCoherence(regular)).toBe(regular);
  });

  it("sets recurring yes and fixed cost when choosing subscription and blocks contradictions", () => {
    let state = createReviewState(review([row({ nature: "one_off", recurring: "no", cost_type: "variable" })]));
    state = applyActions(state, [
      { type: "updateRow", rowId: state.rows[0]!.row_id, patch: { nature: "subscription" } },
    ]);
    expect(state.rows[0]).toMatchObject({ nature: "subscription", recurring: "yes", cost_type: "fixed" });

    state = applyActions(state, [
      { type: "updateRow", rowId: state.rows[0]!.row_id, patch: { recurring: "no" } },
      { type: "updateRow", rowId: state.rows[0]!.row_id, patch: { cost_type: "variable" } },
    ]);
    expect(state.rows[0]).toMatchObject({ nature: "subscription", recurring: "yes", cost_type: "fixed" });

    // Leaving subscription unlocks the values and preserves the last valid ones.
    state = applyActions(state, [
      { type: "updateRow", rowId: state.rows[0]!.row_id, patch: { nature: "one_off" } },
      { type: "updateRow", rowId: state.rows[0]!.row_id, patch: { recurring: "no", cost_type: "variable" } },
    ]);
    expect(state.rows[0]).toMatchObject({ nature: "one_off", recurring: "no", cost_type: "variable" });
  });

  it("applies the invariant to concept-wide edits, copies and confirm payloads", () => {
    let state = createReviewState(review([row({ nature: "subscription", recurring: "no", cost_type: "variable" })]));
    state = reviewReducer(state, {
      type: "updateConcept",
      conceptKey: "debit:netflix",
      patch: { nature: "subscription" },
    });
    expect(state.rows.every((entry) => entry.recurring === "yes" && entry.cost_type === "fixed")).toBe(true);

    const payload = buildConfirmPayload(state);
    expect(payload.rows[0]).toMatchObject({
      nature: "subscription",
      recurring: "yes",
      cost_type: "fixed",
    });

    const rowPatch: ReviewRowDraft = {
      ...state.rows[0]!,
      nature: "subscription",
      recurring: "no",
      cost_type: "variable",
    };
    const coherent = applyRowPatch(rowPatch, { nature: "subscription" });
    expect(coherent).toMatchObject({ recurring: "yes", cost_type: "fixed" });
  });

  it("normalises PWA correction patches through the shared classification helper", () => {
    const current = {
      category_key: "leisure.subscriptions",
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
      beneficiary: "household",
      reimbursable: "no",
      envelope_id: null,
    };
    expect(
      applyFinancesClassificationPatch(current, {
        nature: "subscription",
        recurring: "no",
        cost_type: "variable",
      }),
    ).toMatchObject({ nature: "subscription", recurring: "yes", cost_type: "fixed" });

    const afterTransfer = applyFinancesClassificationPatch(current, {
      category_key: "internal.transfer",
    });
    expect(afterTransfer.nature).toBe("transfer");
    expect(afterTransfer.category_key).toBe("internal.transfer");
  });

  it("computes review progress across checksum, blocking, confirmation and individual items", () => {
    const missing = row({
      row_id: "55555555-5555-4555-8555-555555555552",
      concept: "DINERS",
      normalized_concept: "diners",
      category_key: null,
      nature: null,
      recurring: null,
      cost_type: null,
      beneficiary: null,
      reimbursable: null,
    });
    const base = review([row(), missing]);
    let state = createReviewState({
      ...base,
      checksum: { ...base.checksum, status: "mismatch", ok: false, ack_required: true },
      checksum_ok: false,
      checksum_ack_required: true,
    });
    expect(reviewProgress(state)).toEqual({ completed: 1, total: 3, percent: 33 });
    state = applyActions(state, [{ type: "acknowledge", value: true }]);
    expect(reviewProgress(state)).toEqual({ completed: 2, total: 3, percent: 67 });
    state = applyActions(state, [
      { type: "updateRow", rowId: missing.row_id, patch: { category_key: "otros.varios" } },
    ]);
    expect(reviewProgress(state)).toEqual({ completed: 3, total: 3, percent: 100 });

    const individual = createReviewState(
      review([
        row({
          row_id: "55555555-5555-4555-8555-555555555553",
          concept: "BIZUM",
          normalized_concept: "bizum",
          category_variable: true,
        }),
        row({
          row_id: "55555555-5555-4555-8555-555555555554",
          concept: "BIZUM",
          normalized_concept: "bizum",
          category_variable: true,
          category_key: null,
          nature: null,
          recurring: null,
          cost_type: null,
          beneficiary: null,
          reimbursable: null,
        }),
      ]),
    );
    expect(reviewProgress(individual)).toEqual({ completed: 1, total: 2, percent: 50 });
    const resolved = applyActions(individual, [
      {
        type: "updateRow",
        rowId: "55555555-5555-4555-8555-555555555554",
        patch: { category_key: "otros.transferencias" },
      },
    ]);
    expect(reviewProgress(resolved)).toEqual({ completed: 2, total: 2, percent: 100 });
  });

  it("caches derived review selectors per immutable snapshot and reuses groups across step changes", () => {
    const state = createReviewState(
      review([
        row(),
        row({
          row_id: "55555555-5555-4555-8555-555555555552",
          concept: "SPOTIFY",
          normalized_concept: "spotify",
        }),
      ]),
    );
    expect(reviewConceptGroups(state)).toBe(reviewConceptGroups(state));
    expect(blockingConceptGroups(state)).toBe(blockingConceptGroups(state));
    expect(confirmableConceptGroups(state)).toBe(confirmableConceptGroups(state));
    expect(reviewSummary(state)).toBe(reviewSummary(state));
    expect(reviewBlockers(state)).toBe(reviewBlockers(state));
    expect(invalidIndividualRows(state)).toBe(invalidIndividualRows(state));
    expect(needsIndividualStep(state)).toBe(needsIndividualStep(state));

    const step2 = reviewReducer(state, { type: "setStep", step: 2 });
    expect(reviewConceptGroups(step2)).toBe(reviewConceptGroups(state));
    const submitting = reviewReducer(step2, { type: "startSubmit" });
    expect(reviewConceptGroups(submitting)).toBe(reviewConceptGroups(state));
    expect(reviewSummary(submitting)).not.toBe(reviewSummary(state));

    const edited = reviewReducer(state, {
      type: "updateRow",
      rowId: state.rows[0]!.row_id,
      patch: { beneficiary: "children" },
    });
    expect(reviewConceptGroups(edited)).not.toBe(reviewConceptGroups(state));
    expect(reviewSummary(edited)).not.toBe(reviewSummary(state));
  });

  it("labels the ordinary nature clearly and exposes subscription copy in all shipped web locales", () => {
    const es = financesClassificationLabels(pwaTranslator("es"));
    expect(es.natureOption.one_off).toBe("Gasto ordinario");
    expect(es.natureOption.subscription).toBe("Suscripción");
    expect(es.subscriptionHint).toBe("Una suscripción es siempre recurrente y de coste fijo.");
    expect(es.recurringSubscription).toBe("Sí (suscripción)");
    expect(es.fixedSubscription).toBe("Fijo (suscripción)");
    expect(es.noCategory).toBe("Sin categoría");
    expect(es.categorySearch).toBe("Buscar categoría…");
    expect(es.categorySearchEmpty).toBe("Sin resultados.");
    const en = financesClassificationLabels(pwaTranslator("en"));
    expect(en.natureOption.one_off).toBe("Regular expense");
    expect(en.noCategory).toBe("No category");
    expect(localizedCatalogue("es").leaves.find((leaf) => leaf.key === "food.groceries")?.label).toBe(
      "Supermercado",
    );
  });
});
