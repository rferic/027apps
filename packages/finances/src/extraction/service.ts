import { randomUUID } from "node:crypto";
import type { AiGateway, AiSelection } from "@027apps/core/ai/gateway.js";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { isVariableConcept, resolveMovement, type MovementDirection } from "../rules";
import { conceptPatternFromRow } from "../concepts";
import { dedupeMaterial } from "../dedupe";
import { ruleFromRow } from "../rule-row";
import { classifyUnmatchedRows, type ClassificationProposal } from "./classify-ai";
import { computeChecksum } from "./checksum";
import { computeConfidence } from "./confidence";
import { extractPdfText, isPdfMime, isPdfSignature } from "./pdf";
import { extractScannedPdf } from "./pdf-ai";
import { parseImportProfile } from "./profile";
import { parseMatrix } from "./matrix";
import { parseStatementFile } from "./tabular";
import { deriveReviewKey, signReviewToken } from "./token";
import type {
  AiRowProposal,
  ParsedStatement,
  ReviewRow,
  StatementMetadata,
  StatementReview,
} from "./types";

/**
 * Extraction use case (spec §6.2, tasks 05 and 06).
 *
 * One entry point for every statement format. CSV/XLSX and PDFs with a real
 * text layer are parsed locally and deterministically; a scanned/image PDF
 * without a text layer goes to the configured AI connector through the Core
 * gateway. For CSV/XLSX, rows that no rule matched may also be sent as compact
 * text to the configured AI for classification proposals (rules always win and
 * an AI failure only adds a warning). Every path parses in memory, applies the
 * account's rules, computes the checksum and each row's confidence, and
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
  /** Core gateway used only when a PDF has no text layer (scanned/image). */
  gateway?: Pick<AiGateway, "complete">;
  /**
   * The module's AI selection (`finances.ai`): connector + model, prices and
   * token budgets, with ordered fallbacks for the vision path. The connector
   * credential itself is resolved by the Core gateway.
   */
  selection?: AiSelection;
  /** `finances.ocr_enabled`; false refuses scanned PDFs with `pdf_requires_vision`. */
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
}

function requireId(value: string, name: string): string {
  if (!UUID.test(value)) throw new DomainError("validation_failed", `invalid ${name}`);
  return value;
}

function reviewKey(input: {
  accountId: string;
  bankAccountId: string;
  occurred_on: string;
  amount_minor: number;
  concept: string;
}): string {
  return dedupeMaterial({
    account_id: input.accountId,
    bank_account_id: input.bankAccountId,
    occurred_on: input.occurred_on,
    amount_minor: input.amount_minor,
    concept: input.concept,
  });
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
       from module_finances.bank_accounts
      where id = $1 and account_id = $2 and archived_at is null`,
    [bankAccountId, accountId],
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
    [accountId, bankAccountId],
  );
  const rules = ruleRows.map(ruleFromRow);

  const { rows: conceptRows } = await deps.db.query(
    `select id, pattern, match, category_variable, reason, source,
            updated_by, created_at, updated_at
       from module_finances.concept_patterns
      order by pattern asc, match asc`,
  );
  const conceptPatterns = conceptRows.map(conceptPatternFromRow);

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
    if (extracted.has_text_layer) {
      parsed = parseMatrix({
        matrix: extracted.matrix,
        format: "pdf",
        delimiter: null,
        encoding: null,
        storedProfile,
      });
    } else {
      if (
        deps.ocrEnabled === false ||
        !deps.gateway ||
        !deps.selection ||
        deps.selection.primary.connectorId === "" ||
        deps.selection.primary.model === ""
      ) {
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
      parsed = await extractScannedPdf({
        file: input.file,
        currency,
        rules,
        locale: deps.locale ?? "es",
        gateway: deps.gateway,
        selection: deps.selection,
      });
    }
  } else {
    parsed = parseStatementFile(
      { bytes: input.file.bytes, name: input.file.name, mime: input.file.mime },
      { profile: storedProfile },
    );
  }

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
  const resolved = parsed.rows.map((row) => {
    const direction: MovementDirection = row.amount_minor < 0 ? "debit" : "credit";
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
    return { row, direction, resolution };
  });

  const warnings = [...parsed.warnings];
  let proposals = new Map<number, ClassificationProposal>();
  let aiMetadata = parsed.ai;
  const aiGateway = deps.gateway;
  const aiSelection = deps.selection;
  if (
    (parsed.format === "csv" || parsed.format === "xlsx") &&
    deps.ocrEnabled !== false &&
    aiGateway &&
    aiSelection &&
    aiSelection.primary.connectorId !== "" &&
    aiSelection.primary.model !== ""
  ) {
    // Rules always win: matched, silenced and exception rows are never sent.
    const unmatched = resolved
      .filter(
        ({ row, resolution }) =>
          resolution.classification === null && !resolution.silenced && !row.proposal,
      )
      .map(({ row }) => row);
    if (unmatched.length > 0) {
      const classified = await classifyUnmatchedRows({
        rows: unmatched,
        currency,
        rules,
        locale: deps.locale ?? "es",
        gateway: aiGateway,
        selection: aiSelection,
      });
      proposals = classified.proposals;
      warnings.push(...classified.warnings);
      if (classified.ai) {
        aiMetadata = classified.ai;
        parsed.ai = classified.ai;
      }
    }
  }

  const rows: ReviewRow[] = resolved.map(({ row, direction, resolution }) => {
    const classification = resolution.classification;
    const proposal:
      | (AiRowProposal & { model_estimate?: number | null; unknown_category?: boolean })
      | null =
      classification === null ? (row.proposal ?? proposals.get(row.source_row) ?? null) : null;
    let categoryKey = classification?.category_key ?? null;
    let nature = classification?.nature ?? null;
    let recurring = classification?.recurring ?? null;
    let costType = classification?.cost_type ?? null;
    let beneficiary = classification?.beneficiary ?? null;
    let reimbursable = classification?.reimbursable ?? null;
    let envelopeId = classification?.envelope_id ?? null;
    if (!classification && proposal?.category_key) {
      // The model may propose a category and the three attributes it knows;
      // beneficiary and reimbursable keep their neutral defaults (spec §8.3).
      categoryKey = proposal.category_key;
      nature = proposal.nature;
      recurring = proposal.recurring;
      costType = proposal.cost_type;
      beneficiary = "household";
      reimbursable = "no";
    }
    const categoryVariable = isVariableConcept(row.concept, conceptPatterns);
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
      unknown_category:
        classification === null &&
        (row.unknown_category === true || proposal?.unknown_category === true),
      missing_concept: row.empty_concept === true,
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
      category_variable: categoryVariable,
      model_estimate: row.model_estimate ?? proposal?.model_estimate ?? null,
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
      connector_id: aiMetadata?.connector_id ?? null,
      model: aiMetadata?.model ?? null,
      prompt_version: aiMetadata?.prompt_version ?? null,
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
    warnings,
    dropped_rows: parsed.dropped_rows,
    review_token: signed.token,
    token_expires_at: signed.expires_at,
  };
}
