import type {
  Beneficiary,
  CostType,
  MovementDirection,
  Nature,
  Recurring,
  Reimbursable,
} from "../rules";

/** Per-bank mapping of statement columns (spec §6.6). */
export interface ImportProfile {
  date_column: string;
  date_format: string;
  concept_column: string;
  amount_sign: "signed" | "debit_credit";
  amount_column: string | null;
  amount_decimal: "," | ".";
  debit_column: string | null;
  credit_column: string | null;
  balance_column: string | null;
  currency_column: string | null;
  skip_rows: number;
}

export type ConfidenceLevel = "high" | "medium" | "low";
export type ConfidenceReason =
  | "rule_matched"
  | "no_rule"
  | "checksum_ok"
  | "checksum_null"
  | "checksum_failed"
  | "date_outside_period"
  | "opaque_concept"
  | "rule_ambiguous"
  | "parse_ambiguous"
  | "ocr"
  | "unknown_category"
  | "missing_concept"
  | "category_variable"
  | "ai_estimate_high"
  | "ai_estimate_medium"
  | "ai_estimate_low";

export type RowErrorReason =
  | "invalid_date"
  | "invalid_amount"
  | "invalid_balance"
  | "invalid_currency"
  | "missing_concept"
  | "concept_too_long"
  | "missing_required"
  | "both_debit_and_credit"
  | "zero_amount"
  | "invalid_ai_row";

export interface ParsedRowError {
  source_row: number;
  reason: RowErrorReason;
}

export interface StatementMetadata {
  opening_balance_minor: number | null;
  closing_balance_minor: number | null;
  total_in_minor: number | null;
  total_out_minor: number | null;
  period_start: string | null;
  period_end: string | null;
}

export interface AiRowProposal {
  category_key: string | null;
  nature: Nature | null;
  recurring: Recurring | null;
  cost_type: CostType | null;
}

export interface ParsedRow {
  /** 1-based row in the source file (header included), for diagnostics only. */
  source_row: number;
  occurred_on: string;
  concept: string;
  amount_minor: number;
  balance_after_minor: number | null;
  currency: string | null;
  /** Classification proposed by the model on an AI path (PDF, CSV or XLSX). */
  proposal?: AiRowProposal | null;
  /**
   * Model's own confidence (0..1) in its proposed category and attributes.
   * Used to compute review confidence for AI-proposed rows (spec §8.4) and
   * shown in the review as "model estimate".
   */
  model_estimate?: number | null;
  /** The model named a category that is not in the closed catalogue. */
  unknown_category?: boolean;
  /** The model returned an empty concept; the row is kept as "Sin concepto" and lowered. */
  empty_concept?: boolean;
}

export interface AiExtractionMetadata {
  connector_id: string;
  model: string;
  prompt_version: string;
}

export type ExtractionFormat = "csv" | "xlsx" | "pdf";

export interface ParsedStatement {
  format: ExtractionFormat;
  delimiter: "," | ";" | "\t" | null;
  encoding: "utf-8" | "utf-8-bom" | "windows-1252" | null;
  profile: ImportProfile | null;
  profile_detected: boolean;
  rows: ParsedRow[];
  metadata: StatementMetadata;
  row_errors: ParsedRowError[];
  parse_ambiguous: boolean;
  warnings: string[];
  /** Rows the path could not read or validate and therefore dropped. */
  dropped_rows: number;
  /**
   * True only when the statement came from OCR/vision on a scanned PDF without
   * a text layer. AI interpretation of CSV/XLSX or text-layer PDFs is false.
   */
  ocr_used: boolean;
  /** Set only when the rows came from the AI connector. */
  ai: AiExtractionMetadata | null;
}

export interface ChecksumCheck {
  key: "balance" | "total_in" | "total_out";
  declared: number;
  calculated: number;
  difference: number;
  ok: boolean;
}

export interface ChecksumResult {
  status: "ok" | "mismatch" | "unverifiable";
  ok: boolean | null;
  ack_required: boolean;
  opening_balance_minor: number | null;
  closing_balance_minor: number | null;
  declared: StatementMetadata;
  calculated: {
    sum_minor: number;
    in_minor: number;
    out_minor: number;
  };
  checks: ChecksumCheck[];
  continuity: {
    checked: number;
    mismatches: number;
    ok: boolean | null;
  };
  differences: Record<string, number>;
}

export interface ReviewRow {
  row_id: string;
  occurred_on: string;
  amount_minor: number;
  direction: MovementDirection;
  concept: string;
  normalized_concept: string;
  normalization_version: number;
  category_key: string | null;
  nature: Nature | null;
  recurring: Recurring | null;
  cost_type: CostType | null;
  beneficiary: Beneficiary | null;
  reimbursable: Reimbursable | null;
  envelope_id: string | null;
  matched_rule_id: string | null;
  rule_source: "rule" | "silenced" | "none";
  confidence: ConfidenceLevel;
  confidence_reasons: ConfidenceReason[];
  identical_in_batch: boolean;
  /**
   * Ordinal of this row among the movements with the same dedupe key in the
   * full parsed statement (already-imported rows included). Confirmation uses
   * it to keep identical rows distinct and to deduplicate races safely.
   */
  occurrence: number;
  /** Variable category concept: the category will not be remembered as a concept rule (§7.6). */
  category_variable: boolean;
  model_estimate: number | null;
  balance_after_minor: number | null;
}

export interface StatementReview {
  format: ExtractionFormat;
  account_id: string;
  bank_account_id: string;
  period_start: string;
  period_end: string;
  currency: string;
  rows: ReviewRow[];
  row_count: number;
  checksum: ChecksumResult;
  checksum_ok: boolean | null;
  checksum_ack_required: boolean;
  profile: ImportProfile | null;
  profile_detected: boolean;
  warnings: string[];
  /** Honest count of rows dropped by the path (unreadable or invalid model rows). */
  dropped_rows: number;
  /** Parsed rows skipped because the same movement already existed (bank account + dedupe key). */
  already_imported_count: number;
  /** True when every parsed movement already existed; the review is not confirmable. */
  already_imported_all: boolean;
  review_token: string;
  token_expires_at: string;
}
