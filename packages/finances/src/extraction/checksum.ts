import type { ChecksumCheck, ChecksumResult, ParsedRow, StatementMetadata } from "./types";

export type { ChecksumResult } from "./types";

function sum(rows: ParsedRow[]): number {
  return rows.reduce((total, row) => total + row.amount_minor, 0);
}

export function derivedBalances(rows: ParsedRow[]): { opening: number | null; closing: number | null } {
  let opening: number | null = null;
  let cumulative = 0;
  for (const row of rows) {
    cumulative += row.amount_minor;
    if (row.balance_after_minor !== null) {
      opening = row.balance_after_minor - cumulative;
      break;
    }
  }
  let closing: number | null = null;
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const balance = rows[index]!.balance_after_minor;
    if (balance !== null) {
      closing = balance;
      break;
    }
  }
  return { opening, closing };
}

function check(
  key: ChecksumCheck["key"],
  declared: number,
  calculated: number,
): ChecksumCheck {
  const difference = calculated - declared;
  return { key, declared, calculated, difference, ok: difference === 0 };
}

/**
 * Statement checksum (spec §6.4): compares every declared equality with zero
 * tolerance and never drops a row. Three states: all declared checks pass
 * (`ok`), something does not square (`mismatch`), or the file carries neither
 * balances nor totals (`unverifiable`). Running balances also verify continuity
 * and can supply the opening balance when the file does not declare it.
 */
export function computeChecksum(rows: ParsedRow[], declared: StatementMetadata): ChecksumResult {
  const amounts = rows.map((row) => row.amount_minor);
  const totalSum = sum(rows);
  const totalIn = amounts.filter((amount) => amount > 0).reduce((total, amount) => total + amount, 0);
  const totalOut = amounts.filter((amount) => amount < 0).reduce((total, amount) => total + amount, 0);

  const derived = derivedBalances(rows);
  const opening = declared.opening_balance_minor ?? derived.opening;
  const closing = declared.closing_balance_minor ?? derived.closing;

  const checks: ChecksumCheck[] = [];
  if (opening !== null && closing !== null) {
    checks.push(check("balance", closing - opening, totalSum));
  }
  if (declared.total_in_minor !== null) {
    checks.push(check("total_in", Math.abs(declared.total_in_minor), totalIn));
  }
  if (declared.total_out_minor !== null) {
    const normalized = declared.total_out_minor > 0 ? -declared.total_out_minor : declared.total_out_minor;
    checks.push(check("total_out", normalized, totalOut));
  }

  let checked = 0;
  let mismatches = 0;
  let running = opening;
  for (const row of rows) {
    if (row.balance_after_minor !== null) {
      checked += 1;
      if (running !== null) {
        const expected = running + row.amount_minor;
        if (expected !== row.balance_after_minor) mismatches += 1;
      }
      running = row.balance_after_minor;
    } else if (running !== null) {
      running += row.amount_minor;
    }
  }
  const continuityOk = checked === 0 ? null : mismatches === 0;

  let status: ChecksumResult["status"];
  if (checks.length === 0 && checked === 0) status = "unverifiable";
  else if (checks.every((entry) => entry.ok) && mismatches === 0) status = "ok";
  else status = "mismatch";

  const differences: Record<string, number> = {};
  for (const entry of checks) differences[entry.key] = entry.difference;
  if (mismatches > 0) differences.continuity_mismatches = mismatches;

  return {
    status,
    ok: status === "ok" ? true : status === "mismatch" ? false : null,
    ack_required: status !== "ok",
    opening_balance_minor: opening,
    closing_balance_minor: closing,
    declared,
    calculated: { sum_minor: totalSum, in_minor: totalIn, out_minor: totalOut },
    checks,
    continuity: { checked, mismatches, ok: continuityOk },
    differences,
  };
}
