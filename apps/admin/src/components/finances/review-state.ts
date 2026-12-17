import type {
  ConfidenceLevel,
  ReviewRow,
  StatementReview,
} from "@027apps/finances/extraction/types.js";
import type {
  BudgetAlert,
  ConfirmImportPayload,
  FinancesFailure,
} from "@/lib/finances-client";

/**
 * Client-side model of a statement review (spec §6.2, task 08). Everything
 * lives in React memory: no storage API, cookie or URL parameter ever carries
 * these rows. Reloading the page drops the state, which is the accepted price
 * for not persisting the statement.
 */

export interface ReviewRowDraft extends ReviewRow {
  selected: boolean;
  learn_rule: boolean;
  /** True once the reviewer explicitly marks or unmarks the concept variable. */
  category_variable_edited?: boolean;
}

export type ConfidenceFilter = "all" | ConfidenceLevel;

export interface ReviewFilters {
  confidence: ConfidenceFilter;
  identicalOnly: boolean;
}

export interface SkippedRowView {
  row_id: string;
  reason: "already_imported";
  row: ReviewRowDraft | null;
}

export interface ConfirmResultView {
  import_id: string;
  created: number;
  currency: string;
  skipped: SkippedRowView[];
  /** Monthly budgets the import pushed past 80 % or 100 %. */
  budget_alerts?: BudgetAlert[];
}

export type ReviewStatus = "review" | "submitting" | "confirmed" | "error";

/** The import review is presented in two steps: blockers first, then confirmations. */
export type ReviewStepNumber = 1 | 2;

export interface ReviewState {
  source: StatementReview;
  rows: ReviewRowDraft[];
  filters: ReviewFilters;
  acknowledged: boolean;
  status: ReviewStatus;
  failure: FinancesFailure | null;
  result: ConfirmResultView | null;
  /** Starts at 1 (blocking issues); reset when a different review opens. */
  step: ReviewStepNumber;
  /** Set when the review was returned to step 1 because blockers remained. */
  stepNotice: "blocked" | null;
}

export type ReviewRowPatch = Partial<
  Pick<
    ReviewRow,
    | "category_key"
    | "nature"
    | "recurring"
    | "cost_type"
    | "beneficiary"
    | "reimbursable"
    | "envelope_id"
  >
>;

export type ReviewAction =
  | { type: "toggleSelected"; rowId: string }
  | { type: "selectAll" }
  | { type: "acceptHighConfidence" }
  | { type: "dropRow"; rowId: string }
  | { type: "dropOneIdentical"; rowId: string }
  | { type: "updateRow"; rowId: string; patch: ReviewRowPatch }
  | { type: "toggleLearnRule"; rowId: string }
  | { type: "setCategoryVariable"; rowId: string; variable: boolean }
  | { type: "setFilter"; filters: Partial<ReviewFilters> }
  | { type: "acknowledge"; value: boolean }
  | { type: "setStep"; step: ReviewStepNumber }
  | { type: "startSubmit" }
  | { type: "submitFailed"; failure: FinancesFailure }
  | { type: "submitSucceeded"; result: { import_id: string; created: number; skipped: Array<{ row_id: string; reason: "already_imported" }>; budget_alerts?: BudgetAlert[] } };

export interface ConfirmBlockers {
  ackRequired: boolean;
  ackMissing: boolean;
  noSelection: boolean;
  missingCategory: number;
  missingAttributes: number;
  selectedCount: number;
}

export interface ReviewBlocker {
  kind: "noSelection" | "missingCategory" | "missingAttributes" | "checksumAck";
  count?: number;
}

export interface ReviewSummary {
  selectedCount: number;
  totalCount: number;
  omittedCount: number;
  alreadyImportedCount: number;
  learnRuleCount: number;
  newRowCount: number;
  matchedRuleCount: number;
  identicalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  checksumStatus: StatementReview["checksum"]["status"];
  ackRequired: boolean;
  acknowledged: boolean;
}

const EMPTY_ATTRIBUTE_DEFAULTS = {
  recurring: "no",
  cost_type: "variable",
  beneficiary: "household",
  reimbursable: "no",
} as const;

function hasCategory(row: Pick<ReviewRow, "category_key">): boolean {
  return row.category_key !== null && row.category_key.trim() !== "";
}

