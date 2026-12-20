import type {
  MovementBulkFilterPayload,
  MovementBulkResult,
  MovementCorrectionPayload,
} from "@/lib/finances-client";

/**
 * Shared client helpers for the bulk reclassification dialog of the panel and
 * the PWA: the applied filter state becomes the API filter payload, and the
 * "leave unchanged" select draft becomes the partial correction payload.
 */

export interface BulkFilterSource {
  from: string | null | undefined;
  to: string | null | undefined;
  /** Optional bank-account scope kept when bulk reclassification starts from a filtered list. */
  bankAccountId?: string | null;
  categories: readonly string[];
  concept?: string | null | undefined;
  nature: string | null | undefined;
  recurring: string | null | undefined;
  cost_type: string | null | undefined;
  beneficiary: string | null | undefined;
  reimbursable: string | null | undefined;
  /** Empty/null means any envelope, "none" means no envelope, otherwise an id. */
  envelope: string | null | undefined;
}

const SCALAR_FILTER_FIELDS = [
  "from",
  "to",
  "concept",
  "nature",
  "recurring",
  "cost_type",
  "beneficiary",
  "reimbursable",
] as const;

export function movementBulkFilters(source: BulkFilterSource): MovementBulkFilterPayload {
  const filters: Record<string, unknown> = {};
  for (const field of SCALAR_FILTER_FIELDS) {
    const value = source[field];
    if (value) filters[field] = value;
  }
  if (source.categories.length > 0) filters.categories = [...source.categories];
  if (source.bankAccountId) filters.bank_account_id = source.bankAccountId;
  if (source.envelope === "none") filters.no_envelope = true;
  else if (source.envelope) filters.envelope_id = source.envelope;
  return filters as MovementBulkFilterPayload;
}

export const BULK_ENVELOPE_NONE = "__none__";

export interface BulkChangeDraft {
  /** Empty string means leave the field unchanged. */
  category_key: string;
  nature: string;
  recurring: string;
  cost_type: string;
  beneficiary: string;
  reimbursable: string;
  /** Empty means unchanged, `__none__` clears the envelope, otherwise an id. */
  envelope_id: string;
}

export function emptyBulkChangeDraft(): BulkChangeDraft {
  return {
    category_key: "",
    nature: "",
    recurring: "",
    cost_type: "",
    beneficiary: "",
    reimbursable: "",
    envelope_id: "",
  };
}

/** The partial classification payload, or null when nothing would change. */
export function bulkChangesFromDraft(draft: BulkChangeDraft): MovementCorrectionPayload | null {
  const changes: MovementCorrectionPayload = {};
  if (draft.category_key) changes.category_key = draft.category_key;
  if (draft.nature) changes.nature = draft.nature;
  if (draft.recurring) changes.recurring = draft.recurring;
  if (draft.cost_type) changes.cost_type = draft.cost_type;
  if (draft.beneficiary) changes.beneficiary = draft.beneficiary;
  if (draft.reimbursable) changes.reimbursable = draft.reimbursable;
  if (draft.envelope_id === BULK_ENVELOPE_NONE) changes.envelope_id = null;
  else if (draft.envelope_id) changes.envelope_id = draft.envelope_id;
  return Object.keys(changes).length > 0 ? changes : null;
}

export function bulkChangeCount(draft: BulkChangeDraft): number {
  return Object.keys(
    bulkChangesFromDraft(draft) ?? ({} as MovementCorrectionPayload),
  ).length;
}

export function bulkRuleCheckboxEnabled(
  result: Pick<MovementBulkResult, "matched_count" | "distinct_concepts" | "learn_rule_possible">,
): boolean {
  return (
    result.matched_count > 0 &&
    result.distinct_concepts === 1 &&
    result.learn_rule_possible
  );
}

export function bulkSuccessNotice(
  result: MovementBulkResult,
  tr: (text: string, params?: Record<string, string | number>) => string,
): string {
  if (result.matched_count === 0) return tr("No movements match these filters.");
  const base = tr("{count} movements updated.", { count: result.updated_count });
  return result.rule_updated ? `${base} ${tr("The rule was updated.")}` : base;
}
