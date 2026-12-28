import type {
  HistorySource,
  OccurrenceRecord,
  OccurrenceStatus,
  ParticipantAlarmMode,
  PersonState,
  RoutineInput,
  RoutineParticipant,
  RoutineSettings,
} from "../types";

export const ROUTINES_MODULE_KEY = "routines";

export interface StoredParticipant extends RoutineParticipant {
  displayName: string | null;
}

export interface StoredRoutine extends RoutineInput {
  id: string;
  tz: string;
  pausedAt: string | null;
  createdBy: string | null;
  lastEditedBy: string | null;
  lastEditedAt: string | null;
  createdAt: string;
  updatedAt: string;
  participants: StoredParticipant[];
}

export interface StoredOccurrence extends OccurrenceRecord {
  id: string;
}

export interface HistoryRow {
  id: string;
  routineId: string;
  occurrenceId: string | null;
  occurrenceDate: string;
  scheduledTime: string;
  fromState: "done" | "skipped" | "missed" | null;
  toState: "done" | "skipped" | "missed";
  actorId: string | null;
  source: HistorySource;
  note: string | null;
  createdAt: string;
}

export interface HistoryCursor {
  createdAt: string;
  id: string;
}

export interface NewHistoryRow {
  routineId: string;
  occurrenceId: string | null;
  occurrenceDate: string;
  scheduledTime: string;
  fromState: "done" | "skipped" | "missed" | null;
  toState: "done" | "skipped" | "missed";
  actorId: string | null;
  source: HistorySource;
  note: string | null;
  createdAt: string;
}

export interface OutboxNotice {
  type: "routines.courtesy";
  target: "user";
  subjectId: string;
  moduleKey: typeof ROUTINES_MODULE_KEY;
  notify: ["push"];
  resource: {
    routine_id: string;
    title: string;
    date: string;
    time: string;
    state: "done" | "skipped";
    actor_name: string;
  };
}

export interface PersonStateSnapshot {
  snoozeCount: number;
  snoozedUntil: string | null;
  dismissedAt: string | null;
}

export interface SnoozePersonStateInput {
  occurrenceId: string;
  userId: string;
  max: number;
  snoozedUntil: string;
  now: string;
}

export interface DismissPersonStateInput {
  occurrenceId: string;
  userId: string;
  now: string;
}

export interface ParticipantCandidate {
  id: string;
  displayName: string;
}

/** Application port: every persistence and side effect the use cases need. */
export interface RoutinesRepository {
  transaction<T>(fn: (repository: RoutinesRepository) => Promise<T>): Promise<T>;
  hasModuleAccess(userId: string): Promise<boolean>;
  profileTimezone(userId: string): Promise<string | null>;
  instanceTimezone(): Promise<string>;
  readSettings(): Promise<RoutineSettings>;
  getRoutine(id: string): Promise<StoredRoutine | null>;
  listRoutinesForUser(userId: string): Promise<StoredRoutine[]>;
  createRoutine(data: {
    input: RoutineInput;
    tz: string;
    createdBy: string;
    now: string;
  }): Promise<StoredRoutine>;
  updateRoutine(id: string, input: RoutineInput, editedBy: string, now: string): Promise<void>;
  setPausedAt(id: string, pausedAt: string | null, editedBy: string, now: string): Promise<void>;
  touchEdited(id: string, editedBy: string, now: string): Promise<void>;
  deleteRoutine(id: string): Promise<void>;
  addParticipant(routineId: string, userId: string, now: string): Promise<void>;
  removeParticipant(routineId: string, userId: string): Promise<void>;
  updatePreference(
    routineId: string,
    userId: string,
    patch: { alarmMode?: ParticipantAlarmMode; courtesyPush?: boolean },
  ): Promise<void>;
  leaveRoutine(routineId: string, userId: string, editedBy: string, now: string): Promise<void>;
  listOccurrences(routineId: string, fromDate?: string): Promise<StoredOccurrence[]>;
  listOccurrencesOnDate(routineId: string, date: string): Promise<StoredOccurrence[]>;
  getOccurrence(routineId: string, date: string, time: string): Promise<StoredOccurrence | null>;
  getOccurrenceById(id: string): Promise<StoredOccurrence | null>;
  createOccurrence(input: {
    routineId: string;
    date: string;
    time: string;
    scheduledAt: string;
  }): Promise<StoredOccurrence>;
  transitionOccurrence(
    id: string,
    expectedState: OccurrenceStatus,
    next: {
      state: "done" | "skipped" | "missed";
      resolvedBy: string | null;
      resolvedAt: string;
      updatedAt: string;
    },
  ): Promise<StoredOccurrence | null>;
  deleteOccurrences(ids: readonly string[]): Promise<void>;
  insertHistory(entry: NewHistoryRow): Promise<void>;
  listHistory(
    routineId: string,
    options: { cursor: HistoryCursor | null; limit: number },
  ): Promise<HistoryRow[]>;
  getPersonState(occurrenceId: string, userId: string): Promise<PersonState>;
  snoozePersonState(
    input: SnoozePersonStateInput,
  ): Promise<{ state: PersonState; remaining: number } | null>;
  dismissPersonState(
    input: DismissPersonStateInput,
  ): Promise<{ state: PersonState; changed: boolean }>;
  profileDisplayName(userId: string): Promise<string | null>;
  profileNames(userIds: readonly string[]): Promise<Map<string, string>>;
  participantCandidates(query: string): Promise<ParticipantCandidate[]>;
  enqueueOutbox(notices: readonly OutboxNotice[]): Promise<void>;
}

export interface RoutinesDeps {
  repository: RoutinesRepository;
  /** Injected clock for deterministic tests; production uses the system clock. */
  now?: () => Date;
}
