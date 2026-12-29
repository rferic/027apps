import { DEFAULT_ROUTINE_SETTINGS, EMPTY_PERSON_STATE } from "../types";
import type {
  OccurrenceRecord,
  PersonState,
  RoutineInput,
  RoutineSettings,
} from "../types";
import type {
  HistoryCursor,
  HistoryRow,
  NewHistoryRow,
  OutboxNotice,
  ParticipantCandidate,
  RoutinesRepository,
  StoredOccurrence,
  StoredParticipant,
  StoredRoutine,
} from "../usecases/ports";

export interface MemoryProfile {
  id: string;
  displayName: string;
  timezone?: string;
  hasModuleAccess?: boolean;
}

interface StoredPersonState extends PersonState {
  occurrenceId: string;
  userId: string;
}

interface MemorySnapshot {
  routines: Map<string, StoredRoutine>;
  occurrences: Map<string, StoredOccurrence>;
  history: HistoryRow[];
  personStates: StoredPersonState[];
  outbox: OutboxNotice[];
  counter: number;
}

/**
 * In-memory implementation of the Routines application port, used by the
 * package's use case tests (no database). It mirrors the Postgres contract:
 * transactional rollback, atomic snooze cap, history cursor and outbox
 * recording.
 */
export class MemoryRoutinesRepository implements RoutinesRepository {
  readonly profiles = new Map<string, MemoryProfile>();
  settings: RoutineSettings = { ...DEFAULT_ROUTINE_SETTINGS };
  instanceTz = "UTC";
  readonly routines = new Map<string, StoredRoutine>();
  readonly occurrences = new Map<string, StoredOccurrence>();
  history: HistoryRow[] = [];
  personStates: StoredPersonState[] = [];
  outbox: OutboxNotice[] = [];
  private counter = 0;

  constructor(profiles: readonly MemoryProfile[] = []) {
    for (const profile of profiles) this.profiles.set(profile.id, { ...profile });
  }

  seedProfile(profile: MemoryProfile): void {
    this.profiles.set(profile.id, { ...profile });
  }

  private nextId(): string {
    this.counter += 1;
    return `00000000-0000-4000-8000-${String(this.counter).padStart(12, "0")}`;
  }

  async transaction<T>(fn: (repository: RoutinesRepository) => Promise<T>): Promise<T> {
    const snapshot: MemorySnapshot = {
      routines: new Map(
        [...this.routines.entries()].map(([id, routine]) => [id, structuredClone(routine)]),
      ),
      occurrences: new Map(
        [...this.occurrences.entries()].map(([id, row]) => [id, structuredClone(row)]),
      ),
      history: structuredClone(this.history),
      personStates: structuredClone(this.personStates),
      outbox: structuredClone(this.outbox),
      counter: this.counter,
    };
    try {
      return await fn(this);
    } catch (error) {
      this.routines.clear();
      for (const [id, routine] of snapshot.routines) this.routines.set(id, routine);
      this.occurrences.clear();
      for (const [id, row] of snapshot.occurrences) this.occurrences.set(id, row);
      this.history = snapshot.history;
      this.personStates = snapshot.personStates;
      this.outbox = snapshot.outbox;
      this.counter = snapshot.counter;
      throw error;
    }
  }

  async hasModuleAccess(userId: string): Promise<boolean> {
    return this.profiles.get(userId)?.hasModuleAccess === true;
  }

  async profileTimezone(userId: string): Promise<string | null> {
    return this.profiles.get(userId)?.timezone ?? null;
  }

  async instanceTimezone(): Promise<string> {
    return this.instanceTz;
  }

  async readSettings(): Promise<RoutineSettings> {
    return { ...this.settings };
  }

  private enrich(routine: StoredRoutine): StoredRoutine {
    return {
      ...routine,
      times: [...routine.times],
      weekdays: [...routine.weekdays],
      participants: routine.participants.map((participant) => ({
        ...participant,
        displayName: participant.userId
          ? (this.profiles.get(participant.userId)?.displayName ?? null)
          : null,
      })),
    };
  }

