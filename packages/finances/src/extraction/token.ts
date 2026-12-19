import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { DomainError } from "@027apps/core/errors.js";

/**
 * Review token (spec §6.2). It carries only metadata: account, bank account,
 * user, period, currency, checksum result and row count. It never carries rows,
 * concepts or amounts and is not a security boundary for data; it prevents a
 * confirmation from changing the account, period or connector behind the
 * server's back and gives the review an explicit expiry. The owner asked for
 * long imports to be resumable later, so a locally saved draft stays valid
 * while this token lives (24 h).
 */

export const REVIEW_TOKEN_TTL_SECONDS = 24 * 60 * 60;
export const REVIEW_TOKEN_CONTEXT = "finances.review";
const TOKEN_VERSION = "v1";
const KEY_LENGTH = 32;

export interface ReviewTokenMetadata {
  account_id: string;
  bank_account_id: string;
  user_id: string;
  connector_id: string | null;
  model: string | null;
  prompt_version: string | null;
  period_start: string;
  period_end: string;
  currency: string;
  checksum_ok: boolean | null;
  checksum_ack_required: boolean;
  row_count: number;
}

export interface ReviewTokenPayload extends ReviewTokenMetadata {
  iat: number;
  exp: number;
}

export interface SignedReviewToken {
  token: string;
  expires_at: string;
}

export interface VerifyReviewTokenOptions {
  now?: Date;
  expected?: Partial<Pick<ReviewTokenMetadata, "account_id" | "bank_account_id" | "user_id">>;
}

/**
 * Derives the HMAC key from the master `SETTINGS_ENCRYPTION_KEY` with the
 * `finances.review` context. A missing, malformed or short key returns `null`
 * so extraction fails closed instead of signing with a weak key.
 */
export function deriveReviewKey(base64MasterKey: string): Buffer | null {
  const master = Buffer.from(base64MasterKey, "base64");
  if (master.length !== KEY_LENGTH) return null;
  const derived = hkdfSync("sha256", master, Buffer.alloc(0), REVIEW_TOKEN_CONTEXT, KEY_LENGTH);
  return Buffer.from(derived);
}

function sign(payloadPart: string, key: Buffer): string {
  return createHmac("sha256", key).update(`${TOKEN_VERSION}.${payloadPart}`).digest("base64url");
}

export function signReviewToken(
  metadata: ReviewTokenMetadata,
  key: Buffer,
  now: Date = new Date(),
): SignedReviewToken {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAt = issuedAt + REVIEW_TOKEN_TTL_SECONDS;
  const payload: ReviewTokenPayload = { ...metadata, iat: issuedAt, exp: expiresAt };
  const payloadPart = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = sign(payloadPart, key);
  return {
    token: `${TOKEN_VERSION}.${payloadPart}.${signature}`,
    expires_at: new Date(expiresAt * 1000).toISOString(),
  };
}

function invalidToken(message = "The review token is not valid"): DomainError {
  return new DomainError("conflict", message, { reason: "review_expired" });
}

function decodePayload(token: string, key: Buffer): ReviewTokenPayload {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) throw invalidToken();
  const [, payloadPart, signaturePart] = parts;
  if (!payloadPart || !signaturePart) throw invalidToken();
  const expected = Buffer.from(sign(payloadPart, key), "base64url");
  let given: Buffer;
  try {
    given = Buffer.from(signaturePart, "base64url");
  } catch {
    throw invalidToken();
  }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw invalidToken();
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8")) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw invalidToken();
    return parsed as ReviewTokenPayload;
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw invalidToken();
  }
}

export function verifyReviewToken(
  token: string,
  key: Buffer,
  options: VerifyReviewTokenOptions = {},
): ReviewTokenPayload {
  const payload = decodePayload(token, key);
  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) throw invalidToken();
  const expected = options.expected;
  if (expected) {
    for (const field of ["account_id", "bank_account_id", "user_id"] as const) {
      const wanted = expected[field];
      if (wanted !== undefined && payload[field] !== wanted) {
        throw new DomainError("conflict", "The review token belongs to another session", {
          reason: "forbidden",
        });
      }
    }
  }
  return payload;
}
