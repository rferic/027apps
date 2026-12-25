import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import type { JsonValue, RequestContext } from "@027apps/core/api/types.js";
import type { EncryptionKeyPort } from "@027apps/core/crypto.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { ZodType } from "zod";
import { ZodError } from "zod";
import { EventsDomainError } from "@027apps/dates/domain/errors.js";
import { GoogleConnectionError } from "@027apps/dates/google/types.js";
import { getInfra, runInTransaction } from "@/lib/api/door";

/**
 * Dates Google routes speak through the door with the dates module scopes
 * (`dates:read` / `dates:read_write`). The handler gets the service pool,
 * the settings encryption port and the caller's user id; tokens never leave
 * the server.
 */

interface RouteOptions {
  scopes: string[];
  rateLimit: {
    identity: "user" | "ip" | "key";
    limit: number;
    windowSeconds?: number;
    bucket?: string;
  };
  schema?: ZodType;
}

export interface GoogleHandlerArgs {
  db: QueryClient;
  encryption: EncryptionKeyPort | null;
  userId: string;
  ctx: RequestContext;
}

function callerId(caller: RequestContext["caller"]): string {
  if (caller.kind === "session" || caller.kind === "delegated" || caller.kind === "oauth") {
    return caller.userId;
  }
  throw new DomainError("insufficient_scope");
}

const EVENT_ERROR_CODES: Record<string, "validation_failed" | "not_found" | "insufficient_scope" | "owner_cannot_leave" | "source_managed"> = {
  validation_failed: "validation_failed",
  not_found: "not_found",
  forbidden: "insufficient_scope",
  owner_cannot_leave: "owner_cannot_leave",
  source_managed: "source_managed",
};

function mapEventsError(error: EventsDomainError): DomainError | null {
  const mapped = EVENT_ERROR_CODES[error.code];
  return mapped ? new DomainError(mapped, undefined, error.details) : null;
}

function mapConnectionError(error: GoogleConnectionError): DomainError | null {
  const known: Record<string, DomainError> = {
    not_connected: new DomainError("not_found", "No Google Calendar connection"),
    not_found: new DomainError("not_found", "Event not found"),
    invalid_calendar: new DomainError("validation_failed", "Choose one of your writable calendars", {
      field: "calendarId",
    }),
    needs_reauth: new DomainError("conflict", "Reconnect Google Calendar", {
      reason: "needs_reauth",
    }),
    busy: new DomainError("conflict", "A sync is already running", { reason: "busy" }),
    not_configured: new DomainError("conflict", "Google Calendar is not configured", {
      reason: "not_configured",
    }),
    failed: new DomainError("internal", "Google Calendar sync failed"),
  };
  return known[error.code] ?? null;
}

export function mapGoogleError(error: unknown): unknown {
  if (error instanceof EventsDomainError) return mapEventsError(error) ?? error;
  if (error instanceof GoogleConnectionError) return mapConnectionError(error) ?? error;
  return error;
}

export function handleGoogleRoute(
  req: Request,
  options: RouteOptions,
  fn: (args: GoogleHandlerArgs) => Promise<JsonValue | { status: number; body: JsonValue }>,
): Promise<Response> {
  return (async () => {
    const { deps, auth, settingsDeps } = await getInfra();
    return withDoor(
      req,
      {
        ...options,
        moduleKey: "dates",
        auth,
        rateLimit: { ...options.rateLimit },
      },
      deps,
      async (ctx) => {
        const userId = callerId(ctx.caller);
        try {
          return await fn({
            db: settingsDeps.db,
            encryption: settingsDeps.encryption,
            userId,
            ctx,
          });
        } catch (error) {
          throw mapGoogleError(error);
        }
      },
    );
  })();
}

/** Parses the JSON body with a zod schema; malformed input is validation_failed. */
export async function parseJsonBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new DomainError("validation_failed", "Invalid body");
  }
  try {
    return schema.parse(raw);
  } catch (error) {
    if (error instanceof ZodError) {
      const flattened = error.flatten();
      throw new DomainError("validation_failed", "Invalid body", {
        formErrors: flattened.formErrors,
        fieldErrors: flattened.fieldErrors,
      });
    }
    throw error;
  }
}

export function json<T>(value: T): JsonValue {
  return value as unknown as JsonValue;
}

export function requestOrigin(req: Request): string {
  try {
    return new URL(req.url).origin;
  } catch {
    return "http://localhost";
  }
}

export { runInTransaction };
