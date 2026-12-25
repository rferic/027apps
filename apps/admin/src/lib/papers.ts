import { withDoor } from "@027apps/core/api/door.js";
import { checkRateLimit } from "@027apps/core/api/rate-limit.js";
import { DomainError, type DomainErrorCode } from "@027apps/core/errors.js";
import type { Caller, JsonValue, RequestContext } from "@027apps/core/api/types.js";
import { CategoryNotFoundError } from "@027apps/papers/catalogue.js";
import { DocumentsDomainError, type DocumentsErrorCode } from "@027apps/papers/errors.js";
import {
  DOCUMENT_NUMBER_REVEAL_LIMIT,
  DOCUMENT_NUMBER_REVEAL_WINDOW_SECONDS,
} from "@027apps/papers/numbers.js";
import {
  revealDocumentNumber,
  type DocumentsDeps,
} from "@027apps/papers/service.js";
import type { Locale } from "@027apps/i18n/types.js";
import type { ZodType } from "zod";
import { ZodError, z } from "zod";
import type { RevealDocumentNumberResult } from "@/lib/document-numbers";
import { getInfra, runInTransaction } from "@/lib/api/door";
import { resolveLocale } from "@/lib/locale";
import { resolveHostEventLinkPort } from "@/lib/module-ports";

/** The shared budget bucket of the explicit number reveal (60 per user per hour). */
export const DOCUMENT_NUMBER_REVEAL_BUCKET = "papers:number-reveal";

/** Papers speaks through the door with its own module scopes, never Core roles. */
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
    documents: {
      db: settingsDeps.db,
      withTransaction: runInTransaction,
      resolveEventLinkPort: resolveHostEventLinkPort,
    },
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
  expiry_not_advanced: "expiry_not_advanced",
  category_not_found: "category_not_found",
  invalid_renewal_transition: "invalid_renewal_transition",
  document_archived: "document_archived",
  alerts_require_expiry: "alerts_require_expiry",
  event_link_unavailable: "event_link_unavailable",
  event_link_no_access: "event_link_no_access",
  event_link_invalid_input: "event_link_invalid_input",
  event_link_source_mismatch: "event_link_source_mismatch",
  event_link_sync_failed: "event_link_sync_failed",
};

/** The module's domain error mapped to the Core envelope; unknown errors stay 500. */
export function documentsDomainError(error: unknown): never {
  if (error instanceof DocumentsDomainError) {
    const mapped = GENERIC_CODES[error.code];
    if (mapped) throw new DomainError(mapped, error.message, error.details);
  }
  if (error instanceof CategoryNotFoundError) {
    const key = error.message.replace(/^category_not_found:\s*/, "");
    throw new DomainError("category_not_found", "Unknown category", { category_key: key });
  }
  throw error;
}

const UUID = z.uuid();

/** A person behind the caller: a session, delegated key or OAuth token. */
export function documentsRequireUserId(caller: Caller): string {
  if (caller.kind === "session" || caller.kind === "delegated" || caller.kind === "oauth") {
    return caller.userId;
  }
  throw new DomainError("insufficient_scope");
}

export interface DocumentsHandlerArgs {
  documents: DocumentsDeps;
  userId: string;
  locale: Locale;
  ctx: RequestContext;
}

interface DocumentsRouteOptions {
  scopes: string[];
  rateLimit: {
    identity: "user" | "ip" | "key";
    limit: number;
    windowSeconds?: number;
    bucket?: string;
  };
  schema?: ZodType;
  /** Uuid path segments validated inside the door: a malformed id is a 404. */
  ids?: Record<string, string>;
}

/**
 * Runs one Papers route through the module gate: module `papers`, its
 * scopes, rate limit, zod body and the ADR 0007 envelope. Multipart and binary
 * bodies are refused at the edge: this module has no file routes (spec §2.1).
 */
export function handleDocuments(
  req: Request,
  options: DocumentsRouteOptions,
  fn: (
    args: DocumentsHandlerArgs,
  ) => Promise<JsonValue | { status: number; body: JsonValue }>,
): Promise<Response> {
  return (async () => {
    const { deps, auth, settingsDeps } = await getInfra();
    const { ids, ...doorOptions } = options;
    return withDoor(
      req,
      { ...doorOptions, moduleKey: "papers", auth, rateLimit: { ...options.rateLimit } },
      deps,
      async (ctx) => {
        for (const value of Object.values(ids ?? {})) {
          if (!UUID.safeParse(value).success) {
            throw new DomainError("not_found", "malformed id");
          }
        }
        const contentType = (req.headers.get("content-type") ?? "").toLowerCase();
        if (
          contentType.startsWith("multipart/") ||
          contentType.startsWith("application/octet-stream")
        ) {
          throw new DomainError("validation_failed", "binary and multipart bodies are not accepted");
        }
        const userId = documentsRequireUserId(ctx.caller);
        const locale = resolveLocale({
          query: ctx.searchParams.get("locale"),
          acceptLanguage: req.headers.get("accept-language"),
        });
        try {
          return await fn({
            documents: {
              db: settingsDeps.db,
              withTransaction: runInTransaction,
              caller: ctx.caller,
              locale,
              resolveEventLinkPort: resolveHostEventLinkPort,
            },
            userId,
            locale,
            ctx,
          });
        } catch (error) {
          throw documentsDomainError(error);
        }
      },
    );
  })();
}

/** Parses a query string through zod; a bad parameter is a 400 validation_failed. */
export function parseDocumentsQuery<T>(schema: ZodType<T>, req: Request): T {
  try {
    return schema.parse(Object.fromEntries(new URL(req.url).searchParams));
  } catch (error) {
    if (error instanceof ZodError) {
      const flattened = error.flatten();
      throw new DomainError("validation_failed", "Invalid query", {
        formErrors: flattened.formErrors,
        fieldErrors: flattened.fieldErrors,
      });
    }
    throw error;
  }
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
    ? await door.moduleScopes({ kind: "session", userId, role: "user" }, "papers")
    : null;
  if (!scopes || !scopes.includes("papers:read")) {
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
