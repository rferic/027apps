/**
 * Panel helpers for the dates module (spec §6.2, §12.1).
 *
 * Pure calendar math and form parsing shared by the panel pages and their
 * tests: an event occupies every day of an all-day range, every local day its
 * timed interval crosses and (for yearly events) its projected day; the
 * create/edit form parses the same three time shapes with the same zod edge
 * and temporal domain validation as the REST API and the MCP tools.
 */

import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { EventReminderSpec, EventReminderUnit } from "@027apps/core/api/event-links.js";
import { isAnnualKind } from "./catalogue";
import { EventsDomainError, validationError } from "./domain/errors";
import { annualOccurrenceDate } from "./domain/occurrence";
import {
  DEFAULT_MAX_REMINDERS,
  MAX_REMINDERS_LIMIT,
  validateReminderSpec,
} from "./domain/reminders";
import {
  createEventSchema,
  updateEventSchema,
  type CreateEventInput,
  type UpdateEventInput,
} from "./domain/schemas";
import {
  daysInMonth,
  instantFromLocalDateTime,
  isValidTimeZone,
  localDate,
  resolveEventTime,
  type EventKind,
  type EventRecurrence,
} from "./domain/time";
import type { CreateEventData, EventView, UpdateEventData } from "./service";

const MONTH = /^(\d{4})-(\d{2})$/;
const DRAFT = /^\d+$/;

export type PanelTimeShape = "all_day" | "timed" | "range";

export interface CalendarDay {
  date: string;
  events: EventView[];
}

export interface EventsFormSettings {
  tz: string;
  maxReminders: number;
  defaultReminderValue: number;
  defaultReminderUnit: EventReminderUnit;
}

export interface EventReminderFormRow {
  value?: string | number | null;
  unit?: string | null;
}

export interface EventParticipantFormInput {
  user_id?: string | null;
  display_name?: string | null;
}

export interface EventFormValues {
  title?: string;
  kind?: string;
  timeShape?: string;
  startsOn?: string;
  endsOn?: string;
  startsDate?: string;
  startsTime?: string;
  endsDate?: string;
  endsTime?: string;
  notes?: string;
  reminders?: readonly EventReminderFormRow[];
  participants?: readonly EventParticipantFormInput[];
}

export interface EventFormOptions {
  tz: string;
  maxReminders?: number;
}

export interface UpdateEventFormOptions extends EventFormOptions {
  source: boolean;
  kind?: EventKind;
  recurrence?: EventRecurrence;
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}

function calendarDateText(year: number, month: number, day: number): string {
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

/** The inclusive first and last calendar days of a `YYYY-MM` month. */
export function monthRange(month: string): { from: string; to: string } {
  const match = MONTH.exec(month);
  if (!match) {
    throw validationError("month must be a YYYY-MM calendar month", { field: "month" });
  }
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  if (monthNumber < 1 || monthNumber > 12) {
    throw validationError("month must be a YYYY-MM calendar month", { field: "month" });
  }
  const last = daysInMonth(year, monthNumber);
  return {
    from: calendarDateText(year, monthNumber, 1),
    to: calendarDateText(year, monthNumber, last),
  };
}

function addDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return `${pad(parsed.getUTCFullYear(), 4)}-${pad(parsed.getUTCMonth() + 1, 2)}-${pad(parsed.getUTCDate(), 2)}`;
}

