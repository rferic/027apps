import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  createPostgresIdempotencyStore,
  parseIdempotencyKey,
  withIdempotency,
  type IdempotencyStore,
} from "@027apps/core/api/idempotency.js";
import {
  addParticipant,
  correctOccurrence,
  createRoutine,
  deleteRoutine,
  dismissOccurrence,
  getRoutineDetail,
  leaveRoutine,
  listRoutines,
  participantCandidates,
  pauseRoutine,
  removeParticipant,
  resolveOccurrence,
  resumeRoutine,
  routineHistory,
  routineOccurrencesRange,
  setPreferences,
  snoozeOccurrence,
  todayOccurrences,
  updateRoutine,
  type CorrectOccurrenceInput,
  type CreateRoutineInput,
  type OccurrenceActionInput,
  type PreferencesInput,
  type ResolveOccurrenceInput,
  type RoutinesDeps,
  type UpdateRoutineInput,
} from "@027apps/routines/service.js";

export interface RoutinesCaseDeps {
  routines: RoutinesDeps;
  db: QueryClient;
  /** Defaults to the Core Postgres adopter over `public.api_idempotency`. */
  idempotencyStore?: IdempotencyStore;
}

function runIdempotent<T>(args: {
  deps: RoutinesCaseDeps;
  userId: string;
  key: string | null | undefined;
  endpoint: string;
  payload: unknown;
  run: () => Promise<T>;
}): Promise<T> {
  const parsed = parseIdempotencyKey(args.key);
  if (!parsed) return args.run();
  const store =
    args.deps.idempotencyStore ??
    createPostgresIdempotencyStore(args.deps.db);
  return withIdempotency(
    store,
    { callerKind: "delegated", callerId: args.userId, endpoint: args.endpoint, key: parsed },
    args.payload,
    args.run,
  );
}

export async function listRoutinesCase(
  deps: RoutinesCaseDeps,
  userId: string,
  query: { includePaused?: boolean } = {},
) {
  return { routines: await listRoutines(deps.routines, userId, query) };
}

export async function todayRoutinesCase(
  deps: RoutinesCaseDeps,
  userId: string,
  query: { date?: string } = {},
) {
  return todayOccurrences(deps.routines, userId, query);
}

export async function getRoutineCase(
  deps: RoutinesCaseDeps,
  userId: string,
  routineId: string,
) {
  return { routine: await getRoutineDetail(deps.routines, userId, routineId) };
}

export async function routineHistoryCase(
  deps: RoutinesCaseDeps,
  userId: string,
  routineId: string,
  query: { cursor?: string; limit?: number },
) {
  return routineHistory(deps.routines, userId, routineId, query);
}

export async function routineOccurrencesCase(
  deps: RoutinesCaseDeps,
  userId: string,
  routineId: string,
  query: { from: string; to: string },
) {
  return routineOccurrencesRange(deps.routines, userId, routineId, query);
}

export async function participantCandidatesCase(
  deps: RoutinesCaseDeps,
  userId: string,
  query: { q?: string } = {},
) {
  return participantCandidates(deps.routines, userId, query);
}

export async function createRoutineCase(
  deps: RoutinesCaseDeps,
  args: { userId: string; body: CreateRoutineInput; idempotencyKey?: string | null },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: "routines/create",
    payload: args.body,
    run: async () => ({
      routine: await createRoutine(deps.routines, args.userId, args.body),
    }),
  });
}

export async function updateRoutineCase(
  deps: RoutinesCaseDeps,
  args: {
    userId: string;
    routineId: string;
    body: UpdateRoutineInput;
    idempotencyKey?: string | null;
  },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `routines/update/${args.routineId}`,
    payload: { routine_id: args.routineId, ...args.body },
    run: async () => ({
      routine: await updateRoutine(deps.routines, args.userId, args.routineId, args.body),
    }),
  });
}

export async function updateRoutineWithPausedCase(
  deps: RoutinesCaseDeps,
  args: {
    userId: string;
    routineId: string;
    body: UpdateRoutineInput;
    paused?: boolean;
    idempotencyKey?: string | null;
  },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `routines/update/${args.routineId}`,
    payload: { routine_id: args.routineId, paused: args.paused ?? null, ...args.body },
    run: async () => {
      let routine = null;
      if (Object.keys(args.body).length > 0) {
        routine = await updateRoutine(deps.routines, args.userId, args.routineId, args.body);
      }
      if (args.paused === true) {
        routine = await pauseRoutine(deps.routines, args.userId, args.routineId);
      } else if (args.paused === false) {
        routine = await resumeRoutine(deps.routines, args.userId, args.routineId);
      }
      if (!routine) {
        routine = await getRoutineDetail(deps.routines, args.userId, args.routineId);
      }
      return { routine };
    },
  });
}

