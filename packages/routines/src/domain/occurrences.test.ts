import { describe, expect, it } from "vitest";
import {
  DEFAULT_ROUTINE_SETTINGS,
  EMPTY_PERSON_STATE,
  type OccurrenceRecord,
  type PersonState,
  type RoutineSettings,
} from "../types";
import { RoutinesDomainError } from "./errors";
import {
  autoMissOccurrence,
  correctOccurrence,
  dismissOccurrence,
  resolveConcurrently,
  resolveOccurrence,
  snoozeOccurrence,
  type ActionContext,
} from "./occurrences";

const NOW = "2026-04-12T07:05:00.000Z";
const ANA = "user-ana";
const LUIS = "user-luis";

function occurrence(overrides: Partial<OccurrenceRecord> = {}): OccurrenceRecord {
  return {
    id: "occ-1",
    routineId: "routine-1",
    date: "2026-04-12",
    time: "09:00",
    scheduledAt: "2026-04-12T07:00:00.000Z",
    state: "pending",
    resolvedBy: null,
    resolvedAt: null,
    takeNotifiedAt: null,
    ...overrides,
  };
}

function context(overrides: Partial<ActionContext> = {}): ActionContext {
  return {
    now: NOW,
    routineTz: "Europe/Madrid",
    settings: DEFAULT_ROUTINE_SETTINGS,
    paused: false,
    ...overrides,
  };
}

function expectError(run: () => unknown, code: string): RoutinesDomainError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(RoutinesDomainError);
    const domainError = error as RoutinesDomainError;
    expect(domainError.code).toBe(code);
    return domainError;
  }
  throw new Error("expected a RoutinesDomainError");
}

function settings(overrides: Partial<RoutineSettings> = {}): RoutineSettings {
  return { ...DEFAULT_ROUTINE_SETTINGS, ...overrides };
}

