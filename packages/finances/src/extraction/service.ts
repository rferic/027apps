import { randomUUID } from "node:crypto";
import type { AiGateway, AiSelection } from "@027apps/core/ai/gateway.js";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { isVariableConcept, resolveMovement, type Rule } from "../rules";
import { normalizeClassificationCoherence } from "../coherence";
import { conceptPatternFromRow } from "../concepts";
import { dedupeKey } from "../dedupe";
import { ruleFromRow } from "../rule-row";
import { computeChecksum } from "./checksum";
import { computeConfidence } from "./confidence";
import { extractPdfText, isPdfMime, isPdfSignature } from "./pdf";
import { extractScannedPdf } from "./pdf-ai";
import { parseImportProfile } from "./profile";
import { parseMatrix } from "./matrix";
import { repairAiAmountsFromBalances } from "./repair";
import { buildExtractionBaseline, preferDeterministicBaseline } from "./baseline";
import { DETERMINISTIC_FALLBACK_WARNING, extractTabularWithAi } from "./tabular-ai";
import { detectTabularFormat, parseStatementFile } from "./tabular";
import { deriveReviewKey, signReviewToken } from "./token";
import type {
  ParsedStatement,
  ReviewRow,
  StatementMetadata,
  StatementReview,
} from "./types";

/**
 * Extraction use case (spec §6.2, tasks 05 and 06).
 *
 * One entry point for every statement format. When the module has an AI
 * connector/model configured (`finances.ocr_enabled` and `finances.ai`), the
 * model interprets the statement first: PDFs are attached, CSV/XLSX content is
 * sent as bounded text, and the same prompt/schema and zod validation apply to
 * every format. If that AI call fails, the deterministic parser is tried as a
 * fallback for CSV/XLSX and text-layer PDFs and the review is marked. Without
 * AI configured, CSV/XLSX and text-layer PDFs stay deterministic and scanned
 * PDFs fail with `pdf_requires_vision`. Every path parses in memory, applies
 * the account's rules, computes the checksum and each row's confidence, and
 * returns the review plus a signed metadata-only token. The module writes
 * nothing to its tables: only the Core gateway records `ai_usage` when an AI
 * path runs. The file bytes, rows and raw model answer are discarded when the
 * request returns.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_MAX_FILE_BYTES = 4 * 1024 * 1024;
const DEFAULT_MAX_PAGES = 60;

export interface ExtractionDeps {
  db: QueryClient;
  now?: () => Date;
  /** `SETTINGS_ENCRYPTION_KEY` (base64 of 32 bytes); review tokens fail closed without it. */
  settingsEncryptionKey?: string;
  /** Tests inject a deterministic id generator for `row_id`. */
  createRowId?: () => string;
  /**
   * Core gateway used when the module interprets a statement with AI (CSV,
   * XLSX and PDF).
   */
  gateway?: Pick<AiGateway, "complete">;
  /**
   * The module's AI selection (`finances.ai`): connector + model, prices and
   * token budgets, with ordered fallbacks for the AI paths. The connector
   * credential itself is resolved by the Core gateway.
   */
  selection?: AiSelection;
  /**
   * `finances.ocr_enabled`; false disables AI interpretation for every format
   * and refuses scanned PDFs with `pdf_requires_vision`.
   */
  ocrEnabled?: boolean;
  /** Language included in the extraction prompt. */
  locale?: string;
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
  maxPages?: number;
  /**
   * Skip AI interpretation and parse deterministically, marking the review
   * with `deterministic_fallback`. New clients call the legacy route with
   * `?deterministic=1` when a chunked extraction cannot be recovered.
   */
  deterministicOnly?: boolean;
}

export function requireId(value: string, name: string): string {
  if (!UUID.test(value)) throw new DomainError("validation_failed", `invalid ${name}`);
  return value;
}

function hasAi(
  deps: ExtractionDeps,
): deps is ExtractionDeps & {
  gateway: Pick<AiGateway, "complete">;
  selection: AiSelection;
} {
  return (
    deps.ocrEnabled !== false &&
    deps.gateway !== undefined &&
    deps.selection !== undefined &&
    deps.selection.primary.connectorId !== "" &&
    deps.selection.primary.model !== ""
  );
}

function addWarning(parsed: ParsedStatement, warning: string): ParsedStatement {
  return { ...parsed, warnings: [...parsed.warnings, warning] };
}

function reviewKey(input: {
  accountId: string;
  bankAccountId: string;
  occurred_on: string;
  amount_minor: number;
  concept: string;
}): string {
  return dedupeKey({
    account_id: input.accountId,
    bank_account_id: input.bankAccountId,
    occurred_on: input.occurred_on,
    amount_minor: input.amount_minor,
    concept: input.concept,
  });
}