  async getRoutine(id: string): Promise<StoredRoutine | null> {
    const routine = this.routines.get(id);
    return routine ? this.enrich(routine) : null;
  }

  async listRoutinesForUser(userId: string): Promise<StoredRoutine[]> {
    return [...this.routines.values()]
      .filter((routine) => routine.participants.some((p) => p.userId === userId))
      .sort((a, b) =>
        a.createdAt === b.createdAt
          ? b.id.localeCompare(a.id)
          : b.createdAt.localeCompare(a.createdAt),
      )
      .map((routine) => this.enrich(routine));
  }

  async createRoutine(data: {
    input: RoutineInput;
    tz: string;
    createdBy: string;
    now: string;
  }): Promise<StoredRoutine> {
    const id = this.nextId();
    const routine: StoredRoutine = {
      ...structuredClone(data.input),
      id,
      tz: data.tz,
      pausedAt: null,
      createdBy: data.createdBy,
      lastEditedBy: data.createdBy,
      lastEditedAt: data.now,
      createdAt: data.now,
      updatedAt: data.now,
      participants: [
        {
          userId: data.createdBy,
          isCreator: true,
          alarmMode: "inherit",
          courtesyPush: true,
          displayName: null,
        },
      ],
    };
    this.routines.set(id, routine);
    return this.enrich(routine);
  }

  async updateRoutine(
    id: string,
    input: RoutineInput,
    editedBy: string,
    now: string,
  ): Promise<void> {
    const routine = this.routines.get(id);
    if (!routine) return;
    Object.assign(routine, structuredClone(input));
    routine.lastEditedBy = editedBy;
    routine.lastEditedAt = now;
    routine.updatedAt = now;
  }

  async setPausedAt(
    id: string,
    pausedAt: string | null,
    editedBy: string,
    now: string,
  ): Promise<void> {
    const routine = this.routines.get(id);
    if (!routine) return;
    routine.pausedAt = pausedAt;
    routine.lastEditedBy = editedBy;
    routine.lastEditedAt = now;
    routine.updatedAt = now;
  }

  async touchEdited(id: string, editedBy: string, now: string): Promise<void> {
    const routine = this.routines.get(id);
    if (!routine) return;
    routine.lastEditedBy = editedBy;
    routine.lastEditedAt = now;
    routine.updatedAt = now;
  }

  async deleteRoutine(id: string): Promise<void> {
    this.routines.delete(id);
    const occurrenceIds = new Set(
      [...this.occurrences.values()]
        .filter((occurrence) => occurrence.routineId === id)
        .map((occurrence) => occurrence.id),
    );
    for (const occurrenceId of occurrenceIds) this.occurrences.delete(occurrenceId);
    this.personStates = this.personStates.filter(
      (state) => !occurrenceIds.has(state.occurrenceId),
    );
    this.history = this.history.filter((row) => row.routineId !== id);
  }

  async addParticipant(routineId: string, userId: string, _now: string): Promise<void> {
    const routine = this.routines.get(routineId);
    if (!routine) return;
    if (routine.participants.some((participant) => participant.userId === userId)) return;
    const participant: StoredParticipant = {
      userId,
      isCreator: false,
      alarmMode: "inherit",
      courtesyPush: true,
      displayName: null,
    };
    routine.participants.push(participant);
  }

  async removeParticipant(routineId: string, userId: string): Promise<void> {
    const routine = this.routines.get(routineId);
    if (!routine) return;
    routine.participants = routine.participants.filter(
      (participant) => participant.userId !== userId,
    );
    const occurrenceIds = new Set(
      [...this.occurrences.values()]
        .filter((occurrence) => occurrence.routineId === routineId)
        .map((occurrence) => occurrence.id),
    );
    this.personStates = this.personStates.filter(
      (state) => !(state.userId === userId && occurrenceIds.has(state.occurrenceId)),
    );
  }

