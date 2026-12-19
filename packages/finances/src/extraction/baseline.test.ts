import { describe, expect, it } from "vitest";
import {
  buildExtractionBaseline,
  extractionBaselineSchema,
  mergeAiProposals,
  preferDeterministicBaseline,
  type ExtractionBaseline,
} from "./baseline";
import type { ParsedRow, ParsedStatement } from "./types";

function row(overrides: Partial<ParsedRow>): ParsedRow {
  return {
    source_row: 1,
    occurred_on: "2026-06-24",
    concept: "COMPRA",
    amount_minor: -1000,
    balance_after_minor: 9000,
    currency: "EUR",
    ...overrides,
  };
}

const metadata = {
  opening_balance_minor: null,
  closing_balance_minor: null,
  total_in_minor: null,
  total_out_minor: null,
  period_start: null,
  period_end: null,
};

function statement(rows: ParsedRow[], ai: boolean): ParsedStatement {
  return {
    format: "csv",
    delimiter: ";",
    encoding: "utf-8",
    profile: null,
    profile_detected: false,
    rows,
    metadata,
    row_errors: [],
    parse_ambiguous: false,
    warnings: [],
    dropped_rows: 0,
    ocr_used: false,
    ai: ai
      ? { connector_id: "c", model: "m", prompt_version: "finances.extract.v5" }
      : null,
  };
}

const baselineRows: ParsedRow[] = [
  row({ source_row: 2, occurred_on: "2026-06-24", amount_minor: -1000, balance_after_minor: 9000 }),
  row({ source_row: 3, occurred_on: "2026-06-25", amount_minor: 10000, balance_after_minor: 19000, concept: "TRANSFER" }),
  row({ source_row: 4, occurred_on: "2026-06-25", amount_minor: 30000, balance_after_minor: 49000, concept: "TRANSFER" }),
];

describe("extraction baseline", () => {
  it("builds only from a deterministic statement whose checksum is ok", () => {
    const usable = buildExtractionBaseline(statement(baselineRows, false));
    expect(usable?.rows).toHaveLength(3);
    expect(extractionBaselineSchema.safeParse(usable).success).toBe(true);
    const broken = buildExtractionBaseline(
      statement([baselineRows[0]!, row({ amount_minor: -999, balance_after_minor: 9000 })], false),
    );
    expect(broken).toBeNull();
  });

  it("keeps deterministic rows and transfers proposals despite misread amounts and duplicates", () => {
    const baseline: ExtractionBaseline = { rows: baselineRows, metadata };
    const aiRows: ParsedRow[] = [
      // Exact first row with a proposal.
      row({
        source_row: 1,
        occurred_on: "2026-06-24",
        amount_minor: -1000,
        balance_after_minor: 9000,
        proposal: { category_key: "food.groceries", nature: "one_off", recurring: "no", cost_type: "variable" },
        model_estimate: 0.92,
      }),
      // Misread amount for the +100.00 row, same date and concept.
      row({
        source_row: 2,
        occurred_on: "2026-06-25",
        amount_minor: 20000,
        balance_after_minor: 19000,
        concept: "TRANSFER",
        proposal: { category_key: "otros.transferencias", nature: "transfer", recurring: "no", cost_type: "variable" },
        model_estimate: 0.8,
      }),
      // A duplicated row that would inflate the sum.
      row({
        source_row: 3,
        occurred_on: "2026-06-25",
        amount_minor: 10000,
        balance_after_minor: 19000,
        concept: "TRANSFER",
        proposal: { category_key: "otros.transferencias", nature: "transfer", recurring: "no", cost_type: "variable" },
        model_estimate: 0.8,
      }),
      // Misread concept on the last row: matches by date alone.
      row({
        source_row: 4,
        occurred_on: "2026-06-25",
        amount_minor: 30000,
        balance_after_minor: 49000,
        concept: "TRF",
        proposal: { category_key: "internal.transfer", nature: "transfer", recurring: "no", cost_type: "variable" },
        model_estimate: 0.85,
      }),
    ];
    const merged = mergeAiProposals(baseline, aiRows);
    expect(merged.rows.map((entry) => entry.amount_minor)).toEqual([-1000, 10000, 30000]);
    expect(merged.rows.map((entry) => entry.concept)).toEqual(["COMPRA", "TRANSFER", "TRANSFER"]);
    expect(merged.matched).toBe(3);
    expect(merged.rows[0]!.proposal?.category_key).toBe("food.groceries");
    expect(merged.rows[1]!.proposal?.category_key).toBe("otros.transferencias");
    expect(merged.rows[2]!.proposal?.category_key).toBe("internal.transfer");
  });

  it("replaces damaged AI rows with the baseline but keeps a genuine declared mismatch", () => {
    const damaged = statement(
      [
        row({ occurred_on: "2026-06-24", amount_minor: -1000, balance_after_minor: 9000 }),
        row({ occurred_on: "2026-06-25", amount_minor: 20000, balance_after_minor: 19000 }),
      ],
      true,
    );
    const baseline = { rows: baselineRows, metadata };
    const fixed = preferDeterministicBaseline(damaged, baseline);
    expect(fixed.rows.map((entry) => entry.amount_minor)).toEqual([-1000, 10000, 30000]);
    expect(fixed.metadata).toEqual(metadata);

    const declaredMismatch = {
      ...statement(
        [
          row({ occurred_on: "2026-06-24", amount_minor: -1000, balance_after_minor: 9000 }),
          row({ occurred_on: "2026-06-25", amount_minor: 10000, balance_after_minor: 19000 }),
        ],
        true,
      ),
      metadata: { ...metadata, closing_balance_minor: 99999 },
    };
    expect(preferDeterministicBaseline(declaredMismatch, baseline)).toBe(declaredMismatch);
  });
});
