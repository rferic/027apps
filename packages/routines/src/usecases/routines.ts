import { localDate, isValidTimeZone, requireCalendarDate, requireLocalTime } from "../domain/datetime";
import { RoutinesDomainError, validationError } from "../domain/errors";
import {
  assertCanAddParticipant,
  assertCanLeave,
  assertCanManageParticipants,
  assertCanRemoveParticipant,
  assertRoutineParticipant,
} from "../domain/permissions";
import { projectDay } from "../domain/projection";
import { planPause, planReprojection, planResume } from "../domain/reprojection";
import { scheduledInstant } from "../domain/scheduled-instant";
import { validateRoutineInput } from "../domain/validation";
import { ROUTINE_LOCALES, localizedCatalogue, normalizeRoutineLocale } from "../catalogue";
import { routineDetailView, routineView, occurrenceView, historyEntryView } from "../resources/views";
import type {
  HistoryEntryView,
  OccurrenceView,
  ParticipantCandidateView,
  RoutineDetailView,
  RoutineView,
} from "../resources/types";
import type { RoutineInput } from "../types";
import { ALL_WEEKDAYS } from "../types";
import type {
  CreateRoutineInput,
  UpdateRoutineInput,
  PreferencesInput,
  OccurrencesRangeQuery,
} from "../schemas/routines";
import {
  assertModuleAccessFor,
  loadAccessibleRoutine,
  nowIso,
  occurrenceResultView,
  requireDate,
  routineDetail,
  decodeCursor,
  encodeCursor,
} from "./common";
import type { RoutinesDeps, StoredOccurrence, StoredRoutine } from "./ports";

function todayIn(tz: string, now: string): string {
  return localDate(now, tz);
}

function occurrencesByIdentity(
  occurrences: readonly StoredOccurrence[],
): Map<string, StoredOccurrence> {
  const map = new Map<string, StoredOccurrence>();
  for (const row of occurrences) map.set(`${row.date}|${row.time}`, row);
  return map;
}

export async function listRoutines(
  deps: RoutinesDeps,
  userId: string,
  query: { includePaused?: boolean } = {},
): Promise<RoutineDetailView[]> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  const now = nowIso(deps);
  const routines = await repo.listRoutinesForUser(userId);
  const includePaused = query.includePaused ?? true;
  const items: RoutineDetailView[] = [];
  for (const routine of routines) {
    if (!includePaused && routine.pausedAt !== null) continue;
    const today = todayIn(routine.tz, now);
    const occurrences = await repo.listOccurrencesOnDate(routine.id, today);
    items.push(routineDetailView(routine, userId, now, occurrences));
  }
  return items;
}

export async function getRoutineDetail(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
): Promise<RoutineDetailView> {
  const repo = deps.repository;
  const routine = await loadAccessibleRoutine(repo, userId, routineId);
  return routineDetail(repo, routine, userId, nowIso(deps));
}

export async function createRoutine(
  deps: RoutinesDeps,
  userId: string,
  body: CreateRoutineInput,
): Promise<RoutineDetailView> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  const now = nowIso(deps);
  return repo.transaction(async (tx) => {
    const tz = await tx.instanceTimezone();
    if (!isValidTimeZone(tz)) {
      throw validationError("tz", "The instance timezone is not valid");
    }
    const settings = await tx.readSettings();
    const input = validateRoutineInput(
      {
        title: body.title,
        times: body.times,
        weekdays: body.weekdays ?? [...ALL_WEEKDAYS],
        startDate: body.startDate ?? todayIn(tz, now),
        endDate: body.endDate ?? null,
        category: body.category,
        notes: body.notes ?? null,
        defaultAlarmMode: body.defaultAlarmMode ?? settings.defaultAlarmMode,
        soundEnabled: body.soundEnabled ?? true,
        vibrateEnabled: body.vibrateEnabled ?? true,
      },
      settings,
    );
    const routine = await tx.createRoutine({ input, tz, createdBy: userId, now });
    return routineDetail(tx, routine, userId, now);
  });
}

