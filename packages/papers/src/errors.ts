/**
 * Domain failures the Documents use cases raise before the API maps them to
 * the ADR 0007 envelope. The `code` is the contract: clients branch on it and
 * never on the English message.
 */
export type DocumentsErrorCode =
  | "validation_failed"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "holder_has_documents"
  | "expiry_not_advanced"
  | "category_not_found"
  | "invalid_renewal_transition"
  | "document_archived"
  | "private_requires_holder_user"
  | "event_link_unavailable"
  | "event_link_no_access"
  | "event_link_invalid_input"
  | "event_link_source_mismatch"
  | "event_link_sync_failed"
  | "alerts_require_expiry";

export class DocumentsDomainError extends Error {
  readonly code: DocumentsErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    code: DocumentsErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "DocumentsDomainError";
    this.code = code;
    this.details = details;
  }
}
