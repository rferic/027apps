import { localDate } from "../domain/datetime";
import { RoutinesDomainError } from "../domain/errors";
import {
  correctOccurrence as correctOccurrenceDomain,
  dismissOccurrence as dismissOccurrenceDomain,
  resolveOccurrence as resolveOccurrenceDomain,
  snoozeOccurrence as snoozeOccurrenceDomain,
} from "../domain/occurrences";
import { routineAppliesOn } from "../domain/projection";
import { scheduledInstant } from "../domain/scheduled-instant";
import { personStateResource } from "../resources/views";
import type { OccurrenceMyStateView, OccurrenceView } from "../resources/types";
import type {
  OccurrenceRecord,
  OccurrenceState,
  PersonState,
} from "../types";
import type {
  CorrectOccurrenceInput,
  OccurrenceActionInput,
  ResolveOccurrenceInput,
} from "../schemas/routines";
import {
  assertModuleAccessFor,
  assertTransitionWon,
  courtesyNotices,
  loadAccessibleRoutine,
  nowIso,
  occurrenceResultView,
  requireDate,
  requireTime,
} from "./common";
import type { RoutinesDeps, RoutinesRepository, StoredOccurrence, StoredRoutine } from "./ports";

async function occurrenceForAction(
  tx: RoutinesRepository,
  routine: StoredRoutine,
  date: string,
  time: string,
  today: string,
): Promise<StoredOccurrence> {
  const existing = await tx.getOccurrence(routine.id, date, time);
  if (existing) return existing;
  const expected = routineAppliesOn(routine, date) && routine.times.includes(time);
  if (!expected) {
    throw new RoutinesDomainError("occurrence_not_found", "Occurrence not found", { date, time });
  }
  if (date > today) {
    throw new RoutinesDomainError("occurrence_not_found", "Occurrence is not expected yet", {
      date,
      time,
    });
  }
  return tx.createOccurrence({
    routineId: routine.id,
    date,
    time,
    scheduledAt: scheduledInstant(date, time, routine.tz),
  });
}

async function historyForResult(
  tx: RoutinesRepository,
  routine: StoredRoutine,
  updated: StoredOccurrence,
  result: {
    history: {
      occurrenceDate: string;
      scheduledTime: string;
      fromState: "done" | "skipped" | "missed" | null;
      toState: "done" | "skipped" | "missed";
      actorId: string | null;
      source: "manual" | "correction" | "auto_missed" | "late_sync";
      note: string | null;
      createdAt: string;
    } | null;
  },
): Promise<void> {
  if (!result.history) return;
  const entry = result.history;
  await tx.insertHistory({
    routineId: routine.id,
    occurrenceId: updated.id,
    occurrenceDate: entry.occurrenceDate,
    scheduledTime: entry.scheduledTime,
    fromState: entry.fromState,
    toState: entry.toState,
    actorId: entry.actorId,
    source: entry.source,
    note: entry.note,
    createdAt: entry.createdAt,
  });
}

export async function resolveOccurrence(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
  input: ResolveOccurrenceInput,
): Promise<{ occurrence: OccurrenceView }> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  const date = requireDate(input.date, "date");
  const time = requireTime(input.time, "time");
  const now = nowIso(deps);
  return repo.transaction(async (tx) => {
    const routine = await loadAccessibleRoutine(tx, userId, routineId);
    const settings = await tx.readSettings();
    const today = localDate(now, routine.tz);
    const occurrence = await occurrenceForAction(tx, routine, date, time, today);
    const result = resolveOccurrenceDomain(
      occurrence as OccurrenceRecord,
      {
        state: input.state,
        actorId: userId,
        ...(input.marked_at !== undefined ? { markedAt: input.marked_at } : {}),
      },
      {
        now,
        routineTz: routine.tz,
        settings,
        paused: routine.pausedAt !== null,
      },
    );
    if (!result.changed) {
      return {
        occurrence: await occurrenceResultView(tx, routine, occurrence, userId),
      };
    }
    const updated = await assertTransitionWon(
      tx,
      routineId,
      date,
      time,
      await tx.transitionOccurrence(occurrence.id, occurrence.state, {
        state: result.occurrence.state as "done" | "skipped" | "missed",
        resolvedBy: result.occurrence.resolvedBy,
        resolvedAt: result.occurrence.resolvedAt!,
        updatedAt: now,
      }),
    );
    await historyForResult(tx, routine, updated, result);
    const notices = await courtesyNotices(tx, routine, updated, userId);
    if (notices.length > 0) await tx.enqueueOutbox(notices);
    return {
      occurrence: await occurrenceResultView(tx, routine, updated, userId),
    };
  });
}

