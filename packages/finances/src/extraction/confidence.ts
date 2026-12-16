import type { ChecksumResult } from "./checksum";
import type { ConfidenceLevel, ConfidenceReason } from "./types";

export interface ConfidenceInput {
  resolution: {
    matched: boolean;
    source: "rule" | "silenced" | "none" | "exception";
    ambiguous: boolean;
    silenced: boolean;
  };
  checksum: ChecksumResult;
  occurred_on: string;
  period_start: string;
  period_end: string;
  concept: string;
  /** True when the concept dictionary marks the concept as category variable (spec §7.6). */
  category_variable?: boolean;
  /** Backwards-compatible alias of `category_variable`. */
  generic_concept?: boolean;
  parse_ambiguous: boolean;
  /**
   * The AI read a scanned PDF without a text layer (OCR/vision; spec §8.4).
   * AI interpretation of CSV/XLSX or text-layer PDFs is false.
   */
  ocr?: boolean;
  /** The model proposed a category that is not in the closed catalogue. */
  unknown_category?: boolean;
  /** The model returned an empty concept, kept as "Sin concepto". */
  missing_concept?: boolean;
  /**
   * True when the row carries a concrete category proposed by the model (no
   * active rule proposed one and the model returned a catalogue key). The
   * model estimate only affects confidence in that case.
   */
  ai_proposal?: boolean;
  /** The model's own confidence (0..1) in its proposed category and attributes. */
  model_estimate?: number | null;
}

export interface ConfidenceResult {
  level: ConfidenceLevel;
  reasons: ConfidenceReason[];
}

function isOpaqueConcept(concept: string): boolean {
  const normalized = concept.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const letters = normalized.replace(/[^A-Za-z]/g, "");
  return letters.length < 3;
}

function estimateReason(estimate: number | null | undefined): ConfidenceReason | null {
  if (typeof estimate !== "number" || !Number.isFinite(estimate)) return null;
  if (estimate >= 0.8) return "ai_estimate_high";
  if (estimate >= 0.5) return "ai_estimate_medium";
  return "ai_estimate_low";
}

/**
 * Computed confidence (spec §8.4), never asked to the model. `low` wins on any
 * ambiguity or mismatch; `high` needs a rule plus a verified checksum, or an
 * AI-proposed concrete category with a model estimate of at least 0.8 plus a
 * verified checksum, and a consistent row; everything else is `medium` (for
 * example a new merchant). A null or absent estimate on an AI-proposed row
 * keeps the previous safe default of `medium`; an explicit estimate below 0.5
 * lowers it to `low`.
 */
export function computeConfidence(input: ConfidenceInput): ConfidenceResult {
  const reasons: ConfidenceReason[] = [];
  const ruleMatched = input.resolution.matched && input.resolution.source !== "silenced";
  const categoryVariable =
    input.category_variable === true || input.generic_concept === true;
  reasons.push(ruleMatched ? "rule_matched" : "no_rule");
  if (input.checksum.status === "ok") reasons.push("checksum_ok");
  else if (input.checksum.status === "mismatch") reasons.push("checksum_failed");
  else reasons.push("checksum_null");

  const aiProposal = input.ai_proposal === true && !ruleMatched;
  const estimate = aiProposal ? estimateReason(input.model_estimate) : null;
  if (estimate) reasons.push(estimate);

  const lowReasons: ConfidenceReason[] = [];
  if (input.parse_ambiguous) lowReasons.push("parse_ambiguous");
  if (input.checksum.status === "mismatch") lowReasons.push("checksum_failed");
  if (input.resolution.ambiguous) lowReasons.push("rule_ambiguous");
  if (input.occurred_on < input.period_start || input.occurred_on > input.period_end) {
    lowReasons.push("date_outside_period");
  }
  if (isOpaqueConcept(input.concept)) lowReasons.push("opaque_concept");
  if (input.ocr) lowReasons.push("ocr");
  if (input.unknown_category) lowReasons.push("unknown_category");
  if (input.missing_concept) lowReasons.push("missing_concept");
  if (estimate === "ai_estimate_low") lowReasons.push("ai_estimate_low");
  if (categoryVariable) reasons.push("category_variable");

  for (const reason of lowReasons) {
    if (!reasons.includes(reason)) reasons.push(reason);
  }

  if (lowReasons.length > 0) return { level: "low", reasons };
  if (categoryVariable) return { level: "medium", reasons };
  if (ruleMatched && input.checksum.status === "ok") return { level: "high", reasons };
  if (aiProposal && estimate === "ai_estimate_high" && input.checksum.status === "ok") {
    return { level: "high", reasons };
  }
  return { level: "medium", reasons };
}