describe("resolve", () => {
  it("marks a pending take done manually with actor, moment and manual history", () => {
    const current = occurrence();
    const result = resolveOccurrence(current, { state: "done", actorId: ANA }, context());
    expect(result.changed).toBe(true);
    expect(result.occurrence).toEqual({
      ...current,
      state: "done",
      resolvedBy: ANA,
      resolvedAt: NOW,
    });
    expect(result.history).toEqual({
      routineId: "routine-1",
      occurrenceId: "occ-1",
      occurrenceDate: "2026-04-12",
      scheduledTime: "09:00",
      fromState: null,
      toState: "done",
      actorId: ANA,
      source: "manual",
      note: null,
      createdAt: NOW,
    });
    expect(JSON.parse(JSON.stringify(result.history))).toEqual({
      routineId: "routine-1",
      occurrenceId: "occ-1",
      occurrenceDate: "2026-04-12",
      scheduledTime: "09:00",
      fromState: null,
      toState: "done",
      actorId: ANA,
      source: "manual",
      note: null,
      createdAt: NOW,
    });
    expect(current.state).toBe("pending");
    expect(current.resolvedBy).toBeNull();
  });

  it("marks a pending take skipped", () => {
    const result = resolveOccurrence(occurrence(), { state: "skipped", actorId: ANA }, context());
    expect(result.occurrence.state).toBe("skipped");
    expect(result.occurrence.resolvedBy).toBe(ANA);
    expect(result.history?.toState).toBe("skipped");
    expect(result.history?.source).toBe("manual");
  });

  it("is naturally idempotent for the same target state", () => {
    const closed = occurrence({ state: "done", resolvedBy: ANA, resolvedAt: NOW });
    const result = resolveOccurrence(closed, { state: "done", actorId: LUIS }, context());
    expect(result.changed).toBe(false);
    expect(result.history).toBeNull();
    expect(result.occurrence).toBe(closed);
    expect(result.occurrence.resolvedBy).toBe(ANA);
  });

  it("rejects another closed state with occurrence_closed and the winner details", () => {
    const closed = occurrence({ state: "done", resolvedBy: ANA, resolvedAt: NOW });
    const error = expectError(
      () => resolveOccurrence(closed, { state: "skipped", actorId: LUIS }, context()),
      "occurrence_closed",
    );
    expect(error.details).toEqual({
      state: "done",
      resolved_by: ANA,
      resolved_at: NOW,
    });
  });

  it("rejects a normal resolve on a missed take", () => {
    const missed = occurrence({
      state: "missed",
      resolvedBy: null,
      resolvedAt: "2026-04-12T08:00:00.000Z",
    });
    const error = expectError(
      () => resolveOccurrence(missed, { state: "done", actorId: ANA }, context()),
      "occurrence_closed",
    );
    expect(error.details).toEqual({
      state: "missed",
      resolved_by: null,
      resolved_at: "2026-04-12T08:00:00.000Z",
    });
  });

  it("accepts late_sync on a missed take with marked_at inside the window", () => {
    const missed = occurrence({
      state: "missed",
      resolvedBy: null,
      resolvedAt: "2026-04-12T08:00:00.000Z",
    });
    const markedAt = "2026-04-12T07:08:00.000Z";
    const result = resolveOccurrence(
      missed,
      { state: "done", actorId: LUIS, markedAt },
      context({ now: "2026-04-12T09:30:00.000Z" }),
    );
    expect(result.changed).toBe(true);
    expect(result.occurrence).toMatchObject({
      state: "done",
      resolvedBy: LUIS,
      resolvedAt: markedAt,
    });
    expect(result.history).toMatchObject({
      fromState: "missed",
      toState: "done",
      actorId: LUIS,
      source: "late_sync",
      note: null,
      createdAt: "2026-04-12T09:30:00.000Z",
    });
    expect(JSON.parse(JSON.stringify(result.history))).toEqual({
      routineId: "routine-1",
      occurrenceId: "occ-1",
      occurrenceDate: "2026-04-12",
      scheduledTime: "09:00",
      fromState: "missed",
      toState: "done",
      actorId: LUIS,
      source: "late_sync",
      note: null,
      createdAt: "2026-04-12T09:30:00.000Z",
    });
  });

  it("rejects late_sync on a missed take outside the window or after 7 days", () => {
    const missed = occurrence({
      state: "missed",
      resolvedBy: null,
      resolvedAt: "2026-04-12T08:00:00.000Z",
    });
    const late = context({ now: "2026-04-12T09:30:00.000Z" });
    expectError(
      () =>
        resolveOccurrence(
          missed,
          { state: "done", actorId: ANA, markedAt: "2026-04-12T08:00:00.001Z" },
          late,
        ),
      "occurrence_closed",
    );
    expectError(
      () =>
        resolveOccurrence(
          missed,
          { state: "skipped", actorId: ANA, markedAt: "2026-04-12T06:54:59.999Z" },
          late,
        ),
      "occurrence_closed",
    );
    const old = occurrence({
      date: "2026-04-01",
      scheduledAt: "2026-04-01T07:00:00.000Z",
      state: "missed",
      resolvedAt: "2026-04-01T08:00:00.000Z",
    });
    expectError(
      () =>
        resolveOccurrence(
          old,
          { state: "done", actorId: ANA, markedAt: "2026-04-04T07:05:00.000Z" },
          late,
        ),
      "occurrence_closed",
    );
    expectError(
      () =>
        resolveOccurrence(
          missed,
          { state: "done", actorId: ANA, markedAt: "not-an-instant" },
          late,
        ),
      "validation_failed",
    );
  });

  it("accepts an offline mark on a pending take as late_sync with resolved_at = marked_at", () => {
    const markedAt = "2026-04-12T06:56:00.000Z";
    const result = resolveOccurrence(
      occurrence(),
      { state: "done", actorId: ANA, markedAt },
      context({ now: "2026-04-12T07:30:00.000Z" }),
    );
    expect(result.occurrence.resolvedAt).toBe(markedAt);
    expect(result.history).toMatchObject({
      fromState: null,
      toState: "done",
      actorId: ANA,
      source: "late_sync",
      note: null,
    });
  });

  it("enforces the marked_at window boundaries for a pending take", () => {
    const later = context({ now: "2026-04-12T08:10:00.000Z" });
    const earliest = "2026-04-12T06:55:00.000Z";
    const latest = "2026-04-12T08:00:00.000Z";
    expect(
      resolveOccurrence(occurrence(), { state: "done", actorId: ANA, markedAt: earliest }, later)
        .occurrence.resolvedAt,
    ).toBe(earliest);
    expect(
      resolveOccurrence(occurrence(), { state: "done", actorId: ANA, markedAt: latest }, later)
        .occurrence.resolvedAt,
    ).toBe(latest);
    for (const markedAt of [
      "2026-04-12T06:54:59.999Z",
      "2026-04-12T08:00:00.001Z",
    ]) {
      const error = expectError(
        () => resolveOccurrence(occurrence(), { state: "done", actorId: ANA, markedAt }, later),
        "validation_failed",
      );
      expect(error.details?.field).toBe("markedAt");
    }
  });

  it("rejects a marked_at more than 5 minutes in the future", () => {
    const error = expectError(
      () =>
        resolveOccurrence(
          occurrence(),
          { state: "done", actorId: ANA, markedAt: "2026-04-12T07:01:00.001Z" },
          context({ now: "2026-04-12T06:56:00.000Z" }),
        ),
      "validation_failed",
    );
    expect(error.details?.field).toBe("markedAt");
  });

  it("requires marked_at for a past date and rejects dates beyond 7 days", () => {
    const past = occurrence({
      date: "2026-04-11",
      scheduledAt: "2026-04-11T07:00:00.000Z",
    });
    const error = expectError(
      () => resolveOccurrence(past, { state: "done", actorId: ANA }, context()),
      "validation_failed",
    );
    expect(error.details?.field).toBe("markedAt");
    const lateSync = resolveOccurrence(
      past,
      { state: "skipped", actorId: ANA, markedAt: "2026-04-11T07:05:00.000Z" },
      context({ now: "2026-04-12T07:30:00.000Z" }),
    );
    expect(lateSync.occurrence.resolvedAt).toBe("2026-04-11T07:05:00.000Z");
    expect(lateSync.history?.fromState).toBeNull();
    expect(lateSync.history?.source).toBe("late_sync");

    // Exactly 7 calendar days is still inside the offline grace.
    const sevenDays = occurrence({
      date: "2026-04-05",
      scheduledAt: "2026-04-05T07:00:00.000Z",
    });
    const atLimit = resolveOccurrence(
      sevenDays,
      { state: "done", actorId: ANA, markedAt: "2026-04-05T07:05:00.000Z" },
      context({ now: "2026-04-12T07:30:00.000Z" }),
    );
    expect(atLimit.history?.source).toBe("late_sync");
    const ancient = occurrence({
      date: "2026-04-04",
      scheduledAt: "2026-04-04T07:00:00.000Z",
    });
    expectError(
      () =>
        resolveOccurrence(
          ancient,
          { state: "done", actorId: ANA, markedAt: "2026-04-01T07:05:00.000Z" },
          context({ now: "2026-04-12T07:30:00.000Z" }),
        ),
      "validation_failed",
    );
  });

  it("answers occurrence_not_found for a future date", () => {
    const future = occurrence({
      date: "2026-04-13",
      scheduledAt: "2026-04-13T07:00:00.000Z",
    });
    expectError(
      () => resolveOccurrence(future, { state: "done", actorId: ANA }, context()),
      "occurrence_not_found",
    );
  });

  it("treats the local date in the routine timezone, not UTC", () => {
    // 23:30Z on 11 April is 01:30 on 12 April in Madrid: today is the 12th.
    const todayInMadrid = occurrence();
    const result = resolveOccurrence(
      todayInMadrid,
      { state: "done", actorId: ANA },
      context({ now: "2026-04-11T23:30:00.000Z" }),
    );
    expect(result.changed).toBe(true);
    // 22:30Z on 12 April is 00:30 on 13 April in Madrid: the 12th is past.
    expectError(
      () =>
        resolveOccurrence(
          occurrence(),
          { state: "done", actorId: ANA },
          context({ now: "2026-04-12T22:30:00.000Z" }),
        ),
      "validation_failed",
    );
  });

  it("rejects invalid inputs, a paused routine and missing actors", () => {
    expectError(
      () =>
        resolveOccurrence(
          occurrence(),
          { state: "missed" as never, actorId: ANA },
          context(),
        ),
      "validation_failed",
    );
    expectError(
      () => resolveOccurrence(occurrence(), { state: "done", actorId: " " }, context()),
      "validation_failed",
    );
    const pausedError = expectError(
      () =>
        resolveOccurrence(
          occurrence(),
          { state: "done", actorId: ANA },
          context({ paused: true }),
        ),
      "routine_paused",
    );
    expect(pausedError.message.length).toBeGreaterThan(0);
  });
});

