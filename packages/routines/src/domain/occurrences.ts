/**
 * Occurrence state machine (spec §6.2, §6.3, §6.4, §6.7, §6.8). Pure
 * transitions over an occurrence and the caller's personal state:
 *
 * - `resolve`: pending -> done|skipped, natural idempotency and
 *   409 `occurrence_closed` for another state; accepts `markedAt` inside the
 *   take window (5 min before, `missed_after_minutes` after, <= 5 min in the
 *   future, occurrence date at most 7 days old). A missed take resolved with a
 *   valid `markedAt` is `late_sync`; otherwise correcting it is `correct`.
 * - `correct`: closed -> another result, audited as `correction`.
 * - `autoMissOccurrence`: pending -> missed once the grace window passed, the
 *   job's only write.
 * - `snoozeOccurrence` / `dismissOccurrence`: personal, never change the
 *   global state; snooze stops at `snooze_max`.
 */

import {
  DEFAULT_ROUTINE_SETTINGS,
  type DismissResult,
  type OccurrenceActionResult,
  type OccurrenceHistoryEntry,
  type OccurrenceRecord,
  type OccurrenceState,
  type PersonState,
  type RoutineSettings,
  type SnoozeResult,
} from "../types";
import {
  addMinutes,
  daysBetween,
  localDate,
  parseInstant,
  requireLocalTime,
  requireTimeZone,
  toIsoInstant,
  type InstantInput,
} from "./datetime";
import { RoutinesDomainError, validationError } from "./errors";

export interface ActionContext {
  now: InstantInput;
  routineTz: string;
  settings?: RoutineSettings;
  paused?: boolean;
}

export interface ResolveInput {
  state: "done" | "skipped";
  actorId: string;
  markedAt?: string | null;
}

export interface CorrectInput {
  state: OccurrenceState;
  actorId: string;
  note?: string | null;
}

const WINDOW_BEFORE_MS = 5 * 60_000;
const FUTURE_TOLERANCE_MS = 5 * 60_000;
const LATE_SYNC_GRACE_DAYS = 7;

function requireActor(actorId: unknown): string {
  if (typeof actorId !== "string" || actorId.trim().length === 0) {
    throw validationError("actorId", "actorId is required");
  }
  return actorId;
}

function requireState(value: unknown): OccurrenceState {
  if (value !== "done" && value !== "skipped" && value !== "missed") {
    throw validationError("state", "state must be done, skipped or missed");
  }
  return value;
}

export function occurrenceClosedError(occurrence: OccurrenceRecord): RoutinesDomainError {
  return new RoutinesDomainError("occurrence_closed", "Occurrence is already closed", {
    state: occurrence.state,
    resolved_by: occurrence.resolvedBy,
    resolved_at: occurrence.resolvedAt,
  });
}

function ensureNotPaused(context: { paused?: boolean }): void {
  if (context.paused === true) {
    throw new RoutinesDomainError("routine_paused", "Routine is paused");
  }
}

function ensurePending(occurrence: OccurrenceRecord): void {
  if (occurrence.state !== "pending") throw occurrenceClosedError(occurrence);
}

function baseHistory(
  occurrence: OccurrenceRecord,
  createdAt: string,
): Pick<
  OccurrenceHistoryEntry,
  "routineId" | "occurrenceId" | "occurrenceDate" | "scheduledTime" | "createdAt"
> {
  return {
    routineId: occurrence.routineId,
    occurrenceId: occurrence.id,
    occurrenceDate: occurrence.date,
    scheduledTime: occurrence.time,
    createdAt,
  };
}

function markedAtWindowError(message: string): RoutinesDomainError {
  return validationError("markedAt", message);
}