function missingRequiredAttributes(
  row: Pick<
    ReviewRow,
    "category_key" | "nature" | "recurring" | "cost_type" | "beneficiary" | "reimbursable"
  >,
): boolean {
  return (
    hasCategory(row) &&
    (row.nature === null ||
      row.recurring === null ||
      row.cost_type === null ||
      row.beneficiary === null ||
      row.reimbursable === null)
  );
}

/**
 * A selected row that blocks confirmation: it has no category or is missing a
 * required attribute. Unselected rows are not imported and never block; dropped
 * rows leave the state entirely.
 */
export function isBlockingRow(
  row: Pick<
    ReviewRowDraft,
    | "selected"
    | "category_key"
    | "nature"
    | "recurring"
    | "cost_type"
    | "beneficiary"
    | "reimbursable"
  >,
): boolean {
  if (!row.selected) return false;
  return !hasCategory(row) || missingRequiredAttributes(row);
}

function identityKey(row: Pick<ReviewRow, "occurred_on" | "amount_minor" | "concept">): string {
  return `${row.occurred_on}|${row.amount_minor}|${row.concept.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

function recomputeIdentical(rows: ReviewRowDraft[]): ReviewRowDraft[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = identityKey(row);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return rows.map((row) => ({
    ...row,
    identical_in_batch: (counts.get(identityKey(row)) ?? 0) > 1,
  }));
}

function withSelectionDefaults(row: ReviewRow): ReviewRowDraft {
  return {
    ...row,
    selected: true,
    // A matched rule already classifies future imports; a new merchant needs
    // the learned rule unless the user turns it off (spec §7.3). A variable
    // category never learns a concept rule unless the reviewer unmarks it.
    learn_rule: row.matched_rule_id === null && !row.category_variable,
  };
}

export function createReviewState(review: StatementReview): ReviewState {
  return {
    source: review,
    rows: review.rows.map(withSelectionDefaults),
    filters: { confidence: "all", identicalOnly: false },
    acknowledged: false,
    status: "review",
    failure: null,
    result: null,
    step: 1,
    stepNotice: null,
  };
}

export type StatementExtractionOutcome =
  | { kind: "review"; state: ReviewState }
  | { kind: "already_imported_all"; count: number }
  | { kind: "empty" };

/**
 * Decides what the import screen shows after extraction: the review with its
 * new rows, the all-already-imported notice (no review/confirm), or an empty
 * answer that must not open a confirmable review.
 */
export function extractionOutcome(review: StatementReview): StatementExtractionOutcome {
  if (review.already_imported_all) {
    return { kind: "already_imported_all", count: review.already_imported_count };
  }
  if (review.rows.length === 0) return { kind: "empty" };
  return { kind: "review", state: createReviewState(review) };
}

function matchesFilters(row: ReviewRowDraft, filters: ReviewFilters): boolean {
  if (filters.confidence !== "all" && row.confidence !== filters.confidence) return false;
  if (filters.identicalOnly && !row.identical_in_batch) return false;
  return true;
}

export function visibleRows(state: ReviewState): ReviewRowDraft[] {
  return state.rows.filter((row) => matchesFilters(row, state.filters));
}

/** Rows that block confirmation: selected rows without a category or attributes. */
export function blockingRows(state: ReviewState): ReviewRowDraft[] {
  return state.rows.filter(isBlockingRow);
}

/** Every row that confirmation can show and import (non-blocking rows). */
export function nonBlockingRows(state: ReviewState): ReviewRowDraft[] {
  return state.rows.filter((row) => !isBlockingRow(row));
}

/** Non-blocking rows narrowed by the review filters. */
export function visibleNonBlockingRows(state: ReviewState): ReviewRowDraft[] {
  return nonBlockingRows(state).filter((row) => matchesFilters(row, state.filters));
}

export function selectedRows(state: ReviewState): ReviewRowDraft[] {
  return state.rows.filter((row) => row.selected);
}

export function confirmBlockers(state: ReviewState): ConfirmBlockers {
  const selected = selectedRows(state);
  return {
    ackRequired: state.source.checksum_ack_required || state.source.checksum.status !== "ok",
    ackMissing:
      (state.source.checksum_ack_required || state.source.checksum.status !== "ok") &&
      !state.acknowledged,
    noSelection: selected.length === 0,
    missingCategory: selected.filter((row) => !hasCategory(row)).length,
    missingAttributes: selected.filter(missingRequiredAttributes).length,
    selectedCount: selected.length,
  };
}

/** Every blocking issue that keeps the review from reaching confirmation. */
export function reviewBlockers(state: ReviewState): ReviewBlocker[] {
  const blockers = confirmBlockers(state);
  const list: ReviewBlocker[] = [];
  if (blockers.noSelection) list.push({ kind: "noSelection" });
  if (blockers.missingCategory > 0) {
    list.push({ kind: "missingCategory", count: blockers.missingCategory });
  }
  if (blockers.missingAttributes > 0) {
    list.push({ kind: "missingAttributes", count: blockers.missingAttributes });
  }
  if (blockers.ackMissing) list.push({ kind: "checksumAck" });
  return list;
}

export function hasReviewBlockers(state: ReviewState): boolean {
  return reviewBlockers(state).length > 0;
}

export function canConfirm(state: ReviewState): boolean {
  if (state.status === "submitting" || state.status === "confirmed") return false;
  return !hasReviewBlockers(state);
}

/** Step 1's primary action: available once no blocking issue remains. */
export function canContinue(state: ReviewState): boolean {
  return canConfirm(state);
}

/** Read-only figures shown in the step 2 confirmation summary. */
export function reviewSummary(state: ReviewState): ReviewSummary {
  const selected = selectedRows(state);
  const totalCount = state.source.row_count;
  const excluded = Math.max(0, totalCount - selected.length);
  return {
    selectedCount: selected.length,
    totalCount,
    omittedCount: excluded + Math.max(0, state.source.dropped_rows),
    alreadyImportedCount: state.source.already_imported_count,
    learnRuleCount: selected.filter((row) => row.learn_rule).length,
    newRowCount: selected.filter((row) => row.matched_rule_id === null).length,
    matchedRuleCount: selected.filter((row) => row.matched_rule_id !== null).length,
    identicalCount: selected.filter((row) => row.identical_in_batch).length,
    highCount: selected.filter((row) => row.confidence === "high").length,
    mediumCount: selected.filter((row) => row.confidence === "medium").length,
    lowCount: selected.filter((row) => row.confidence === "low").length,
    checksumStatus: state.source.checksum.status,
    ackRequired: state.source.checksum_ack_required || state.source.checksum.status !== "ok",
    acknowledged: state.acknowledged,
  };
}

/** Server reasons that mean the user must fix a blocking issue before confirming. */
export function failureReturnsToBlockers(failure: FinancesFailure): boolean {
  return (
    failure.reason === "uncategorised_movements" ||
    failure.reason === "checksum_ack_required" ||
    failure.reason === "invalid_rows" ||
    failure.reason === "invalid_category" ||
    failure.reason === "invalid_nature_for_category" ||
    failure.reason === "reimbursable_requires_work_category" ||
    failure.reason === "invalid_envelope"
  );
}

export function buildConfirmPayload(state: ReviewState): ConfirmImportPayload {
  const rows = selectedRows(state).map((row) => ({
    row_id: row.row_id,
    occurred_on: row.occurred_on,
    amount_minor: row.amount_minor,
    concept: row.concept,
    category_key: row.category_key,
    nature: row.nature,
    recurring: row.recurring,
    cost_type: row.cost_type,
    beneficiary: row.beneficiary,
    reimbursable: row.reimbursable,
    envelope_id: row.envelope_id,
    occurrence: row.occurrence,
    learn_rule: row.learn_rule,
    ...(row.category_variable_edited ? { category_variable: row.category_variable } : {}),
  }));
  const ackRequired = state.source.checksum_ack_required || state.source.checksum.status !== "ok";
  return {
    review_token: state.source.review_token,
    rows,
    ...(ackRequired
      ? {
          acknowledge_checksum: true,
          reason: state.source.checksum.status === "mismatch" ? "mismatch" : "unverifiable",
        }
      : {}),
  };
}

function reimbursableFor(category: string, current: ReviewRow["reimbursable"]): ReviewRow["reimbursable"] {
  if (category.startsWith("trabajo.")) return current ?? EMPTY_ATTRIBUTE_DEFAULTS.reimbursable;
  if (current === "yes" || current === "pending") return "no";
  return current ?? EMPTY_ATTRIBUTE_DEFAULTS.reimbursable;
}

function withCategoryDefaults(row: ReviewRowDraft, category: string): ReviewRowDraft {
  return {
    ...row,
    category_key: category,
    nature: category === "internal.transfer" ? "transfer" : (row.nature ?? "one_off"),
    recurring: row.recurring ?? EMPTY_ATTRIBUTE_DEFAULTS.recurring,
    cost_type: row.cost_type ?? EMPTY_ATTRIBUTE_DEFAULTS.cost_type,
    beneficiary: row.beneficiary ?? EMPTY_ATTRIBUTE_DEFAULTS.beneficiary,
    reimbursable: reimbursableFor(category, row.reimbursable),
  };
}

function applyRowPatch(row: ReviewRowDraft, patch: ReviewRowPatch): ReviewRowDraft {
  const next: ReviewRowDraft = { ...row, ...patch };
  if (patch.category_key === undefined) return next;
  if (patch.category_key === null) return { ...next, category_key: null };
  return withCategoryDefaults(next, patch.category_key);
}

function dropIdenticalPartner(rows: ReviewRowDraft[], rowId: string): ReviewRowDraft[] {
  const target = rows.find((row) => row.row_id === rowId);
  if (!target) return rows;
  const key = identityKey(target);
  const partner = rows.find((row) => row.row_id !== rowId && identityKey(row) === key);
  const dropId = partner?.row_id ?? rowId;
  return recomputeIdentical(rows.filter((row) => row.row_id !== dropId));
}

function reduceRows(
  rows: ReviewRowDraft[],
  action: ReviewAction,
): ReviewRowDraft[] | null {
  switch (action.type) {
    case "toggleSelected":
      return rows.map((row) =>
        row.row_id === action.rowId ? { ...row, selected: !row.selected } : row,
      );
    case "selectAll":
      return rows.map((row) => ({ ...row, selected: true }));
    case "acceptHighConfidence":
      return rows.map((row) => ({ ...row, selected: row.confidence === "high" }));
    case "dropRow":
      return recomputeIdentical(rows.filter((row) => row.row_id !== action.rowId));
    case "dropOneIdentical":
      return dropIdenticalPartner(rows, action.rowId);
    case "updateRow":
      return rows.map((row) =>
        row.row_id === action.rowId ? applyRowPatch(row, action.patch) : row,
      );
    case "toggleLearnRule":
      return rows.map((row) =>
        row.row_id === action.rowId ? { ...row, learn_rule: !row.learn_rule } : row,
      );
    case "setCategoryVariable":
      return rows.map((row) =>
        row.row_id === action.rowId
          ? {
              ...row,
              category_variable: action.variable,
              category_variable_edited: true,
              learn_rule: !action.variable,
            }
          : row,
      );
    default:
      return null;
  }
}

function setStepResult(state: ReviewState, step: ReviewStepNumber): ReviewState {
  if (step === 2) {
    if (hasReviewBlockers(state)) {
      return { ...state, step: 1, stepNotice: "blocked" };
    }
    return { ...state, step: 2, stepNotice: null };
  }
  return { ...state, step: 1, stepNotice: null };
}

function submitFailedResult(state: ReviewState, failure: FinancesFailure): ReviewState {
  const next: ReviewState = { ...state, status: "error", failure };
  if (failureReturnsToBlockers(failure) || hasReviewBlockers(next)) {
    return { ...next, step: 1, stepNotice: "blocked" };
  }
  return next;
}

function reduceResult(
  state: ReviewState,
  action: ReviewAction,
): ReviewState | null {
  switch (action.type) {
    case "setFilter":
      return { ...state, filters: { ...state.filters, ...action.filters } };
    case "acknowledge":
      return { ...state, acknowledged: action.value };
    case "setStep":
      return setStepResult(state, action.step);
    case "startSubmit":
      return { ...state, status: "submitting", failure: null };
    case "submitFailed":
      return submitFailedResult(state, action.failure);
    case "submitSucceeded": {
      const byId = new Map(state.rows.map((row) => [row.row_id, row]));
      return {
        ...state,
        status: "confirmed",
        failure: null,
        result: {
          import_id: action.result.import_id,
          created: action.result.created,
          currency: state.source.currency,
          budget_alerts: action.result.budget_alerts ?? [],
          skipped: action.result.skipped.map((entry) => ({
            ...entry,
            row: byId.get(entry.row_id) ?? null,
          })),
        },
      };
    }
    default:
      return null;
  }
}

export function reviewReducer(state: ReviewState, action: ReviewAction): ReviewState {
  const rows = reduceRows(state.rows, action);
  if (rows !== null) return { ...state, rows };
  return reduceResult(state, action) ?? state;
}

/** Convenience for the tests and the view: apply several actions in order. */
export function applyActions(state: ReviewState, actions: ReviewAction[]): ReviewState {
  return actions.reduce(reviewReducer, state);
}