describe("resolveConcurrently", () => {
  it("gives the first mark the win and the loser occurrence_closed with the winner state", () => {
    const first = { state: "done" as const, actorId: ANA };
    const second = { state: "skipped" as const, actorId: LUIS };
    const { outcome, loserError } = resolveConcurrently(
      occurrence(),
      first,
      second,
      context(),
    );
    expect(outcome.changed).toBe(true);
    expect(outcome.occurrence.state).toBe("done");
    expect(outcome.occurrence.resolvedBy).toBe(ANA);
    expect(loserError).toBeInstanceOf(RoutinesDomainError);
    expect(loserError?.code).toBe("occurrence_closed");
    expect(loserError?.details).toEqual({
      state: "done",
      resolved_by: ANA,
      resolved_at: NOW,
    });
  });

  it("treats the same concurrent target as idempotent with no second history", () => {
    const { outcome, loserError } = resolveConcurrently(
      occurrence(),
      { state: "done", actorId: ANA },
      { state: "done", actorId: LUIS },
      context(),
    );
    expect(loserError).toBeNull();
    expect(outcome.occurrence.resolvedBy).toBe(ANA);
    expect(outcome.history).not.toBeNull();
  });
});

describe("correct", () => {
  const correctNow = "2026-04-12T10:00:00.000Z";
  const done = occurrence({ state: "done", resolvedBy: ANA, resolvedAt: NOW });

  it("corrects a done take to skipped with a trimmed note and audited history", () => {
    const result = correctOccurrence(
      done,
      { state: "skipped", actorId: LUIS, note: "  was not taken  " },
      { now: correctNow },
    );
    expect(result.changed).toBe(true);
    expect(result.occurrence).toMatchObject({
      state: "skipped",
      resolvedBy: LUIS,
      resolvedAt: correctNow,
    });
    expect(result.history).toEqual({
      routineId: "routine-1",
      occurrenceId: "occ-1",
      occurrenceDate: "2026-04-12",
      scheduledTime: "09:00",
      fromState: "done",
      toState: "skipped",
      actorId: LUIS,
      source: "correction",
      note: "was not taken",
      createdAt: correctNow,
    });
    expect(JSON.parse(JSON.stringify(result.history))).toMatchObject({
      fromState: "done",
      toState: "skipped",
      actorId: LUIS,
      source: "correction",
      note: "was not taken",
    });
  });

  it("corrects to missed with no resolver and the corrector as audit actor", () => {
    const result = correctOccurrence(
      done,
      { state: "missed", actorId: LUIS },
      { now: correctNow },
    );
    expect(result.occurrence.resolvedBy).toBeNull();
    expect(result.occurrence.resolvedAt).toBe(correctNow);
    expect(result.history).toMatchObject({
      fromState: "done",
      toState: "missed",
      actorId: LUIS,
      source: "correction",
      note: null,
    });
  });

  it("corrects a missed take to done or skipped with the caller as actor", () => {
    const missed = occurrence({
      state: "missed",
      resolvedBy: null,
      resolvedAt: "2026-04-12T08:00:00.000Z",
    });
    for (const state of ["done", "skipped"] as const) {
      const result = correctOccurrence(missed, { state, actorId: ANA }, { now: correctNow });
      expect(result.occurrence).toMatchObject({
        state,
        resolvedBy: ANA,
        resolvedAt: correctNow,
      });
      expect(result.history).toMatchObject({ fromState: "missed", toState: state });
    }
  });

  it("is idempotent when the target equals the current state", () => {
    const result = correctOccurrence(
      done,
      { state: "done", actorId: LUIS, note: "ignored" },
      { now: correctNow },
    );
    expect(result.changed).toBe(false);
    expect(result.history).toBeNull();
    expect(result.occurrence).toBe(done);
  });

  it("rejects pending takes with occurrence_open", () => {
    const error = expectError(
      () =>
        correctOccurrence(
          occurrence(),
          { state: "done", actorId: ANA },
          { now: correctNow },
        ),
      "occurrence_open",
    );
    expect(error.details?.state).toBe("pending");
  });

  it("validates the note (1..280) and the target state", () => {
    expect(
      correctOccurrence(
        done,
        { state: "skipped", actorId: ANA, note: "a".repeat(280) },
        { now: correctNow },
      ).history?.note,
    ).toHaveLength(280);
    for (const note of ["", "   ", "a".repeat(281), 12 as never]) {
      const error = expectError(
        () =>
          correctOccurrence(
            done,
            { state: "skipped", actorId: ANA, note },
            { now: correctNow },
          ),
        "validation_failed",
      );
      expect(error.details?.field).toBe("note");
    }
    expectError(
      () =>
        correctOccurrence(
          done,
          { state: "pending" as never, actorId: ANA },
          { now: correctNow },
        ),
      "validation_failed",
    );
    expectError(
      () => correctOccurrence(done, { state: "done", actorId: "" }, { now: correctNow }),
      "validation_failed",
    );
  });
});

