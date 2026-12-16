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

  it("uses the model estimate for an AI-proposed row with a concrete category and no rule", () => {
    const noRule = { matched: false, source: "none" as const, ambiguous: false, silenced: false };
    expect(
      computeConfidence({
        ...base,
        resolution: noRule,
        ai_proposal: true,
        model_estimate: 0.95,
      }),
    ).toEqual({ level: "high", reasons: ["no_rule", "checksum_ok", "ai_estimate_high"] });
    expect(
      computeConfidence({
        ...base,
        resolution: noRule,
        ai_proposal: true,
        model_estimate: 0.8,
      }).level,
    ).toBe("high");
    expect(
      computeConfidence({
        ...base,
        resolution: noRule,
        ai_proposal: true,
        model_estimate: 0.65,
      }),
    ).toEqual({ level: "medium", reasons: ["no_rule", "checksum_ok", "ai_estimate_medium"] });
    expect(
      computeConfidence({
        ...base,
        resolution: noRule,
        ai_proposal: true,
        model_estimate: 0.5,
      }).level,
    ).toBe("medium");
    expect(
      computeConfidence({
        ...base,
        resolution: noRule,
        ai_proposal: true,
        model_estimate: 0.35,
      }),
    ).toEqual({ level: "low", reasons: ["no_rule", "checksum_ok", "ai_estimate_low"] });
    expect(
      computeConfidence({
        ...base,
        resolution: noRule,
        ai_proposal: true,
        model_estimate: 0.49,
      }).level,
    ).toBe("low");
  });

  it("keeps an AI-proposed row with a null or absent estimate at medium", () => {
    const noRule = { matched: false, source: "none" as const, ambiguous: false, silenced: false };
    for (const model_estimate of [null, undefined]) {
      const result = computeConfidence({
        ...base,
        resolution: noRule,
        ai_proposal: true,
        model_estimate,
      });
      expect(result).toEqual({ level: "medium", reasons: ["no_rule", "checksum_ok"] });
    }
  });

  it("does not use the model estimate to raise without an AI category or a verified checksum", () => {
    const noRule = { matched: false, source: "none" as const, ambiguous: false, silenced: false };
    const noProposal = computeConfidence({
      ...base,
      resolution: noRule,
      ai_proposal: false,
      model_estimate: 0.95,
    });
    expect(noProposal).toEqual({ level: "medium", reasons: ["no_rule", "checksum_ok"] });

    const unverifiable = computeConfidence({
      ...base,
      resolution: noRule,
      ai_proposal: true,
      model_estimate: 0.95,
      checksum: checksum({ status: "unverifiable", ok: null, ack_required: true }),
    });
    expect(unverifiable).toEqual({
      level: "medium",
      reasons: ["no_rule", "checksum_null", "ai_estimate_high"],
    });
  });

  it("keeps every existing low reason ahead of a high model estimate", () => {
    const noRule = { matched: false, source: "none" as const, ambiguous: false, silenced: false };
    const cases: Array<{
      input: Partial<Parameters<typeof computeConfidence>[0]>;
      reason: string;
    }> = [
      {
        input: { checksum: checksum({ status: "mismatch", ok: false, ack_required: true }) },
        reason: "checksum_failed",
      },
      { input: { ocr: true }, reason: "ocr" },
      { input: { unknown_category: true }, reason: "unknown_category" },
      { input: { missing_concept: true }, reason: "missing_concept" },
      { input: { parse_ambiguous: true }, reason: "parse_ambiguous" },
      { input: { occurred_on: "2026-12-01" }, reason: "date_outside_period" },
    ];
    for (const testCase of cases) {
      const result = computeConfidence({
        ...base,
        resolution: noRule,
        ai_proposal: true,
        model_estimate: 0.99,
        ...testCase.input,
      });
      expect(result.level).toBe("low");
      expect(result.reasons).toContain(testCase.reason);
    }
  });

  it("never lets the model estimate change a rule-matched row or raise a variable-category row", () => {
    const rule = { matched: true, source: "rule" as const, ambiguous: false, silenced: false };
    expect(
      computeConfidence({
        ...base,
        resolution: rule,
        ai_proposal: false,
        model_estimate: 0.2,
      }),
    ).toEqual({ level: "high", reasons: ["rule_matched", "checksum_ok"] });

    expect(
      computeConfidence({
        ...base,
        resolution: rule,
        ai_proposal: false,
        model_estimate: 0.99,
        checksum: checksum({ status: "unverifiable", ok: null, ack_required: true }),
      }).level,
    ).toBe("medium");

    const variableHigh = computeConfidence({
      ...base,
      resolution: { matched: false, source: "none", ambiguous: false, silenced: false },
      ai_proposal: true,
      model_estimate: 0.99,
      category_variable: true,
    });
    expect(variableHigh).toEqual({
      level: "medium",
      reasons: ["no_rule", "checksum_ok", "ai_estimate_high", "category_variable"],
    });

    const variableLow = computeConfidence({
      ...base,
      resolution: { matched: false, source: "none", ambiguous: false, silenced: false },
      ai_proposal: true,
      model_estimate: 0.35,
      category_variable: true,
    });
    expect(variableLow.level).toBe("low");
    expect(variableLow.reasons).toContain("ai_estimate_low");
    expect(variableLow.reasons).toContain("category_variable");
  });
});