/**
 * Counts stored movements per dedupe key for one bank account. It mirrors the
 * confirmation query exactly: the same scope (bank account + dedupe key) and
 * occurrence counting decide whether a parsed row was already imported.
 */
async function existingMovementCounts(
  db: QueryClient,
  bankAccountId: string,
  keys: string[],
): Promise<Map<string, number>> {
  if (keys.length === 0) return new Map();
  const { rows } = await db.query(
    `select dedupe_key, count(*)::int as total
       from module_finances.movements
      where bank_account_id = $1 and dedupe_key = any($2::char(64)[])
      group by dedupe_key`,
    [bankAccountId, keys],
  );
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(String(row.dedupe_key).trim(), Number(row.total));
  }
  return counts;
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
    `select role from module_finances.members
      where account_id = $1 and user_id = $2 and state = 'active'`,
    [accountId, userId],
  );
  return rows[0] ? String(rows[0].role) : null;
}

export interface ExtractionContext {
  accountId: string;
  bankAccountId: string;
  userId: string;
  currency: string;
  storedProfile: ReturnType<typeof parseImportProfile>;
  rules: Rule[];
  conceptPatterns: ReturnType<typeof conceptPatternFromRow>[];
}

/** Derives the review signing key or fails closed like the confirmation path. */
export function reviewSigningKey(deps: Pick<ExtractionDeps, "settingsEncryptionKey">): Buffer {
  if (!deps.settingsEncryptionKey) {
    throw new DomainError("internal", "The review signing key is not configured", {
      reason: "review_token_unavailable",
    });
  }
  const signingKey = deriveReviewKey(deps.settingsEncryptionKey);
  if (!signingKey) {
    throw new DomainError("internal", "The review signing key is not usable", {
      reason: "review_token_unavailable",
    });
  }
  return signingKey;
}

/**
 * Reads and validates everything an extraction needs for the caller: active
 * membership (viewers never extract), the active bank account, its currency
 * and stored profile, and the account's rules and concept patterns. Read-only:
 * no write runs on this path.
 */
export async function loadExtractionContext(
  deps: ExtractionDeps,
  input: { accountId: string; bankAccountId: string; userId: string },
): Promise<ExtractionContext> {
  const role = await membershipRole(deps.db, input.userId, input.accountId);
  if (role === null) throw new DomainError("not_found");
  if (role === "viewer") throw new DomainError("forbidden");

  const { rows: bankRows } = await deps.db.query(
    `select id, currency, import_profile
       from module_finances.bank_accounts
      where id = $1 and account_id = $2 and archived_at is null`,
    [input.bankAccountId, input.accountId],
  );
  if (!bankRows[0]) throw new DomainError("not_found");
  const currency = String(bankRows[0].currency);
  const storedProfile = parseImportProfile(bankRows[0].import_profile);

  const { rows: ruleRows } = await deps.db.query(
    `select id, account_id, bank_account_id, origin, pattern, match, amount_minor,
            category_key, nature, recurring, cost_type, beneficiary, reimbursable,
            envelope_id, active, precedence, normalization_version, hits, last_hit_at,
            learned_from, created_by, created_at, updated_at
       from module_finances.rules
      where account_id = $1 and (bank_account_id is null or bank_account_id = $2)`,
    [input.accountId, input.bankAccountId],
  );
  const rules = ruleRows.map(ruleFromRow);

  const { rows: conceptRows } = await deps.db.query(
    `select id, pattern, match, category_variable, reason, source,
            updated_by, created_at, updated_at
       from module_finances.concept_patterns
      order by pattern asc, match asc`,
  );
  const conceptPatterns = conceptRows.map(conceptPatternFromRow);

  return {
    accountId: input.accountId,
    bankAccountId: input.bankAccountId,
    userId: input.userId,
    currency,
    storedProfile,
    rules,
    conceptPatterns,
  };
}

/**
 * Shared finalization of one parsed statement into the client-side review:
 * access was already checked, rules and concept patterns come from the fresh
 * context. Applies rules, confidence, checksum, already-imported counts and
 * signs the metadata-only review token. Both the legacy single extraction and
 * the stateless chunked completion call this function, so the same parsed
 * statement always yields the same review.
 */
