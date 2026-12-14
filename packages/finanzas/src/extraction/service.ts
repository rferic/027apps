import { randomUUID } from "node:crypto";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { resolveMovement, type Rule } from "../rules.js";
import { computeChecksum } from "./checksum.js";
import { computeConfidence } from "./confidence.js";
import { parseImportProfile } from "./profile.js";
import { parseStatementFile } from "./tabular.js";
import { deriveReviewKey, signReviewToken } from "./token.js";
import type { ReviewRow, StatementMetadata, StatementReview } from "./types.js";

/**
 * Extraction use case (spec §6.2, task 05).
 *
 * Receives one uploaded tabular statement for one bank account, parses it in
 * memory, applies the account's rules, computes the checksum and each row's
 * confidence, and returns the review plus a signed metadata-only token. It
 * writes nothing at all: deterministic CSV/XLSX extraction makes no AI call,
 * so there is no `ai_usage` row either. The statements, rows and raw content
 * are discarded when the request returns.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_MAX_FILE_BYTES = 10 * 1024 * 1024;

export interface ExtractionDeps {
  db: QueryClient;
  now?: () => Date;
  /** `SETTINGS_ENCRYPTION_KEY` (base64 of 32 bytes); review tokens fail closed without it. */
  settingsEncryptionKey?: string;
  /** Tests inject a deterministic id generator for `row_id`. */
  createRowId?: () => string;
}

export interface ExtractStatementInput {
  accountId: string;
  bankAccountId: string;
  userId: string;
  file: {
    bytes: Uint8Array;
    name?: string | null;
    mime?: string | null;
  };
  maxFileBytes?: number;
}

function requireId(value: string, name: string): string {
  if (!UUID.test(value)) throw new DomainError("validation_failed", `invalid ${name}`);
  return value;
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? "");
}

