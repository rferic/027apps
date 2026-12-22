import type { EventView } from "@027apps/dates/service.js";
import {
  instantFromLocalDateTime,
  isCalendarDate,
  localDate,
  localDateTime,
} from "@027apps/dates/domain/time.js";
import { timeShapeOf } from "@027apps/dates/panel.js";

/**
 * Pure form rules for the Dates screen of the PWA: the three time shapes,
 * reminder limits and the draft built from an event. The same rules as the
 * API, the panel and the Android app are validated before the server action
 * runs; the action validates again with the shared use case.
 */

export type EventTimeShape = "all_day" | "timed" | "range";

export type ReminderUnit = "hours" | "days";

export interface ReminderDraft {
  value: string;
  unit: ReminderUnit;
}

export interface ParticipantDraft {
  userId: string | null;
  displayName: string;
}

export interface EventDraft {
  kind: string;
  title: string;
  shape: EventTimeShape;
  startsOn: string;
  endsOn: string;
  startsDate: string;
  startsTime: string;
  endsDate: string;
  endsTime: string;
  notes: string;
  reminders: ReminderDraft[];
  participants: ParticipantDraft[];
}

export type EventDraftError =
  | "title_required"
  | "title_too_long"
  | "notes_too_long"
  | "start_invalid"
  | "end_invalid"
  | "end_before_start"
  | "kind_requires_all_day"
  | "reminder_too_many"
  | "reminder_value"
  | "reminder_unit"
  | "reminder_duplicate";

export interface EventDraftValidationOptions {
  tz: string;
  /** The event's kind when editing; defaults to the draft's kind. */
  kind?: string;
  /** Stored recurrence when editing; a yearly Google event stays all-day. */
  recurrence?: "none" | "yearly";
  source: boolean;
  maxReminders: number;
}

export const TITLE_MAX = 120;
export const NOTES_MAX = 2000;
export const REMINDER_MIN = 1;
export const REMINDER_MAX = 365;

const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const INTEGER = /^\d+$/;

export function isAnnualKind(kind: string): boolean {
  return kind === "birthday" || kind === "anniversary";
}

export function isReminderUnit(value: string): value is ReminderUnit {
  return value === "hours" || value === "days";
}

/** The local wall-clock date and `HH:MM` of an instant, or empty strings. */
function localParts(instant: string, tz: string): { date: string; time: string } {
  try {
    return localDateTime(instant, tz);
  } catch {
    return { date: "", time: "" };
  }
}

function blankReminder(unit: ReminderUnit): ReminderDraft {
  return { value: "", unit };
}

/** A new event: all-day today in the event timezone and one blank reminder row. */
export function initialEventDraft(
  tz: string,
  options: { defaultReminderUnit?: ReminderUnit; now?: Date } = {},
): EventDraft {
  const now = options.now ?? new Date();
  let today = "";
  try {
    today = localDate(now.toISOString(), tz);
  } catch {
    today = now.toISOString().slice(0, 10);
  }
  return {
    kind: "reminder",
    title: "",
    shape: "all_day",
    startsOn: today,
    endsOn: "",
    startsDate: "",
    startsTime: "",
    endsDate: "",
    endsTime: "",
    notes: "",
    reminders: [blankReminder(options.defaultReminderUnit ?? "days")],
    participants: [],
  };
}

/** The edit form's draft from the stored event, keeping its timezone values local. */
export function eventDraftFromEvent(
  event: EventView,
  options: { defaultReminderUnit?: ReminderUnit } = {},
): EventDraft {
  const shape = timeShapeOf(event) as EventTimeShape;
  const start = !event.allDay ? localParts(event.startsAt, event.tz) : { date: "", time: "" };
  const end =
    !event.allDay && event.endsAt
      ? localParts(event.endsAt, event.tz)
      : { date: "", time: "" };
  return {
    kind: event.kind,
    title: event.title,
    shape,
    startsOn: event.startsOn ?? "",
    endsOn: event.endsOn ?? "",
    startsDate: start.date,
    startsTime: start.time,
    endsDate: end.date,
    endsTime: end.time,
    notes: event.notes ?? "",
    reminders:
      event.reminders.length > 0
        ? event.reminders.map((reminder) => ({
            value: String(reminder.value),
            unit: reminder.unit,
          }))
        : [blankReminder(options.defaultReminderUnit ?? "days")],
    participants: event.participants.map((participant) => ({
      userId: participant.userId,
      displayName: participant.displayName,
    })),
  };
}

