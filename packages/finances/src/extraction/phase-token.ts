import { createHash, createHmac, hkdfSync, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { DomainError } from "@027apps/core/errors.js";

/**
 * Stateless extraction phase tokens. The server never stores the uploaded
 * statement or its chunks: the plan token binds the extraction id, caller,
 * account, bank account, format, currency, locale and the SHA-256 hash of
 * every chunk text; each part token binds one chunk index and the SHA-256 hash
 * of its canonical outcome JSON. Both are HMAC-signed with keys derived with
 * HKDF from `SETTINGS_ENCRYPTION_KEY` under distinct contexts, separate from
 * the review token context. A missing or malformed master key fails closed.
 */

export const EXTRACTION_PLAN_TOKEN_CONTEXT = "finances.extraction.plan";
export const EXTRACTION_PART_TOKEN_CONTEXT = "finances.extraction.part";
export const EXTRACTION_PLAN_TOKEN_TTL_SECONDS = 24 * 60 * 60;
export const EXTRACTION_PART_TOKEN_TTL_SECONDS = 24 * 60 * 60;
const TOKEN_VERSION = "v1";
const KEY_LENGTH = 32;

export const EXTRACTION_FORBIDDEN_REASON = "forbidden";

export type ExtractionTokenFailureReason =
  | "extraction_token_invalid"
  | "extraction_expired"
  | "chunk_mismatch"
  | "forbidden";

export function tokenError(reason: ExtractionTokenFailureReason, message: string): DomainError {
  return new DomainError("conflict", message, { reason });
}

/**
 * Derives an extraction HMAC key from the base64 32-byte master key with a
 * fixed context string. Returns null when the master key is missing, not
 * base64 of 32 bytes, so callers fail closed like the review token does.
 */
export function deriveExtractionKey(base64MasterKey: string | undefined, context: string): Buffer | null {
  if (!base64MasterKey) return null;
  const master = Buffer.from(base64MasterKey, "base64");
  if (master.length !== KEY_LENGTH) return null;
  const derived = hkdfSync("sha256", master, Buffer.alloc(0), context, KEY_LENGTH);
  return Buffer.from(derived);
}

export function extractionKeyOrFail(
  base64MasterKey: string | undefined,
  context: string,
): Buffer {
  const key = deriveExtractionKey(base64MasterKey, context);
  if (!key) {
    throw new DomainError("internal", "The review signing key is not configured", {
      reason: "review_token_unavailable",
    });
  }
  return key;
}

export function sha256Hex(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hashesEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === "object") {
    const input = value as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    for (const key of Object.keys(input).sort()) {
      const entry = input[key];
      if (entry === undefined) continue;
      output[key] = canonicalize(entry);
    }
    return output;
  }
  return value;
}

