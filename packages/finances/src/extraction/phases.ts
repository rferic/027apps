import { z } from "zod";
import type { AiGateway, AiSelection } from "@027apps/core/ai/gateway.js";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { isPdfMime, isPdfSignature } from "./pdf";
import {
  FINANCES_PROMPT_VERSION,
  invalidAiOutput,
  MAX_AI_MOVEMENTS,
  type ParsedAiStatementPart,
} from "./pdf-ai";
import {
  aiRowsPerChunk,
  mergeParts,
  runStatementChunk,
  splitStatementForAi,
  statementChunkFromText,
  statementTextForAi,
  unreadableStatement,
  type ChunkAnswer,
} from "./tabular-ai";
import { detectTabularFormat, parseStatementFile } from "./tabular";
import {
  buildExtractionBaseline,
  extractionBaselineSchema,
  preferDeterministicBaseline,
  type ExtractionBaseline,
} from "./baseline";
import {
  finalizeExtraction,
  loadExtractionContext,
  requireId,
  reviewSigningKey,
  type ExtractionDeps,
} from "./service";
import {
  assertTokenCaller,
  canonicalJson,
  EXTRACTION_PART_TOKEN_CONTEXT,
  EXTRACTION_PLAN_TOKEN_CONTEXT,
  extractionKeyOrFail,
  hashesEqual,
  newExtractionId,
  sha256Hex,
  signPartToken,
  signPlanToken,
  tokenError,
  verifyPartToken,
  verifyPlanToken,
  type ExtractionPartTokenPayload,
  type ExtractionPlanTokenPayload,
} from "./phase-token";
import type {
  ParsedRowError,
  ParsedStatement,
  StatementMetadata,
  StatementReview,
} from "./types";

/**
 * Stateless multi-call extraction phases for CSV/XLSX statements.
 *
 * The legacy `/extract` route interpreted whole statements in one serverless
 * invocation (all chunks in memory, with a 300 s budget). Here the same chunk
 * plan is split across short invocations: `plan` returns the chunk texts and a
 * signed plan token binding their hashes, `part` interprets one chunk and
 * returns a signed outcome token, and `complete` re-validates every part and
 * runs the exact same finalization as `/extract`. The server stores nothing:
 * no statement, no chunks, no extraction rows and no cleanup job exist. Only
 * the Core gateway's `ai_usage` rows are written by the part stage.
 *
 * Tokens are HMAC-signed with keys derived via HKDF from
 * `SETTINGS_ENCRYPTION_KEY` under distinct contexts (`finances.extraction.plan`
 * and `finances.extraction.part`), never the review context, and fail closed
 * when the master key is missing or malformed.
 */

export const MAX_PLAN_RESPONSE_BYTES = 3 * 1024 * 1024;
/** A part travels in a JSON body capped by the door at 1 MB; keep chunks well below it. */
export const MAX_PART_TEXT_BYTES = 700 * 1024;
export const MAX_EXTRACTION_CHUNKS = 1000;

export interface ExtractionPhaseDeps {
  db: QueryClient;
  now?: () => Date;
  settingsEncryptionKey?: string;
  createExtractionId?: () => string;
  createRowId?: () => string;
}

export interface ExtractionPlanInput {
  accountId: string;
  bankAccountId: string;
  userId: string;
  file: {
    bytes: Uint8Array;
    name?: string | null;
    mime?: string | null;
  };
  maxFileBytes?: number;
  locale: string;
  ocrEnabled?: boolean;
  selection?: AiSelection | null;
}

export interface ExtractionPlanChunk {
  index: number;
  text: string;
}

export type ExtractionPlanResponse =
  | { mode: "single" }
  | {
      mode: "chunked";
      extraction_id: string;
      plan_token: string;
      expires_at: string;
      chunk_count: number;
      chunks: ExtractionPlanChunk[];
      /** Deterministic structure when the parser checksum is ok; echo it to complete. */
      baseline?: ExtractionBaseline | null;
    };

