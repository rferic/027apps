import type {
  Beneficiary,
  CostType,
  MovementDirection,
  Nature,
  Recurring,
  Reimbursable,
} from "../rules.js";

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
  | "parse_ambiguous";

export type RowErrorReason =
  | "invalid_date"
  | "invalid_amount"
  | "invalid_balance"
  | "invalid_currency"
  | "missing_concept"
  | "missing_required"
  | "both_debit_and_credit"
  | "zero_amount";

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

export interface ParsedRow {
  /** 1-based row in the source file (header included), for diagnostics only. */
  source_row: number;
  occurred_on: string;
  concept: string;
  amount_minor: number;
  balance_after_minor: number | null;
  currency: string | null;
}

export interface ParsedStatement {
  format: "csv" | "xlsx";
  delimiter: "," | ";" | "\t" | null;
  encoding: "utf-8" | "utf-8-bom" | "windows-1252" | null;
  profile: ImportProfile;
  profile_detected: boolean;
  rows: ParsedRow[];
  metadata: StatementMetadata;
  row_errors: ParsedRowError[];
  parse_ambiguous: boolean;
  warnings: string[];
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
  model_estimate: null;
  balance_after_minor: number | null;
}

export interface StatementReview {
  format: "csv" | "xlsx";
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
  profile: ImportProfile;
  profile_detected: boolean;
  warnings: string[];
  review_token: string;
  token_expires_at: string;
}
