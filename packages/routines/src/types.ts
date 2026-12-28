/**
 * Shared Routines domain types (T03). They are camelCase at the domain
 * boundary; the service layer (T04) maps them to the SQL columns.
 */

import type { RoutineCategoryKey } from "./catalogue";

export type AlarmMode = "full_screen" | "notification" | "none";
export type ParticipantAlarmMode = "inherit" | AlarmMode;

export type OccurrenceState = "done" | "skipped" | "missed";
export type OccurrenceStatus = "pending" | OccurrenceState;

export type HistorySource = "manual" | "correction" | "auto_missed" | "late_sync";

export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const ALL_WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7];

export interface RoutineSettings {
  defaultAlarmMode: AlarmMode;
  snoozeMinutes: number;
  snoozeMax: number;
  missedAfterMinutes: number;
  maxTimesPerRoutine: number;
}

/** The owner's numbers are the setting defaults (DT12). */
export const DEFAULT_ROUTINE_SETTINGS: RoutineSettings = {
  defaultAlarmMode: "full_screen",
  snoozeMinutes: 10,
  snoozeMax: 3,
  missedAfterMinutes: 60,
  maxTimesPerRoutine: 12,
};

/** Complete routine fields validated by create/update. */
export interface RoutineInput {
  title: string;
  times: string[];
  weekdays: number[];
  startDate: string;
  endDate: string | null;
  category: RoutineCategoryKey;
  notes: string | null;
  defaultAlarmMode: AlarmMode;
  soundEnabled: boolean;
  vibrateEnabled: boolean;
}

/** A persisted routine with its identity, frozen timezone and pause state. */
export interface RoutineDefinition extends RoutineInput {
  id: string;
  tz: string;
  pausedAt: string | null;
}

export interface RoutineParticipant {
  userId: string | null;
  isCreator: boolean;
  alarmMode: ParticipantAlarmMode;
  courtesyPush: boolean;
}

/** A materialised occurrence row, or a projected take with `id: null`. */
export interface OccurrenceRecord {
  id: string | null;
  routineId: string;
  date: string;
  time: string;
  scheduledAt: string;
  state: OccurrenceStatus;
  resolvedBy: string | null;
  resolvedAt: string | null;
  takeNotifiedAt: string | null;
}

export interface PersonState {
  snoozeCount: number;
  snoozedUntil: string | null;
  dismissedAt: string | null;
}

export const EMPTY_PERSON_STATE: Readonly<PersonState> = {
  snoozeCount: 0,
  snoozedUntil: null,
  dismissedAt: null,
};

export interface ProjectedOccurrence {
  routineId: string;
  date: string;
  time: string;
  scheduledAt: string;
}

export interface OccurrenceHistoryEntry {
  routineId: string;
  occurrenceId: string | null;
  occurrenceDate: string;
  scheduledTime: string;
  fromState: OccurrenceState | null;
  toState: OccurrenceState;
  actorId: string | null;
  source: HistorySource;
  note: string | null;
  createdAt: string;
}

export interface OccurrenceActionResult {
  occurrence: OccurrenceRecord;
  history: OccurrenceHistoryEntry | null;
  changed: boolean;
}

export interface SnoozeResult {
  occurrence: OccurrenceRecord;
  personal: PersonState;
  remaining: number;
  changed: boolean;
}

export interface DismissResult {
  occurrence: OccurrenceRecord;
  personal: PersonState;
  changed: boolean;
}
