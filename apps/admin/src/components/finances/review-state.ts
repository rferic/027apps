import type {
  ConfidenceLevel,
  ReviewRow,
  StatementReview,
} from "@027apps/finances/extraction/types.js";
import {
  normalizeClassificationCoherence,
} from "@027apps/finances/domain/coherence.js";
import type {
  BudgetAlert,
  ConfirmImportPayload,
  FinancesFailure,
} from "@/lib/finances-client";

export { normalizeClassificationCoherence } from "@027apps/finances/domain/coherence.js";

/**
 * Client-side model of a statement review (spec §6.2, task 08). Everything
 * lives in React memory: no storage API, cookie or URL parameter ever carries
 * these rows. Reloading the page drops the state, which is the accepted price
 * for not persisting the statement.
 *
 * Rows are reviewed by concept (normalised concept + direction): step 1 fixes
 * blocking concepts, step 2 confirms them concept by concept and step 3 only
 * appears when a concept must be resolved movement by movement (marked "do not
 * remember", variable category or mixed proposals sent to individual review).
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

/** Step 1 blockers, step 2 concept confirmations, optional step 3 individuals. */
export type ReviewStepNumber = 1 | 2 | 3;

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
  /** Concept groups the reviewer explicitly sent to individual resolution. */
  individualConcepts: string[];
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
  | { type: "updateConcept"; conceptKey: string; patch: ReviewRowPatch }
  | { type: "applyConceptClassification"; conceptKey: string; sourceRowId?: string }
  | { type: "toggleLearnRule"; rowId: string }
  | { type: "toggleConceptLearnRule"; conceptKey: string }
  | { type: "setCategoryVariable"; rowId: string; variable: boolean }
  | { type: "setConceptVariable"; conceptKey: string; variable: boolean }
  | { type: "individualizeConcept"; conceptKey: string }
  | { type: "returnConceptToLevel"; conceptKey: string }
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
  kind:
    | "noSelection"
    | "missingCategory"
    | "missingAttributes"
    | "mixedProposal"
    | "checksumAck";
  count?: number;
}

export interface ReviewProgress {
  completed: number;
  total: number;
  percent: number;
}

export interface ReviewSummary {
  selectedCount: number;
  totalCount: number;
  omittedCount: number;
  alreadyImportedCount: number;
  /** Concept groups that will learn or update one rule. */
  learnRuleCount: number;
  newRowCount: number;
  /** Concept groups matched to an existing rule. */
  matchedRuleCount: number;
  identicalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  checksumStatus: StatementReview["checksum"]["status"];
  ackRequired: boolean;
  acknowledged: boolean;
  /** Selected concept groups (one per normalised concept + direction). */
  conceptCount: number;
  /** Sum of selected movement amounts in minor units. */
  selectedTotalMinor: number;
  /** Selected movements resolved individually in step 3. */
  individualCount: number;
  /** Individual concept groups resolved movement by movement in step 3. */
  individualConceptCount: number;
}

