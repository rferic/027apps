import { describe, expect, it } from "vitest";
import { computeChecksum } from "./checksum.js";
import type { ParsedRow, StatementMetadata } from "./types.js";

function row(overrides: Partial<ParsedRow> = {}): ParsedRow {
  return {
    source_row: 1,
    occurred_on: "2026-11-03",
    concept: "MERCADONA",
    amount_minor: -4250,
    balance_after_minor: 245750,
    currency: null,
    ...overrides,
  };
}

function metadata(overrides: Partial<StatementMetadata> = {}): StatementMetadata {
  return {
    opening_balance_minor: null,
    closing_balance_minor: null,
    total_in_minor: null,
    total_out_minor: null,
    period_start: null,
    period_end: null,
    ...overrides,
  };
}

describe("statement checksum", () => {
  it("is ok when the declared balances, totals and continuity all square", () => {
    const result = computeChecksum(
      [
        row(),
        row({ source_row: 2, occurred_on: "2026-11-05", amount_minor: 150000, balance_after_minor: 395750 }),
        row({ source_row: 3, occurred_on: "2026-11-07", amount_minor: -12000, balance_after_minor: 383750 }),
      ],
      metadata({
        opening_balance_minor: 250000,
        closing_balance_minor: 383750,
        total_in_minor: 150000,
        total_out_minor: 16250,
      }),
    );

    expect(result.status).toBe("ok");
    expect(result.ok).toBe(true);
    expect(result.ack_required).toBe(false);
    expect(result.calculated).toEqual({ sum_minor: 133750, in_minor: 150000, out_minor: -16250 });
    expect(result.continuity).toEqual({ checked: 3, mismatches: 0, ok: true });
    expect(result.checks.every((check) => check.ok)).toBe(true);
  });

  it("is a mismatch when a declared balance does not square, and keeps the rows", () => {
    const result = computeChecksum(
      [row(), row({ source_row: 2, amount_minor: -2500, balance_after_minor: 95000 })],
      metadata({ opening_balance_minor: 100000, closing_balance_minor: 90000 }),
    );

    expect(result.status).toBe("mismatch");
    expect(result.ok).toBe(false);
    expect(result.ack_required).toBe(true);
    expect(result.checks.find((check) => check.key === "balance")).toMatchObject({
      declared: -10000,
      calculated: -6750,
      difference: 3250,
      ok: false,
    });
  });

  it("is unverifiable when the file carries no balances or totals", () => {
    const result = computeChecksum(
      [row({ balance_after_minor: null }), row({ source_row: 2, amount_minor: 150000, balance_after_minor: null })],
      metadata(),
    );

    expect(result.status).toBe("unverifiable");
    expect(result.ok).toBeNull();
    expect(result.ack_required).toBe(true);
    expect(result.checks).toEqual([]);
    expect(result.continuity).toEqual({ checked: 0, mismatches: 0, ok: null });
  });

  it("derives the opening balance from the first running balance", () => {
    const result = computeChecksum(
      [
        row({ amount_minor: -1000, balance_after_minor: 99000 }),
        row({ source_row: 2, amount_minor: -2000, balance_after_minor: 97000 }),
      ],
      metadata(),
    );

    expect(result.opening_balance_minor).toBe(100000);
    expect(result.closing_balance_minor).toBe(97000);
    expect(result.status).toBe("ok");
    expect(result.continuity.ok).toBe(true);
  });

  it("marks continuity broken when a running balance does not follow the previous one", () => {
    const result = computeChecksum(
      [
        row({ amount_minor: -1000, balance_after_minor: 99000 }),
        row({ source_row: 2, amount_minor: -2000, balance_after_minor: 97500 }),
      ],
      metadata({ opening_balance_minor: 100000 }),
    );

    expect(result.status).toBe("mismatch");
    expect(result.continuity).toEqual({ checked: 2, mismatches: 1, ok: false });
  });
});