const DEFAULT_MAX_FILE_BYTES = 4 * 1024 * 1024;

function aiConfigured(input: {
  ocrEnabled?: boolean;
  selection?: AiSelection | null;
}): input is { ocrEnabled?: boolean; selection: AiSelection } {
  return (
    input.ocrEnabled !== false &&
    input.selection !== null &&
    input.selection !== undefined &&
    input.selection.primary.connectorId !== "" &&
    input.selection.primary.model !== ""
  );
}

/**
 * Phase 1: validates the upload and builds the same chunk plan the legacy
 * extraction uses. PDFs (or statements the AI should not chunk: no AI
 * configured, too large to send back, over the movements limit) answer
 * `{ mode: "single" }` so clients keep the legacy single-call path. Nothing
 * is written anywhere.
 */
export async function createExtractionPlan(
  deps: ExtractionPhaseDeps,
  input: ExtractionPlanInput,
): Promise<ExtractionPlanResponse> {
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

  const planKey = extractionKeyOrFail(
    deps.settingsEncryptionKey,
    EXTRACTION_PLAN_TOKEN_CONTEXT,
  );
  // Validate membership, viewer refusal and bank account before parsing.
  const context = await loadExtractionContext(deps, { accountId, bankAccountId, userId });

  if (isPdfSignature(input.file.bytes)) return { mode: "single" };
  if (isPdfMime(input.file.mime)) {
    throw new DomainError("validation_failed", "The statement file is not a readable PDF", {
      reason: "file_corrupt",
    });
  }
  const format = detectTabularFormat({
    bytes: input.file.bytes,
    name: input.file.name,
    mime: input.file.mime,
  });
  if (!aiConfigured(input)) return { mode: "single" };

  const statementText = statementTextForAi({ format, bytes: input.file.bytes });
  if (statementText.trim() === "") throw unreadableStatement();

  const rowsPerChunk = aiRowsPerChunk(input.selection.primary.maxOutputTokens);
  const plan = splitStatementForAi({ text: statementText, format, rowsPerChunk });
  if (plan.totalRows > MAX_AI_MOVEMENTS) {
    throw invalidAiOutput({ stage: "movements_limit", max: MAX_AI_MOVEMENTS, rows: plan.totalRows });
  }
  const chunks =
    plan.chunks.length > 0
      ? plan.chunks
      : [{ text: statementText, headerLines: [], rows: [] as string[] }];

  if (chunks.length > MAX_EXTRACTION_CHUNKS) return { mode: "single" };
  const responseChunks: ExtractionPlanChunk[] = chunks.map((chunk, index) => ({
    index,
    text: chunk.text,
  }));
  if (
    responseChunks.some(
      (chunk) => Buffer.byteLength(JSON.stringify(chunk.text), "utf8") > MAX_PART_TEXT_BYTES,
    ) ||
    Buffer.byteLength(JSON.stringify(responseChunks), "utf8") > MAX_PLAN_RESPONSE_BYTES
  ) {
    return { mode: "single" };
  }

  const extractionId = newExtractionId(deps);
  const chunkHashes = responseChunks.map((chunk) => sha256Hex(chunk.text));
  let baseline: ExtractionBaseline | null = null;
  try {
    const deterministic = parseStatementFile(
      { bytes: input.file.bytes, name: input.file.name, mime: input.file.mime },
      { profile: context.storedProfile },
    );
    baseline = buildExtractionBaseline(deterministic);
  } catch {
    baseline = null;
  }
  const baselineHash = baseline === null ? null : sha256Hex(canonicalJson(baseline));
  const now = deps.now?.() ?? new Date();
  const signed = signPlanToken(
    {
      extraction_id: extractionId,
      account_id: accountId,
      bank_account_id: bankAccountId,
      user_id: userId,
      format,
      currency: context.currency,
      locale: input.locale,
      chunk_hashes: chunkHashes,
      ...(baselineHash ? { baseline_hash: baselineHash } : {}),
    },
    planKey,
    now,
  );
  return {
    mode: "chunked",
    extraction_id: extractionId,
    plan_token: signed.token,
    expires_at: signed.expires_at,
    chunk_count: responseChunks.length,
    chunks: responseChunks,
    ...(baseline ? { baseline } : {}),
  };
}

