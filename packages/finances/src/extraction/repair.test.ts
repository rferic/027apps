import { describe, expect, it } from "vitest";
import { computeChecksum } from "./checksum";
import { repairAiAmountsFromBalances } from "./repair";
import type { ParsedRow, StatementMetadata } from "./types";

function row(overrides: Partial<ParsedRow>): ParsedRow {
  return {
    source_row: 1,
    occurred_on: "2026-06-23",
    concept: "BIZUM ENVIADO",
    amount_minor: -60000,
    balance_after_minor: null,
    currency: "EUR",
    ...overrides,
  };
}

const metadata: StatementMetadata = {
  opening_balance_minor: null,
  closing_balance_minor: null,
  total_in_minor: null,
  total_out_minor: null,
  period_start: null,
  period_end: null,
};

describe("repairAiAmountsFromBalances", () => {
  it("repairs one isolated amount misread using the running balance", () => {
    const rows = [
      row({ occurred_on: "2026-06-22", amount_minor: -1309, balance_after_minor: 64887 }),
      row({ occurred_on: "2026-06-23", amount_minor: -60000, balance_after_minor: 58887 }),
      row({ occurred_on: "2026-06-24", amount_minor: -35, balance_after_minor: 58852 }),
    ];
    expect(computeChecksum(rows, metadata).status).toBe("mismatch");

    const repaired = repairAiAmountsFromBalances(rows, metadata);
    expect(repaired.repaired).toBe(1);
    expect(repaired.rows.map((entry) => entry.amount_minor)).toEqual([-1309, -6000, -35]);
    const checksum = computeChecksum(repaired.rows, metadata);
    expect(checksum.status).toBe("ok");
    expect(checksum.continuity.mismatches).toBe(0);
    expect(checksum.calculated.sum_minor).toBe(-7344);
  });

  it("drops an exact duplicate row that repeats the previous balance", () => {
    const rows = [
      row({ occurred_on: "2026-06-24", concept: "COMPRA", amount_minor: -1000, balance_after_minor: 9000 }),
      row({ occurred_on: "2026-06-25", concept: "TRANSFER", amount_minor: 10000, balance_after_minor: 19000 }),
      row({ occurred_on: "2026-06-25", concept: "TRANSFER", amount_minor: 10000, balance_after_minor: 19000 }),
      row({ occurred_on: "2026-06-25", concept: "TRANSFER", amount_minor: 30000, balance_after_minor: 49000 }),
    ];
    expect(computeChecksum(rows, metadata).status).toBe("mismatch");
    const repaired = repairAiAmountsFromBalances(rows, metadata);
    expect(repaired.repaired).toBe(1);
    expect(repaired.rows).toHaveLength(3);
    expect(computeChecksum(repaired.rows, metadata).status).toBe("ok");
  });

  it("leaves adjacent mismatches untouched (likely a misread balance)", () => {
    const rows = [
      row({ occurred_on: "2026-06-22", amount_minor: -1309, balance_after_minor: 64887 }),
      // Balance misread at 58887 while the true sequence would be 64887 - 6000 = 58887;
      // here the amount is already inconsistent on the next row too.
      row({ occurred_on: "2026-06-23", amount_minor: -6000, balance_after_minor: 70000 }),
      row({ occurred_on: "2026-06-24", amount_minor: -35, balance_after_minor: 58852 }),
    ];
    const repaired = repairAiAmountsFromBalances(rows, metadata);
    expect(repaired.repaired).toBe(0);
    expect(repaired.rows).toBe(rows);
  });

  it("returns consistent statements unchanged", () => {
    const rows = [
      row({ occurred_on: "2026-06-22", amount_minor: -1309, balance_after_minor: 64887 }),
      row({ occurred_on: "2026-06-23", amount_minor: -6000, balance_after_minor: 58887 }),
    ];
    expect(computeChecksum(rows, metadata).status).toBe("ok");
    const repaired = repairAiAmountsFromBalances(rows, metadata);
    expect(repaired.repaired).toBe(0);
    expect(repaired.rows).toBe(rows);
  });

  it("does not accept a correction that still fails a declared check", () => {
    const rows = [
      row({ occurred_on: "2026-06-22", amount_minor: -1309, balance_after_minor: 64887 }),
      row({ occurred_on: "2026-06-23", amount_minor: -60000, balance_after_minor: 58887 }),
    ];
    const repaired = repairAiAmountsFromBalances(rows, {
      ...metadata,
      closing_balance_minor: 99999,
    });
    expect(repaired.repaired).toBe(0);
  });
});