export function resolveOccurrence(
  occurrence: OccurrenceRecord,
  input: ResolveInput,
  context: ActionContext,
): OccurrenceActionResult {
  if (input.state !== "done" && input.state !== "skipped") {
    throw validationError("state", "resolve state must be done or skipped");
  }
  const actorId = requireActor(input.actorId);
  ensureNotPaused(context);
  const now = toIsoInstant(context.now, "now");
  const nowMs = Date.parse(now);
  const time = requireLocalTime(occurrence.time, "time");
  const date = occurrence.date;

  if (occurrence.state === input.state) {
    return { occurrence, history: null, changed: false };
  }
  if (occurrence.state === "done" || occurrence.state === "skipped") {
    throw occurrenceClosedError(occurrence);
  }

  const markedAtInput = input.markedAt;
  if (occurrence.state === "missed") {
    if (markedAtInput === undefined || markedAtInput === null) {
      throw occurrenceClosedError(occurrence);
    }
    const markedAt = toIsoInstant(markedAtInput, "markedAt");
    const markedMs = Date.parse(markedAt);
    const tz = requireTimeZone(context.routineTz, "routineTz");
    const today = localDate(now, tz);
    const graceDays = daysBetween(date, today);
    const settings = context.settings ?? DEFAULT_ROUTINE_SETTINGS;
    const scheduledMs = parseInstant(occurrence.scheduledAt, "scheduledAt").getTime();
    const windowStart = scheduledMs - WINDOW_BEFORE_MS;
    const windowEnd = scheduledMs + settings.missedAfterMinutes * 60_000;
    const validMark =
      graceDays >= 0 &&
      graceDays <= LATE_SYNC_GRACE_DAYS &&
      markedMs >= windowStart &&
      markedMs <= windowEnd &&
      markedMs <= nowMs + FUTURE_TOLERANCE_MS;
    if (!validMark) throw occurrenceClosedError(occurrence);
    const updated: OccurrenceRecord = {
      ...occurrence,
      state: input.state,
      resolvedBy: actorId,
      resolvedAt: markedAt,
    };
    const history: OccurrenceHistoryEntry = {
      ...baseHistory(occurrence, now),
      fromState: "missed",
      toState: input.state,
      actorId,
      source: "late_sync",
      note: null,
    };
    return { occurrence: updated, history, changed: true };
  }

  // Pending occurrence.
  const tz = requireTimeZone(context.routineTz, "routineTz");
  const today = localDate(now, tz);
  if (date > today) {
    throw new RoutinesDomainError("occurrence_not_found", "Occurrence is not expected yet", {
      date,
      time,
    });
  }

  const settings = context.settings ?? DEFAULT_ROUTINE_SETTINGS;
  const hasMarkedAt = markedAtInput !== undefined && markedAtInput !== null;
  if (!hasMarkedAt && date < today) {
    throw validationError("markedAt", "marked_at is required for a past occurrence");
  }

  let resolvedAt = now;
  let source: "manual" | "late_sync" = "manual";
  if (hasMarkedAt) {
    const markedAt = toIsoInstant(markedAtInput, "markedAt");
    const markedMs = Date.parse(markedAt);
    const scheduledMs = parseInstant(occurrence.scheduledAt, "scheduledAt").getTime();
    const graceDays = daysBetween(date, today);
    const windowStart = scheduledMs - WINDOW_BEFORE_MS;
    const windowEnd = scheduledMs + settings.missedAfterMinutes * 60_000;
    if (graceDays < 0 || graceDays > LATE_SYNC_GRACE_DAYS) {
      throw markedAtWindowError("occurrence date is beyond the 7-day offline grace");
    }
    if (
      markedMs < windowStart ||
      markedMs > windowEnd ||
      markedMs > nowMs + FUTURE_TOLERANCE_MS
    ) {
      throw markedAtWindowError("marked_at is outside the occurrence window");
    }
    resolvedAt = markedAt;
    source = "late_sync";
  }

  const updated: OccurrenceRecord = {
    ...occurrence,
    state: input.state,
    resolvedBy: actorId,
    resolvedAt,
  };
  const history: OccurrenceHistoryEntry = {
    ...baseHistory(occurrence, now),
    fromState: null,
    toState: input.state,
    actorId,
    source,
    note: null,
  };
  return { occurrence: updated, history, changed: true };
}

/**
 * Models two participants marking the same pending take at once: the first
 * request wins and the second either is idempotent (same target) or gets
 * `occurrence_closed` carrying the winner's state, actor and moment.
 */
