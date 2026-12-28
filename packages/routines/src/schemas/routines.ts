import { z } from "zod";
import { ROUTINE_CATEGORY_KEYS } from "../catalogue";
import { isCalendarDate, isIsoInstant, isLocalTime } from "../domain/datetime";

const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "expected a YYYY-MM-DD calendar date")
  .refine(isCalendarDate, "expected a real calendar date");

const localTime = z
  .string()
  .regex(/^\d{2}:\d{2}$/, "expected a local HH:MM time")
  .refine(isLocalTime, "expected a real local HH:MM time");

const isoInstant = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/,
    "expected an ISO 8601 UTC instant ending in Z",
  )
  .refine(isIsoInstant, "expected a real ISO 8601 UTC instant");

const alarmMode = z.enum(["full_screen", "notification", "none"]);
const participantAlarmMode = z.enum(["inherit", "full_screen", "notification", "none"]);

const weekdays = z
  .array(z.number().int().min(1).max(7))
  .min(1)
  .max(7)
  .refine((days) => new Set(days).size === days.length, "weekdays cannot repeat a day");

const times = z
  .array(localTime)
  .min(1)
  .max(24)
  .refine((entries) => new Set(entries).size === entries.length, "times cannot repeat HH:MM");

const title = z.string().trim().min(1).max(120);
const notes = z.string().trim().min(1).max(2000).nullish();

export const createRoutineSchema = z
  .object({
    title,
    times,
    weekdays: weekdays.optional(),
    startDate: calendarDate.optional(),
    endDate: calendarDate.nullish(),
    category: z.enum(ROUTINE_CATEGORY_KEYS),
    notes,
    defaultAlarmMode: alarmMode.optional(),
    soundEnabled: z.boolean().optional(),
    vibrateEnabled: z.boolean().optional(),
  })
  .strict();

export const updateRoutineSchema = z
  .object({
    title: title.optional(),
    times: times.optional(),
    weekdays: weekdays.optional(),
    startDate: calendarDate.optional(),
    endDate: calendarDate.nullish(),
    category: z.enum(ROUTINE_CATEGORY_KEYS).optional(),
    notes,
    defaultAlarmMode: alarmMode.optional(),
    soundEnabled: z.boolean().optional(),
    vibrateEnabled: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "nothing to update" });

export const resolveOccurrenceSchema = z
  .object({
    date: calendarDate,
    time: localTime,
    state: z.enum(["done", "skipped"]),
    marked_at: isoInstant.nullish(),
  })
  .strict();

export const correctOccurrenceSchema = z
  .object({
    date: calendarDate,
    time: localTime,
    state: z.enum(["done", "skipped", "missed"]),
    note: z.string().trim().min(1).max(280).nullish(),
  })
  .strict();

export const occurrenceActionSchema = z
  .object({
    date: calendarDate,
    time: localTime,
  })
  .strict();

export const addParticipantSchema = z.object({ user_id: z.uuid() }).strict();

export const preferencesSchema = z
  .object({
    alarm_mode: participantAlarmMode.optional(),
    courtesy_push: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "nothing to update" });

export const todayQuerySchema = z.object({ date: calendarDate.optional() }).strict();

export const listRoutinesQuerySchema = z
  .object({
    include_paused: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
  })
  .strict();

export const historyQuerySchema = z
  .object({
    cursor: z.string().trim().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

export const occurrencesRangeQuerySchema = z
  .object({
    from: calendarDate,
    to: calendarDate,
  })
  .strict()
  .refine((value) => value.from <= value.to, {
    message: "to must be on or after from",
    path: ["to"],
  });

export const categoriesQuerySchema = z.object({ locale: z.string().max(16).optional() }).strict();

export const participantCandidatesQuerySchema = z
  .object({ q: z.string().trim().max(80).optional() })
  .strict();

export type CreateRoutineInput = z.infer<typeof createRoutineSchema>;
export type UpdateRoutineInput = z.infer<typeof updateRoutineSchema>;
export type ResolveOccurrenceInput = z.infer<typeof resolveOccurrenceSchema>;
export type CorrectOccurrenceInput = z.infer<typeof correctOccurrenceSchema>;
export type OccurrenceActionInput = z.infer<typeof occurrenceActionSchema>;
export type PreferencesInput = z.infer<typeof preferencesSchema>;
export type HistoryQuery = z.infer<typeof historyQuerySchema>;
export type OccurrencesRangeQuery = z.infer<typeof occurrencesRangeQuerySchema>;
export type ListRoutinesQuery = z.infer<typeof listRoutinesQuerySchema>;
