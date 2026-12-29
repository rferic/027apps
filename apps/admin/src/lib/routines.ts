import { withDoor } from "@027apps/core/api/door.js";
import { DomainError, type DomainErrorCode } from "@027apps/core/errors.js";
import type { JsonValue, RequestContext } from "@027apps/core/api/types.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { ZodType } from "zod";
import { ZodError, z } from "zod";
import { RoutinesDomainError } from "@027apps/routines/domain/errors.js";
import {
  createPostgresRoutinesRepository,
  type RoutinesDeps,
  type RoutinesRepository,
} from "@027apps/routines/service.js";
import { getInfra, runInTransaction } from "@/lib/api/door";
import type { RoutinesCaseDeps } from "@/lib/routines-cases";

/**
 * Routines speaks through the door with its own module scopes
 * (`routines:read` and `routines:read_write`), never Core roles. Every route
 * passes its body through zod, requires a person as caller and maps the
 * routines domain errors onto the shared ADR 0007 envelope.
 */

const UUID = z.uuid();

export interface RoutinesHandlerArgs {
  routines: RoutinesDeps;
  cases: RoutinesCaseDeps;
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

const ROUTINES_ERROR_CODES: ReadonlySet<string> = new Set([
  "validation_failed",
  "insufficient_scope",
  "not_found",
  "occurrence_not_found",
  "occurrence_open",
  "occurrence_closed",
  "owner_cannot_leave",
  "owner_protected",
  "snooze_limit_reached",
  "forbidden",
  "routine_paused",
]);

export function mapRoutinesError(error: unknown): unknown {
  if (error instanceof RoutinesDomainError && ROUTINES_ERROR_CODES.has(error.code)) {
    return new DomainError(error.code as DomainErrorCode, undefined, error.details);
  }
  return error;
}

function routinesCallerId(caller: RequestContext["caller"]): string {
  if (caller.kind === "session" || caller.kind === "delegated" || caller.kind === "oauth") {
    return caller.userId;
  }
  throw new DomainError("insufficient_scope");
}

/** Builds the application service deps from a request-scoped database port. */
export function routinesDepsFromDb(db: QueryClient): RoutinesDeps {
  return {
    repository: createPostgresRoutinesRepository({
      db,
      withTransaction: (fn) => runInTransaction(fn),
    }),
  };
}

export function routinesRepositoryFromDb(db: QueryClient): RoutinesRepository {
  return createPostgresRoutinesRepository({
    db,
    withTransaction: (fn) => runInTransaction(fn),
  });
}

/** Runs one Routines route with its module gate, scope, rate limit and zod schema. */
export function handleRoutines(
  req: Request,
  options: RouteOptions,
  fn: (args: RoutinesHandlerArgs) => Promise<JsonValue | { status: number; body: JsonValue }>,
): Promise<Response> {
  return (async () => {
    const { deps, auth, settingsDeps } = await getInfra();
    const { ids, ...doorOptions } = options;
    return withDoor(
      req,
      {
        ...doorOptions,
        moduleKey: "routines",
        auth,
        rateLimit: { ...options.rateLimit },
      },
      deps,
      async (ctx) => {
        for (const value of Object.values(ids ?? {})) {
          if (!UUID.safeParse(value).success) throw new DomainError("not_found", "malformed id");
        }
        const userId = routinesCallerId(ctx.caller);
        const routines = routinesDepsFromDb(settingsDeps.db);
        try {
          return await fn({
            routines,
            cases: { routines, db: settingsDeps.db },
            userId,
            ctx,
          });
        } catch (error) {
          throw mapRoutinesError(error);
        }
      },
    );
  })();
}

export function parseRoutinesQuery<T>(schema: ZodType<T>, req: Request): T {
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