export function resolveConcurrently(
  occurrence: OccurrenceRecord,
  first: ResolveInput,
  second: ResolveInput,
  context: ActionContext,
): { outcome: OccurrenceActionResult; loserError: RoutinesDomainError | null } {
  const outcome = resolveOccurrence(occurrence, first, context);
  try {
    resolveOccurrence(outcome.occurrence, second, context);
    return { outcome, loserError: null };
  } catch (error) {
    if (error instanceof RoutinesDomainError) return { outcome, loserError: error };
    throw error;
  }
}

export function correctOccurrence(
  occurrence: OccurrenceRecord,
  input: CorrectInput,
  context: Pick<ActionContext, "now">,
): OccurrenceActionResult {
  const state = requireState(input.state);
  const actorId = requireActor(input.actorId);
  const now = toIsoInstant(context.now, "now");
  if (occurrence.state === "pending") {
    throw new RoutinesDomainError("occurrence_open", "Occurrence is still pending", {
      state: "pending",
    });
  }

  let note: string | null = null;
  if (input.note !== undefined && input.note !== null) {
    if (typeof input.note !== "string") {
      throw validationError("note", "note must be text");
    }
    const trimmed = input.note.trim();
    if (trimmed.length < 1 || trimmed.length > 280) {
      throw validationError("note", "note must be between 1 and 280 characters");
    }
    note = trimmed;
  }

  if (occurrence.state === state) {
    return { occurrence, history: null, changed: false };
  }

  const updated: OccurrenceRecord = {
    ...occurrence,
    state,
    resolvedBy: state === "missed" ? null : actorId,
    resolvedAt: now,
  };
  const history: OccurrenceHistoryEntry = {
    ...baseHistory(occurrence, now),
    fromState: occurrence.state,
    toState: state,
    actorId,
    source: "correction",
    note,
  };
  return { occurrence: updated, history, changed: true };
}

export function autoMissOccurrence(
  occurrence: OccurrenceRecord,
  context: Pick<ActionContext, "now" | "settings">,
): OccurrenceActionResult | null {
  if (occurrence.state !== "pending") return null;
  const now = toIsoInstant(context.now, "now");
  const nowMs = Date.parse(now);
  const settings = context.settings ?? DEFAULT_ROUTINE_SETTINGS;
  const scheduledMs = parseInstant(occurrence.scheduledAt, "scheduledAt").getTime();
  const deadlineMs = scheduledMs + settings.missedAfterMinutes * 60_000;
  if (deadlineMs > nowMs) return null;
  const resolvedAt = new Date(deadlineMs).toISOString();
  const updated: OccurrenceRecord = {
    ...occurrence,
    state: "missed",
    resolvedBy: null,
    resolvedAt,
  };
  const history: OccurrenceHistoryEntry = {
    ...baseHistory(occurrence, now),
    fromState: null,
    toState: "missed",
    actorId: null,
    source: "auto_missed",
    note: null,
  };
  return { occurrence: updated, history, changed: true };
}

export function snoozeOccurrence(
  occurrence: OccurrenceRecord,
  personal: PersonState,
  context: Pick<ActionContext, "now" | "settings" | "paused">,
): SnoozeResult {
  ensureNotPaused(context);
  ensurePending(occurrence);
  const settings = context.settings ?? DEFAULT_ROUTINE_SETTINGS;
  if (personal.snoozeCount >= settings.snoozeMax) {
    throw new RoutinesDomainError("snooze_limit_reached", "Snooze limit reached", {
      snooze_count: personal.snoozeCount,
      snooze_max: settings.snoozeMax,
    });
  }
  const now = toIsoInstant(context.now, "now");
  const nextCount = personal.snoozeCount + 1;
  const snoozedUntil = addMinutes(now, settings.snoozeMinutes);
  return {
    occurrence,
    personal: { ...personal, snoozeCount: nextCount, snoozedUntil },
    remaining: settings.snoozeMax - nextCount,
    changed: true,
  };
}

export function dismissOccurrence(
  occurrence: OccurrenceRecord,
  personal: PersonState,
  context: Pick<ActionContext, "now" | "paused">,
): DismissResult {
  ensureNotPaused(context as ActionContext);
  ensurePending(occurrence);
  if (personal.dismissedAt !== null) {
    return { occurrence, personal, changed: false };
  }
  const now = toIsoInstant(context.now, "now");
  return {
    occurrence,
    personal: { ...personal, dismissedAt: now },
    changed: true,
  };
}