export interface ReviewConceptGroup {
  key: string;
  concept: string;
  direction: ReviewRow["direction"];
  /** Rows shown for this group (after any display filter). */
  rows: ReviewRowDraft[];
  selectedRows: ReviewRowDraft[];
  /** Rows in the review for this concept, ignoring any display filter. */
  allRows: ReviewRowDraft[];
  count: number;
  selectedCount: number;
  totalMinor: number;
  confidence: ConfidenceLevel;
  confidenceCounts: Record<ConfidenceLevel, number>;
  categoryVariable: boolean;
  hasMatchedRule: boolean;
  learnRule: boolean;
  inIndividualStep: boolean;
  noRecord: boolean;
  individuallyChosen: boolean;
  mixed: boolean;
  invalidRows: ReviewRowDraft[];
  blocking: boolean;
  /** First selected row (or first row) used as the concept editor's value. */
  representative: ReviewRowDraft | null;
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

/** Which piece of classification a row is missing, if any. */
export function individualRowMissing(
  row: Pick<
    ReviewRow,
    "category_key" | "nature" | "recurring" | "cost_type" | "beneficiary" | "reimbursable"
  >,
): "category" | "attributes" | null {
  if (!hasCategory(row)) return "category";
  return missingRequiredAttributes(row) ? "attributes" : null;
}

/** True when the row carries a category and every required attribute. */
export function hasCompleteClassification(
  row: Pick<
    ReviewRow,
    "category_key" | "nature" | "recurring" | "cost_type" | "beneficiary" | "reimbursable"
  >,
): boolean {
  return hasCategory(row) && !missingRequiredAttributes(row);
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

/**
 * Stable concept group key: normalised concept + direction. Debit and credit
 * rows never share a decision so refunds/credits do not inherit a charge.
 */
export function conceptGroupKey(
  row: Pick<ReviewRow, "normalized_concept" | "concept" | "direction">,
): string {
  const normalized =
    row.normalized_concept.trim().toLowerCase() ||
    row.concept.trim().toLowerCase().replace(/\s+/g, " ");
  return `${row.direction}:${normalized}`;
}

/** Attributes that identify one classification target (and one learned rule). */
export function classificationSignature(
  row: Pick<
    ReviewRow,
    | "category_key"
    | "nature"
    | "recurring"
    | "cost_type"
    | "beneficiary"
    | "reimbursable"
    | "envelope_id"
  >,
): string {
  return [
    row.category_key ?? "",
    row.nature ?? "",
    row.recurring ?? "",
    row.cost_type ?? "",
    row.beneficiary ?? "",
    row.reimbursable ?? "",
    row.envelope_id ?? "",
  ].join("|");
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
  // AI proposals or legacy rules may carry a contradictory subscription;
  // normalise before the review renders so cards never show
  // "subscription + not recurring + variable".
  const coherent = normalizeClassificationCoherence(row);
  return {
    ...coherent,
    selected: true,
    // A matched rule already classifies future imports; a new merchant needs
    // the learned rule unless the user turns it off (spec §7.3). A variable
    // category never learns a concept rule unless the reviewer unmarks it.
    learn_rule: coherent.matched_rule_id === null && !coherent.category_variable,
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
    individualConcepts: [],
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
  const derived = stateDerived(state);
  if (!derived.visibleRows) {
    derived.visibleRows = state.rows.filter((row) => matchesFilters(row, state.filters));
  }
  return derived.visibleRows;
}

export function selectedRows(state: ReviewState): ReviewRowDraft[] {
  const derived = stateDerived(state);
  if (!derived.selectedRows) {
    derived.selectedRows = state.rows.filter((row) => row.selected);
  }
  return derived.selectedRows;
}

interface ConceptStatus {
  key: string;
  direction: ReviewRow["direction"];
  rows: ReviewRowDraft[];
  selectedRows: ReviewRowDraft[];
  categoryVariable: boolean;
  hasMatchedRule: boolean;
  learnRule: boolean;
  individuallyChosen: boolean;
  noRecord: boolean;
  inIndividualStep: boolean;
  mixed: boolean;
  invalidRows: ReviewRowDraft[];
  blocking: boolean;
}

function conceptStatus(
  key: string,
  rows: ReviewRowDraft[],
  individualConcepts: readonly string[],
): ConceptStatus {
  const selected = rows.filter((row) => row.selected);
  const categoryVariable = rows.some((row) => row.category_variable);
  const hasMatchedRule = rows.some((row) => row.matched_rule_id !== null);
  const learnRule = rows.some((row) => row.learn_rule);
  const individuallyChosen = individualConcepts.includes(key);
  const noRecord = !categoryVariable && !hasMatchedRule && rows.length > 0 && !learnRule;
  const inIndividualStep = categoryVariable || noRecord || individuallyChosen;
  const signatures = new Set(selected.map(classificationSignature));
  const mixed = selected.length > 0 && signatures.size > 1;
  const invalidRows = selected.filter((row) => !hasCompleteClassification(row));
  return {
    key,
    direction: rows[0]!.direction,
    rows,
    selectedRows: selected,
    categoryVariable,
    hasMatchedRule,
    learnRule,
    individuallyChosen,
    noRecord,
    inIndividualStep,
    mixed,
    invalidRows,
    blocking: !inIndividualStep && (mixed || invalidRows.length > 0),
  };
}

interface RowDerived {
  individualConcepts: readonly string[];
  statuses: Map<string, ConceptStatus>;
  groups: ReviewConceptGroup[] | null;
}

const rowDerivedCache = new WeakMap<ReviewRowDraft[], RowDerived>();

function sameConceptSelection(a: readonly string[], b: readonly string[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

function buildConceptStatusMap(state: ReviewState): Map<string, ConceptStatus> {
  const grouped = new Map<string, ReviewRowDraft[]>();
  for (const row of state.rows) {
    const key = conceptGroupKey(row);
    const list = grouped.get(key);
    if (list) list.push(row);
    else grouped.set(key, [row]);
  }
  const statuses = new Map<string, ConceptStatus>();
  for (const [key, rows] of grouped) {
    statuses.set(key, conceptStatus(key, rows, state.individualConcepts));
  }
  return statuses;
}

function rowDerived(state: ReviewState): RowDerived {
  const cached = rowDerivedCache.get(state.rows);
  if (cached && sameConceptSelection(cached.individualConcepts, state.individualConcepts)) {
    return cached;
  }
  const entry: RowDerived = {
    individualConcepts: state.individualConcepts,
    statuses: buildConceptStatusMap(state),
    groups: null,
  };
  rowDerivedCache.set(state.rows, entry);
  return entry;
}

function conceptStatusMap(state: ReviewState): Map<string, ConceptStatus> {
  return rowDerived(state).statuses;
}

function representativeConcept(rows: readonly ReviewRowDraft[]): string {
  const counts = new Map<string, { count: number; first: number; label: string }>();
  rows.forEach((row, index) => {
    const label = row.concept.trim() || row.concept;
    const existing = counts.get(label);
    if (existing) existing.count += 1;
    else counts.set(label, { count: 1, first: index, label });
  });
  let best: { count: number; first: number; label: string } | null = null;
  for (const entry of counts.values()) {
    if (
      !best ||
      entry.count > best.count ||
      (entry.count === best.count && entry.first < best.first)
    ) {
      best = entry;
    }
  }
  return best?.label ?? rows[0]?.concept ?? "";
}

function worstConfidence(rows: readonly ReviewRowDraft[]): ConfidenceLevel {
  if (rows.some((row) => row.confidence === "low")) return "low";
  if (rows.some((row) => row.confidence === "medium")) return "medium";
  return "high";
}

function pickRepresentative(status: ConceptStatus): ReviewRowDraft | null {
  return (
    status.selectedRows.find((row) => hasCompleteClassification(row)) ??
    status.selectedRows[0] ??
    status.rows[0] ??
    null
  );
}

function buildConceptGroups(
  visible: readonly ReviewRowDraft[],
  statuses: Map<string, ConceptStatus>,
): ReviewConceptGroup[] {
  const grouped = new Map<string, ReviewRowDraft[]>();
  for (const row of visible) {
    const key = conceptGroupKey(row);
    const list = grouped.get(key);
    if (list) list.push(row);
    else grouped.set(key, [row]);
  }
  const groups: ReviewConceptGroup[] = [];
  for (const [key, rows] of grouped) {
    const status = statuses.get(key);
    if (!status) continue;
    const selected = rows.filter((row) => row.selected);
    const confidenceCounts: Record<ConfidenceLevel, number> = {
      high: 0,
      medium: 0,
      low: 0,
    };
    for (const row of status.rows) confidenceCounts[row.confidence] += 1;
    const representative = pickRepresentative(status);
    groups.push({
      key,
      concept: representativeConcept(status.rows),
      direction: status.direction,
      rows,
      selectedRows: selected,
      allRows: status.rows,
      count: rows.length,
      selectedCount: selected.length,
      totalMinor: selected.reduce((sum, row) => sum + row.amount_minor, 0),
      confidence: worstConfidence(status.rows),
      confidenceCounts,
      categoryVariable: status.categoryVariable,
      hasMatchedRule: status.hasMatchedRule,
      learnRule: status.learnRule,
      inIndividualStep: status.inIndividualStep,
      noRecord: status.noRecord,
      individuallyChosen: status.individuallyChosen,
      mixed: status.mixed,
      invalidRows: status.invalidRows,
      blocking: status.blocking,
      representative,
    });
  }
  return groups;
}

/**
 * Concept groups in first-appearance order. `rowFilter` narrows the rows shown
 * in each group (filters only hide rows: blockers and actions still apply to
 * the whole concept in the review). The unfiltered grouping is cached by the
 * immutable rows snapshot so step changes and submitting states reuse it.
 */
export function reviewConceptGroups(
  state: ReviewState,
  rowFilter?: (row: ReviewRowDraft) => boolean,
): ReviewConceptGroup[] {
  const derived = rowDerived(state);
  if (rowFilter) {
    return buildConceptGroups(state.rows.filter(rowFilter), derived.statuses);
  }
  if (!derived.groups) {
    derived.groups = buildConceptGroups(state.rows, derived.statuses);
  }
  return derived.groups;
}

interface StateDerived {
  blocking?: ReviewConceptGroup[];
  confirmable?: ReviewConceptGroup[];
  selectedRows?: ReviewRowDraft[];
  visibleRows?: ReviewRowDraft[];
  blockingRows?: ReviewRowDraft[];
  nonBlockingRows?: ReviewRowDraft[];
  individualRows?: ReviewRowDraft[];
  invalidRows?: ReviewRowDraft[];
  blockers?: ReviewBlocker[];
  confirmBlockers?: ConfirmBlockers;
  summary?: ReviewSummary;
}

const stateDerivedCache = new WeakMap<ReviewState, StateDerived>();

function stateDerived(state: ReviewState): StateDerived {
  const cached = stateDerivedCache.get(state);
  if (cached) return cached;
  const created: StateDerived = {};
  stateDerivedCache.set(state, created);
  return created;
}

/** Concept groups that still block confirmation in step 1. */
export function blockingConceptGroups(state: ReviewState): ReviewConceptGroup[] {
  const derived = stateDerived(state);
  if (!derived.blocking) {
    derived.blocking = reviewConceptGroups(state).filter((group) => group.blocking);
  }
  return derived.blocking;
}

/** Concept groups ready for the step 2 confirmation cards. */
export function confirmableConceptGroups(
  state: ReviewState,
  rowFilter?: (row: ReviewRowDraft) => boolean,
): ReviewConceptGroup[] {
  if (rowFilter) {
    return reviewConceptGroups(state, rowFilter).filter(
      (group) => !group.inIndividualStep && !group.blocking,
    );
  }
  const derived = stateDerived(state);
  if (!derived.confirmable) {
    derived.confirmable = reviewConceptGroups(state).filter(
      (group) => !group.inIndividualStep && !group.blocking,
    );
  }
  return derived.confirmable;
}

/** Selected movements resolved individually in step 3, in review order. */
export function individualStepRows(state: ReviewState): ReviewRowDraft[] {
  const derived = stateDerived(state);
  if (!derived.individualRows) {
    const statuses = conceptStatusMap(state);
    derived.individualRows = selectedRows(state).filter(
      (row) => statuses.get(conceptGroupKey(row))?.inIndividualStep === true,
    );
  }
  return derived.individualRows;
}

/** Selected movements that still need a valid classification in step 3. */
export function invalidIndividualRows(state: ReviewState): ReviewRowDraft[] {
  const derived = stateDerived(state);
  if (!derived.invalidRows) {
    derived.invalidRows = individualStepRows(state).filter(
      (row) => !hasCompleteClassification(row),
    );
  }
  return derived.invalidRows;
}

/** True when at least one selected movement must be reviewed individually. */
export function needsIndividualStep(state: ReviewState): boolean {
  return individualStepRows(state).length > 0;
}

/** Total number of steps currently shown: 2, or 3 when step 3 is needed. */
export function reviewStepTotal(state: ReviewState): 2 | 3 {
  return needsIndividualStep(state) ? 3 : 2;
}

/** Rows that block confirmation: selected rows without a category or attributes. */
export function blockingRows(state: ReviewState): ReviewRowDraft[] {
  const derived = stateDerived(state);
  if (!derived.blockingRows) {
    derived.blockingRows = state.rows.filter(isBlockingRow);
  }
  return derived.blockingRows;
}

/** Every row that confirmation can show and import (non-blocking rows). */
export function nonBlockingRows(state: ReviewState): ReviewRowDraft[] {
  const derived = stateDerived(state);
  if (!derived.nonBlockingRows) {
    derived.nonBlockingRows = state.rows.filter((row) => !isBlockingRow(row));
  }
  return derived.nonBlockingRows;
}

/** Non-blocking rows narrowed by the review filters. */
export function visibleNonBlockingRows(state: ReviewState): ReviewRowDraft[] {
  return nonBlockingRows(state).filter((row) => matchesFilters(row, state.filters));
}

export function confirmBlockers(state: ReviewState): ConfirmBlockers {
  const derived = stateDerived(state);
  if (derived.confirmBlockers) return derived.confirmBlockers;
  const selected = selectedRows(state);
  const ackRequired =
    state.source.checksum_ack_required || state.source.checksum.status !== "ok";
  derived.confirmBlockers = {
    ackRequired,
    ackMissing: ackRequired && !state.acknowledged,
    noSelection: selected.length === 0,
    missingCategory: selected.filter((row) => !hasCategory(row)).length,
    missingAttributes: selected.filter(missingRequiredAttributes).length,
    selectedCount: selected.length,
  };
  return derived.confirmBlockers;
}

/**
 * Every blocking issue that keeps the review from reaching step 2/3. Selected
 * movements in step 3 are validated there instead of blocking step 1.
 */
function countConceptBlockers(statuses: Map<string, ConceptStatus>): {
  missingCategory: number;
  missingAttributes: number;
  mixedProposal: number;
} {
  let missingCategory = 0;
  let missingAttributes = 0;
  let mixedProposal = 0;
  for (const status of statuses.values()) {
    if (status.inIndividualStep) continue;
    for (const row of status.selectedRows) {
      if (!hasCategory(row)) missingCategory += 1;
      else if (missingRequiredAttributes(row)) missingAttributes += 1;
    }
    if (status.mixed) mixedProposal += 1;
  }
  return { missingCategory, missingAttributes, mixedProposal };
}

export function reviewBlockers(state: ReviewState): ReviewBlocker[] {
  const derived = stateDerived(state);
  if (derived.blockers) return derived.blockers;
  const { missingCategory, missingAttributes, mixedProposal } = countConceptBlockers(
    conceptStatusMap(state),
  );
  const ackRequired =
    state.source.checksum_ack_required || state.source.checksum.status !== "ok";
  const list: ReviewBlocker[] = [];
  if (selectedRows(state).length === 0) list.push({ kind: "noSelection" });
  if (missingCategory > 0) list.push({ kind: "missingCategory", count: missingCategory });
  if (missingAttributes > 0) list.push({ kind: "missingAttributes", count: missingAttributes });
  if (mixedProposal > 0) list.push({ kind: "mixedProposal", count: mixedProposal });
  if (ackRequired && !state.acknowledged) list.push({ kind: "checksumAck" });
  derived.blockers = list;
  return derived.blockers;
}

export function hasReviewBlockers(state: ReviewState): boolean {
  return reviewBlockers(state).length > 0;
}

/** Final confirmation is possible only when conceptual and individual rows are valid. */
export function canConfirm(state: ReviewState): boolean {
  if (state.status === "submitting" || state.status === "confirmed") return false;
  if (hasReviewBlockers(state)) return false;
  return invalidIndividualRows(state).length === 0;
}

/** Step 1's primary action: available once no conceptual blocking issue remains. */
export function canContinue(state: ReviewState): boolean {
  if (state.status === "submitting" || state.status === "confirmed") return false;
  return !hasReviewBlockers(state);
}

/** Step 2's action when step 3 is needed: advance only with no blockers. */
export function canContinueToIndividual(state: ReviewState): boolean {
  return needsIndividualStep(state) && canContinue(state);
}

function conceptGroupProgress(group: ReturnType<typeof reviewConceptGroups>[number]): {
  completed: number;
  total: number;
} {
  if (!group.inIndividualStep) {
    return { completed: group.blocking ? 0 : 1, total: 1 };
  }
  const total = group.selectedRows.length;
  const completed = group.selectedRows.filter((row) => hasCompleteClassification(row)).length;
  return { completed, total };
}

/**
 * Verification progress across the three review steps: checksum
 * acknowledgement when required, one item per phenomenon concept group
 * (pending while blocking, complete once valid) and one item per selected
 * movement in the individual step. Returns a percentage for the review bar.
 */
export function reviewProgress(state: ReviewState): ReviewProgress {
  const ackRequired =
    state.source.checksum_ack_required || state.source.checksum.status !== "ok";
  let completed = ackRequired && state.acknowledged ? 1 : 0;
  let total = ackRequired ? 1 : 0;
  for (const group of reviewConceptGroups(state, (row) => row.selected)) {
    const entry = conceptGroupProgress(group);
    completed += entry.completed;
    total += entry.total;
  }
  if (state.status === "submitting" || state.status === "confirmed") completed = total;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { completed, total, percent };
}

export function reviewSummary(state: ReviewState): ReviewSummary {
  const derived = stateDerived(state);
  if (derived.summary) return derived.summary;
  const selected = selectedRows(state);
  const totalCount = state.source.row_count;
  const excluded = Math.max(0, totalCount - selected.length);
  const statuses = conceptStatusMap(state);
  const selectedKeys = new Set(selected.map(conceptGroupKey));
  let learnRuleCount = 0;
  let matchedRuleCount = 0;
  let individualConceptCount = 0;
  for (const key of selectedKeys) {
    const status = statuses.get(key);
    if (!status) continue;
    if (status.hasMatchedRule) matchedRuleCount += 1;
    if (status.inIndividualStep) individualConceptCount += 1;
    else if (status.learnRule) learnRuleCount += 1;
  }
  const selectedTotalMinor = selected.reduce((sum, row) => sum + row.amount_minor, 0);
  derived.summary = {
    selectedCount: selected.length,
    totalCount,
    omittedCount: excluded + Math.max(0, state.source.dropped_rows),
    alreadyImportedCount: state.source.already_imported_count,
    learnRuleCount,
    newRowCount: selected.filter((row) => row.matched_rule_id === null).length,
    matchedRuleCount,
    identicalCount: selected.filter((row) => row.identical_in_batch).length,
    highCount: selected.filter((row) => row.confidence === "high").length,
    mediumCount: selected.filter((row) => row.confidence === "medium").length,
    lowCount: selected.filter((row) => row.confidence === "low").length,
    checksumStatus: state.source.checksum.status,
    ackRequired: state.source.checksum_ack_required || state.source.checksum.status !== "ok",
    acknowledged: state.acknowledged,
    conceptCount: selectedKeys.size,
    selectedTotalMinor,
    individualCount: individualStepRows(state).length,
    individualConceptCount,
  };
  return derived.summary;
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
  const statuses = conceptStatusMap(state);
  const rows = selectedRows(state).map((row) => {
    const status = statuses.get(conceptGroupKey(row));
    const learnRule = status?.inIndividualStep ? false : row.learn_rule;
    const coherent = normalizeClassificationCoherence(row);
    return {
      row_id: row.row_id,
      occurred_on: row.occurred_on,
      amount_minor: row.amount_minor,
      concept: row.concept,
      category_key: row.category_key,
      nature: coherent.nature,
      recurring: coherent.recurring,
      cost_type: coherent.cost_type,
      beneficiary: row.beneficiary,
      reimbursable: row.reimbursable,
      envelope_id: row.envelope_id,
      occurrence: row.occurrence,
      learn_rule: learnRule,
      ...(row.category_variable_edited ? { category_variable: row.category_variable } : {}),
    };
  });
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

export function applyRowPatch(row: ReviewRowDraft, patch: ReviewRowPatch): ReviewRowDraft {
  let next: ReviewRowDraft = { ...row, ...patch };
  if (patch.category_key === null) {
    next = { ...next, category_key: null };
  } else if (patch.category_key !== undefined) {
    next = withCategoryDefaults(next, patch.category_key);
  }
  // Subscription coherence holds on every classification change: choosing
  // subscription sets recurring yes and fixed cost, and contradictory values
  // sent against a subscription are normalised away.
  return normalizeClassificationCoherence(next);
}

function classificationPatchOf(row: ReviewRowDraft): ReviewRowPatch {
  return {
    category_key: row.category_key,
    nature: row.nature,
    recurring: row.recurring,
    cost_type: row.cost_type,
    beneficiary: row.beneficiary,
    reimbursable: row.reimbursable,
    envelope_id: row.envelope_id,
  };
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

// eslint-disable-next-line complexity
function reduceConceptState(
  state: ReviewState,
  action: ReviewAction,
): ReviewState | null {
  switch (action.type) {
    case "updateConcept": {
      return {
        ...state,
        rows: state.rows.map((row) =>
          conceptGroupKey(row) === action.conceptKey ? applyRowPatch(row, action.patch) : row,
        ),
      };
    }
    case "applyConceptClassification": {
      const groupRows = state.rows.filter(
        (row) => conceptGroupKey(row) === action.conceptKey,
      );
      const source =
        groupRows.find((row) => row.row_id === action.sourceRowId) ??
        groupRows.find((row) => row.selected && hasCompleteClassification(row)) ??
        groupRows.find((row) => row.selected) ??
        groupRows[0];
      if (!source) return state;
      const patch = classificationPatchOf(source);
      return {
        ...state,
        rows: state.rows.map((row) =>
          conceptGroupKey(row) === action.conceptKey ? applyRowPatch(row, patch) : row,
        ),
      };
    }
    case "toggleConceptLearnRule": {
      const groupRows = state.rows.filter(
        (row) => conceptGroupKey(row) === action.conceptKey,
      );
      if (groupRows.length === 0) return state;
      const next = !groupRows.some((row) => row.learn_rule);
      const rows = state.rows.map((row) =>
        conceptGroupKey(row) === action.conceptKey
          ? { ...row, learn_rule: next }
          : row,
      );
      const individualConcepts = next
        ? state.individualConcepts.filter((key) => key !== action.conceptKey)
        : state.individualConcepts;
      return { ...state, rows, individualConcepts };
    }
    case "setConceptVariable": {
      const rows = state.rows.map((row) =>
        conceptGroupKey(row) === action.conceptKey
          ? {
              ...row,
              category_variable: action.variable,
              category_variable_edited: true,
              learn_rule: !action.variable,
            }
          : row,
      );
      const individualConcepts = action.variable
        ? state.individualConcepts
        : state.individualConcepts.filter((key) => key !== action.conceptKey);
      return { ...state, rows, individualConcepts };
    }
    case "individualizeConcept": {
      const rows = state.rows.map((row) =>
        conceptGroupKey(row) === action.conceptKey
          ? { ...row, learn_rule: false }
          : row,
      );
      const individualConcepts = state.individualConcepts.includes(action.conceptKey)
        ? state.individualConcepts
        : [...state.individualConcepts, action.conceptKey];
      return { ...state, rows, individualConcepts };
    }
    case "returnConceptToLevel": {
      const rows = state.rows.map((row) =>
        conceptGroupKey(row) === action.conceptKey && !row.category_variable
          ? { ...row, learn_rule: true }
          : row,
      );
      const individualConcepts = state.individualConcepts.filter(
        (key) => key !== action.conceptKey,
      );
      return { ...state, rows, individualConcepts };
    }
    default:
      return null;
  }
}

function normalizeStep(state: ReviewState): ReviewState {
  if (state.step !== 3) return state;
  if (needsIndividualStep(state)) return state;
  if (hasReviewBlockers(state)) {
    return { ...state, step: 1, stepNotice: "blocked" };
  }
  return { ...state, step: 2, stepNotice: null };
}

function setStepResult(state: ReviewState, step: ReviewStepNumber): ReviewState {
  if (step === 3) {
    if (hasReviewBlockers(state)) {
      return { ...state, step: 1, stepNotice: "blocked" };
    }
    if (!needsIndividualStep(state)) {
      return { ...state, step: 2, stepNotice: null };
    }
    return { ...state, step: 3, stepNotice: null };
  }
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
  return normalizeStep(next);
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
  const conceptState = reduceConceptState(state, action);
  if (conceptState !== null) return normalizeStep(conceptState);
  const rows = reduceRows(state.rows, action);
  if (rows !== null) return normalizeStep({ ...state, rows });
  return reduceResult(state, action) ?? state;
}

/** Convenience for the tests and the view: apply several actions in order. */
export function applyActions(state: ReviewState, actions: ReviewAction[]): ReviewState {
  return actions.reduce(reviewReducer, state);
}
