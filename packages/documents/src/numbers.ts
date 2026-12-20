import { DocumentsDomainError } from "./errors";

/**
 * Document numbers (spec 2026-12-14 §4.2, §8.1, §10.1).
 *
 * The full number lives only in the separate `document_numbers` table and is
 * read only by the reveal route; `documents.number_last4` is what listings
 * show. The number is normalized on write (uppercase, trimmed, whitespace
 * collapsed) and `number_last4` is derived from that stored form.
 */
export const DOCUMENT_NUMBER_MAX_LENGTH = 40;
/** The explicit reveal is limited to 60 requests per user per hour. */
export const DOCUMENT_NUMBER_REVEAL_LIMIT = 60;
export const DOCUMENT_NUMBER_REVEAL_WINDOW_SECONDS = 3600;
/**
 * The full number of an archived document is purged 30 days after
 * `archived_at` while `number_last4` stays (spec §8.2). A constant, never a
 * setting: the retention job runs without a session.
 */
export const DOCUMENT_NUMBER_RETENTION_DAYS = 30;

/** Empty input means the document has no number; null clears it. */
export function normalizeDocumentNumber(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new DocumentsDomainError("validation_failed", "number must be a string");
  }
  const normalized = value.trim().replace(/\s+/g, " ").toUpperCase();
  if (normalized.length === 0) return null;
  if (normalized.length > DOCUMENT_NUMBER_MAX_LENGTH) {
    throw new DocumentsDomainError(
      "validation_failed",
      `number must be between 1 and ${DOCUMENT_NUMBER_MAX_LENGTH} characters`,
    );
  }
  return normalized;
}

/** The only part of the number a listing may show: its last four characters. */
export function numberLast4(number: string): string {
  return number.slice(-4);
}

/** Masked form for the UI (`•••• 1234`), never the full number. */
export function maskedDocumentNumber(last4: string | null | undefined): string | null {
  if (last4 === null || last4 === undefined || last4.length === 0) return null;
  return `•••• ${last4}`;
}