/** Monday-first month grid: 7 columns per week, `null` in the padding cells. */
export function monthGrid(month: string): Array<string | null> {
  const { from, to } = monthRange(month);
  const first = new Date(`${from}T00:00:00.000Z`);
  const leading = (first.getUTCDay() + 6) % 7;
  const cells: Array<string | null> = Array.from({ length: leading }, () => null);
  for (let date = from; date <= to; date = addDays(date, 1)) cells.push(date);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function intersection(from: string, to: string, bounds: { from: string; to: string }): string[] {
  const start = from > bounds.from ? from : bounds.from;
  const end = to < bounds.to ? to : bounds.to;
  if (start > end) return [];
  const days: string[] = [];
  for (let date = start; date <= end; date = addDays(date, 1)) days.push(date);
  return days;
}

/**
 * Every calendar day of `month` the event occupies, in order:
 * - all-day: each day `starts_on..ends_on` (one day without `ends_on`);
 * - yearly all-day: its `(month, day)` projected to the month's year, with
 *   29 February clamped to 28 in a non-leap year;
 * - timed: each local day in the event `tz` its `[starts_at, ends_at]`
 *   interval crosses (an instant occupies its local day).
 */
export function eventDaysInMonth(event: EventView, month: string): string[] {
  const bounds = monthRange(month);
  const year = Number(month.slice(0, 4));
  if (event.allDay) {
    if (!event.startsOn) return [];
    if (event.recurrence === "yearly") {
      const projected = annualOccurrenceDate(event.startsOn, year);
      return projected >= bounds.from && projected <= bounds.to ? [projected] : [];
    }
    const lastDay = event.endsOn ?? event.startsOn;
    return intersection(event.startsOn, lastDay, bounds);
  }
  const startDay = localDate(event.startsAt, event.tz);
  const endDay = event.endsAt ? localDate(event.endsAt, event.tz) : startDay;
  return intersection(startDay, endDay, bounds);
}

/** The month's days each carrying the events occupying it, in event order. */
export function calendarMonth(events: readonly EventView[], month: string): CalendarDay[] {
  const { from, to } = monthRange(month);
  const byDate = new Map<string, EventView[]>();
  for (let date = from; date <= to; date = addDays(date, 1)) byDate.set(date, []);
  for (const event of events) {
    for (const date of eventDaysInMonth(event, month)) {
      byDate.get(date)?.push(event);
    }
  }
  return [...byDate.entries()].map(([date, entries]) => ({ date, events: entries }));
}

/** The form's time shape from the event's persisted fields. */
export function timeShapeOf(event: Pick<EventView, "allDay" | "endsAt">): PanelTimeShape {
  if (event.allDay) return "all_day";
  return event.endsAt ? "range" : "timed";
}

/** Reads the panel form's settings (`tz`, reminder defaults and maximum). */
export async function readEventsFormSettings(db: QueryClient): Promise<EventsFormSettings> {
  const keys = [
    "localization.timezone",
    "dates.max_reminders",
    "dates.default_reminder_value",
    "dates.default_reminder_unit",
  ];
  const { rows } = await db.query(
    "select key, value from public.settings where key = any($1::text[])",
    [keys],
  );
  const values = new Map<string, unknown>();
  for (const row of rows) {
    const key = row.key;
    if (typeof key === "string") values.set(key, row.value);
  }
  const tzValue = values.get("localization.timezone");
  const maxValue = values.get("dates.max_reminders");
  const reminderValue = values.get("dates.default_reminder_value");
  const reminderUnit = values.get("dates.default_reminder_unit");
  return {
    tz: isValidTimeZone(tzValue) ? tzValue : "UTC",
    maxReminders:
      typeof maxValue === "number" &&
      Number.isInteger(maxValue) &&
      maxValue >= 1 &&
      maxValue <= MAX_REMINDERS_LIMIT
        ? maxValue
        : DEFAULT_MAX_REMINDERS,
    defaultReminderValue:
      typeof reminderValue === "number" &&
      Number.isInteger(reminderValue) &&
      reminderValue >= 1 &&
      reminderValue <= 365
        ? reminderValue
        : 1,
    defaultReminderUnit: reminderUnit === "hours" || reminderUnit === "days" ? reminderUnit : "days",
  };
}

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(value: unknown): string | undefined {
  return typeof value === "string" ? value.trim() : undefined;
}

function blankToNull(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const text = trimmed(value);
  return text === "" ? null : text;
}

function normalizeReminders(rows: readonly EventReminderFormRow[] | undefined): EventReminderSpec[] {
  if (!rows) return [];
  const offsets: EventReminderSpec[] = [];
  for (const row of rows) {
    const raw = row.value === undefined || row.value === null ? "" : String(row.value).trim();
    if (raw === "") continue;
    if (!DRAFT.test(raw)) {
      throw validationError("reminder value must be an integer between 1 and 365", {
        field: "reminders",
      });
    }
    offsets.push({
      value: Number(raw),
      unit: (typeof row.unit === "string" ? row.unit : "") as EventReminderUnit,
    });
  }
  return offsets;
}

function normalizeParticipants(
  rows: readonly EventParticipantFormInput[] | undefined,
): Array<{ user_id?: string; display_name?: string }> | undefined {
  if (!rows) return undefined;
  return rows.map((row) => {
    const entry: { user_id?: string; display_name?: string } = {};
    if (row.user_id !== undefined && row.user_id !== null && row.user_id !== "") {
      entry.user_id = row.user_id;
    }
    if (row.display_name !== undefined && row.display_name !== null) {
      entry.display_name = row.display_name;
    }
    return entry;
  });
}

function parseWithSchema<T>(
  schema: { safeParse(value: unknown): { success: true; data: T } | { success: false; error: { issues: Array<{ message?: string }>; flatten(): unknown } } },
  input: unknown,
): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const flattened = parsed.error.flatten() as {
    formErrors?: string[];
    fieldErrors?: Record<string, string[]>;
  };
  const first = parsed.error.issues[0]?.message ?? "invalid input";
  throw validationError(first, flattened);
}