describe("autoMissOccurrence", () => {
  it("marks pending as missed exactly at scheduled_at + missed_after_minutes", () => {
    expect(
      autoMissOccurrence(occurrence(), { now: "2026-04-12T07:59:59.999Z" }),
    ).toBeNull();
    const result = autoMissOccurrence(occurrence(), { now: "2026-04-12T08:00:00.000Z" });
    expect(result).not.toBeNull();
    expect(result?.changed).toBe(true);
    expect(result?.occurrence).toMatchObject({
      state: "missed",
      resolvedBy: null,
      resolvedAt: "2026-04-12T08:00:00.000Z",
    });
    expect(result?.history).toEqual({
      routineId: "routine-1",
      occurrenceId: "occ-1",
      occurrenceDate: "2026-04-12",
      scheduledTime: "09:00",
      fromState: null,
      toState: "missed",
      actorId: null,
      source: "auto_missed",
      note: null,
      createdAt: "2026-04-12T08:00:00.000Z",
    });
    expect(JSON.parse(JSON.stringify(result?.history))).toMatchObject({
      fromState: null,
      toState: "missed",
      actorId: null,
      source: "auto_missed",
      note: null,
    });
  });

  it("honours a custom window and leaves closed takes alone", () => {
    const custom = autoMissOccurrence(
      occurrence(),
      { now: "2026-04-12T07:30:00.000Z", settings: settings({ missedAfterMinutes: 30 }) },
    );
    expect(custom?.occurrence.resolvedAt).toBe("2026-04-12T07:30:00.000Z");
    expect(
      autoMissOccurrence(
        occurrence({ state: "done", resolvedBy: ANA, resolvedAt: NOW }),
        { now: "2026-04-12T09:00:00.000Z" },
      ),
    ).toBeNull();
    expect(
      autoMissOccurrence(
        occurrence({ state: "missed", resolvedAt: "2026-04-12T08:00:00.000Z" }),
        { now: "2026-04-12T09:00:00.000Z" },
      ),
    ).toBeNull();
  });
});

