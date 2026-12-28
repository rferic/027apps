import { categoryLabel, type RoutineLocale } from "../catalogue";
import { localDate } from "../domain/datetime";
import type { OccurrenceRecord, PersonState, RoutineSettings } from "../types";
import { DEFAULT_ROUTINE_SETTINGS, EMPTY_PERSON_STATE } from "../types";
import { projectDay } from "../domain/projection";
import { scheduledInstant } from "../domain/scheduled-instant";
import type { StoredOccurrence, StoredRoutine } from "../usecases/ports";
import type {
  HistoryEntryView,
  NextOccurrenceView,
  OccurrenceMyStateView,
  OccurrenceView,
  RoutineDetailView,
  RoutineState,
  RoutineTodayCounts,
  RoutineView,
} from "./types";

export function routineState(routine: StoredRoutine, now: string): RoutineState {
  if (routine.pausedAt !== null) return "paused";
  const today = localDate(now, routine.tz);
  if (routine.endDate !== null && routine.endDate < today) return "finished";
  return "active";
}

export function participantToView(participant: StoredRoutine["participants"][number]) {
  return {
    userId: participant.userId,
    displayName: participant.displayName,
    isCreator: participant.isCreator,
    alarmMode: participant.alarmMode,
    courtesyPush: participant.courtesyPush,
  };
}

export function routineView(routine: StoredRoutine, callerUserId: string, now: string): RoutineView {
  const mine = routine.participants.find((entry) => entry.userId === callerUserId);
  return {
    id: routine.id,
    title: routine.title,
    category: routine.category,
    times: [...routine.times],
    weekdays: [...routine.weekdays],
    startDate: routine.startDate,
    endDate: routine.endDate,
    tz: routine.tz,
    defaultAlarmMode: routine.defaultAlarmMode,
    soundEnabled: routine.soundEnabled,
    vibrateEnabled: routine.vibrateEnabled,
    notes: routine.notes,
    pausedAt: routine.pausedAt,
    state: routineState(routine, now),
    participants: routine.participants.map(participantToView),
    myPreference: {
      alarmMode: mine?.alarmMode ?? "inherit",
      courtesyPush: mine?.courtesyPush ?? true,
    },
    createdBy: routine.createdBy,
    lastEditedBy: routine.lastEditedBy,
    lastEditedAt: routine.lastEditedAt,
    createdAt: routine.createdAt,
    updatedAt: routine.updatedAt,
  };
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const value = new Date(Date.UTC(year, month - 1, day + days));
  return value.toISOString().slice(0, 10);
}

function weekdayOf(date: string): number {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return dayOfWeek === 0 ? 7 : dayOfWeek;
}

export function nextOccurrenceFor(
  routine: StoredRoutine,
  now: string,
): NextOccurrenceView | null {
  if (routine.pausedAt !== null) return null;
  const today = localDate(now, routine.tz);
  if (routine.endDate !== null && routine.endDate < today) return null;
  const start = routine.startDate > today ? routine.startDate : today;
  const nowMs = Date.parse(now);
  for (let offset = 0; offset <= 7; offset += 1) {
    const date = addDays(start, offset);
    if (routine.endDate !== null && date > routine.endDate) break;
    if (!routine.weekdays.includes(weekdayOf(date))) continue;
    for (const time of routine.times) {
      const scheduledAt = scheduledInstant(date, time, routine.tz);
      if (date === today && Date.parse(scheduledAt) < nowMs) continue;
      return { date, time, scheduledAt };
    }
  }
  return null;
}

export function todayCountsFor(
  routine: StoredRoutine,
  occurrencesOnDate: readonly StoredOccurrence[],
  now: string,
): RoutineTodayCounts {
  const date = localDate(now, routine.tz);
  const projected = projectDay(routine, date);
  const rows = new Map<string, OccurrenceRecord>();
  for (const row of occurrencesOnDate) {
    if (row.date === date) rows.set(row.time, row);
  }
  const times = new Set<string>([...projected.map((take) => take.time), ...rows.keys()]);
  const counts: RoutineTodayCounts = { total: 0, done: 0, skipped: 0, missed: 0, pending: 0 };
  for (const time of times) {
    counts.total += 1;
    const state = rows.get(time)?.state ?? "pending";
    counts[state] += 1;
  }
  return counts;
}

export function routineDetailView(
  routine: StoredRoutine,
  callerUserId: string,
  now: string,
  occurrencesOnDate: readonly StoredOccurrence[],
): RoutineDetailView {
  return {
    ...routineView(routine, callerUserId, now),
    nextOccurrence: nextOccurrenceFor(routine, now),
    today: todayCountsFor(routine, occurrencesOnDate, now),
  };
}

export function personStateResource(state: PersonState): OccurrenceMyStateView {
  return {
    snooze_count: state.snoozeCount,
    snoozed_until: state.snoozedUntil,
    dismissed_at: state.dismissedAt,
  };
}

export function occurrenceView(input: {
  routine: Pick<StoredRoutine, "id" | "title" | "category">;
  occurrence: Pick<OccurrenceRecord, "id" | "date" | "time" | "scheduledAt" | "state" | "resolvedBy" | "resolvedAt"> | null;
  date?: string;
  time?: string;
  scheduledAt?: string;
  resolvedByName?: string | null;
  personState?: PersonState;
}): OccurrenceView {
  const row = input.occurrence;
  const date = row?.date ?? input.date ?? "";
  const time = row?.time ?? input.time ?? "";
  const scheduledAt = row?.scheduledAt ?? input.scheduledAt ?? "";
  return {
    routine_id: input.routine.id,
    title: input.routine.title,
    category: input.routine.category,
    date,
    time,
    scheduled_at: scheduledAt,
    state: row?.state ?? "pending",
    occurrence_id: row?.id ?? null,
    resolved_by: row?.resolvedBy ?? null,
    resolved_by_name: input.resolvedByName ?? null,
    resolved_at: row?.resolvedAt ?? null,
    my: personStateResource(input.personState ?? EMPTY_PERSON_STATE),
  };
}

export function historyEntryView(
  row: {
    id: string;
    routineId: string;
    occurrenceId: string | null;
    occurrenceDate: string;
    scheduledTime: string;
    fromState: HistoryEntryView["from_state"];
    toState: HistoryEntryView["to_state"];
    actorId: string | null;
    source: HistoryEntryView["source"];
    note: string | null;
    createdAt: string;
  },
  actorName: string | null,
): HistoryEntryView {
  return {
    id: row.id,
    routine_id: row.routineId,
    occurrence_id: row.occurrenceId,
    occurrence_date: row.occurrenceDate,
    scheduled_time: row.scheduledTime,
    from_state: row.fromState,
    to_state: row.toState,
    actor_id: row.actorId,
    actor_name: actorName,
    source: row.source,
    note: row.note,
    created_at: row.createdAt,
  };
}

export function localizedCategoryLabel(
  category: RoutineView["category"],
  locale: RoutineLocale,
): string {
  return categoryLabel(category, locale);
}

export type { RoutineSettings };
export const defaultSettings: RoutineSettings = DEFAULT_ROUTINE_SETTINGS;