  async updatePreference(
    routineId: string,
    userId: string,
    patch: { alarmMode?: "inherit" | "full_screen" | "notification" | "none"; courtesyPush?: boolean },
  ): Promise<void> {
    const routine = this.routines.get(routineId);
    const participant = routine?.participants.find((entry) => entry.userId === userId);
    if (!participant) return;
    if (patch.alarmMode !== undefined) participant.alarmMode = patch.alarmMode;
    if (patch.courtesyPush !== undefined) participant.courtesyPush = patch.courtesyPush;
  }

  async leaveRoutine(
    routineId: string,
    userId: string,
    editedBy: string,
    now: string,
  ): Promise<void> {
    await this.removeParticipant(routineId, userId);
    await this.touchEdited(routineId, editedBy, now);
  }

  private occurrenceFromRecord(record: OccurrenceRecord): StoredOccurrence {
    return { ...record, id: record.id ?? this.nextId() };
  }

  async listOccurrences(routineId: string, fromDate?: string): Promise<StoredOccurrence[]> {
    return [...this.occurrences.values()]
      .filter(
        (occurrence) =>
          occurrence.routineId === routineId &&
          (fromDate === undefined || occurrence.date >= fromDate),
      )
      .sort((a, b) =>
        a.date === b.date
          ? a.time === b.time
            ? a.id.localeCompare(b.id)
            : a.time.localeCompare(b.time)
          : a.date.localeCompare(b.date),
      )
      .map((occurrence) => ({ ...occurrence }));
  }

  async listOccurrencesOnDate(routineId: string, date: string): Promise<StoredOccurrence[]> {
    return (await this.listOccurrences(routineId, date))
      .filter((occurrence) => occurrence.date === date)
      .map((occurrence) => ({ ...occurrence }));
  }

  async getOccurrence(routineId: string, date: string, time: string): Promise<StoredOccurrence | null> {
    const found = [...this.occurrences.values()].find(
      (occurrence) =>
        occurrence.routineId === routineId &&
        occurrence.date === date &&
        occurrence.time === time,
    );
    return found ? { ...found } : null;
  }

  async getOccurrenceById(id: string): Promise<StoredOccurrence | null> {
    const found = this.occurrences.get(id);
    return found ? { ...found } : null;
  }

  async createOccurrence(input: {
    routineId: string;
    date: string;
    time: string;
    scheduledAt: string;
  }): Promise<StoredOccurrence> {
    const existing = await this.getOccurrence(input.routineId, input.date, input.time);
    if (existing) return existing;
    const occurrence: StoredOccurrence = {
      id: this.nextId(),
      routineId: input.routineId,
      date: input.date,
      time: input.time,
      scheduledAt: input.scheduledAt,
      state: "pending",
      resolvedBy: null,
      resolvedAt: null,
      takeNotifiedAt: null,
    };
    this.occurrences.set(occurrence.id, occurrence);
    return { ...occurrence };
  }

  async transitionOccurrence(
    id: string,
    expectedState: OccurrenceRecord["state"],
    next: {
      state: "done" | "skipped" | "missed";
      resolvedBy: string | null;
      resolvedAt: string;
      updatedAt: string;
    },
  ): Promise<StoredOccurrence | null> {
    const occurrence = this.occurrences.get(id);
    if (!occurrence || occurrence.state !== expectedState) return null;
    occurrence.state = next.state;
    occurrence.resolvedBy = next.resolvedBy;
    occurrence.resolvedAt = next.resolvedAt;
    return { ...occurrence };
  }

  async deleteOccurrences(ids: readonly string[]): Promise<void> {
    const remove = new Set(ids);
    for (const id of remove) {
      this.occurrences.delete(id);
      this.personStates = this.personStates.filter((state) => state.occurrenceId !== id);
    }
  }

  async insertHistory(entry: NewHistoryRow): Promise<void> {
    this.history.push({ id: this.nextId(), ...entry });
  }