function timeFieldsForCreate(
  values: EventFormValues,
  tz: string,
): {
  allDay?: boolean;
  startsOn?: string | null;
  endsOn?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
} {
  const shape = trimmed(values.timeShape);
  if (shape === "all_day") {
    const startsOn = trimmed(values.startsOn);
    if (startsOn === "") {
      throw validationError("an all-day event requires startsOn", { field: "startsOn" });
    }
    const endsOn = trimmed(values.endsOn);
    return { allDay: true, startsOn, endsOn: endsOn === "" ? null : endsOn };
  }
  if (shape === "timed") {
    const date = trimmed(values.startsDate);
    const time = trimmed(values.startsTime);
    if (date === "" || time === "") {
      throw validationError("a timed event requires startsAt", { field: "startsAt" });
    }
    return { allDay: false, startsAt: instantFromLocalDateTime(date, time, tz) };
  }
  if (shape === "range") {
    const startDate = trimmed(values.startsDate);
    const startTime = trimmed(values.startsTime);
    const endDate = trimmed(values.endsDate);
    const endTime = trimmed(values.endsTime);
    if (startDate === "" || startTime === "") {
      throw validationError("a timed event requires startsAt", { field: "startsAt" });
    }
    if (endDate === "" || endTime === "") {
      throw validationError("a time range requires endsAt", { field: "endsAt" });
    }
    return {
      allDay: false,
      startsAt: instantFromLocalDateTime(startDate, startTime, tz),
      endsAt: instantFromLocalDateTime(endDate, endTime, tz),
    };
  }
  throw validationError("timeShape must be all_day, timed or range", { field: "timeShape" });
}

/**
 * Validates the create form into the API's `POST /api/v1/dates` body. It
 * uses the same zod edge schema and temporal domain validation as the API and
 * the MCP tools: an all-day event sends `allDay: true` + `startsOn` and never
 * `startsAt`; a timed instant or range sends UTC instants built in the event
 * timezone; reminders enforce the configured maximum and no duplicates.
 */
export function parseCreateEventForm(
  values: EventFormValues,
  options: EventFormOptions,
): CreateEventData {
  const maxReminders = options.maxReminders ?? DEFAULT_MAX_REMINDERS;
  const raw: Record<string, unknown> = {
    title: values.title,
    kind: values.kind,
    ...timeFieldsForCreate(values, options.tz),
    notes: blankToNull(values.notes),
    reminders: normalizeReminders(values.reminders),
  };
  const participants = normalizeParticipants(values.participants);
  if (participants !== undefined) raw.participants = participants;
  const parsed = parseWithSchema(createEventSchema, raw) as CreateEventInput;
  const reminders = validateReminderSpec(parsed.reminders ?? [], { max: maxReminders });
  const kind = parsed.kind;
  const recurrence: EventRecurrence = isAnnualKind(kind) ? "yearly" : "none";
  resolveEventTime({
    allDay: parsed.allDay,
    startsOn: parsed.startsOn ?? null,
    endsOn: parsed.endsOn ?? null,
    startsAt: parsed.startsAt ?? null,
    endsAt: parsed.endsAt ?? null,
    tz: options.tz,
    kind,
    recurrence,
  });
  return {
    title: parsed.title,
    kind,
    ...(parsed.allDay !== undefined ? { allDay: parsed.allDay } : {}),
    ...(parsed.startsOn !== undefined ? { startsOn: parsed.startsOn } : {}),
    ...(parsed.endsOn !== undefined ? { endsOn: parsed.endsOn } : {}),
    ...(parsed.startsAt !== undefined ? { startsAt: parsed.startsAt } : {}),
    ...(parsed.endsAt !== undefined ? { endsAt: parsed.endsAt } : {}),
    notes: parsed.notes ?? null,
    reminders,
    ...(parsed.participants !== undefined
      ? { participants: parsed.participants as CreateEventData["participants"] }
      : {}),
  };
}