function toRule(row: Record<string, unknown>): Rule {
  return {
    id: String(row.id),
    account_id: row.account_id === null || row.account_id === undefined ? null : String(row.account_id),
    bank_account_id:
      row.bank_account_id === null || row.bank_account_id === undefined
        ? null
        : String(row.bank_account_id),
    origin: String(row.origin) as Rule["origin"],
    pattern: String(row.pattern),
    match: String(row.match) as Rule["match"],
    amount_minor:
      row.amount_minor === null || row.amount_minor === undefined ? null : Number(row.amount_minor),
    category_key: String(row.category_key),
    nature: String(row.nature) as Rule["nature"],
    recurring: String(row.recurring) as Rule["recurring"],
    cost_type: String(row.cost_type) as Rule["cost_type"],
    beneficiary: String(row.beneficiary) as Rule["beneficiary"],
    reimbursable: String(row.reimbursable) as Rule["reimbursable"],
    envelope_id:
      row.envelope_id === null || row.envelope_id === undefined ? null : String(row.envelope_id),
    active: row.active === true,
    precedence: Number(row.precedence),
    normalization_version: Number(row.normalization_version),
    hits: Number(row.hits),
    last_hit_at:
      row.last_hit_at === null || row.last_hit_at === undefined ? null : toIso(row.last_hit_at),
    learned_from: (row.learned_from ?? null) as Rule["learned_from"],
    created_by:
      row.created_by === null || row.created_by === undefined ? null : String(row.created_by),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}

function dedupeConcept(concept: string): string {
  return concept.trim().toLowerCase().replace(/\s+/g, " ");
}

function reviewKey(input: {
  accountId: string;
  bankAccountId: string;
  occurred_on: string;
  amount_minor: number;
  concept: string;
}): string {
  return [
    input.accountId,
    input.bankAccountId,
    input.occurred_on,
    String(input.amount_minor),
    dedupeConcept(input.concept),
  ].join("|");
}

function period(
  metadata: StatementMetadata,
  dates: string[],
): { start: string; end: string } {
  const sorted = [...dates].sort();
  return {
    start: metadata.period_start ?? sorted[0]!,
    end: metadata.period_end ?? sorted[sorted.length - 1]!,
  };
}

async function membershipRole(
  db: QueryClient,
  userId: string,
  accountId: string,
): Promise<string | null> {
  const { rows } = await db.query(
    `select role from module_finanzas.members
      where account_id = $1 and user_id = $2 and state = 'active'`,
    [accountId, userId],
  );
  return rows[0] ? String(rows[0].role) : null;
}

/**
 * Extracts one tabular statement into the client-side review. Access is
 * checked again here (module door aside): active membership, and a `viewer`
 * never extracts. The bank account must belong to the account and be active.
 */
export async function extractStatement(
  deps: ExtractionDeps,
  input: ExtractStatementInput,
): Promise<StatementReview> {
  const accountId = requireId(input.accountId, "account id");
  const bankAccountId = requireId(input.bankAccountId, "bank account id");
  const userId = requireId(input.userId, "user id");

  const maxFileBytes = input.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  if (input.file.bytes.length > maxFileBytes) {
    throw new DomainError("payload_too_large", "The statement is larger than the allowed size", {
      reason: "file_too_large",
      max_bytes: maxFileBytes,
    });
  }

  const role = await membershipRole(deps.db, userId, accountId);
  if (role === null) throw new DomainError("not_found");
  if (role === "viewer") throw new DomainError("forbidden");

  const { rows: bankRows } = await deps.db.query(
    `select id, currency, import_profile
       from module_finanzas.bank_accounts
      where id = $1 and account_id = $2 and archived_at is null`,
    [bankAccountId, accountId],
  );
  if (!bankRows[0]) throw new DomainError("not_found");
  const currency = String(bankRows[0].currency);
  const storedProfile = parseImportProfile(bankRows[0].import_profile);

  const parsed = parseStatementFile(
    { bytes: input.file.bytes, name: input.file.name, mime: input.file.mime },
    { profile: storedProfile },
  );

  if (parsed.rows.length === 0) {
    throw new DomainError("validation_failed", "The statement has no movements", {
      reason: "no_movements",
    });
  }
  const mismatched = parsed.rows.find((row) => row.currency !== null && row.currency !== currency);
  if (mismatched) {
    throw new DomainError("validation_failed", "The statement currency does not match the account", {
      reason: "currency_mismatch",
      currency: mismatched.currency,
      expected_currency: currency,
    });
  }

  const { rows: ruleRows } = await deps.db.query(
    `select id, account_id, bank_account_id, origin, pattern, match, amount_minor,
            category_key, nature, recurring, cost_type, beneficiary, reimbursable,
            envelope_id, active, precedence, normalization_version, hits, last_hit_at,
            learned_from, created_by, created_at, updated_at
       from module_finanzas.rules
      where account_id = $1 and (bank_account_id is null or bank_account_id = $2)`,
    [accountId, bankAccountId],
  );
  const rules = ruleRows.map(toRule);

  const periodRange = period(
    parsed.metadata,
    parsed.rows.map((row) => row.occurred_on),
  );
  const checksum = computeChecksum(parsed.rows, parsed.metadata);

  const counts = new Map<string, number>();
  for (const row of parsed.rows) {
    const key = reviewKey({
      accountId,
      bankAccountId,
      occurred_on: row.occurred_on,
      amount_minor: row.amount_minor,
      concept: row.concept,
    });
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const createRowId = deps.createRowId ?? randomUUID;
  const rows: ReviewRow[] = parsed.rows.map((row) => {
    const direction = row.amount_minor < 0 ? "debit" : "credit";
    const resolution = resolveMovement(
      {
        account_id: accountId,
        bank_account_id: bankAccountId,
        occurred_on: row.occurred_on,
        concept: row.concept,
        amount_minor: row.amount_minor,
        direction,
      },
      rules,
    );
    const classification = resolution.classification;
    const confidence = computeConfidence({
      resolution: {
        matched: resolution.matched,
        source: resolution.source,
        ambiguous: resolution.ambiguous,
        silenced: resolution.silenced,
      },
      checksum,
      occurred_on: row.occurred_on,
      period_start: periodRange.start,
      period_end: periodRange.end,
      concept: row.concept,
      parse_ambiguous: parsed.parse_ambiguous,
    });
    const key = reviewKey({
      accountId,
      bankAccountId,
      occurred_on: row.occurred_on,
      amount_minor: row.amount_minor,
      concept: row.concept,
    });
    return {
      row_id: createRowId(),
      occurred_on: row.occurred_on,
      amount_minor: row.amount_minor,
      direction,
      concept: row.concept,
      normalized_concept: resolution.normalized_concept,
      normalization_version: resolution.normalization_version,
      category_key: classification?.category_key ?? null,
      nature: classification?.nature ?? null,
      recurring: classification?.recurring ?? null,
      cost_type: classification?.cost_type ?? null,
      beneficiary: classification?.beneficiary ?? null,
      reimbursable: classification?.reimbursable ?? null,
      envelope_id: classification?.envelope_id ?? null,
      matched_rule_id: resolution.rule?.id ?? null,
      rule_source: resolution.source === "exception" ? "rule" : resolution.source,
      confidence: confidence.level,
      confidence_reasons: confidence.reasons,
      identical_in_batch: (counts.get(key) ?? 0) > 1,
      model_estimate: null,
      balance_after_minor: row.balance_after_minor,
    };
  });

  if (!deps.settingsEncryptionKey) {
    throw new DomainError("internal", "The review signing key is not configured", {
      reason: "review_token_unavailable",
    });
  }
  const key = deriveReviewKey(deps.settingsEncryptionKey);
  if (!key) {
    throw new DomainError("internal", "The review signing key is not usable", {
      reason: "review_token_unavailable",
    });
  }
  const now = deps.now?.() ?? new Date();
  const signed = signReviewToken(
    {
      account_id: accountId,
      bank_account_id: bankAccountId,
      user_id: userId,
      connector_id: null,
      model: null,
      prompt_version: null,
      period_start: periodRange.start,
      period_end: periodRange.end,
      currency,
      checksum_ok: checksum.ok,
      checksum_ack_required: checksum.ack_required,
      row_count: rows.length,
    },
    key,
    now,
  );

  return {
    format: parsed.format,
    account_id: accountId,
    bank_account_id: bankAccountId,
    period_start: periodRange.start,
    period_end: periodRange.end,
    currency,
    rows,
    row_count: rows.length,
    checksum,
    checksum_ok: checksum.ok,
    checksum_ack_required: checksum.ack_required,
    profile: parsed.profile,
    profile_detected: parsed.profile_detected,
    warnings: parsed.warnings,
    review_token: signed.token,
    token_expires_at: signed.expires_at,
  };
}