export async function deleteRoutineCase(
  deps: RoutinesCaseDeps,
  args: { userId: string; routineId: string; idempotencyKey?: string | null },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `routines/delete/${args.routineId}`,
    payload: { routine_id: args.routineId },
    run: async () =>
      deleteRoutine(deps.routines, args.userId, args.routineId),
  });
}

export async function pauseRoutineCase(
  deps: RoutinesCaseDeps,
  args: { userId: string; routineId: string; idempotencyKey?: string | null },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `routines/pause/${args.routineId}`,
    payload: { routine_id: args.routineId },
    run: async () => ({
      routine: await pauseRoutine(deps.routines, args.userId, args.routineId),
    }),
  });
}

export async function resumeRoutineCase(
  deps: RoutinesCaseDeps,
  args: { userId: string; routineId: string; idempotencyKey?: string | null },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `routines/resume/${args.routineId}`,
    payload: { routine_id: args.routineId },
    run: async () => ({
      routine: await resumeRoutine(deps.routines, args.userId, args.routineId),
    }),
  });
}

export async function addParticipantCase(
  deps: RoutinesCaseDeps,
  args: {
    userId: string;
    routineId: string;
    targetUserId: string;
    idempotencyKey?: string | null;
  },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `routines/participants-add/${args.routineId}`,
    payload: { routine_id: args.routineId, user_id: args.targetUserId },
    run: async () => ({
      routine: await addParticipant(
        deps.routines,
        args.userId,
        args.routineId,
        args.targetUserId,
      ),
    }),
  });
}

export async function removeParticipantCase(
  deps: RoutinesCaseDeps,
  args: {
    userId: string;
    routineId: string;
    targetUserId: string;
    idempotencyKey?: string | null;
  },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `routines/participants-remove/${args.routineId}`,
    payload: { routine_id: args.routineId, user_id: args.targetUserId },
    run: async () => ({
      routine: await removeParticipant(
        deps.routines,
        args.userId,
        args.routineId,
        args.targetUserId,
      ),
    }),
  });
}

export async function leaveRoutineCase(
  deps: RoutinesCaseDeps,
  args: { userId: string; routineId: string; idempotencyKey?: string | null },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `routines/leave/${args.routineId}`,
    payload: { routine_id: args.routineId },
    run: async () => leaveRoutine(deps.routines, args.userId, args.routineId),
  });
}

export async function setPreferencesCase(
  deps: RoutinesCaseDeps,
  args: {
    userId: string;
    routineId: string;
    body: PreferencesInput;
    idempotencyKey?: string | null;
  },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `routines/preferences/${args.routineId}`,
    payload: { routine_id: args.routineId, ...args.body },
    run: async () => ({
      routine: await setPreferences(deps.routines, args.userId, args.routineId, args.body),
    }),
  });
}

export async function resolveOccurrenceCase(
  deps: RoutinesCaseDeps,
  args: {
    userId: string;
    routineId: string;
    body: ResolveOccurrenceInput;
    idempotencyKey?: string | null;
  },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `routines/resolve/${args.routineId}`,
    payload: { routine_id: args.routineId, ...args.body },
    run: async () =>
      resolveOccurrence(deps.routines, args.userId, args.routineId, args.body),
  });
}

export async function correctOccurrenceCase(
  deps: RoutinesCaseDeps,
  args: {
    userId: string;
    routineId: string;
    body: CorrectOccurrenceInput;
    idempotencyKey?: string | null;
  },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `routines/correct/${args.routineId}`,
    payload: { routine_id: args.routineId, ...args.body },
    run: async () =>
      correctOccurrence(deps.routines, args.userId, args.routineId, args.body),
  });
}

export async function snoozeOccurrenceCase(
  deps: RoutinesCaseDeps,
  args: {
    userId: string;
    routineId: string;
    body: OccurrenceActionInput;
    idempotencyKey?: string | null;
  },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `routines/snooze/${args.routineId}`,
    payload: { routine_id: args.routineId, ...args.body },
    run: async () => snoozeOccurrence(deps.routines, args.userId, args.routineId, args.body),
  });
}

export async function dismissOccurrenceCase(
  deps: RoutinesCaseDeps,
  args: {
    userId: string;
    routineId: string;
    body: OccurrenceActionInput;
    idempotencyKey?: string | null;
  },
) {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `routines/dismiss/${args.routineId}`,
    payload: { routine_id: args.routineId, ...args.body },
    run: async () => dismissOccurrence(deps.routines, args.userId, args.routineId, args.body),
  });
}