/** Deterministic JSON (sorted object keys) used to bind a part outcome to its token. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

function sign(payloadPart: string, key: Buffer): string {
  return createHmac("sha256", key).update(`${TOKEN_VERSION}.${payloadPart}`).digest("base64url");
}

function signPayload<T extends { iat: number; exp: number }>(
  payload: Omit<T, "iat" | "exp">,
  key: Buffer,
  ttlSeconds: number,
  now: Date,
): { token: string; expires_at: string } {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAt = issuedAt + ttlSeconds;
  const full = { ...payload, iat: issuedAt, exp: expiresAt } as T;
  const payloadPart = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  return {
    token: `${TOKEN_VERSION}.${payloadPart}.${sign(payloadPart, key)}`,
    expires_at: new Date(expiresAt * 1000).toISOString(),
  };
}

function decodeSigned(token: string, key: Buffer, invalidReason: ExtractionTokenFailureReason): Record<string, unknown> {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) {
    throw tokenError(invalidReason, "The extraction token is not valid");
  }
  const [, payloadPart, signaturePart] = parts;
  if (!payloadPart || !signaturePart) {
    throw tokenError(invalidReason, "The extraction token is not valid");
  }
  const expected = Buffer.from(sign(payloadPart, key), "base64url");
  let given: Buffer;
  try {
    given = Buffer.from(signaturePart, "base64url");
  } catch {
    throw tokenError(invalidReason, "The extraction token is not valid");
  }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw tokenError(invalidReason, "The extraction token is not valid");
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8")) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw tokenError(invalidReason, "The extraction token is not valid");
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw tokenError(invalidReason, "The extraction token is not valid");
  }
}

const hexHash = z.string().regex(/^[0-9a-f]{64}$/);

const planPayloadSchema = z
  .object({
    purpose: z.literal("finances.extraction.plan"),
    extraction_id: z.uuid(),
    account_id: z.uuid(),
    bank_account_id: z.uuid(),
    user_id: z.uuid(),
    format: z.enum(["csv", "xlsx"]),
    currency: z.string().regex(/^[A-Z]{3}$/),
    locale: z.string().min(1).max(64),
    chunk_count: z.number().int().min(1).max(1000),
    chunk_hashes: z.array(hexHash).min(1).max(1000),
    baseline_hash: hexHash.nullable().optional(),
    iat: z.number().int(),
    exp: z.number().int(),
  })
  .strict();

const partPayloadSchema = z
  .object({
    purpose: z.literal("finances.extraction.part"),
    extraction_id: z.uuid(),
    index: z.number().int().min(0),
    chunk_hash: hexHash,
    outcome_hash: hexHash,
    iat: z.number().int(),
    exp: z.number().int(),
  })
  .strict();

export type ExtractionPlanTokenPayload = z.infer<typeof planPayloadSchema>;
export type ExtractionPartTokenPayload = z.infer<typeof partPayloadSchema>;

export function newExtractionId(deps: { createExtractionId?: () => string }): string {
  return deps.createExtractionId?.() ?? randomUUID();
}

export interface SignExtractionPlanInput {
  extraction_id: string;
  account_id: string;
  bank_account_id: string;
  user_id: string;
  format: "csv" | "xlsx";
  currency: string;
  locale: string;
  chunk_hashes: string[];
  baseline_hash?: string | null;
}

export function signPlanToken(
  input: SignExtractionPlanInput,
  key: Buffer,
  now: Date = new Date(),
): { token: string; expires_at: string } {
  const payload: Omit<ExtractionPlanTokenPayload, "iat" | "exp"> = {
    purpose: "finances.extraction.plan",
    extraction_id: input.extraction_id,
    account_id: input.account_id,
    bank_account_id: input.bank_account_id,
    user_id: input.user_id,
    format: input.format,
    currency: input.currency,
    locale: input.locale,
    chunk_count: input.chunk_hashes.length,
    chunk_hashes: input.chunk_hashes,
    ...(input.baseline_hash ? { baseline_hash: input.baseline_hash } : {}),
  };
  return signPayload<ExtractionPlanTokenPayload>(
    payload,
    key,
    EXTRACTION_PLAN_TOKEN_TTL_SECONDS,
    now,
  );
}

export function verifyPlanToken(
  token: string,
  key: Buffer,
  options: { now?: Date } = {},
): ExtractionPlanTokenPayload {
  const raw = decodeSigned(token, key, "extraction_token_invalid");
  const parsed = planPayloadSchema.safeParse(raw);
  if (!parsed.success || parsed.data.chunk_count !== parsed.data.chunk_hashes.length) {
    throw tokenError("extraction_token_invalid", "The extraction token is not valid");
  }
  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);
  if (parsed.data.exp <= nowSeconds) {
    throw tokenError("extraction_expired", "The extraction token has expired");
  }
  return parsed.data;
}

export interface SignExtractionPartInput {
  extraction_id: string;
  index: number;
  chunk_hash: string;
  outcome_hash: string;
}

export function signPartToken(
  input: SignExtractionPartInput,
  key: Buffer,
  now: Date = new Date(),
): { token: string; expires_at: string } {
  const payload: Omit<ExtractionPartTokenPayload, "iat" | "exp"> = {
    purpose: "finances.extraction.part",
    extraction_id: input.extraction_id,
    index: input.index,
    chunk_hash: input.chunk_hash,
    outcome_hash: input.outcome_hash,
  };
  return signPayload<ExtractionPartTokenPayload>(
    payload,
    key,
    EXTRACTION_PART_TOKEN_TTL_SECONDS,
    now,
  );
}

export function verifyPartToken(
  token: string,
  key: Buffer,
  options: { now?: Date } = {},
): ExtractionPartTokenPayload {
  const raw = decodeSigned(token, key, "extraction_token_invalid");
  const parsed = partPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw tokenError("extraction_token_invalid", "The extraction token is not valid");
  }
  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);
  if (parsed.data.exp <= nowSeconds) {
    throw tokenError("extraction_expired", "The extraction token has expired");
  }
  return parsed.data;
}

/** Caller mismatch uses the same forbidden semantics as the review token check. */
export function assertTokenCaller(payload: { user_id: string }, callerUserId: string): void {
  if (payload.user_id !== callerUserId) {
    throw tokenError("forbidden", "The extraction token belongs to another session");
  }
}