export async function correctOccurrence(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
  input: CorrectOccurrenceInput,
): Promise<{ occurrence: OccurrenceView }> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  const date = requireDate(input.date, "date");
  const time = requireTime(input.time, "time");
  const now = nowIso(deps);
  return repo.transaction(async (tx) => {
    const routine = await loadAccessibleRoutine(tx, userId, routineId);
    const today = localDate(now, routine.tz);
    const occurrence = await occurrenceForAction(tx, routine, date, time, today);
    const result = correctOccurrenceDomain(
      occurrence as OccurrenceRecord,
      {
        state: input.state,
        actorId: userId,
        ...(input.note !== undefined ? { note: input.note } : {}),
      },
      { now },
    );
    if (!result.changed) {
      return {
        occurrence: await occurrenceResultView(tx, routine, occurrence, userId),
      };
    }
    const updated = await assertTransitionWon(
      tx,
      routineId,
      date,
      time,
      await tx.transitionOccurrence(occurrence.id, occurrence.state, {
        state: result.occurrence.state as "done" | "skipped" | "missed",
        resolvedBy: result.occurrence.resolvedBy,
        resolvedAt: result.occurrence.resolvedAt!,
        updatedAt: now,
      }),
    );
    await historyForResult(tx, routine, updated, result);
    const notices = await courtesyNotices(tx, routine, updated, userId);
    if (notices.length > 0) await tx.enqueueOutbox(notices);
    return {
      occurrence: await occurrenceResultView(tx, routine, updated, userId),
    };
  });
}

export async function snoozeOccurrence(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
  input: OccurrenceActionInput,
): Promise<{
  occurrence: OccurrenceView;
  my: OccurrenceMyStateView;
  remaining: number;
}> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  const date = requireDate(input.date, "date");
  const time = requireTime(input.time, "time");
  const now = nowIso(deps);
  return repo.transaction(async (tx) => {
    const routine = await loadAccessibleRoutine(tx, userId, routineId);
    const settings = await tx.readSettings();
    const today = localDate(now, routine.tz);
    const occurrence = await occurrenceForAction(tx, routine, date, time, today);
    const current = await tx.getPersonState(occurrence.id, userId);
    const result = snoozeOccurrenceDomain(
      occurrence as OccurrenceRecord,
      current,
      { now, settings, paused: routine.pausedAt !== null },
    );
    const stored = await tx.snoozePersonState({
      occurrenceId: occurrence.id,
      userId,
      max: settings.snoozeMax,
      snoozedUntil: result.personal.snoozedUntil!,
      now,
    });
    if (!stored) {
      throw new RoutinesDomainError("snooze_limit_reached", "Snooze limit reached", {
        snooze_count: settings.snoozeMax,
        snooze_max: settings.snoozeMax,
      });
    }
    return {
      occurrence: await occurrenceResultView(tx, routine, occurrence, userId),
      my: personStateResource(stored.state),
      remaining: stored.remaining,
    };
  });
}

export async function dismissOccurrence(
  deps: RoutinesDeps,
  userId: string,
  routineId: string,
  input: OccurrenceActionInput,
): Promise<{ occurrence: OccurrenceView; my: OccurrenceMyStateView }> {
  const repo = deps.repository;
  await assertModuleAccessFor(repo, userId);
  const date = requireDate(input.date, "date");
  const time = requireTime(input.time, "time");
  const now = nowIso(deps);
  return repo.transaction(async (tx) => {
    const routine = await loadAccessibleRoutine(tx, userId, routineId);
    const today = localDate(now, routine.tz);
    const occurrence = await occurrenceForAction(tx, routine, date, time, today);
    const current = await tx.getPersonState(occurrence.id, userId);
    dismissOccurrenceDomain(occurrence as OccurrenceRecord, current, {
      now,
      paused: routine.pausedAt !== null,
    });
    const stored = await tx.dismissPersonState({
      occurrenceId: occurrence.id,
      userId,
      now,
    });
    return {
      occurrence: await occurrenceResultView(tx, routine, occurrence, userId),
      my: personStateResource(stored.state),
    };
  });
}

export type { OccurrenceState, PersonState };
