/**
 * Routine validation (spec §6.2, §9.1, DT6). The API zod edge checks shape and
 * literals; this pure domain validator is reusable from the service, MCP and
 * tests and enforces the cross-field invariants with the stable
 * `validation_failed` error and its `field` detail.
 */

import {
  DEFAULT_ROUTINE_SETTINGS,
  type RoutineDefinition,
  type RoutineInput,
  type RoutineSettings,
} from "../types";
import { isRoutineCategory } from "../catalogue";
import {
  isIsoInstant,
  isLocalTime,
  requireCalendarDate,
  requireTimeZone,
  toIsoInstant,
} from "./datetime";
import { validationError } from "./errors";

export const MAX_ROUTINE_TIMES = 24;

const ALARM_MODES = ["full_screen", "notification", "none"] as const;

function requireTitle(value: unknown): string {
  if (typeof value !== "string") {
    throw validationError("title", "title must be a string");
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 120) {
    throw validationError("title", "title must be between 1 and 120 characters");
  }
  return trimmed;
}

function requireTimes(value: unknown, maxTimes: number): string[] {
  if (!Array.isArray(value)) {
    throw validationError("times", "times must be a list of HH:MM times");
  }
  if (value.length < 1) {
    throw validationError("times", "a routine needs at least one time");
  }
  if (value.length > maxTimes) {
    throw validationError("times", `a routine allows at most ${maxTimes} times`);
  }
  const seen = new Set<string>();
  const times: string[] = [];
  for (const entry of value) {
    if (!isLocalTime(entry)) {
      throw validationError("times", "each time must be HH:MM with exact minutes");
    }
    if (seen.has(entry)) {
      throw validationError("times", "times cannot repeat the same HH:MM", { duplicate: entry });
    }
    seen.add(entry);
    times.push(entry);
  }
  return times;
}

function requireWeekdays(value: unknown): number[] {
  if (!Array.isArray(value)) {
    throw validationError("weekdays", "weekdays must be a list of ISO weekdays");
  }
  if (value.length < 1 || value.length > 7) {
    throw validationError("weekdays", "weekdays must contain between 1 and 7 days");
  }
  const seen = new Set<number>();
  const weekdays: number[] = [];
  for (const entry of value) {
    if (typeof entry !== "number" || !Number.isInteger(entry) || entry < 1 || entry > 7) {
      throw validationError("weekdays", "each weekday must be an integer from 1 to 7");
    }
    if (seen.has(entry)) {
      throw validationError("weekdays", "weekdays cannot repeat a day", { duplicate: entry });
    }
    seen.add(entry);
    weekdays.push(entry);
  }
  return weekdays;
}

function requireNotes(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw validationError("notes", "notes must be text or null");
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 2000) {
    throw validationError("notes", "notes must be between 1 and 2000 characters");
  }
  return trimmed;
}

function requireAlarmMode(value: unknown): (typeof ALARM_MODES)[number] {
  if (typeof value !== "string" || !(ALARM_MODES as readonly string[]).includes(value)) {
    throw validationError("defaultAlarmMode", "defaultAlarmMode is not a known alarm mode");
  }
  return value as (typeof ALARM_MODES)[number];
}

function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") {
    throw validationError(field, `${field} must be a boolean`);
  }
  return value;
}

/** Validates and normalises the full editable routine fields. */
export function validateRoutineInput(
  input: RoutineInput,
  settings: Pick<RoutineSettings, "maxTimesPerRoutine"> = DEFAULT_ROUTINE_SETTINGS,
): RoutineInput {
  const maxTimes = settings.maxTimesPerRoutine;
  if (!Number.isInteger(maxTimes) || maxTimes < 1 || maxTimes > MAX_ROUTINE_TIMES) {
    throw validationError(
      "maxTimesPerRoutine",
      `maxTimesPerRoutine must be an integer between 1 and ${MAX_ROUTINE_TIMES}`,
    );
  }
  const title = requireTitle(input.title);
  const times = requireTimes(input.times, maxTimes);
  const weekdays = requireWeekdays(input.weekdays);
  const startDate = requireCalendarDate(input.startDate, "startDate");

  let endDate: string | null = null;
  if (input.endDate !== null && input.endDate !== undefined) {
    endDate = requireCalendarDate(input.endDate, "endDate");
    if (endDate < startDate) {
      throw validationError("endDate", "endDate must be on or after startDate");
    }
  }

  if (!isRoutineCategory(input.category)) {
    throw validationError("category", "category is not in the closed catalogue");
  }
  const notes = requireNotes(input.notes);
  const defaultAlarmMode = requireAlarmMode(input.defaultAlarmMode);
  const soundEnabled = requireBoolean(input.soundEnabled, "soundEnabled");
  const vibrateEnabled = requireBoolean(input.vibrateEnabled, "vibrateEnabled");

  return {
    title,
    times,
    weekdays,
    startDate,
    endDate,
    category: input.category,
    notes,
    defaultAlarmMode,
    soundEnabled,
    vibrateEnabled,
  };
}

/** Validates a persisted routine including its frozen timezone and pause instant. */
export function validateRoutineDefinition(
  routine: RoutineDefinition,
  settings: Pick<RoutineSettings, "maxTimesPerRoutine"> = DEFAULT_ROUTINE_SETTINGS,
): RoutineDefinition {
  const input = validateRoutineInput(routine, settings);
  if (typeof routine.id !== "string" || routine.id.trim().length === 0) {
    throw validationError("id", "id is required");
  }
  const tz = requireTimeZone(routine.tz, "tz");
  let pausedAt: string | null = null;
  if (routine.pausedAt !== null && routine.pausedAt !== undefined) {
    if (!isIsoInstant(routine.pausedAt)) {
      throw validationError("pausedAt", "pausedAt must be an ISO 8601 UTC instant");
    }
    pausedAt = toIsoInstant(routine.pausedAt, "pausedAt");
  }
  return { ...input, id: routine.id, tz, pausedAt };
}

