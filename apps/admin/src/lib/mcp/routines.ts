import type { ZodType } from "zod";
import type { Caller } from "@027apps/core/api/types.js";
import { DomainError } from "@027apps/core/errors.js";
import type { McpTool, McpToolRegistry } from "@027apps/core/mcp/types.js";
import {
  mcpCorrectArgs,
  mcpCreateArgs,
  mcpDeleteArgs,
  mcpHistoryArgs,
  mcpListArgs,
  mcpMarkArgs,
  mcpTodayArgs,
  mcpUpdateArgs,
  type McpCreateArgs,
  type McpUpdateArgs,
} from "@027apps/routines/schemas/mcp.js";
import type {
  CreateRoutineInput,
  UpdateRoutineInput,
} from "@027apps/routines/service.js";
import { getInfra } from "@/lib/api/door";
import { mapRoutinesError, routinesDepsFromDb } from "@/lib/routines";
import {
  correctOccurrenceCase,
  createRoutineCase,
  deleteRoutineCase,
  listRoutinesCase,
  resolveOccurrenceCase,
  routineHistoryCase,
  todayRoutinesCase,
  updateRoutineWithPausedCase,
  type RoutinesCaseDeps,
} from "@/lib/routines-cases";

/**
 * Routines' MCP tools, keyed by the names `packages/routines/manifest.json`
 * declares in `mcp_tools`. Every tool calls the same use cases as the REST
 * routes (`@/lib/routines-cases`), so validation, membership filtering,
 * idempotency and history audit cannot drift between HTTP and MCP. The
 * manifest stays the single source of truth for names, kinds, descriptions
 * and scopes.
 */

function tool<T>(
  schema: ZodType<T>,
  run: (input: T, context: { caller: Caller }) => Promise<unknown>,
): McpTool {
  return {
    schema,
    run: async (args, context) => run(args as T, context),
  };
}

/** The caller user id of someone allowed to act on Routines, or 403. */
function callerUserId(caller: Caller): string {
  if (caller.kind === "session" || caller.kind === "delegated" || caller.kind === "oauth") {
    return caller.userId;
  }
  throw new DomainError("insufficient_scope");
}

async function runRoutinesCase<T>(
  caller: Caller,
  fn: (deps: RoutinesCaseDeps, userId: string) => Promise<T>,
): Promise<T> {
  const userId = callerUserId(caller);
  const { settingsDeps } = await getInfra();
  const deps: RoutinesCaseDeps = {
    routines: routinesDepsFromDb(settingsDeps.db),
    db: settingsDeps.db,
  };
  try {
    return await fn(deps, userId);
  } catch (error) {
    throw mapRoutinesError(error);
  }
}

function createBodyFromArgs(args: McpCreateArgs): CreateRoutineInput {
  return {
    title: args.title,
    times: args.times,
    ...(args.weekdays !== undefined ? { weekdays: args.weekdays } : {}),
    ...(args.start_date !== undefined ? { startDate: args.start_date } : {}),
    ...(args.end_date !== undefined ? { endDate: args.end_date } : {}),
    category: args.category,
    ...(args.notes !== undefined ? { notes: args.notes } : {}),
    ...(args.default_alarm_mode !== undefined
      ? { defaultAlarmMode: args.default_alarm_mode }
      : {}),
    ...(args.sound_enabled !== undefined ? { soundEnabled: args.sound_enabled } : {}),
    ...(args.vibrate_enabled !== undefined ? { vibrateEnabled: args.vibrate_enabled } : {}),
  };
}

function updateBodyFromArgs(args: McpUpdateArgs): UpdateRoutineInput {
  const body: Record<string, unknown> = {};
  const pairs: Array<[string, unknown]> = [
    ["title", args.title],
    ["times", args.times],
    ["weekdays", args.weekdays],
    ["startDate", args.start_date],
    ["endDate", args.end_date],
    ["category", args.category],
    ["notes", args.notes],
    ["defaultAlarmMode", args.default_alarm_mode],
    ["soundEnabled", args.sound_enabled],
    ["vibrateEnabled", args.vibrate_enabled],
  ];
  for (const [key, value] of pairs) {
    if (value !== undefined) body[key] = value;
  }
  return body as UpdateRoutineInput;
}

export const routinesToolRegistry: McpToolRegistry = {
  routines_list: tool(mcpListArgs, async (args, { caller }) =>
    runRoutinesCase(caller, (deps, userId) =>
      listRoutinesCase(deps, userId, {
        includePaused: args.include_paused ?? true,
      }),
    ),
  ),
  routines_today: tool(mcpTodayArgs, async (args, { caller }) =>
    runRoutinesCase(caller, (deps, userId) =>
      todayRoutinesCase(deps, userId, args.date !== undefined ? { date: args.date } : {}),
    ),
  ),
  routines_history: tool(mcpHistoryArgs, async (args, { caller }) =>
    runRoutinesCase(caller, (deps, userId) =>
      routineHistoryCase(
        deps,
        userId,
        args.routine_id,
        args.limit !== undefined ? { limit: args.limit } : {},
      ),
    ),
  ),
  routines_create: tool(mcpCreateArgs, async (args, { caller }) =>
    runRoutinesCase(caller, (deps, userId) =>
      createRoutineCase(deps, {
        userId,
        body: createBodyFromArgs(args),
        idempotencyKey: args.idempotency_key ?? null,
      }),
    ),
  ),
  routines_update: tool(mcpUpdateArgs, async (args, { caller }) =>
    runRoutinesCase(caller, (deps, userId) =>
      updateRoutineWithPausedCase(deps, {
        userId,
        routineId: args.routine_id,
        body: updateBodyFromArgs(args),
        paused: args.paused,
        idempotencyKey: args.idempotency_key ?? null,
      }),
    ),
  ),
  routines_mark: tool(mcpMarkArgs, async (args, { caller }) =>
    runRoutinesCase(caller, (deps, userId) =>
      resolveOccurrenceCase(deps, {
        userId,
        routineId: args.routine_id,
        body: {
          date: args.date,
          time: args.time,
          state: args.state,
          marked_at: args.marked_at ?? null,
        },
        idempotencyKey: args.idempotency_key ?? null,
      }),
    ),
  ),
  routines_correct: tool(mcpCorrectArgs, async (args, { caller }) =>
    runRoutinesCase(caller, (deps, userId) =>
      correctOccurrenceCase(deps, {
        userId,
        routineId: args.routine_id,
        body: {
          date: args.date,
          time: args.time,
          state: args.state,
          ...(args.note !== undefined ? { note: args.note } : {}),
        },
        idempotencyKey: args.idempotency_key ?? null,
      }),
    ),
  ),
  routines_delete: tool(mcpDeleteArgs, async (args, { caller }) =>
    runRoutinesCase(caller, (deps, userId) =>
      deleteRoutineCase(deps, {
        userId,
        routineId: args.routine_id,
        idempotencyKey: args.idempotency_key ?? null,
      }),
    ),
  ),
};