const aiRowProposalSchema = z
  .object({
    category_key: z.string().nullable(),
    nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]).nullable(),
    recurring: z.enum(["yes", "no"]).nullable(),
    cost_type: z.enum(["fixed", "variable"]).nullable(),
  })
  .strict();

const parsedRowSchema = z
  .object({
    source_row: z.number().int().min(1),
    occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    concept: z.string().max(300),
    amount_minor: z.number().int().refine((value) => value !== 0, "amount_minor must not be zero"),
    balance_after_minor: z.number().int().nullable(),
    currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
    proposal: aiRowProposalSchema.nullable().optional(),
    model_estimate: z.number().min(0).max(1).nullable().optional(),
    unknown_category: z.boolean().optional(),
    empty_concept: z.boolean().optional(),
  })
  .strict();

const metadataSchema = z
  .object({
    opening_balance_minor: z.number().int().nullable(),
    closing_balance_minor: z.number().int().nullable(),
    total_in_minor: z.number().int().nullable(),
    total_out_minor: z.number().int().nullable(),
    period_start: z.string().nullable(),
    period_end: z.string().nullable(),
  })
  .strict();

const rowErrorReasons = [
  "invalid_date",
  "invalid_amount",
  "invalid_balance",
  "invalid_currency",
  "missing_concept",
  "concept_too_long",
  "missing_required",
  "both_debit_and_credit",
  "zero_amount",
  "invalid_ai_row",
] as const;

const rowErrorSchema = z
  .object({
    source_row: z.number().int().min(1),
    reason: z.enum(rowErrorReasons),
  })
  .strict();

const parsedPartSchema = z
  .object({
    rows: z.array(parsedRowSchema).min(1).max(MAX_AI_MOVEMENTS),
    metadata: metadataSchema,
    currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
    bankName: z.string().nullable(),
    accountLast4: z.string().max(4).nullable(),
    warnings: z.array(z.string()),
    rowErrors: z.array(rowErrorSchema),
    droppedRows: z.number().int().min(0),
    rawMovementCount: z.number().int().min(1).max(MAX_AI_MOVEMENTS),
  })
  .strict();

const partAnswerSchema = z
  .object({
    connectorId: z.string().min(1).max(200),
    model: z.string().min(1).max(200),
    part: parsedPartSchema,
  })
  .strict();

const partOutcomeSchema = z
  .object({
    answers: z.array(partAnswerSchema).min(1).max(8),
  })
  .strict();

export type ExtractionPartOutcome = { answers: ChunkAnswer[] };

export interface ExtractStatementPartInput {
  planToken: string;
  index: number;
  text: string;
  userId: string;
}

export interface ExtractionPartResponse {
  index: number;
  outcome: ExtractionPartOutcome;
  part_token: string;
  expires_at: string;
}

function verifiedPlan(
  deps: ExtractionPhaseDeps,
  planToken: string,
  userId: string,
): { plan: ExtractionPlanTokenPayload; planKey: Buffer; partKey: Buffer } {
  const planKey = extractionKeyOrFail(deps.settingsEncryptionKey, EXTRACTION_PLAN_TOKEN_CONTEXT);
  const partKey = extractionKeyOrFail(deps.settingsEncryptionKey, EXTRACTION_PART_TOKEN_CONTEXT);
  const plan = verifyPlanToken(planToken, planKey, deps.now ? { now: deps.now() } : {});
  assertTokenCaller(plan, userId);
  return { plan, planKey, partKey };
}