describe("snooze", () => {
  const pending = occurrence();

  it("adds snooze_count, sets snoozed_until and reports the remaining count", () => {
    const result = snoozeOccurrence(pending, EMPTY_PERSON_STATE, context());
    expect(result.changed).toBe(true);
    expect(result.occurrence).toBe(pending);
    expect(result.occurrence.state).toBe("pending");
    expect(result.personal).toEqual({
      snoozeCount: 1,
      snoozedUntil: "2026-04-12T07:15:00.000Z",
      dismissedAt: null,
    });
    expect(result.remaining).toBe(2);

    const second = snoozeOccurrence(pending, result.personal, context());
    expect(second.personal.snoozeCount).toBe(2);
    expect(second.remaining).toBe(1);

    const third = snoozeOccurrence(pending, second.personal, context());
    expect(third.personal.snoozeCount).toBe(3);
    expect(third.remaining).toBe(0);
  });

  it("stops at snooze_max with snooze_limit_reached", () => {
    const maxed: PersonState = {
      snoozeCount: 3,
      snoozedUntil: "2026-04-12T07:15:00.000Z",
      dismissedAt: null,
    };
    const error = expectError(
      () => snoozeOccurrence(pending, maxed, context()),
      "snooze_limit_reached",
    );
    expect(error.details).toEqual({ snooze_count: 3, snooze_max: 3 });
  });

  it("honours custom snooze minutes and max", () => {
    const custom = context({ settings: settings({ snoozeMinutes: 15, snoozeMax: 2 }) });
    const first = snoozeOccurrence(pending, EMPTY_PERSON_STATE, custom);
    expect(first.personal.snoozedUntil).toBe("2026-04-12T07:20:00.000Z");
    expect(first.remaining).toBe(1);
    const second = snoozeOccurrence(pending, first.personal, custom);
    expect(second.remaining).toBe(0);
    expectError(() => snoozeOccurrence(pending, second.personal, custom), "snooze_limit_reached");
  });

  it("rejects closed takes with occurrence_closed and paused routines with routine_paused", () => {
    const done = occurrence({ state: "done", resolvedBy: ANA, resolvedAt: NOW });
    const closed = expectError(
      () => snoozeOccurrence(done, EMPTY_PERSON_STATE, context()),
      "occurrence_closed",
    );
    expect(closed.details).toEqual({
      state: "done",
      resolved_by: ANA,
      resolved_at: NOW,
    });
    expectError(
      () => snoozeOccurrence(pending, EMPTY_PERSON_STATE, context({ paused: true })),
      "routine_paused",
    );
  });
});

