import { computeChecksum, derivedBalances } from "./checksum";
import type { ParsedRow, StatementMetadata } from "./types";

/**
 * Repairs AI misread amounts using the statement's running-balance column.
 *
 * A model transcribing a CSV/XLSX/PDF can misread one amount (for example
 * -60.00 as -600.00) while copying the printed balance column correctly. The
 * checksum then reports a false mismatch and continuity fails on isolated rows.
 * When the balance column is present and the amount of a row differs from
 * `balance_after - previous_balance`, that row is corrected only if:
 * - mismatching rows are isolated (two adjacent mismatches usually mean a
 *   misread balance, not two amounts, and are left untouched);
 * - the corrected statement passes every checksum check and continuity
 *   (`status === "ok"`).
 * Deterministic parses and statements already consistent are returned as is.
 */
export function repairAiAmountsFromBalances(
  rows: ParsedRow[],
  metadata: StatementMetadata,
): { rows: ParsedRow[]; repaired: number } {
  const opening = metadata.opening_balance_minor ?? derivedBalances(rows).opening;
  const mismatches: Array<{ index: number; expected: number }> = [];
  const zeroExpected: number[] = [];
  let running = opening;
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    const balance = row.balance_after_minor;
    if (balance !== null && running !== null) {
      const expected = balance - running;
      if (expected !== row.amount_minor) {
        if (expected === 0) zeroExpected.push(index);
        else mismatches.push({ index, expected });
      }
      running = balance;
    } else if (running !== null) {
      running += row.amount_minor;
    }
  }
  if (zeroExpected.length > 0) {
    const sameAs = (left: ParsedRow, right: ParsedRow): boolean =>
      left.occurred_on === right.occurred_on &&
      left.concept === right.concept &&
      left.amount_minor === right.amount_minor &&
      left.balance_after_minor === right.balance_after_minor;
    const duplicate = (index: number): boolean =>
      rows.some((other, position) => position !== index && sameAs(rows[index]!, other));
    if (!zeroExpected.every(duplicate)) return { rows, repaired: 0 };
    const duplicateIndexes = new Set(zeroExpected);
    const candidate = rows.filter((_, index) => !duplicateIndexes.has(index));
    if (computeChecksum(candidate, metadata).status === "ok") {
      return { rows: candidate, repaired: duplicateIndexes.size };
    }
    return { rows, repaired: 0 };
  }
  if (mismatches.length === 0) return { rows, repaired: 0 };
  for (let position = 1; position < mismatches.length; position += 1) {
    if (mismatches[position]!.index === mismatches[position - 1]!.index + 1) {
      return { rows, repaired: 0 };
    }
  }
  const original = computeChecksum(rows, metadata);
  if (original.status !== "mismatch") return { rows, repaired: 0 };
  const candidate = rows.map((row) => ({ ...row }));
  for (const mismatch of mismatches) {
    candidate[mismatch.index]!.amount_minor = mismatch.expected;
  }
  const corrected = computeChecksum(candidate, metadata);
  if (corrected.status !== "ok") return { rows, repaired: 0 };
  return { rows: candidate, repaired: mismatches.length };
}
