import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import type { FinancesFailure } from "@/lib/finances-client";

/** Provider and server reasons as one translated sentence, plus its closed code. */
const REASON_LABELS: Record<string, string> = {
  pdf_encrypted: "The PDF is password protected. Export it without a password.",
  pdf_requires_vision: "This PDF has no readable text and no AI connector is configured.",
  ocr_failed: "The scanned PDF could not be read.",
  parser_error: "The statement could not be parsed. Check the columns and try again.",
  unsupported_format: "That file format is not supported. Upload a PDF, CSV or XLSX statement.",
  file_corrupt: "The file is damaged or is not what its extension says.",
  file_too_large: "The statement is larger than the allowed size.",
  file_too_large_over_4mb: "The file is over 4 MB. Split it by month or export it as CSV.",
  currency_mismatch: "The statement currency does not match the bank account.",
  no_movements: "The statement has no movements to import.",
  ai_unavailable: "The AI provider is unavailable. Wait a moment and try again.",
  ai_key_unavailable: "The configured AI connector has no usable key.",
  ai_cap_exceeded: "The AI connector reached its monthly spending cap.",
  ai_invalid_output: "The AI provider returned an answer that could not be read.",
  statement_too_large_for_connector: "The statement is too large for the configured AI connector.",
  review_expired: "The review expired. Upload the statement again.",
  forbidden: "You do not have permission to do that.",
  uncategorised_movements: "Some selected rows have no category.",
  checksum_ack_required: "Review the statement check first.",
  invalid_rows: "Some rows are not valid. Check their category and attributes.",
  review_token_unavailable: "The review signing key is not configured.",
  extraction_token_invalid: "The extraction session is no longer valid. Analyze the statement again.",
  extraction_expired: "The extraction expired. Analyze the statement again.",
  chunk_mismatch: "The statement changed during extraction. Analyze the statement again.",
  last_owner: "A group must keep at least one owner.",
  cannot_remove_self: "Use Leave group to exit your own group.",
  account_archived: "The group is archived.",
  duplicate_bank_account: "A bank account with that name already exists.",
  duplicate_envelope: "An envelope with that name already exists.",
  duplicate_rule: "A rule for that pattern already exists.",
  currency_not_enabled: "The currency is not enabled in this instance.",
  rule_not_manual: "Only manual rules can be deleted.",
  not_orphaned: "The group already has an owner.",
  owner_not_found: "No user with that email. Invite them from Invitations first.",
  confirmation_mismatch: "The group name does not match.",
  multiple_concepts: "The filtered movements have several concepts. Narrow the filter to one merchant.",
  too_many_movements: "Too many movements match this filter. Narrow the dates or filters.",
  invalid_category: "The category is not in the closed catalogue.",
  invalid_nature_for_category: "An internal transfer must have the transfer nature.",
  reimbursable_requires_work_category: "Reimbursable only applies to work categories.",
  invalid_envelope: "The envelope does not belong to this group.",
};

const CODE_LABELS: Record<string, string> = {
  validation_failed: "Check the values and try again.",
  conflict: "The state changed while you were working. Review and try again.",
  insufficient_scope: "You do not have permission to do that.",
  not_found: "We could not find what you asked for.",
  rate_limited: "Too many requests. Wait a moment and try again.",
  maintenance: "Maintenance mode is on: writes are blocked until it is turned off.",
  payload_too_large: "The file is larger than the allowed size.",
  network: "The connection failed. Keep this review open and try again.",
  internal: "Something went wrong on the server. Try again.",
};

const FALLBACK_KEY = "Something went wrong. Try again.";

/** Every sentence failureLabel may choose, so a client can receive only its translations. */
export const FINANCES_FAILURE_KEYS: readonly string[] = [
  ...new Set([
    ...Object.values(REASON_LABELS),
    ...Object.values(CODE_LABELS),
    FALLBACK_KEY,
  ]),
];

/** The provider or server reason as one sentence, plus its closed code. */
export function failureLabel(failure: FinancesFailure, messages: TranslationMap): string {
  const key =
    (failure.reason ? REASON_LABELS[failure.reason] : undefined) ??
    CODE_LABELS[failure.code] ??
    FALLBACK_KEY;
  return t(key, messages);
}

