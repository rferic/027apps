/**
 * Reminder offsets, `remind_at` calculation and the `armReminders` re-arm plan
 * (spec §7.1, §7.3).
 *
 * - `hours` subtracts exact UTC hours; `days` subtracts calendar days in the
 *   event's `tz` keeping the local wall-clock time, so a DST change is 23 or
 *   25 real hours, not always 24.
 * - Every reminder is relative to the start (`occurrenceAt`, the derived 09:00
 *   anchor for all-day events). A range never produces an end reminder.
 * - Re-arming is a pure plan: cancel stale `scheduled` rows, insert missing
 *   ones, never touch `sent` rows, and never schedule a `remind_at` in the
 *   past.
 */

import type {
  EventReminderSpec,
  EventReminderUnit,
} from "@027apps/core/api/event-links.js";
import { validationError } from "./errors";
import { parseInstant, requireTimeZone, shiftLocalDays, type Instant } from "./time";

export type { EventReminderSpec, EventReminderUnit };

export const DEFAULT_MAX_REMINDERS = 5;
export const MAX_REMINDERS_LIMIT = 10;
export const MIN_REMINDER_VALUE = 1;
export const MAX_REMINDER_VALUE = 365;

const HOUR_MS = 60 * 60 * 1000;

export type ReminderState = "scheduled" | "sent" | "cancelled" | "skipped";

export type ReminderReasonCode =
  | "date_changed"
  | "spec_changed"
  | "archived"
  | "dismissed"
  | "no_recipients"
  | "late";

// Kept structurally equal to the persisted rows (snake_case at the SQL edge).
export interface ReminderRow {
  id: string;
  value: number;
  unit: EventReminderUnit;
  occurrenceAt: Instant;
  remindAt: Instant;
  state: ReminderState;
  reasonCode?: ReminderReasonCode | null;
  sentAt?: Instant | null;
}

export interface ArmRemindersInput {
  /** Existing rows for the event in any state. */
  existing: readonly ReminderRow[];
  /** Desired offsets; a date or shape change never edits this list. */
  spec: readonly EventReminderSpec[];
  /** Current event `startsAt`: the start of a timed event or the all-day anchor. */
  occurrenceAt: Instant;
  /** Event timezone saved at creation. */
  tz: string;
  now: Instant;
  /** `max_reminders` setting, 1..10; five by default. */
  maxReminders?: number;
}

export interface ReminderCancellation {
  id: string;
  reasonCode: "date_changed" | "spec_changed";
}

export interface ReminderInsert {
  value: number;
  unit: EventReminderUnit;
  occurrenceAt: string;
  remindAt: string;
}

export interface ArmRemindersPlan {
  cancel: ReminderCancellation[];
  insert: ReminderInsert[];
}

function requireOffset(value: unknown, unit: unknown): EventReminderSpec {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < MIN_REMINDER_VALUE ||
    value > MAX_REMINDER_VALUE
  ) {
    throw validationError(
      `reminder value must be an integer between ${MIN_REMINDER_VALUE} and ${MAX_REMINDER_VALUE}`,
      { field: "reminders" },
    );
  }
  if (unit !== "hours" && unit !== "days") {
    throw validationError("reminder unit must be hours or days", { field: "reminders" });
  }
  return { value, unit };
}

/**
 * Validates a `reminder_spec`: integer values 1..365, units `hours` or `days`,
 * at most `max` offsets (default 5) and none repeated. Returns normalized copies.
 */
export function validateReminderSpec(
  spec: readonly EventReminderSpec[],
  options: { max?: number } = {},
): EventReminderSpec[] {
  const max = options.max ?? DEFAULT_MAX_REMINDERS;
  if (!Number.isInteger(max) || max < 1 || max > MAX_REMINDERS_LIMIT) {
    throw validationError(`max reminders must be an integer between 1 and ${MAX_REMINDERS_LIMIT}`, {
      field: "max",
    });
  }
  if (!Array.isArray(spec)) {
    throw validationError("reminders must be an array", { field: "reminders" });
  }
  if (spec.length > max) {
    throw validationError(`at most ${max} reminders are allowed`, { field: "reminders" });
  }
  const seen = new Set<string>();
  const normalized: EventReminderSpec[] = [];
  for (const item of spec) {
    if (item === null || typeof item !== "object") {
      throw validationError("each reminder must be { value, unit }", { field: "reminders" });
    }
    const { value, unit } = item as { value?: unknown; unit?: unknown };
    const offset = requireOffset(value, unit);
    const key = offsetKey(offset.value, offset.unit);
    if (seen.has(key)) {
      throw validationError(`duplicate reminder offset ${offset.value} ${offset.unit}`, {
        field: "reminders",
      });
    }
    seen.add(key);
    normalized.push(offset);
  }
  return normalized;
}