function mergedRoutineInput(
  routine: StoredRoutine,
  patch: UpdateRoutineInput,
): RoutineInput {
  const has = <K extends keyof UpdateRoutineInput>(key: K): boolean =>
    Object.prototype.hasOwnProperty.call(patch, key) && patch[key] !== undefined;
  return {
    title: has("title") ? (patch.title as string) : routine.title,
    times: has("times") ? (patch.times as string[]) : routine.times,
    weekdays: has("weekdays") ? (patch.weekdays as number[]) : routine.weekdays,
    startDate: has("startDate") ? (patch.startDate as string) : routine.startDate,
    endDate:
      Object.prototype.hasOwnProperty.call(patch, "endDate") && patch.endDate !== undefined
        ? (patch.endDate ?? null)
        : routine.endDate,
    category: has("category") ? (patch.category as RoutineInput["category"]) : routine.category,
    notes:
      Object.prototype.hasOwnProperty.call(patch, "notes") && patch.notes !== undefined
        ? (patch.notes ?? null)
        : routine.notes,
    defaultAlarmMode: has("defaultAlarmMode")
      ? (patch.defaultAlarmMode as RoutineInput["defaultAlarmMode"])
      : routine.defaultAlarmMode,
    soundEnabled: has("soundEnabled")
      ? (patch.soundEnabled as boolean)
      : routine.soundEnabled,
    vibrateEnabled: has("vibrateEnabled")
      ? (patch.vibrateEnabled as boolean)
      : routine.vibrateEnabled,
  };
}

export async function updateRoutine(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
  patch: UpdateRoutineInput,
): Promise<RoutineDetailView> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  if (Object.keys(patch).length === 0) {
    throw validationError("body", "nothing to update");
  }
  const now = nowIso(deps);
  return repo.transaction(async (tx) => {
    const routine = await loadAccessibleRoutine(tx, userId, routineId);
    const settings = await tx.readSettings();
    const input = validateRoutineInput(mergedRoutineInput(routine, patch), settings);
    const today = todayIn(routine.tz, now);
    const existing = await tx.listOccurrences(routineId, today);
    const nextDefinition = { ...routine, ...input };
    const plan = planReprojection(nextDefinition, existing, now);
    await tx.updateRoutine(routineId, input, userId, now);
    if (plan.delete.length > 0) {
      await tx.deleteOccurrences(plan.delete.map((row) => row.id!));
    }
    for (const take of plan.create) {
      await tx.createOccurrence({
        routineId,
        date: take.date,
        time: take.time,
        scheduledAt: take.scheduledAt,
      });
    }
    const refreshed = await tx.getRoutine(routineId);
    if (!refreshed) throw new RoutinesDomainError("not_found", "Routine not found");
    return routineDetail(tx, refreshed, userId, now);
  });
}

export async function deleteRoutine(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
): Promise<{ deleted: true }> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  return repo.transaction(async (tx) => {
    await loadAccessibleRoutine(tx, userId, routineId);
    await tx.deleteRoutine(routineId);
    return { deleted: true as const };
  });
}

export async function pauseRoutine(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
): Promise<RoutineDetailView> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  const now = nowIso(deps);
  return repo.transaction(async (tx) => {
    const routine = await loadAccessibleRoutine(tx, userId, routineId);
    const today = todayIn(routine.tz, now);
    const existing = await tx.listOccurrences(routineId, today);
    const plan = planPause(routine, existing, now);
    if (plan.delete.length > 0) {
      await tx.deleteOccurrences(plan.delete.map((row) => row.id!));
    }
    await tx.setPausedAt(routineId, now, userId, now);
    const refreshed = await tx.getRoutine(routineId);
    if (!refreshed) throw new RoutinesDomainError("not_found", "Routine not found");
    return routineDetail(tx, refreshed, userId, now);
  });
}

export async function resumeRoutine(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
): Promise<RoutineDetailView> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  const now = nowIso(deps);
  return repo.transaction(async (tx) => {
    const routine = await loadAccessibleRoutine(tx, userId, routineId);
    const today = todayIn(routine.tz, now);
    const existing = await tx.listOccurrences(routineId, today);
    const plan = planResume(routine, existing, now);
    if (plan.delete.length > 0) {
      await tx.deleteOccurrences(plan.delete.map((row) => row.id!));
    }
    for (const take of plan.create) {
      await tx.createOccurrence({
        routineId,
        date: take.date,
        time: take.time,
        scheduledAt: take.scheduledAt,
      });
    }
    await tx.setPausedAt(routineId, null, userId, now);
    const refreshed = await tx.getRoutine(routineId);
    if (!refreshed) throw new RoutinesDomainError("not_found", "Routine not found");
    return routineDetail(tx, refreshed, userId, now);
  });
}

