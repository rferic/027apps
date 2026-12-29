import { RoutinesDomainError } from "@027apps/routines/domain/errors.js";
import type { RoutineDetailView } from "@027apps/routines/service.js";
import {
  addParticipantCase,
  correctOccurrenceCase,
  createRoutineCase,
  dismissOccurrenceCase,
  getRoutineCase,
  participantCandidatesCase,
  removeParticipantCase,
  resolveOccurrenceCase,
  setPreferencesCase,
  snoozeOccurrenceCase,
  updateRoutineCase,
  type RoutinesCaseDeps,
} from "@/lib/routines-cases";
import {
  parseCorrectOccurrenceForm,
  parseCreateRoutineForm,
  parseOccurrenceActionForm,
  parseResolveOccurrenceForm,
  parseRoutinePreferences,
  parseUpdateRoutineForm,
  participantIds,
} from "@/lib/routines-form";

/** Result of a form operation, before the action decides where to redirect. */
export type OperationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

function errorCode(error: unknown): string {
  return error instanceof RoutinesDomainError ? error.code : "failed";
}

async function candidateIds(deps: RoutinesCaseDeps, userId: string): Promise<Set<string>> {
  const { candidates } = await participantCandidatesCase(deps, userId, {});
  return new Set(candidates.map((candidate) => candidate.id));
}

/**
 * Creates a routine and adds the selected participants. Every selected id must
 * be a person with module access (the same candidates the API selector reads);
 * the creator is always seeded by the use case itself.
 */
export async function createRoutineFromForm(
  deps: RoutinesCaseDeps,
  userId: string,
  formData: FormData,
): Promise<OperationResult<RoutineDetailView>> {
  const parsed = parseCreateRoutineForm(formData);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  try {
    const selected = participantIds(formData);
    const allowed = selected.length > 0 ? await candidateIds(deps, userId) : new Set<string>();
    if (selected.some((id) => !allowed.has(id) && id !== userId)) {
      return { ok: false, error: "validation_failed" };
    }
    const created = await createRoutineCase(deps, { userId, body: parsed.body });
    for (const id of selected) {
      if (id === userId) continue;
      await addParticipantCase(deps, {
        userId,
        routineId: created.routine.id,
        targetUserId: id,
      });
    }
    return { ok: true, value: created.routine };
  } catch (error) {
    return { ok: false, error: errorCode(error) };
  }
}

/**
 * Updates a routine's editable fields, synchronises its participants (creator
 * locked) when the picker submitted them and applies the caller's own
 * alarm/courtesy preferences when the edit form included them.
 */
async function planParticipantChanges(
  deps: RoutinesCaseDeps,
  userId: string,
  routine: RoutineDetailView,
  formData: FormData,
): Promise<{ ok: true; added: string[]; removed: string[] } | { ok: false; error: string }> {
  if (formData.get("participants_form") !== "1") return { ok: true, added: [], removed: [] };
  if (routine.createdBy !== userId) return { ok: false, error: "forbidden" };
  const selected = participantIds(formData);
  const currentIds = routine.participants
    .map((participant) => participant.userId)
    .filter((id): id is string => id !== null);
  const added = selected.filter((id) => !currentIds.includes(id));
  if (added.length > 0) {
    const allowed = await candidateIds(deps, userId);
    if (added.some((id) => !allowed.has(id))) return { ok: false, error: "validation_failed" };
  }
  const creatorIds = new Set(
    routine.participants
      .filter((participant) => participant.isCreator && participant.userId)
      .map((participant) => participant.userId!),
  );
  const removed = currentIds.filter((id) => !selected.includes(id) && !creatorIds.has(id));
  return { ok: true, added, removed };
}

export async function updateRoutineFromForm(
  deps: RoutinesCaseDeps,
  userId: string,
  routineId: string,
  formData: FormData,
): Promise<OperationResult<RoutineDetailView>> {
  const parsed = parseUpdateRoutineForm(formData);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  try {
    const current = await getRoutineCase(deps, userId, routineId);
    const plan = await planParticipantChanges(deps, userId, current.routine, formData);
    if (!plan.ok) return { ok: false, error: plan.error };
    await updateRoutineCase(deps, { userId, routineId, body: parsed.body });
    for (const id of plan.removed) {
      await removeParticipantCase(deps, { userId, routineId, targetUserId: id });
    }
    for (const id of plan.added) {
      await addParticipantCase(deps, { userId, routineId, targetUserId: id });
    }
    if (formData.get("preferences_form") === "1") {
      const preferences = parseRoutinePreferences(formData);
      if (!preferences.ok) return { ok: false, error: preferences.error };
      await setPreferencesCase(deps, { userId, routineId, body: preferences.body });
    }
    const refreshed = await getRoutineCase(deps, userId, routineId);
    return { ok: true, value: refreshed.routine };
  } catch (error) {
    return { ok: false, error: errorCode(error) };
  }
}

export async function resolveOccurrenceFromForm(
  deps: RoutinesCaseDeps,
  userId: string,
  routineId: string,
  formData: FormData,
): Promise<OperationResult<unknown>> {
  const parsed = parseResolveOccurrenceForm(formData);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  try {
    return {
      ok: true,
      value: await resolveOccurrenceCase(deps, { userId, routineId, body: parsed.body }),
    };
  } catch (error) {
    return { ok: false, error: errorCode(error) };
  }
}

export async function correctOccurrenceFromForm(
  deps: RoutinesCaseDeps,
  userId: string,
  routineId: string,
  formData: FormData,
): Promise<OperationResult<unknown>> {
  const parsed = parseCorrectOccurrenceForm(formData);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  try {
    return {
      ok: true,
      value: await correctOccurrenceCase(deps, { userId, routineId, body: parsed.body }),
    };
  } catch (error) {
    return { ok: false, error: errorCode(error) };
  }
}

export async function snoozeOccurrenceFromForm(
  deps: RoutinesCaseDeps,
  userId: string,
  routineId: string,
  formData: FormData,
): Promise<OperationResult<unknown>> {
  const parsed = parseOccurrenceActionForm(formData);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  try {
    return {
      ok: true,
      value: await snoozeOccurrenceCase(deps, { userId, routineId, body: parsed.body }),
    };
  } catch (error) {
    return { ok: false, error: errorCode(error) };
  }
}

export async function dismissOccurrenceFromForm(
  deps: RoutinesCaseDeps,
  userId: string,
  routineId: string,
  formData: FormData,
): Promise<OperationResult<unknown>> {
  const parsed = parseOccurrenceActionForm(formData);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  try {
    return {
      ok: true,
      value: await dismissOccurrenceCase(deps, { userId, routineId, body: parsed.body }),
    };
  } catch (error) {
    return { ok: false, error: errorCode(error) };
  }
}
