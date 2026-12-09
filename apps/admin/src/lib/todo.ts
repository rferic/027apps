import { routeOf, withDoor } from "@027apps/core/api/door.js";
import { getInfra, runInTransaction } from "@/lib/api/door";
import { DomainError, type DomainErrorCode } from "@027apps/core/errors.js";
import type { ZodType } from "zod";
import { z, ZodError } from "zod";
import type { JsonValue, RequestContext } from "@027apps/core/api/types.js";
import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import type { Caller } from "@027apps/todo/domain/groups.js";
import type { TodoDeps } from "@027apps/todo/domain/types.js";

/**
 * NotNow speaks through the door with its own module scopes, never Core roles.
 * Groups and tasks belong to this module: no id, member or scope is shared with
 * OweNo or the Core.
 */

/** The module's codes mapped onto the Core envelope (spec §6). */
const STATUS: Readonly<Record<TodoDomainError["code"], DomainErrorCode>> = {
  not_found: "not_found",
  forbidden: "insufficient_scope",
  not_assignee: "insufficient_scope",
  last_owner: "insufficient_scope",
  validation_failed: "validation_failed",
  power_disabled: "validation_failed",
  already_assigned: "conflict",
  task_done: "conflict",
  task_pending: "conflict",
  request_exists: "conflict",
  request_expired: "conflict",
  season_closed: "conflict",
};

export function mapError(error: unknown): unknown {
  if (error instanceof TodoDomainError) {
    return new DomainError(STATUS[error.code] ?? "internal", error.message, {
      code: error.code,
      ...error.details,
    });
  }
  return error;
}

export interface TodoHandlerArgs {
  todo: TodoDeps;
  caller: Caller;
  ctx: RequestContext;
}

/** What a use case needs from the door: the domain deps and the caller. */
export interface TodoCaseArgs {
  todo: TodoDeps;
  caller: Caller;
}

interface RouteOptions {
  scopes: string[];
  rateLimit: { identity: "user" | "ip" | "key"; limit: number; windowSeconds?: number; bucket?: string };
  schema?: ZodType;
  /** Routes whose behaviour depends on the module's settings read them here. */
  moduleSettings?: boolean;
  /**
   * Uuid path segments, validated inside the door before the domain runs: a
   * malformed id is a 404, never a PostgreSQL `22P02` turned into a 500.
   */
  ids?: Record<string, string>;
  /**
   * Numeric path segments bounded by what an `integer` column holds, so a
   * crafted `1e20` is a 404 instead of a `22003` out of PostgreSQL.
   */
  numbers?: Record<string, string>;
}

/** The two instance settings the domain reads; stored as JSON values. */
async function moduleSettings(db: {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}): Promise<{ requestTtlHours?: number; defaultPower?: number | null }> {
  const { rows } = await db.query(
    `select key, value from public.settings
      where key in ('todo.request_ttl_hours', 'todo.default_power')`,
  );
  const value = (key: string) => {
    const row = rows.find((candidate) => candidate.key === key);
    return typeof row?.value === "number" ? row.value : undefined;
  };
  const ttl = value("todo.request_ttl_hours");
  const power = value("todo.default_power");
  return {
    ...(ttl !== undefined ? { requestTtlHours: ttl } : {}),
    ...(power !== undefined ? { defaultPower: power } : {}),
  };
}

function toCaller(caller: RequestContext["caller"]): Caller {
  if (caller.kind === "session") return { userId: caller.userId, role: caller.role };
  // A delegated key carries the role it was capped to.
  if (caller.kind === "delegated") return { userId: caller.userId, role: caller.roleCap };
  // An OAuth token is its user, never an instance and never an administrator.
  if (caller.kind === "oauth") return { userId: caller.userId, role: "user" };
  throw new DomainError("insufficient_scope");
}

/**
 * The rewrite in `next.config.ts` is transparent to the client, but the route
 * handler still sees the URL it asked for. The door keys each route's rate
 * limit on that path, so `/api/v1/todo/...` and `/api/v1/notnow/...` must share
 * one budget: otherwise alternating the two doubles it. Logs keep the original
 * path, so the deprecated alias stays visible until it is removed.
 */
export function canonicalRoute(req: Request): string {
  const pathname = new URL(req.url).pathname.replace(/^\/api\/v1\/todo(?=\/|$)/, "/api/v1/notnow");
  return routeOf(req, pathname);
}

/**
 * Builds the domain deps every NotNow use case needs, from the shared infra.
 * The REST door and the MCP registry both go through here, so a use case sees
 * the same database, transaction runner, module settings and caller whether it
 * was called over HTTP or over MCP.
 */