export async function addParticipant(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
  targetUserId: string,
): Promise<RoutineDetailView> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  const now = nowIso(deps);
  return repo.transaction(async (tx) => {
    const routine = await loadAccessibleRoutine(tx, userId, routineId);
    assertRoutineParticipant(routine.participants, userId);
    const targetHasAccess = await tx.hasModuleAccess(targetUserId);
    const decision = assertCanAddParticipant(
      routine.participants,
      userId,
      targetUserId,
      targetHasAccess,
    );
    if (!decision.alreadyMember) {
      await tx.addParticipant(routineId, decision.targetUserId, now);
      await tx.touchEdited(routineId, userId, now);
    }
    const refreshed = await tx.getRoutine(routineId);
    if (!refreshed) throw new RoutinesDomainError("not_found", "Routine not found");
    return routineDetail(tx, refreshed, userId, now);
  });
}

export async function removeParticipant(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
  targetUserId: string,
): Promise<RoutineDetailView> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  const now = nowIso(deps);
  return repo.transaction(async (tx) => {
    const routine = await loadAccessibleRoutine(tx, userId, routineId);
    assertCanRemoveParticipant(routine.participants, userId, targetUserId);
    await tx.removeParticipant(routineId, targetUserId);
    await tx.touchEdited(routineId, userId, now);
    const refreshed = await tx.getRoutine(routineId);
    if (!refreshed) throw new RoutinesDomainError("not_found", "Routine not found");
    return routineDetail(tx, refreshed, userId, now);
  });
}

export async function leaveRoutine(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
): Promise<{ left: true }> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  const now = nowIso(deps);
  return repo.transaction(async (tx) => {
    const routine = await loadAccessibleRoutine(tx, userId, routineId);
    assertCanLeave(routine.participants, userId);
    await tx.leaveRoutine(routineId, userId, userId, now);
    return { left: true as const };
  });
}

export async function setPreferences(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
  patch: PreferencesInput,
): Promise<RoutineView> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  if (patch.alarm_mode === undefined && patch.courtesy_push === undefined) {
    throw validationError("body", "nothing to update");
  }
  const now = nowIso(deps);
  return repo.transaction(async (tx) => {
    const routine = await loadAccessibleRoutine(tx, userId, routineId);
    assertRoutineParticipant(routine.participants, userId);
    await tx.updatePreference(routineId, userId, {
      ...(patch.alarm_mode !== undefined ? { alarmMode: patch.alarm_mode } : {}),
      ...(patch.courtesy_push !== undefined ? { courtesyPush: patch.courtesy_push } : {}),
    });
    const refreshed = await tx.getRoutine(routineId);
    if (!refreshed) throw new RoutinesDomainError("not_found", "Routine not found");
    return routineView(refreshed, userId, now);
  });
}

