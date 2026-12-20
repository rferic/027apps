import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import type { JsonValue, RequestContext } from "@027apps/core/api/types.js";
import type { ZodType } from "zod";
import { ZodError, z } from "zod";
import { EventsDomainError } from "@027apps/events/domain/errors.js";
import type { EventsDeps } from "@027apps/events/service.js";
import { getInfra, runInTransaction } from "@/lib/api/door";

/**
 * Events speaks through the door with its own module scopes (`events:read` and
 * `events:read_write`), never Core roles. Every route passes its body through
 * zod, requires a person as caller and maps the events domain errors to the
 * shared ADR 0007 envelope.
 */

const UUID = z.uuid();

export interface EventsHandlerArgs {
  events: EventsDeps;
  userId: string;
  ctx: RequestContext;
}

interface RouteOptions {
  scopes: string[];
  rateLimit: { identity: "user" | "ip" | "key"; limit: number; windowSeconds?: number; bucket?: string };
  schema?: ZodType;
  /** Uuid path segments validated inside the door: malformed id is a 404. */
  ids?: Record<string, string>;
}

export function mapEventsError(error: unknown): unknown {
  if (error instanceof EventsDomainError) {
    switch (error.code) {
      case "validation_failed":
        return new DomainError("validation_failed", undefined, error.details);
      case "not_found":
        return new DomainError("not_found", undefined, error.details);
      case "forbidden":
        return new DomainError("insufficient_scope", undefined, error.details);
      case "owner_cannot_leave":
        return new DomainError("owner_cannot_leave", undefined, error.details);
      case "source_managed":
        return new DomainError("source_managed", undefined, error.details);
    }
  }
  return error;
}

function eventsCallerId(caller: RequestContext["caller"]): string {
  if (caller.kind === "session" || caller.kind === "delegated" || caller.kind === "oauth") {
    return caller.userId;
  }
  throw new DomainError("insufficient_scope");
}

/** Runs one Events route with its module gate, scope, rate limit and zod schema. */
export function handleEvents(
  req: Request,
  options: RouteOptions,
  fn: (args: EventsHandlerArgs) => Promise<JsonValue | { status: number; body: JsonValue }>,
): Promise<Response> {
  return (async () => {
    const { deps, auth, settingsDeps } = await getInfra();
    const { ids, ...doorOptions } = options;
    return withDoor(
      req,
      {
        ...doorOptions,
        moduleKey: "events",
        auth,
        rateLimit: { ...options.rateLimit },
      },
      deps,
      async (ctx) => {
        for (const value of Object.values(ids ?? {})) {
          if (!UUID.safeParse(value).success) throw new DomainError("not_found", "malformed id");
        }
        const userId = eventsCallerId(ctx.caller);
        try {
          return await fn({
            events: { db: settingsDeps.db, withTransaction: runInTransaction },
            userId,
            ctx,
          });
        } catch (error) {
          throw mapEventsError(error);
        }
      },
    );
  })();
}

export function parseEventsQuery<T>(schema: ZodType<T>, req: Request): T {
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

export function json<T>(value: T): JsonValue {
  return value as unknown as JsonValue;
}