export async function todoCaseArgs(
  caller: RequestContext["caller"],
  options: { moduleSettings?: boolean } = {},
): Promise<TodoCaseArgs> {
  const { settingsDeps } = await getInfra();
  // Read after the door has authenticated (L1): an anonymous request must never
  // touch the database, and a failure here stays inside the envelope.
  const settings = options.moduleSettings ? await moduleSettings(settingsDeps.db) : {};
  return {
    todo: { db: settingsDeps.db, withTransaction: runInTransaction, ...settings },
    caller: toCaller(caller),
  };
}

/**
 * Runs one NotNow use case outside HTTP. The MCP registry reuses the exact
 * route behaviour: same infra, same module settings, same caller mapping and
 * the same `TodoDomainError` → `DomainError` translation.
 */
export async function runTodoCase<T>(
  caller: RequestContext["caller"],
  options: { moduleSettings?: boolean },
  fn: (args: TodoCaseArgs) => Promise<T>,
): Promise<T> {
  const args = await todoCaseArgs(caller, options);
  return fn(args).catch((error: unknown) => {
    throw mapError(error);
  });
}

/** One route: the door enforces module, scope and rate limit; the domain decides. */
export function handle(
  req: Request,
  options: RouteOptions,
  fn: (args: TodoHandlerArgs) => Promise<JsonValue | { status: number; body: JsonValue }>,
): Promise<Response> {
  return (async () => {
    const { deps, auth } = await getInfra();
    const { ids, numbers, ...doorOptions } = options;
    return withDoor(
      req,
      {
        ...doorOptions,
        moduleKey: "todo",
        auth,
        rateLimit: { ...options.rateLimit, route: canonicalRoute(req) },
      },
      deps,
      async (ctx) => {
        assertParams({ ids, numbers });
        return runTodoCase(ctx.caller, { moduleSettings: options.moduleSettings }, ({ todo, caller }) =>
          fn({ todo, caller, ctx }),
        );
      },
    );
  })();
}

export function json<T>(value: T): JsonValue {
  return value as unknown as JsonValue;
}

/** The caller's timezone and locale seed a new group; never trusted from the body. */
export async function profileContext(
  todo: TodoDeps,
  userId: string,
): Promise<{ timezone: string; locale: string }> {
  const { rows } = await todo.db.query(
    "select timezone, locale from public.profiles where id = $1",
    [userId],
  );
  const timezone = rows[0]?.timezone;
  const locale = rows[0]?.locale;
  return {
    timezone: typeof timezone === "string" && timezone.length > 0 ? timezone : "Europe/Madrid",
    locale: typeof locale === "string" ? locale : "es",
  };
}

/** The personal group is the only name the server can translate on its own. */
const PERSONAL: Readonly<Record<string, string>> = {
  en: "Personal",
  es: "Personal",
  ca: "Personal",
  gl: "Persoal",
  pt: "Pessoal",
  it: "Personale",
  fr: "Personnel",
  de: "Persönlich",
  eu: "Pertsonala",
};


/**
 * `Idempotency-Key` is mandatory on the three writes that create something
 * (spec §6). A client that forgot it gets a uniform validation error instead of
 * a silently non-idempotent write.
 */
export function idempotencyKey(req: Request): string {
  const key = req.headers.get("idempotency-key")?.trim() ?? "";
  if (key === "") {
    throw new DomainError("validation_failed", "Idempotency-Key header is required");
  }
  return key;
}

/** Query strings reach the domain parsed and validated, never as raw strings. */
export function parseQuery<T>(schema: ZodType<T>, req: Request): T {
  try {
    return schema.parse(Object.fromEntries(new URL(req.url).searchParams));
  } catch (error) {
    if (error instanceof ZodError) {
      throw new DomainError("validation_failed", "Invalid query", { issues: error.issues.length });
    }
    throw error;
  }
}

/**
 * A uuid path segment or nothing: a malformed id is handed to PostgreSQL as
 * `$1::uuid` by every query, and `22P02` would surface as a 500 (M1). It reads
 * as `not_found`, the same answer an unknown id gets, so a probe learns nothing.
 * A number beyond an `integer` answers the same, instead of a `22003`.
 *
 * `todoId` is exported so the MCP registry validates the same path arguments
 * with the same zod instead of a copy of it.
 */
export const todoId = z.uuid();

/** A season number as the REST path bounds it: 1 up to int4. */
export const todoSeasonNumber = z.number().int().min(1).max(2_147_483_647);

function assertParams(params: { ids?: Record<string, string>; numbers?: Record<string, string> }): void {
  for (const value of Object.values(params.ids ?? {})) {
    if (!todoId.safeParse(value).success) {
      throw new DomainError("not_found", "malformed id");
    }
  }
  for (const value of Object.values(params.numbers ?? {})) {
    // 1 is the first season; int4 is what the column holds.
    if (!todoSeasonNumber.safeParse(Number(value)).success) {
      throw new DomainError("not_found", "malformed number");
    }
  }
}