  async listHistory(
    routineId: string,
    options: { cursor: HistoryCursor | null; limit: number },
  ): Promise<HistoryRow[]> {
    const rows = this.history
      .filter((row) => row.routineId === routineId)
      .filter((row) => {
        if (!options.cursor) return true;
        if (row.createdAt < options.cursor.createdAt) return true;
        return row.createdAt === options.cursor.createdAt && row.id < options.cursor.id;
      })
      .sort((a, b) =>
        a.createdAt === b.createdAt
          ? b.id.localeCompare(a.id)
          : b.createdAt.localeCompare(a.createdAt),
      )
      .slice(0, options.limit);
    return rows.map((row) => ({ ...row }));
  }

  async getPersonState(occurrenceId: string, userId: string): Promise<PersonState> {
    const found = this.personStates.find(
      (state) => state.occurrenceId === occurrenceId && state.userId === userId,
    );
    return found
      ? {
          snoozeCount: found.snoozeCount,
          snoozedUntil: found.snoozedUntil,
          dismissedAt: found.dismissedAt,
        }
      : { ...EMPTY_PERSON_STATE };
  }

  async snoozePersonState(input: {
    occurrenceId: string;
    userId: string;
    max: number;
    snoozedUntil: string;
    now: string;
  }): Promise<{ state: PersonState; remaining: number } | null> {
    let state = this.personStates.find(
      (entry) => entry.occurrenceId === input.occurrenceId && entry.userId === input.userId,
    );
    if (!state) {
      if (input.max < 1) return null;
      state = {
        occurrenceId: input.occurrenceId,
        userId: input.userId,
        snoozeCount: 0,
        snoozedUntil: null,
        dismissedAt: null,
      };
      this.personStates.push(state);
    }
    if (state.snoozeCount >= input.max) return null;
    state.snoozeCount += 1;
    state.snoozedUntil = input.snoozedUntil;
    return {
      state: {
        snoozeCount: state.snoozeCount,
        snoozedUntil: state.snoozedUntil,
        dismissedAt: state.dismissedAt,
      },
      remaining: input.max - state.snoozeCount,
    };
  }

  async dismissPersonState(input: {
    occurrenceId: string;
    userId: string;
    now: string;
  }): Promise<{ state: PersonState; changed: boolean }> {
    let state = this.personStates.find(
      (entry) => entry.occurrenceId === input.occurrenceId && entry.userId === input.userId,
    );
    if (!state) {
      state = {
        occurrenceId: input.occurrenceId,
        userId: input.userId,
        snoozeCount: 0,
        snoozedUntil: null,
        dismissedAt: null,
      };
      this.personStates.push(state);
    }
    const changed = state.dismissedAt === null;
    if (changed) state.dismissedAt = input.now;
    return {
      state: {
        snoozeCount: state.snoozeCount,
        snoozedUntil: state.snoozedUntil,
        dismissedAt: state.dismissedAt,
      },
      changed,
    };
  }

  async profileDisplayName(userId: string): Promise<string | null> {
    return this.profiles.get(userId)?.displayName ?? null;
  }

  async profileNames(userIds: readonly string[]): Promise<Map<string, string>> {
    const names = new Map<string, string>();
    for (const userId of userIds) {
      const name = this.profiles.get(userId)?.displayName;
      if (name) names.set(userId, name);
    }
    return names;
  }

  async participantCandidates(query: string): Promise<ParticipantCandidate[]> {
    const needle = query.trim().toLowerCase();
    return [...this.profiles.values()]
      .filter((profile) => profile.hasModuleAccess === true)
      .filter((profile) => needle === "" || profile.displayName.toLowerCase().includes(needle))
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
      .slice(0, 100)
      .map((profile) => ({ id: profile.id, displayName: profile.displayName }));
  }

  async enqueueOutbox(notices: readonly OutboxNotice[]): Promise<void> {
    for (const notice of notices) this.outbox.push(structuredClone(notice));
  }
}
