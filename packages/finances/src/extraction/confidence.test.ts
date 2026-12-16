import { describe, expect, it } from "vitest";
import { computeConfidence } from "./confidence";
import type { ChecksumResult } from "./checksum";

function checksum(overrides: Partial<ChecksumResult> = {}): ChecksumResult {
  return {
    status: "ok",
    ok: true,
    ack_required: false,
    opening_balance_minor: 0,
    closing_balance_minor: 0,
    declared: {
      opening_balance_minor: null,
      closing_balance_minor: null,
      total_in_minor: null,
      total_out_minor: null,
      period_start: null,
      period_end: null,
    },
    calculated: { sum_minor: 0, in_minor: 0, out_minor: 0 },
    checks: [],
    continuity: { checked: 0, mismatches: 0, ok: null },
    differences: {},
    ...overrides,
  };
}

const base = {
  checksum: checksum(),
  occurred_on: "2026-11-03",
  period_start: "2026-11-01",
  period_end: "2026-11-30",
  concept: "MERCADONA",
  parse_ambiguous: false,
};

describe("review confidence", () => {
  it("is high when a rule matched, the checksum is ok and the row is consistent", () => {
    const result = computeConfidence({
      ...base,
      resolution: { matched: true, source: "rule", ambiguous: false, silenced: false },
    });
    expect(result.level).toBe("high");
    expect(result.reasons).toEqual(["rule_matched", "checksum_ok"]);
  });

  it("is medium when the merchant is new but the row is consistent", () => {
    const result = computeConfidence({
      ...base,
      resolution: { matched: false, source: "none", ambiguous: false, silenced: false },
    });
    expect(result.level).toBe("medium");
    expect(result.reasons).toEqual(["no_rule", "checksum_ok"]);
  });

  it("is medium when a rule matched but the file cannot be verified", () => {
    const result = computeConfidence({
      ...base,
      checksum: checksum({ status: "unverifiable", ok: null, ack_required: true }),
      resolution: { matched: true, source: "rule", ambiguous: false, silenced: false },
    });
    expect(result.level).toBe("medium");
    expect(result.reasons).toEqual(["rule_matched", "checksum_null"]);
  });

  it("never goes above medium for a variable-category concept, even when a rule matched", () => {
    const withRule = computeConfidence({
      ...base,
      concept: "BIZUM ENVIADO A",
      category_variable: true,
      resolution: { matched: true, source: "rule", ambiguous: false, silenced: false },
    });
    expect(withRule.level).toBe("medium");
    expect(withRule.reasons).toEqual(["rule_matched", "checksum_ok", "category_variable"]);

    const withoutRule = computeConfidence({
      ...base,
      concept: "TRANSFERENCIA REALIZADA",
      category_variable: true,
      resolution: { matched: false, source: "none", ambiguous: false, silenced: false },
    });
    expect(withoutRule.level).toBe("medium");
    expect(withoutRule.reasons).toEqual(["no_rule", "checksum_ok", "category_variable"]);

    const mismatch = computeConfidence({
      ...base,
      concept: "BIZUM ENVIADO A",
      category_variable: true,
      checksum: checksum({ status: "mismatch", ok: false, ack_required: true }),
      resolution: { matched: true, source: "rule", ambiguous: false, silenced: false },
    });
    expect(mismatch.level).toBe("low");
    expect(mismatch.reasons).toContain("category_variable");
  });

  it("is low when the checksum does not square", () => {
    const result = computeConfidence({
      ...base,
      checksum: checksum({ status: "mismatch", ok: false, ack_required: true }),
      resolution: { matched: true, source: "rule", ambiguous: false, silenced: false },
    });
    expect(result.level).toBe("low");
    expect(result.reasons).toEqual(["rule_matched", "checksum_failed"]);
  });

  it("is low with ocr only when the scanned-PDF flag is set", () => {
    const scanned = computeConfidence({
      ...base,
      ocr: true,
      resolution: { matched: false, source: "none", ambiguous: false, silenced: false },
    });
    expect(scanned.level).toBe("low");
    expect(scanned.reasons).toEqual(["no_rule", "checksum_ok", "ocr"]);

    const text = computeConfidence({
      ...base,
      ocr: false,
      resolution: { matched: false, source: "none", ambiguous: false, silenced: false },
    });
    expect(text.level).toBe("medium");
    expect(text.reasons).not.toContain("ocr");
  });

  it("is low for an ambiguous rule, an opaque concept, an outside date or an ambiguous parse", () => {
    expect(
      computeConfidence({
        ...base,
        resolution: { matched: true, source: "rule", ambiguous: true, silenced: false },
      }).level,
    ).toBe("low");
    expect(
      computeConfidence({
        ...base,
        concept: "1234 5678",
        resolution: { matched: true, source: "rule", ambiguous: false, silenced: false },
      }).reasons,
    ).toContain("opaque_concept");
    expect(
      computeConfidence({
        ...base,
        occurred_on: "2026-12-01",
        resolution: { matched: true, source: "rule", ambiguous: false, silenced: false },
      }).reasons,
    ).toContain("date_outside_period");
    expect(
      computeConfidence({
        ...base,
        parse_ambiguous: true,
        resolution: { matched: true, source: "rule", ambiguous: false, silenced: false },
      }).reasons,
    ).toContain("parse_ambiguous");
  });
});
