import type {
  ConfidenceLevel,
  ReviewRow,
  StatementReview,
} from "@027apps/finanzas/extraction/types.js";
import type {
  ConfirmImportPayload,
  FinanzasFailure,
} from "@/lib/finanzas-client";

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
}

export type ReviewStatus = "review" | "submitting" | "confirmed" | "error";

export interface ReviewState {
  source: StatementReview;
  rows: ReviewRowDraft[];
  filters: ReviewFilters;
  acknowledged: boolean;
  status: ReviewStatus;
  failure: FinanzasFailure | null;
  result: ConfirmResultView | null;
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
  | { type: "startSubmit" }
  | { type: "submitFailed"; failure: FinanzasFailure }
  | { type: "submitSucceeded"; result: { import_id: string; created: number; skipped: Array<{ row_id: string; reason: "already_imported" }> } };

export interface ConfirmBlockers {
  ackRequired: boolean;
  ackMissing: boolean;
  noSelection: boolean;
  missingCategory: number;
  missingAttributes: number;
  selectedCount: number;
}

const EMPTY_ATTRIBUTE_DEFAULTS = {
  recurring: "no",
  cost_type: "variable",
  beneficiary: "household",
  reimbursable: "no",
} as const;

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
  };
}

export function visibleRows(state: ReviewState): ReviewRowDraft[] {
  return state.rows.filter((row) => {
    if (state.filters.confidence !== "all" && row.confidence !== state.filters.confidence) {
      return false;
    }
    if (state.filters.identicalOnly && !row.identical_in_batch) return false;
    return true;
  });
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
    missingCategory: selected.filter((row) => row.category_key === null).length,
    missingAttributes: selected.filter(
      (row) =>
        row.category_key !== null &&
        (row.nature === null ||
          row.recurring === null ||
          row.cost_type === null ||
          row.beneficiary === null ||
          row.reimbursable === null),
    ).length,
    selectedCount: selected.length,
  };
}

export function canConfirm(state: ReviewState): boolean {
  if (state.status === "submitting" || state.status === "confirmed") return false;
  const blockers = confirmBlockers(state);
  return (
    !blockers.noSelection &&
    !blockers.ackMissing &&
    blockers.missingCategory === 0 &&
    blockers.missingAttributes === 0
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

function reduceResult(
  state: ReviewState,
  action: ReviewAction,
): ReviewState | null {
  switch (action.type) {
    case "setFilter":
      return { ...state, filters: { ...state.filters, ...action.filters } };
    case "acknowledge":
      return { ...state, acknowledged: action.value };
    case "startSubmit":
      return { ...state, status: "submitting", failure: null };
    case "submitFailed":
      return { ...state, status: "error", failure: action.failure };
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