/**
 * Phase 2: verifies the plan token, caller, chunk index and chunk hash and
 * interprets exactly one chunk with the existing prompt/schema/parser and the
 * same retry + half-split semantics as the legacy per-chunk runner. Returns
 * the parsed chunk outcome plus a signed part token binding its canonical
 * JSON hash. Writes nothing but the Core gateway's `ai_usage` rows.
 */
export async function extractStatementPart(
  deps: ExtractionDeps,
  input: ExtractStatementPartInput,
): Promise<ExtractionPartResponse> {
  const { plan, partKey } = verifiedPlan(deps, input.planToken, input.userId);
  if (!Number.isInteger(input.index) || input.index < 0 || input.index >= plan.chunk_count) {
    throw new DomainError("validation_failed", "The chunk index is not valid", {
      reason: "chunk_index_invalid",
      index: input.index,
      chunk_count: plan.chunk_count,
    });
  }
  const expectedHash = plan.chunk_hashes[input.index]!;
  const textHash = sha256Hex(input.text);
  if (!hashesEqual(textHash, expectedHash)) {
    throw tokenError("chunk_mismatch", "The statement chunk does not match the extraction plan");
  }

  const context = await loadExtractionContext(deps, {
    accountId: plan.account_id,
    bankAccountId: plan.bank_account_id,
    userId: plan.user_id,
  });
  if (context.currency !== plan.currency) {
    throw tokenError("extraction_token_invalid", "The extraction token is not valid");
  }

  const gateway = deps.gateway;
  const selection = deps.selection;
  if (deps.ocrEnabled === false || !gateway || !selection || !aiConfigured({ selection })) {
    throw new DomainError("validation_failed", "AI extraction is not configured", {
      reason: "ai_not_configured",
    });
  }

  const chunk = statementChunkFromText(input.text, plan.format);
  const answers = await runStatementChunk({
    format: plan.format,
    currency: plan.currency,
    rules: context.rules,
    locale: plan.locale,
    selection,
    gateway,
    chunk,
    index: input.index,
    total: plan.chunk_count,
  });
  const outcome: ExtractionPartOutcome = { answers };
  const outcomeHash = sha256Hex(canonicalJson(outcome));
  const now = deps.now?.() ?? new Date();
  const signed = signPartToken(
    {
      extraction_id: plan.extraction_id,
      index: input.index,
      chunk_hash: expectedHash,
      outcome_hash: outcomeHash,
    },
    partKey,
    now,
  );
  return {
    index: input.index,
    outcome,
    part_token: signed.token,
    expires_at: signed.expires_at,
  };
}

export interface CompleteExtractionPartInput {
  index: number;
  outcome: unknown;
  partToken: string;
}

export interface CompleteExtractionInput {
  planToken: string;
  parts: readonly CompleteExtractionPartInput[];
  userId: string;
  /** Deterministic baseline echoed from the plan response; verified by hash. */
  baseline?: unknown;
}

function orderedParts(plan: ExtractionPlanTokenPayload, parts: readonly CompleteExtractionPartInput[]): CompleteExtractionPartInput[] {
  if (parts.length !== plan.chunk_count) {
    throw new DomainError("validation_failed", "The extraction parts are incomplete", {
      reason: "parts_incomplete",
      expected: plan.chunk_count,
      received: parts.length,
    });
  }
  const byIndex = new Map<number, CompleteExtractionPartInput>();
  for (const part of parts) {
    if (
      !Number.isInteger(part.index) ||
      part.index < 0 ||
      part.index >= plan.chunk_count ||
      byIndex.has(part.index)
    ) {
      throw new DomainError("validation_failed", "The extraction parts are not valid", {
        reason: "parts_invalid",
        index: part.index,
      });
    }
    byIndex.set(part.index, part);
  }
  const ordered: CompleteExtractionPartInput[] = [];
  for (let index = 0; index < plan.chunk_count; index += 1) {
    const part = byIndex.get(index);
    if (!part) {
      throw new DomainError("validation_failed", "The extraction parts are incomplete", {
        reason: "parts_incomplete",
        missing: index,
      });
    }
    ordered.push(part);
  }
  return ordered;
}

