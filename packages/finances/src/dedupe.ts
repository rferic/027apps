import { createHash } from "node:crypto";

/**
 * Stable movement deduplication key (spec §6.3.1). It deliberately does not use
 * `normalized_concept`: a future normalisation version must not make old
 * imports overlap. Two rows are the same key when account, bank account, date,
 * signed amount and case-folded concept all match.
 */
export function dedupeConcept(concept: string): string {
  return concept.trim().toLowerCase().replace(/\s+/g, " ");
}

export function dedupeMaterial(input: {
  account_id: string;
  bank_account_id: string;
  occurred_on: string;
  amount_minor: number;
  concept: string;
}): string {
  return [
    input.account_id,
    input.bank_account_id,
    input.occurred_on,
    String(input.amount_minor),
    dedupeConcept(input.concept),
  ].join("|");
}

export function dedupeKey(input: {
  account_id: string;
  bank_account_id: string;
  occurred_on: string;
  amount_minor: number;
  concept: string;
}): string {
  return createHash("sha256").update(dedupeMaterial(input)).digest("hex");
}