export interface ComputeRemindAtInput {
  occurrenceAt: Instant;
  value: number;
  unit: EventReminderUnit;
  tz: string;
}

/** `remind_at = occurrence_at - offset` in the event's timezone (spec §7.3). */
export function computeRemindAt(input: ComputeRemindAtInput): string {
  const { value, unit } = requireOffset(input.value, input.unit);
  const zone = requireTimeZone(input.tz);
  const occurrence = parseInstant(input.occurrenceAt, "occurrenceAt");
  const remindAt =
    unit === "hours"
      ? new Date(occurrence.getTime() - value * HOUR_MS)
      : shiftLocalDays(occurrence, -value, zone);
  return remindAt.toISOString();
}

const offsetKey = (value: number, unit: EventReminderUnit): string => `${unit}:${value}`;

const liveRowKey = (value: number, unit: EventReminderUnit, occurrenceMs: number): string =>
  `${unit}:${value}:${occurrenceMs}`;

/**
 * Plans how to materialize `spec` for the event's current `occurrenceAt`:
 *
 * 1. Cancels `scheduled` rows whose `occurrence_at` is no longer the current
 *    start (`date_changed`), whose `(value, unit)` is no longer in the spec
 *    (`spec_changed`), or whose `remind_at` for the current occurrence is in
 *    the past (`date_changed`).
 * 2. Inserts the missing offsets for the current occurrence (one row per offset
 *    and occurrence), skipping any offset already due in the past and any live
 *    `scheduled`/`sent`/`skipped` row with the same key.
 * 3. Leaves `sent`, `cancelled` and `skipped` rows untouched.
 *
 * The spec is the same before and after a date or shape change: only the
 * occurrence moves. `ends_on`/`ends_at` are deliberately absent — v1 ranges
 * never create a reminder relative to their end.
 */
export function armReminders(input: ArmRemindersInput): ArmRemindersPlan {
  const zone = requireTimeZone(input.tz);
  const spec = validateReminderSpec(input.spec, { max: input.maxReminders });
  const occurrence = parseInstant(input.occurrenceAt, "occurrenceAt");
  const occurrenceMs = occurrence.getTime();
  const nowMs = parseInstant(input.now, "now").getTime();
  const specOffsets = new Set(spec.map((offset) => offsetKey(offset.value, offset.unit)));
  const cancel: ReminderCancellation[] = [];
  const occupied = new Set<string>();

  for (const row of input.existing) {
    if (row.state === "sent" || row.state === "skipped") {
      const rowOccurrenceMs = parseInstant(row.occurrenceAt, "occurrenceAt").getTime();
      occupied.add(liveRowKey(row.value, row.unit, rowOccurrenceMs));
      continue;
    }
    if (row.state !== "scheduled") continue;
    const rowOccurrenceMs = parseInstant(row.occurrenceAt, "occurrenceAt").getTime();
    if (rowOccurrenceMs !== occurrenceMs) {
      cancel.push({ id: row.id, reasonCode: "date_changed" });
      continue;
    }
    if (!specOffsets.has(offsetKey(row.value, row.unit))) {
      cancel.push({ id: row.id, reasonCode: "spec_changed" });
      continue;
    }
    const remindAtMs = Date.parse(
      computeRemindAt({ occurrenceAt: occurrence, value: row.value, unit: row.unit, tz: zone }),
    );
    if (remindAtMs < nowMs) {
      cancel.push({ id: row.id, reasonCode: "date_changed" });
      continue;
    }
    occupied.add(liveRowKey(row.value, row.unit, rowOccurrenceMs));
  }

  const insert: ReminderInsert[] = [];
  for (const offset of spec) {
    const remindAt = computeRemindAt({
      occurrenceAt: occurrence,
      value: offset.value,
      unit: offset.unit,
      tz: zone,
    });
    if (Date.parse(remindAt) < nowMs) continue;
    const key = liveRowKey(offset.value, offset.unit, occurrenceMs);
    if (occupied.has(key)) continue;
    insert.push({
      value: offset.value,
      unit: offset.unit,
      occurrenceAt: occurrence.toISOString(),
      remindAt,
    });
    occupied.add(key);
  }

  return { cancel, insert };
}