function validatedOutcome(raw: unknown): ExtractionPartOutcome {
  const parsed = partOutcomeSchema.safeParse(raw);
  if (!parsed.success) {
    throw new DomainError("validation_failed", "The extraction part outcome is not valid", {
      reason: "invalid_part_outcome",
    });
  }
  return parsed.data as unknown as ExtractionPartOutcome;
}

function assertPartBinding(
  token: ExtractionPartTokenPayload,
  plan: ExtractionPlanTokenPayload,
  index: number,
): void {
  if (
    token.extraction_id !== plan.extraction_id ||
    token.index !== index ||
    !hashesEqual(token.chunk_hash, plan.chunk_hashes[index]!)
  ) {
    throw tokenError("extraction_token_invalid", "The extraction token is not valid");
  }
}

/**
 * Phase 3: verifies the plan and every part token (expiry, purpose, extraction
 * id, index, chunk hash and outcome hash), re-validates every outcome with the
 * zod schemas, merges them in index order with the legacy merge and runs the
 * shared finalization. The result is the same `StatementReview` JSON as
 * `/extract` for the same parts; nothing is persisted.
 */
export async function completeExtraction(
  deps: ExtractionDeps,
  input: CompleteExtractionInput,
): Promise<StatementReview> {
  const { plan, partKey } = verifiedPlan(deps, input.planToken, input.userId);
  // Fail closed before merging if the review signing key is unusable.
  const signingKey = reviewSigningKey(deps);

  const ordered = orderedParts(plan, input.parts);
  const now = deps.now?.() ?? new Date();
  const answers: ChunkAnswer[] = [];
  for (const part of ordered) {
    const token = verifyPartToken(part.partToken, partKey, { now });
    assertPartBinding(token, plan, part.index);
    const outcomeHash = sha256Hex(canonicalJson(part.outcome));
    if (!hashesEqual(outcomeHash, token.outcome_hash)) {
      throw tokenError("chunk_mismatch", "The extraction part does not match its token");
    }
    const outcome = validatedOutcome(part.outcome);
    for (const answer of outcome.answers) {
      const parsedPart: ParsedAiStatementPart = answer.part as unknown as ParsedAiStatementPart;
      answers.push({ connectorId: answer.connectorId, model: answer.model, part: parsedPart });
    }
  }

  const context = await loadExtractionContext(deps, {
    accountId: plan.account_id,
    bankAccountId: plan.bank_account_id,
    userId: plan.user_id,
  });
  if (context.currency !== plan.currency) {
    throw tokenError("extraction_token_invalid", "The extraction token is not valid");
  }

  const merged = mergeParts(answers.map((answer) => answer.part));
  const first = answers[0]!;
  let baseline: ExtractionBaseline | null = null;
  if (plan.baseline_hash && input.baseline !== undefined) {
    const parsedBaseline = extractionBaselineSchema.safeParse(input.baseline);
    if (
      !parsedBaseline.success ||
      sha256Hex(canonicalJson(parsedBaseline.data)) !== plan.baseline_hash
    ) {
      throw tokenError("chunk_mismatch", "The extraction baseline does not match its token");
    }
    baseline = parsedBaseline.data;
  }
  const baseParsed: ParsedStatement = {
    format: plan.format,
    delimiter: null,
    encoding: null,
    profile: null,
    profile_detected: false,
    rows: merged.rows,
    metadata: merged.metadata as StatementMetadata,
    row_errors: merged.rowErrors as ParsedRowError[],
    parse_ambiguous: false,
    warnings: merged.warnings,
    dropped_rows: merged.droppedRows,
    ocr_used: false,
    ai: {
      connector_id: first.connectorId,
      model: first.model,
      prompt_version: FINANCES_PROMPT_VERSION,
    },
  };
  const parsed = preferDeterministicBaseline(baseParsed, baseline);
  return finalizeExtraction(deps, context, parsed, signingKey);
}

export type { ParsedStatement };
