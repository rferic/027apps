import { z } from "zod";
import { ROUTINE_CATEGORY_KEYS } from "../catalogue";
import {
  addParticipantSchema,
  categoriesQuerySchema,
  correctOccurrenceSchema,
  createRoutineSchema,
  historyQuerySchema,
  occurrenceActionSchema,
  participantCandidatesQuerySchema,
  preferencesSchema,
  resolveOccurrenceSchema,
  updateRoutineSchema,
} from "./routines";

/** The REST schemas, re-exported for registry tests and tool composition. */
export {
  addParticipantSchema,
  categoriesQuerySchema,
  correctOccurrenceSchema,
  createRoutineSchema,
  historyQuerySchema,
  occurrenceActionSchema,
  participantCandidatesQuerySchema,
  preferencesSchema,
  resolveOccurrenceSchema,
  updateRoutineSchema,
};

const idempotencyKey = z.string().trim().min(1).max(200).optional();
const routineId = z.uuid();
const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "expected a YYYY-MM-DD calendar date");
const localTime = z.string().regex(/^\d{2}:\d{2}$/, "expected a local HH:MM time");
const isoInstant = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/,
    "expected an ISO 8601 UTC instant ending in Z",
  );
const alarmMode = z.enum(["full_screen", "notification", "none"]);
const createFields = {
  title: z.string().trim().min(1).max(120),
  times: z
    .array(localTime)
    .min(1)
    .max(24)
    .refine((entries) => new Set(entries).size === entries.length, "times cannot repeat HH:MM"),
  weekdays: z
    .array(z.number().int().min(1).max(7))
    .min(1)
    .max(7)
    .refine((days) => new Set(days).size === days.length, "weekdays cannot repeat a day")
    .optional(),
  start_date: calendarDate.optional(),
  end_date: calendarDate.nullish(),
  category: z.enum(ROUTINE_CATEGORY_KEYS),
  notes: z.string().trim().min(1).max(2000).nullish(),
  default_alarm_mode: alarmMode.optional(),
  sound_enabled: z.boolean().optional(),
  vibrate_enabled: z.boolean().optional(),
};

export const mcpListArgs = z
  .object({ include_paused: z.boolean().optional() })
  .strict();

export const mcpTodayArgs = z.object({ date: calendarDate.optional() }).strict();

export const mcpHistoryArgs = z
  .object({
    routine_id: routineId,
    limit: z.number().int().min(1).max(100).optional(),
  })
  .strict();

export const mcpCreateArgs = z
  .object({ ...createFields, idempotency_key: idempotencyKey })
  .strict();

export const mcpUpdateArgs = z
  .object({
    routine_id: routineId,
    title: createFields.title.optional(),
    times: createFields.times.optional(),
    weekdays: createFields.weekdays,
    start_date: calendarDate.optional(),
    end_date: calendarDate.nullish(),
    category: createFields.category.optional(),
    notes: createFields.notes,
    default_alarm_mode: alarmMode.optional(),
    sound_enabled: z.boolean().optional(),
    vibrate_enabled: z.boolean().optional(),
    paused: z.boolean().optional(),
    idempotency_key: idempotencyKey,
  })
  .strict()
  .refine(
    (value) =>
      Object.keys(value).some((key) => key !== "routine_id" && key !== "idempotency_key"),
    { message: "nothing to update" },
  );

export const mcpMarkArgs = z
  .object({
    routine_id: routineId,
    date: calendarDate,
    time: localTime,
    state: z.enum(["done", "skipped"]),
    marked_at: isoInstant.nullish(),
    idempotency_key: idempotencyKey,
  })
  .strict();

export const mcpCorrectArgs = z
  .object({
    routine_id: routineId,
    date: calendarDate,
    time: localTime,
    state: z.enum(["done", "skipped", "missed"]),
    note: z.string().trim().min(1).max(280).nullish(),
    idempotency_key: idempotencyKey,
  })
  .strict();

export const mcpDeleteArgs = z
  .object({ routine_id: routineId, idempotency_key: idempotencyKey })
  .strict();

export type McpCreateArgs = z.infer<typeof mcpCreateArgs>;
export type McpUpdateArgs = z.infer<typeof mcpUpdateArgs>;