export async function todayOccurrences(
  deps: RoutinesDeps,
  userId: string,
  query: { date?: string } = {},
): Promise<{ date: string; occurrences: OccurrenceView[] }> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  const now = nowIso(deps);
  const profileTz = await repo.profileTimezone(userId);
  const fallbackTz = await repo.instanceTimezone();
  const callerTz = profileTz && isValidTimeZone(profileTz) ? profileTz : fallbackTz;
  const date = query.date ? requireCalendarDate(query.date, "date") : localDate(now, callerTz);
  const routines = await repo.listRoutinesForUser(userId);
  const names = await repo.profileNames(
    routines.flatMap((routine) =>
      routine.participants.map((participant) => participant.userId).filter((id): id is string => id !== null),
    ),
  );

  interface TodayItem {
    sortKey: string;
    routine: StoredRoutine;
    occurrence: StoredOccurrence | null;
    time: string;
    scheduledAt: string;
    personState: Awaited<ReturnType<typeof repo.getPersonState>>;
  }
  const items: TodayItem[] = [];
  for (const routine of routines) {
    if (routine.pausedAt !== null) continue;
    const projected = projectDay(routine, date);
    const rows = await repo.listOccurrencesOnDate(routine.id, date);
    const byTime = occurrencesByIdentity(rows);
    const seen = new Set<string>();
    for (const take of projected) {
      seen.add(take.time);
      const occurrence = byTime.get(`${date}|${take.time}`) ?? null;
      items.push({
        sortKey: take.scheduledAt,
        routine,
        occurrence,
        time: take.time,
        scheduledAt: take.scheduledAt,
        personState: occurrence
          ? await repo.getPersonState(occurrence.id, userId)
          : { snoozeCount: 0, snoozedUntil: null, dismissedAt: null },
      });
    }
    for (const row of rows) {
      if (seen.has(row.time)) continue;
      items.push({
        sortKey: row.scheduledAt,
        routine,
        occurrence: row,
        time: row.time,
        scheduledAt: row.scheduledAt,
        personState: await repo.getPersonState(row.id, userId),
      });
    }
  }
  items.sort((a, b) =>
    a.sortKey === b.sortKey
      ? a.routine.title === b.routine.title
        ? a.routine.id.localeCompare(b.routine.id)
        : a.routine.title.localeCompare(b.routine.title)
      : a.sortKey.localeCompare(b.sortKey),
  );
  const occurrences = items.map((item) =>
    occurrenceView({
      routine: item.routine,
      occurrence: item.occurrence,
      date,
      time: item.time,
      scheduledAt: item.scheduledAt,
      resolvedByName: item.occurrence?.resolvedBy
        ? (names.get(item.occurrence.resolvedBy) ?? null)
        : null,
      personState: item.personState,
    }),
  );
  return { date, occurrences };
}

export async function routineOccurrencesRange(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
  query: OccurrencesRangeQuery,
): Promise<{ occurrences: OccurrenceView[] }> {
  const repo = deps.repository;
  const routine = await loadAccessibleRoutine(repo, userId, routineId);
  const from = requireDate(query.from, "from");
  const to = requireDate(query.to, "to");
  if (from > to) throw validationError("to", "to must be on or after from");
  const rows = (await repo.listOccurrences(routineId, from)).filter((row) => row.date <= to);
  const names = await repo.profileNames(
    rows.map((row) => row.resolvedBy).filter((id): id is string => id !== null),
  );
  const occurrences: OccurrenceView[] = [];
  for (const row of rows) {
    occurrences.push(
      await occurrenceResultViewWithNames(repo, routine, row, userId, names),
    );
  }
  return { occurrences };
}

async function occurrenceResultViewWithNames(
  repo: RoutinesDeps["repository"],
  routine: StoredRoutine,
  occurrence: StoredOccurrence,
  callerUserId: string,
  names: Map<string, string>,
): Promise<OccurrenceView> {
  const personState = await repo.getPersonState(occurrence.id, callerUserId);
  return occurrenceView({
    routine,
    occurrence,
    resolvedByName: occurrence.resolvedBy ? (names.get(occurrence.resolvedBy) ?? null) : null,
    personState,
  });
}

export async function routineHistory(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
  query: { cursor?: string; limit?: number },
): Promise<{ history: HistoryEntryView[]; nextCursor: string | null }> {
  const repo = deps.repository;
  await loadAccessibleRoutine(repo, userId, routineId);
  const limit = query.limit ?? 20;
  const cursor = query.cursor ? decodeCursor(query.cursor) : null;
  const rows = await repo.listHistory(routineId, { cursor, limit: limit + 1 });
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const names = await repo.profileNames(
    page.map((row) => row.actorId).filter((id): id is string => id !== null),
  );
  return {
    history: page.map((row) =>
      historyEntryView(row, row.actorId ? (names.get(row.actorId) ?? null) : null),
    ),
    nextCursor: hasMore ? encodeCursor(page[page.length - 1]!) : null,
  };
}

export async function participantCandidates(
  deps: RoutinesDeps,
  userId: string,
  query: { q?: string } = {},
): Promise<{ candidates: ParticipantCandidateView[] }> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  const q = query.q ?? "";
  if (q.length > 80) throw validationError("q", "search is too long");
  return { candidates: await repo.participantCandidates(q) };
}

export function routineCategories(locale: string | null | undefined) {
  return localizedCatalogue(normalizeRoutineLocale(locale));
}

export { ROUTINE_LOCALES };
export type { RoutineDetailView };