describe("dismiss", () => {
  const pending = occurrence();

  it("sets dismissed_at for the person and leaves the global take pending", () => {
    const result = dismissOccurrence(pending, EMPTY_PERSON_STATE, context());
    expect(result.changed).toBe(true);
    expect(result.occurrence).toBe(pending);
    expect(result.occurrence.state).toBe("pending");
    expect(result.occurrence.resolvedAt).toBeNull();
    expect(result.personal).toEqual({
      snoozeCount: 0,
      snoozedUntil: null,
      dismissedAt: NOW,
    });
  });

  it("is idempotent once dismissed and preserves the first moment", () => {
    const already: PersonState = {
      snoozeCount: 1,
      snoozedUntil: "2026-04-12T07:15:00.000Z",
      dismissedAt: "2026-04-12T07:01:00.000Z",
    };
    const result = dismissOccurrence(pending, already, context());
    expect(result.changed).toBe(false);
    expect(result.personal).toBe(already);
    expect(result.personal.dismissedAt).toBe("2026-04-12T07:01:00.000Z");
  });

  it("rejects closed takes and paused routines", () => {
    const skipped = occurrence({ state: "skipped", resolvedBy: LUIS, resolvedAt: NOW });
    expectError(
      () => dismissOccurrence(skipped, EMPTY_PERSON_STATE, context()),
      "occurrence_closed",
    );
    expectError(
      () => dismissOccurrence(pending, EMPTY_PERSON_STATE, context({ paused: true })),
      "routine_paused",
    );
  });
});