function validLocalInstant(date: string, time: string, tz: string): string | null {
  if (!isCalendarDate(date) || !CLOCK_TIME.test(time)) return null;
  try {
    return instantFromLocalDateTime(date, time, tz);
  } catch {
    return null;
  }
}

/** The client's copy of the temporal and reminder rules. */
function validateAllDay(draft: EventDraft): EventDraftError | null {
  const startsOn = draft.startsOn.trim();
  if (!isCalendarDate(startsOn)) return "start_invalid";
  const endsOn = draft.endsOn.trim();
  if (endsOn === "") return null;
  if (!isCalendarDate(endsOn)) return "end_invalid";
  return endsOn < startsOn ? "end_before_start" : null;
}

function validateTimed(draft: EventDraft, tz: string): EventDraftError | null {
  const start = validLocalInstant(draft.startsDate.trim(), draft.startsTime.trim(), tz);
  return start === null ? "start_invalid" : null;
}

function validateRange(draft: EventDraft, tz: string): EventDraftError | null {
  const start = validLocalInstant(draft.startsDate.trim(), draft.startsTime.trim(), tz);
  if (start === null) return "start_invalid";
  const end = validLocalInstant(draft.endsDate.trim(), draft.endsTime.trim(), tz);
  if (end === null) return "end_invalid";
  return Date.parse(end) <= Date.parse(start) ? "end_before_start" : null;
}

function validateTimeDraft(
  draft: EventDraft,
  kind: string,
  tz: string,
  yearly = false,
): EventDraftError | null {
  if ((isAnnualKind(kind) || yearly) && draft.shape !== "all_day") return "kind_requires_all_day";
  if (draft.shape === "all_day") return validateAllDay(draft);
  if (draft.shape === "timed") return validateTimed(draft, tz);
  return validateRange(draft, tz);
}

function validateReminderRow(
  row: ReminderDraft,
  seen: Set<string>,
): EventDraftError | null {
  const raw = row.value.trim();
  if (raw === "") return null;
  if (!isReminderUnit(row.unit)) return "reminder_unit";
  if (!INTEGER.test(raw)) return "reminder_value";
  const value = Number(raw);
  if (!Number.isInteger(value) || value < REMINDER_MIN || value > REMINDER_MAX) {
    return "reminder_value";
  }
  const key = `${row.unit}:${value}`;
  if (seen.has(key)) return "reminder_duplicate";
  seen.add(key);
  return null;
}

function validateReminders(
  reminders: readonly ReminderDraft[],
  maxReminders: number,
): EventDraftError | null {
  const seen = new Set<string>();
  let count = 0;
  for (const row of reminders) {
    const error = validateReminderRow(row, seen);
    if (error) return error;
    if (row.value.trim() !== "") count += 1;
  }
  return count > maxReminders ? "reminder_too_many" : null;
}

/**
 * The client's copy of the temporal and reminder rules: an all-day event
 * needs a valid `startsOn` and an optional `endsOn >= startsOn`; a timed event
 * needs a valid start; a range needs a valid end strictly after the start;
 * birthdays and anniversaries are always all-day; reminders are 1..365 hours
 * or days, unique, at most the module's maximum and blank rows are ignored.
 * A `source` keeps its date at the origin module, so dates are not validated.
 */
export function validateEventDraft(
  draft: EventDraft,
  options: EventDraftValidationOptions,
): EventDraftError | null {
  const title = draft.title.trim();
  if (title.length === 0) return "title_required";
  if (title.length > TITLE_MAX) return "title_too_long";
  if (draft.notes.trim().length > NOTES_MAX) return "notes_too_long";
  if (!options.source) {
    const error = validateTimeDraft(
      draft,
      options.kind ?? draft.kind,
      options.tz,
      options.recurrence === "yearly",
    );
    if (error) return error;
  }
  return validateReminders(draft.reminders, options.maxReminders);
}
