import { withDoor } from "@027apps/core/api/door.js";
import { checkRateLimit } from "@027apps/core/api/rate-limit.js";
import { DomainError, type DomainErrorCode } from "@027apps/core/errors.js";
import type { Caller, JsonValue } from "@027apps/core/api/types.js";
import { DocumentsDomainError, type DocumentsErrorCode } from "@027apps/documents/errors.js";
import {
  DOCUMENT_NUMBER_REVEAL_LIMIT,
  DOCUMENT_NUMBER_REVEAL_WINDOW_SECONDS,
} from "@027apps/documents/numbers.js";
import {
  revealDocumentNumber,
  type DocumentsDeps,
} from "@027apps/documents/service.js";
import type { RevealDocumentNumberResult } from "@/lib/document-numbers";
import { getInfra, runInTransaction } from "@/lib/api/door";

/** The shared budget bucket of the explicit number reveal (60 per user per hour). */
export const DOCUMENT_NUMBER_REVEAL_BUCKET = "documents:number-reveal";

/** Documents speaks through the door with its own module scopes, never Core roles. */
export async function documentsDeps(): Promise<{
  door: Parameters<typeof withDoor>[2];
  auth: Parameters<typeof withDoor>[1]["auth"];
  documents: DocumentsDeps;
  userId: (caller: Caller) => string | null;
}> {
  const { deps, auth, settingsDeps } = await getInfra();
  return {
    door: deps,
    auth,
    documents: { db: settingsDeps.db, withTransaction: runInTransaction },
    userId: documentsUserId,
  };
}

/** The user behind the caller, or `null` for an API key with no human owner. */
export function documentsUserId(caller: Caller): string | null {
  if (caller.kind === "session" || caller.kind === "delegated" || caller.kind === "oauth") {
    return caller.userId;
  }
  return null;
}

/** Plain JSON at the door boundary. */
export function json<T>(value: T): JsonValue {
  return value as unknown as JsonValue;
}

const GENERIC_CODES: Partial<Record<DocumentsErrorCode, DomainErrorCode>> = {
  validation_failed: "validation_failed",
  forbidden: "insufficient_scope",
  not_found: "not_found",
  conflict: "conflict",
};

/** The module's domain error mapped to the Core envelope; unknown errors stay 500. */
export function documentsDomainError(error: unknown): never {
  if (error instanceof DocumentsDomainError) {
    const mapped = GENERIC_CODES[error.code];
    if (mapped) throw new DomainError(mapped, error.message, error.details);
  }
  throw error;
}

/**
 * The reveal for the panel and PWA server actions, where there is no HTTP
 * door: it repeats the module access check and the same 60-per-hour bucket the
 * API route spends, so both surfaces share one budget (spec §8.1, §10.1).
 */
export async function revealDocumentNumberForUser(
  userId: string,
  documentId: string,
): Promise<RevealDocumentNumberResult> {
  const { door, documents } = await documentsDeps();
  const scopes = door.moduleScopes
    ? await door.moduleScopes({ kind: "session", userId, role: "user" }, "documents")
    : null;
  if (!scopes || !scopes.includes("documents:read")) {
    return { ok: false, code: "not_found" };
  }
  const budget = await checkRateLimit(
    door.rateLimitStorage,
    `${DOCUMENT_NUMBER_REVEAL_BUCKET}:${userId}`,
    {
      limit: DOCUMENT_NUMBER_REVEAL_LIMIT,
      windowSeconds: DOCUMENT_NUMBER_REVEAL_WINDOW_SECONDS,
    },
  );
  if (!budget.allowed) return { ok: false, code: "rate_limited" };
  try {
    const revealed = await revealDocumentNumber(documents, userId, documentId);
    return { ok: true, number: revealed.number };
  } catch (error) {
    if (
      error instanceof DocumentsDomainError &&
      (error.code === "not_found" || error.code === "validation_failed")
    ) {
      return { ok: false, code: "not_found" };
    }
    return { ok: false, code: "failed" };
  }
}