export async function finalizeExtraction(
  deps: ExtractionDeps,
  context: ExtractionContext,
  parsedInput: ParsedStatement,
  signingKey: Buffer,
): Promise<StatementReview> {
  const { accountId, bankAccountId, userId, currency, rules, conceptPatterns } = context;
  const repaired =
    parsedInput.ai === null
      ? { rows: parsedInput.rows, repaired: 0 }
      : repairAiAmountsFromBalances(parsedInput.rows, parsedInput.metadata);
  const parsed =
    repaired.repaired > 0 ? { ...parsedInput, rows: repaired.rows } : parsedInput;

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

  const periodRange = period(
    parsed.metadata,
    parsed.rows.map((row) => row.occurred_on),
  );
  const checksum = computeChecksum(parsed.rows, parsed.metadata);

  const rowKeys = parsed.rows.map((row) =>
    reviewKey({
      accountId,
      bankAccountId,
      occurred_on: row.occurred_on,
      amount_minor: row.amount_minor,
      concept: row.concept,
    }),
  );
  const existing = await existingMovementCounts(
    deps.db,
    bankAccountId,
    [...new Set(rowKeys)],
  );

  // Same occurrence logic as confirmation: greedy per-key ordinal over the full
  // parsed statement; rows whose ordinal is already stored are excluded before
  // the review. Identical rows within the statement stay distinct.
  const perKeySeen = new Map<string, number>();
  const candidates: Array<{ row: ParsedStatement["rows"][number]; key: string; occurrence: number }> = [];
  let alreadyImportedCount = 0;
  for (const [index, row] of parsed.rows.entries()) {
    const key = rowKeys[index]!;
    const occurrence = (perKeySeen.get(key) ?? 0) + 1;
    perKeySeen.set(key, occurrence);
    if (occurrence <= (existing.get(key) ?? 0)) {
      alreadyImportedCount += 1;
      continue;
    }
    candidates.push({ row, key, occurrence });
  }
  const alreadyImportedAll =
    parsed.rows.length > 0 && alreadyImportedCount === parsed.rows.length;

  // Batch-only fields describe the rows that will actually be reviewed.
  const counts = new Map<string, number>();
  for (const candidate of candidates) {
    counts.set(candidate.key, (counts.get(candidate.key) ?? 0) + 1);
  }

  const createRowId = deps.createRowId ?? randomUUID;
  const rows: ReviewRow[] = candidates.map(({ row, key, occurrence }) => {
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
    let categoryKey = classification?.category_key ?? null;
    let nature = classification?.nature ?? null;
    let recurring = classification?.recurring ?? null;
    let costType = classification?.cost_type ?? null;
    let beneficiary = classification?.beneficiary ?? null;
    let reimbursable = classification?.reimbursable ?? null;
    let envelopeId = classification?.envelope_id ?? null;
    if (!classification && row.proposal?.category_key) {
      // The model may propose a category and the three attributes it knows;
      // beneficiary and reimbursable keep their neutral defaults (spec §8.3).
      categoryKey = row.proposal.category_key;
      nature = row.proposal.nature;
      recurring = row.proposal.recurring;
      costType = row.proposal.cost_type;
      beneficiary = "household";
      reimbursable = "no";
    }
    const coherent = normalizeClassificationCoherence({
      category_key: categoryKey,
      nature,
      recurring,
      cost_type: costType,
    });
    nature = coherent.nature;
    recurring = coherent.recurring;
    costType = coherent.cost_type;
    const categoryVariable = isVariableConcept(row.concept, conceptPatterns);
    const aiProposal =
      parsed.ai !== null && classification === null && row.proposal?.category_key != null;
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
      category_variable: categoryVariable,
      parse_ambiguous: parsed.parse_ambiguous,
      ocr: parsed.ocr_used,
      unknown_category: row.unknown_category === true && classification === null,
      missing_concept: row.empty_concept === true,
      ai_proposal: aiProposal,
      model_estimate: row.model_estimate ?? null,
    });
    return {
      row_id: createRowId(),
      occurred_on: row.occurred_on,
      amount_minor: row.amount_minor,
      direction,
      concept: row.concept,
      normalized_concept: resolution.normalized_concept,
      normalization_version: resolution.normalization_version,
      category_key: categoryKey,
      nature,
      recurring,
      cost_type: costType,
      beneficiary,
      reimbursable,
      envelope_id: envelopeId,
      matched_rule_id: resolution.rule?.id ?? null,
      rule_source: resolution.source === "exception" ? "rule" : resolution.source,
      confidence: confidence.level,
      confidence_reasons: confidence.reasons,
      identical_in_batch: (counts.get(key) ?? 0) > 1,
      occurrence,
      category_variable: categoryVariable,
      model_estimate: row.model_estimate ?? null,
      balance_after_minor: row.balance_after_minor,
    };
  });

  const now = deps.now?.() ?? new Date();
  const signed = signReviewToken(
    {
      account_id: accountId,
      bank_account_id: bankAccountId,
      user_id: userId,
      connector_id: parsed.ai?.connector_id ?? null,
      model: parsed.ai?.model ?? null,
      prompt_version: parsed.ai?.prompt_version ?? null,
      period_start: periodRange.start,
      period_end: periodRange.end,
      currency,
      checksum_ok: checksum.ok,
      checksum_ack_required: checksum.ack_required,
      row_count: rows.length,
    },
    signingKey,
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
    dropped_rows: parsed.dropped_rows,
    already_imported_count: alreadyImportedCount,
    already_imported_all: alreadyImportedAll,
    review_token: signed.token,
    token_expires_at: signed.expires_at,
  };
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
  const deterministicFallback = input.deterministicOnly === true;
  if (input.file.bytes.length > maxFileBytes) {
    throw new DomainError("payload_too_large", "The statement is larger than the allowed size", {
      reason: "file_too_large",
      max_bytes: maxFileBytes,
    });
  }

  // Fail closed before parsing or spending a provider call: a review that can
  // never be signed must not leave the server.
  const signingKey = reviewSigningKey(deps);

  // Access is checked again here (module door aside): active membership, and a
  // `viewer` never extracts. The bank account must belong to the account and
  // be active. The same context loader feeds the chunked phases.
  const context = await loadExtractionContext(deps, { accountId, bankAccountId, userId });
  const { currency, storedProfile, rules } = context;

  const useAi = hasAi(deps) && !deterministicFallback;

  let parsed: ParsedStatement;
  const pdfSignature = isPdfSignature(input.file.bytes);
  const declaredPdf = pdfSignature || isPdfMime(input.file.mime);
  if (declaredPdf) {
    if (!pdfSignature) {
      throw new DomainError("validation_failed", "The statement file is not a readable PDF", {
        reason: "file_corrupt",
      });
    }
    const extracted = await extractPdfText(input.file.bytes, {
      maxPages: input.maxPages ?? DEFAULT_MAX_PAGES,
    });
    if (useAi) {
      const gateway = deps.gateway!;
      const selection = deps.selection!;
      try {
        parsed = await extractScannedPdf({
          file: input.file,
          currency,
          rules,
          locale: deps.locale ?? "es",
          gateway,
          selection,
          ocrUsed: !extracted.has_text_layer,
        });
      } catch (aiError) {
        if (!extracted.has_text_layer) throw aiError;
        try {
          const deterministic = parseMatrix({
            matrix: extracted.matrix,
            format: "pdf",
            delimiter: null,
            encoding: null,
            storedProfile,
          });
          parsed = addWarning(deterministic, DETERMINISTIC_FALLBACK_WARNING);
        } catch {
          throw aiError;
        }
      }
    } else if (extracted.has_text_layer) {
      const deterministic = parseMatrix({
        matrix: extracted.matrix,
        format: "pdf",
        delimiter: null,
        encoding: null,
        storedProfile,
      });
      parsed = deterministicFallback
        ? addWarning(deterministic, DETERMINISTIC_FALLBACK_WARNING)
        : deterministic;
    } else {
      throw new DomainError(
        "validation_failed",
        "This PDF has no text layer and no AI connector is configured",
        {
          reason: "pdf_requires_vision",
          hint:
            "Configure an AI connector that can read PDFs or export the statement with a text layer.",
        },
      );
    }
  } else {
    const file = { bytes: input.file.bytes, name: input.file.name, mime: input.file.mime };
    if (useAi) {
      const gateway = deps.gateway!;
      const selection = deps.selection!;
      const format = detectTabularFormat(file);
      try {
        const aiParsed = await extractTabularWithAi({
          format,
          bytes: input.file.bytes,
          currency,
          rules,
          locale: deps.locale ?? "es",
          gateway,
          selection,
        });
        let baseline = null;
        try {
          const deterministic = parseStatementFile(file, { profile: storedProfile });
          baseline = buildExtractionBaseline(deterministic);
        } catch {
          baseline = null;
        }
        parsed = preferDeterministicBaseline(aiParsed, baseline);
      } catch (aiError) {
        try {
          const deterministic = parseStatementFile(file, { profile: storedProfile });
          parsed = addWarning(deterministic, DETERMINISTIC_FALLBACK_WARNING);
        } catch {
          throw aiError;
        }
      }
    } else {
      const deterministic = parseStatementFile(file, { profile: storedProfile });
      parsed = deterministicFallback
        ? addWarning(deterministic, DETERMINISTIC_FALLBACK_WARNING)
        : deterministic;
    }
  }

  return finalizeExtraction(deps, context, parsed, signingKey);
}