const SOURCE_DATE_INPUTS: ReadonlyArray<keyof EventFormValues> = [
  "timeShape",
  "startsOn",
  "endsOn",
  "startsDate",
  "startsTime",
  "endsDate",
  "endsTime",
];

/**
 * Validates the edit form into the API's `PATCH /api/v1/dates/{id}` body.
 * For a `source` event no date field is ever sent; a request that includes one
 * is rejected with `source_managed`, like the API. Title, notes, reminders and
 * participants stay editable. For a local event the selected time shape is
 * sent complete and coherent, validated by the same temporal domain.
 */
export function parseUpdateEventForm(
  values: EventFormValues,
  options: UpdateEventFormOptions,
): UpdateEventData {
  const maxReminders = options.maxReminders ?? DEFAULT_MAX_REMINDERS;
  if (options.source) {
    const touched = [...SOURCE_DATE_INPUTS, "kind" as const].filter(
      (field) => values[field] !== undefined,
    );
    if (touched.length > 0) {
      throw new EventsDomainError(
        "source_managed",
        "the date of a source event is managed by its origin module",
        { fields: touched },
      );
    }
  }
  const raw: Record<string, unknown> = {};
  if (values.title !== undefined) raw.title = values.title;
  if (values.kind !== undefined && !options.source) raw.kind = values.kind;
  if (values.notes !== undefined) raw.notes = blankToNull(values.notes);
  if (values.reminders !== undefined) {
    raw.reminders = normalizeReminders(values.reminders);
  }
  const participants = normalizeParticipants(values.participants);
  if (participants !== undefined) raw.participants = participants;

  let touchesTime = false;
  if (!options.source) {
    const shape = optionalText(values.timeShape);
    const anyDate = [
      values.startsOn,
      values.endsOn,
      values.startsDate,
      values.startsTime,
      values.endsDate,
      values.endsTime,
    ].some((value) => value !== undefined && value !== "");
    if (shape !== undefined) {
      Object.assign(raw, timeFieldsForCreate(values, options.tz));
      touchesTime = true;
    } else if (anyDate) {
      throw validationError("timeShape must be all_day, timed or range", { field: "timeShape" });
    }
  }

  const parsed = parseWithSchema(updateEventSchema, raw) as UpdateEventInput;
  let patch: UpdateEventData = { ...parsed } as UpdateEventData;
  if (parsed.reminders !== undefined) {
    patch.reminders = validateReminderSpec(parsed.reminders, { max: maxReminders });
  }
  if (touchesTime) {
    const nextKind = typeof parsed.kind === "string" ? parsed.kind : options.kind;
    const nextRecurrence = nextKind
      ? nextKind === "google"
        ? (options.recurrence ?? "none")
        : isAnnualKind(nextKind)
          ? "yearly"
          : "none"
      : options.recurrence;
    resolveEventTime({
      allDay: patch.allDay,
      startsOn: patch.startsOn ?? null,
      endsOn: patch.endsOn ?? null,
      startsAt: patch.startsAt ?? null,
      endsAt: patch.endsAt ?? null,
      tz: options.tz,
      kind: nextKind,
      recurrence: nextRecurrence,
    });
  }
  return patch;
}
