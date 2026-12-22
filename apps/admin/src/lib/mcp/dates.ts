import { z, type ZodType } from "zod";
import type { Caller } from "@027apps/core/api/types.js";
import { DomainError } from "@027apps/core/errors.js";
import type { McpTool, McpToolContext, McpToolRegistry } from "@027apps/core/mcp/types.js";
import {
  createEventSchema,
  updateEventSchema,
  upcomingEventsQuerySchema,
  type CreateEventInput,
  type UpdateEventInput,
  type UpcomingEventsQuery,
} from "@027apps/dates/domain/schemas.js";
import type { EventView } from "@027apps/dates/service.js";
import { getInfra, runInTransaction } from "@/lib/api/door";
import { mapEventsError } from "@/lib/dates";
import {
  createEventCase,
  deleteEventCase,
  upcomingEventsCase,
  updateEventCase,
  type EventsCaseDeps,
} from "@/lib/dates-cases";

/**
 * Dates' MCP tools, keyed by the names `packages/dates/manifest.json` declares
 * in `mcp_tools`. The registry never repeats names, kinds, descriptions or
 * scopes: the manifest stays the single source of truth.
 *
 * Every tool calls the same use case as the REST routes
 * (`createEventCase`, `updateEventCase`, `deleteEventCase`,
 * `upcomingEventsCase` in `@/lib/dates-cases`), so validation, audience
 * filtering, `last_edited_by`/`last_edited_at`, idempotency and source-date
 * ownership (`source_managed`) cannot drift between HTTP and MCP. Only the two
 * wire differences are adapted here: the event id arrives as an argument
 * (`event_id`) and the optional `idempotency_key` argument replaces the REST
 * `Idempotency-Key` header.
 *
 * The schemas are the route's own zod, imported and composed, never copied.
 * Responses project the event without `notes` or `participants` (spec §13).
 */

const idempotencyKey = z.string().trim().min(1).max(200).optional();
const eventId = z.string().trim().min(1);

/** A tool whose whole input is the route's body schema plus its ids. */
function tool<T>(
  schema: ZodType<T>,
  run: (input: T, context: McpToolContext) => Promise<unknown>,
): McpTool {
  return {
    schema,
    // The server already validated with this exact schema before `run`; the cast
    // only restores the type the validation proved.
    run: async (args, context) => run(args as T, context),
  };
}

/**
 * The REST route receives path ids in the URL and the body in the payload; an
 * MCP call receives both in `arguments`. This composes the route's zod (its
 * fields, strictness and refinements intact) with the id fields, and re-validates
 * the body subset so whole-object rules such as "nothing to update" still fire
 * exactly as they do at the door.
 */
function withBody<S extends z.ZodObject<z.ZodRawShape>, I extends z.ZodRawShape>(
  body: S,
  ids: I,
): z.ZodType<z.output<S> & z.output<z.ZodObject<I>>> {
  const bodyKeys = Object.keys(body.shape);
  const composed = z.object({ ...ids, ...body.shape }).strict();
  return composed.superRefine((value, ctx) => {
    const only: Record<string, unknown> = {};
    for (const key of bodyKeys) {
      const field = (value as Record<string, unknown>)[key];
      // A field left out is absent, not `undefined`: otherwise an empty patch
      // would satisfy "nothing to update" just by listing every body key.
      if (field !== undefined) only[key] = field;
    }
    const parsed = body.safeParse(only);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({ code: "custom", message: issue.message, path: issue.path });
      }
    }
  }) as unknown as z.ZodType<z.output<S> & z.output<z.ZodObject<I>>>;
}

const listUpcomingArgs = upcomingEventsQuerySchema.default({});
const createArgs = createEventSchema.extend({ idempotency_key: idempotencyKey });
const updateArgs = withBody(updateEventSchema, { event_id: eventId, idempotency_key: idempotencyKey });
const deleteArgs = z.object({ event_id: eventId, idempotency_key: idempotencyKey }).strict();

type PublicEvent = Omit<EventView, "notes" | "participants">;

/** Events exposed over MCP never carry notes or participants (spec §13). */
function publicEvent(event: EventView): PublicEvent {
  const copy = { ...event } as Partial<EventView>;
  delete copy.notes;
  delete copy.participants;
  return copy as PublicEvent;
}

/** The user id of a caller that may act on Dates, or `insufficient_scope`. */
function callerUserId(caller: Caller): string {
  if (caller.kind === "session" || caller.kind === "delegated" || caller.kind === "oauth") {
    return caller.userId;
  }
  throw new DomainError("insufficient_scope");
}

/**
 * Builds the same deps the REST route builds (shared pool and transaction
 * runner) and maps the dates domain errors onto the Core envelope, exactly like
 * `handleEvents` does.
 */
async function runDatesCase<T>(
  caller: Caller,
  fn: (deps: EventsCaseDeps, userId: string) => Promise<T>,
): Promise<T> {
  const userId = callerUserId(caller);
  const { settingsDeps } = await getInfra();
  const deps: EventsCaseDeps = {
    events: { db: settingsDeps.db, withTransaction: runInTransaction },
  };
  try {
    return await fn(deps, userId);
  } catch (error) {
    throw mapEventsError(error);
  }
}

export const datesToolRegistry: McpToolRegistry = {
  dates_list_upcoming: tool(listUpcomingArgs, async (query, { caller }) => {
    const result = await runDatesCase(caller, (deps, userId) =>
      upcomingEventsCase(deps, userId, query as UpcomingEventsQuery),
    );
    return { events: result.events.map(publicEvent) };
  }),
  dates_create: tool(createArgs, async ({ idempotency_key, ...body }, { caller }) => {
    const result = await runDatesCase(caller, (deps, userId) =>
      createEventCase(deps, {
        userId,
        body: body as CreateEventInput,
        idempotencyKey: idempotency_key,
      }),
    );
    return { event: publicEvent(result.event) };
  }),
  dates_update: tool(
    updateArgs,
    async ({ event_id, idempotency_key, ...body }, { caller }) => {
      const result = await runDatesCase(caller, (deps, userId) =>
        updateEventCase(deps, {
          userId,
          eventId: event_id,
          body: body as UpdateEventInput,
          idempotencyKey: idempotency_key,
        }),
      );
      return { event: publicEvent(result.event) };
    },
  ),
  dates_delete: tool(deleteArgs, async ({ event_id, idempotency_key }, { caller }) =>
    runDatesCase(caller, (deps, userId) =>
      deleteEventCase(deps, { userId, eventId: event_id, idempotencyKey: idempotency_key }),
    ),
  ),
};
