import type { ParsedRow } from "./types";

/**
 * Normalises statement rows to chronological ascending order. Some banks
 * (for example CaixaBank) list movements newest-first, across dates and within
 * the same date, which breaks the running-balance continuity check. The whole
 * list is reversed only when every consecutive date pair is non-increasing and
 * at least one pair is strictly descending; ascending, same-date and unordered
 * statements stay exactly as parsed. Reversing the whole list also preserves
 * the same-date balance sequence and each row's original `source_row`.
 */
export function chronologicalRows(rows: ParsedRow[]): ParsedRow[] {
  let strictlyDescending = false;
  for (let index = 0; index + 1 < rows.length; index += 1) {
    const current = rows[index]!.occurred_on;
    const next = rows[index + 1]!.occurred_on;
    if (current < next) return rows;
    if (current > next) strictlyDescending = true;
  }
  return strictlyDescending ? [...rows].reverse() : rows;
}
