import {
  correctOccurrenceSchema,
  createRoutineSchema,
  occurrenceActionSchema,
  preferencesSchema,
  resolveOccurrenceSchema,
  updateRoutineSchema,
} from "@027apps/routines/schemas/routines.js";
import type {
  CorrectOccurrenceInput,
  CreateRoutineInput,
  OccurrenceActionInput,
  PreferencesInput,
  ResolveOccurrenceInput,
  UpdateRoutineInput,
} from "@027apps/routines/service.js";

/**
 * Border parsers for the Routines server actions, shared by the panel and the
 * PWA. Every field is read from FormData and handed to the same zod schema the
 * REST API uses, so the UI and `/api/v1/routines` reject the same shapes with
 * the same `validation_failed` code.
 */

export type ParseResult<T> = { ok: true; body: T } | { ok: false; error: "validation_failed" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function has(formData: FormData, key: string): boolean {
  return formData.has(key);
}

function checked(formData: FormData, key: string): boolean {
  return formData.getAll(key).some((value) => value === "1" || value === "on" || value === "true");
}

function list(formData: FormData, key: string): string[] {
  return formData.getAll(key).map((value) => (typeof value === "string" ? value : ""));
}

function titleField(formData: FormData): Record<string, unknown> {
  const title = text(formData, "title");
  return title !== undefined ? { title } : {};
}

function listFields(formData: FormData): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  if (has(formData, "times")) fields.times = list(formData, "times");
  if (has(formData, "weekdays") || has(formData, "weekdays_form")) {
    fields.weekdays = list(formData, "weekdays").map(Number);
  }
  return fields;
}

function dateFields(formData: FormData): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  const startDate = text(formData, "startDate");
  if (startDate !== undefined && startDate.trim() !== "") fields.startDate = startDate;
  if (has(formData, "endDate")) {
    const endDate = text(formData, "endDate") ?? "";
    fields.endDate = endDate.trim() === "" ? null : endDate;
  }
  return fields;
}

function textFields(formData: FormData): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  const category = text(formData, "category");
  if (category !== undefined) fields.category = category;
  if (has(formData, "notes")) {
    const notes = text(formData, "notes") ?? "";
    fields.notes = notes.trim() === "" ? null : notes;
  }
  const defaultAlarmMode = text(formData, "defaultAlarmMode");
  if (defaultAlarmMode !== undefined && defaultAlarmMode !== "") {
    fields.defaultAlarmMode = defaultAlarmMode;
  }
  return fields;
}

function booleanFields(formData: FormData): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  if (has(formData, "soundEnabled")) fields.soundEnabled = checked(formData, "soundEnabled");
  if (has(formData, "vibrateEnabled")) fields.vibrateEnabled = checked(formData, "vibrateEnabled");
  return fields;
}

function routineFields(formData: FormData): Record<string, unknown> {
  return {
    ...titleField(formData),
    ...listFields(formData),
    ...dateFields(formData),
    ...textFields(formData),
    ...booleanFields(formData),
  };
}

function rangeIsValid(body: { startDate?: string; endDate?: string | null }): boolean {
  if (!body.startDate || !body.endDate) return true;
  return body.endDate >= body.startDate;
}

export function parseCreateRoutineForm(formData: FormData): ParseResult<CreateRoutineInput> {
  const parsed = createRoutineSchema.safeParse(routineFields(formData));
  if (!parsed.success || !rangeIsValid(parsed.data)) {
    return { ok: false, error: "validation_failed" };
  }
  return { ok: true, body: parsed.data };
}

export function parseUpdateRoutineForm(formData: FormData): ParseResult<UpdateRoutineInput> {
  const parsed = updateRoutineSchema.safeParse(routineFields(formData));
  if (!parsed.success || !rangeIsValid(parsed.data)) {
    return { ok: false, error: "validation_failed" };
  }
  return { ok: true, body: parsed.data };
}

export function parseRoutinePreferences(formData: FormData): ParseResult<PreferencesInput> {
  const fields: Record<string, unknown> = {};
  const alarmMode = text(formData, "myAlarmMode");
  if (alarmMode !== undefined && alarmMode !== "") fields.alarm_mode = alarmMode;
  if (has(formData, "courtesyPush")) fields.courtesy_push = checked(formData, "courtesyPush");
  const parsed = preferencesSchema.safeParse(fields);
  if (!parsed.success) return { ok: false, error: "validation_failed" };
  return { ok: true, body: parsed.data };
}

export function parseResolveOccurrenceForm(formData: FormData): ParseResult<ResolveOccurrenceInput> {
  const parsed = resolveOccurrenceSchema.safeParse({
    date: text(formData, "date"),
    time: text(formData, "time"),
    state: text(formData, "state"),
  });
  if (!parsed.success) return { ok: false, error: "validation_failed" };
  return { ok: true, body: parsed.data };
}

export function parseCorrectOccurrenceForm(formData: FormData): ParseResult<CorrectOccurrenceInput> {
  const rawNote = text(formData, "note");
  const parsed = correctOccurrenceSchema.safeParse({
    date: text(formData, "date"),
    time: text(formData, "time"),
    state: text(formData, "state"),
    note: rawNote === undefined || rawNote.trim() === "" ? null : rawNote,
  });
  if (!parsed.success) return { ok: false, error: "validation_failed" };
  return { ok: true, body: parsed.data };
}

export function parseOccurrenceActionForm(formData: FormData): ParseResult<OccurrenceActionInput> {
  const parsed = occurrenceActionSchema.safeParse({
    date: text(formData, "date"),
    time: text(formData, "time"),
  });
  if (!parsed.success) return { ok: false, error: "validation_failed" };
  return { ok: true, body: parsed.data };
}

/** Deduplicated participant user ids submitted by the picker. */
export function participantIds(formData: FormData): string[] {
  const ids = list(formData, "participant_user")
    .map((value) => value.trim())
    .filter((value) => UUID.test(value));
  return [...new Set(ids)];
}

export function isUuid(value: string | undefined): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** Only same-module paths may be used as a return target after an action. */
export function safeReturnTo(
  value: string | null | undefined,
  prefix: "/panel/routines" | "/app/routines",
  fallback: string,
): string {
  if (typeof value !== "string" || value === "") return fallback;
  const allowed =
    value === prefix || value.startsWith(`${prefix}/`) || value.startsWith(`${prefix}?`);
  const unsafe = ["//", "..", "\\", "\r", "\n"].some((token) => value.includes(token));
  if (!allowed || unsafe) return fallback;
  return value;
}

export function appendQuery(url: string, key: string, value: string): string {
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}
