import { z } from "zod";
import type { OpenApiOperation } from "./registry";
import { component, overrideComponent } from "./schemas";

/**
 * Routines' published contract (sprint 30 spec §9.1). Mirrors the zod edge in
 * `packages/routines/src/schemas/routines.ts` and the service resource views.
 * The Core cannot import a module package, so the two are kept in step by hand
 * and `check:openapi` fails as soon as a route stops being documented.
 */

const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const localTime = z.string().regex(/^\d{2}:\d{2}$/);
const isoInstant = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/);
const categoryKey = z.enum([
  "medication",
  "baby",
  "hygiene",
  "home",
  "food",
  "exercise",
  "pets",
  "other",
]);
const categoryColor = z.enum(["sky", "rose", "cyan", "indigo", "emerald", "amber", "teal", "slate"]);
const categoryIcon = z.enum(["pill", "baby", "droplet", "home", "utensils", "dumbbell", "paw", "tag"]);
const alarmMode = z.enum(["full_screen", "notification", "none"]);
const participantAlarmMode = z.enum(["inherit", "full_screen", "notification", "none"]);
const occurrenceState = z.enum(["pending", "done", "skipped", "missed"]);
const resolvedState = z.enum(["done", "skipped", "missed"]);

export const routineCategorySchema = component(
  "RoutineCategory",
  z
    .object({
      key: categoryKey,
      label: z.string(),
      sort_order: z.number().int(),
      color: categoryColor,
      icon: categoryIcon,
    })
    .strict(),
);

export const routineCatalogueSchema = component(
  "RoutineCatalogue",
  z
    .object({
      locale: z.enum(["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"]),
      categories: z.array(routineCategorySchema),
    })
    .strict(),
);

const participantSchema = z
  .object({
    userId: z.uuid().nullable(),
    displayName: z.string().nullable(),
    isCreator: z.boolean(),
    alarmMode: participantAlarmMode,
    courtesyPush: z.boolean(),
  })
  .strict();

const preferenceSchema = z
  .object({
    alarmMode: participantAlarmMode,
    courtesyPush: z.boolean(),
  })
  .strict();

export const routineSchema = component(
  "Routine",
  z
    .object({
      id: z.uuid(),
      title: z.string(),
      category: categoryKey,
      times: z.array(localTime),
      weekdays: z.array(z.number().int()),
      startDate: calendarDate,
      endDate: calendarDate.nullable(),
      tz: z.string(),
      defaultAlarmMode: alarmMode,
      soundEnabled: z.boolean(),
      vibrateEnabled: z.boolean(),
      notes: z.string().nullable(),
      pausedAt: isoInstant.nullable(),
      state: z.enum(["active", "paused", "finished"]),
      participants: z.array(participantSchema),
      myPreference: preferenceSchema,
      createdBy: z.uuid().nullable(),
      lastEditedBy: z.uuid().nullable(),
      lastEditedAt: isoInstant.nullable(),
      createdAt: isoInstant,
      updatedAt: isoInstant,
    })
    .strict(),
);

const nextOccurrenceSchema = z
  .object({
    date: calendarDate,
    time: localTime,
    scheduledAt: isoInstant,
  })
  .strict();

const todayCountsSchema = z
  .object({
    total: z.number().int(),
    done: z.number().int(),
    skipped: z.number().int(),
    missed: z.number().int(),
    pending: z.number().int(),
  })
  .strict();

export const routineDetailSchema = component(
  "RoutineDetail",
  z
    .object({
      id: z.uuid(),
      title: z.string(),
      category: categoryKey,
      times: z.array(localTime),
      weekdays: z.array(z.number().int()),
      startDate: calendarDate,
      endDate: calendarDate.nullable(),
      tz: z.string(),
      defaultAlarmMode: alarmMode,
      soundEnabled: z.boolean(),
      vibrateEnabled: z.boolean(),
      notes: z.string().nullable(),
      pausedAt: isoInstant.nullable(),
      state: z.enum(["active", "paused", "finished"]),
      participants: z.array(participantSchema),
      myPreference: preferenceSchema,
      createdBy: z.uuid().nullable(),
      lastEditedBy: z.uuid().nullable(),
      lastEditedAt: isoInstant.nullable(),
      createdAt: isoInstant,
      updatedAt: isoInstant,
      nextOccurrence: nextOccurrenceSchema.nullable(),
      today: todayCountsSchema,
    })
    .strict(),
);

export const routineDetailResponseSchema = component(
  "RoutineDetailResponse",
  z.object({ routine: routineDetailSchema }).strict(),
);

export const routineViewResponseSchema = component(
  "RoutineResponse",
  z.object({ routine: routineSchema }).strict(),
);

export const routineListResponseSchema = component(
  "RoutineListResponse",
  z.object({ routines: z.array(routineDetailSchema) }).strict(),
);

const occurrenceMySchema = z
  .object({
    snooze_count: z.number().int(),
    snoozed_until: isoInstant.nullable(),
    dismissed_at: isoInstant.nullable(),
  })
  .strict();

export const occurrenceSchema = component(
  "RoutineOccurrence",
  z
    .object({
      routine_id: z.uuid(),
      title: z.string(),
      category: categoryKey,
      date: calendarDate,
      time: localTime,
      scheduled_at: isoInstant,
      state: occurrenceState,
      occurrence_id: z.uuid().nullable(),
      resolved_by: z.uuid().nullable(),
      resolved_by_name: z.string().nullable(),
      resolved_at: isoInstant.nullable(),
      my: occurrenceMySchema,
    })
    .strict(),
);

export const occurrenceResponseSchema = component(
  "RoutineOccurrenceResponse",
  z.object({ occurrence: occurrenceSchema }).strict(),
);

export const todayResponseSchema = component(
  "RoutineTodayResponse",
  z.object({ date: calendarDate, occurrences: z.array(occurrenceSchema) }).strict(),
);

export const occurrencesResponseSchema = component(
  "RoutineOccurrencesResponse",
  z.object({ occurrences: z.array(occurrenceSchema) }).strict(),
);

export const snoozeResponseSchema = component(
  "RoutineSnoozeResponse",
  z
    .object({
      occurrence: occurrenceSchema,
      my: occurrenceMySchema,
      remaining: z.number().int(),
    })
    .strict(),
);

export const dismissResponseSchema = component(
  "RoutineDismissResponse",
  z.object({ occurrence: occurrenceSchema, my: occurrenceMySchema }).strict(),
);

export const historyEntrySchema = component(
  "RoutineHistoryEntry",
  z
    .object({
      id: z.uuid(),
      routine_id: z.uuid(),
      occurrence_id: z.uuid().nullable(),
      occurrence_date: calendarDate,
      scheduled_time: localTime,
      from_state: resolvedState.nullable(),
      to_state: resolvedState,
      actor_id: z.uuid().nullable(),
      actor_name: z.string().nullable(),
      source: z.enum(["manual", "correction", "auto_missed", "late_sync"]),
      note: z.string().nullable(),
      created_at: isoInstant,
    })
    .strict(),
);

export const historyResponseSchema = component(
  "RoutineHistoryResponse",
  z
    .object({
      history: z.array(historyEntrySchema),
      nextCursor: z.string().nullable(),
    })
    .strict(),
);

export const participantCandidatesResponseSchema = component(
  "RoutineParticipantCandidatesResponse",
  z
    .object({
      candidates: z.array(z.object({ id: z.uuid(), displayName: z.string() }).strict()),
    })
    .strict(),
);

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

export const routineCreateSchema = component(
  "RoutineCreate",
  z
    .object({
      title: z.string().trim().min(1).max(120),
      times,
      weekdays: weekdays.optional(),
      startDate: calendarDate.optional(),
      endDate: calendarDate.nullish(),
      category: categoryKey,
      notes: z.string().trim().min(1).max(2000).nullish(),
      defaultAlarmMode: alarmMode.optional(),
      soundEnabled: z.boolean().optional(),
      vibrateEnabled: z.boolean().optional(),
    })
    .strict(),
);

export const routineUpdateSchema = component(
  "RoutineUpdate",
  z
    .object({
      title: z.string().trim().min(1).max(120).optional(),
      times: times.optional(),
      weekdays: weekdays.optional(),
      startDate: calendarDate.optional(),
      endDate: calendarDate.nullish(),
      category: categoryKey.optional(),
      notes: z.string().trim().min(1).max(2000).nullish(),
      defaultAlarmMode: alarmMode.optional(),
      soundEnabled: z.boolean().optional(),
      vibrateEnabled: z.boolean().optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, { message: "nothing to update" }),
);
overrideComponent("RoutineUpdate", { minProperties: 1 });

export const routineResolveSchema = component(
  "RoutineResolve",
  z
    .object({
      date: calendarDate,
      time: localTime,
      state: z.enum(["done", "skipped"]),
      marked_at: isoInstant.nullish(),
    })
    .strict(),
);

export const routineCorrectSchema = component(
  "RoutineCorrect",
  z
    .object({
      date: calendarDate,
      time: localTime,
      state: resolvedState,
      note: z.string().trim().min(1).max(280).nullish(),
    })
    .strict(),
);

export const routineOccurrenceActionSchema = component(
  "RoutineOccurrenceAction",
  z.object({ date: calendarDate, time: localTime }).strict(),
);

export const routineAddParticipantSchema = component(
  "RoutineAddParticipant",
  z.object({ user_id: z.uuid() }).strict(),
);

export const routinePreferencesSchema = component(
  "RoutinePreferences",
  z
    .object({
      alarm_mode: participantAlarmMode.optional(),
      courtesy_push: z.boolean().optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, { message: "nothing to update" }),
);
overrideComponent("RoutinePreferences", { minProperties: 1 });

const listQuery = z
  .object({ include_paused: z.enum(["true", "false"]).optional() })
  .strict();
const todayQuery = z.object({ date: calendarDate.optional() }).strict();
const historyQuery = z
  .object({
    cursor: z.string().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();
const occurrencesQuery = z.object({ from: calendarDate, to: calendarDate }).strict();
const candidatesQuery = z.object({ q: z.string().trim().max(80).optional() }).strict();
const categoriesQuery = z.object({ locale: z.string().max(16).optional() }).strict();

export const ROUTINES_OPERATIONS: readonly OpenApiOperation[] = [
  {
    method: "get",
    path: "/routines",
    summary: "The caller's routines (created or shared) with state, next take and today counts.",
    scopes: ["routines:read"],
    query: listQuery,
    response: routineListResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/routines",
    summary: "Create a routine; the caller is its creator and first participant.",
    scopes: ["routines:read_write"],
    request: routineCreateSchema,
    response: routineDetailResponseSchema,
    auth: "session",
    status: 201,
  },
  {
    method: "get",
    path: "/routines/today",
    summary: "Projected and materialised takes of the day for the caller's routines.",
    scopes: ["routines:read"],
    query: todayQuery,
    response: todayResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/routines/categories",
    summary: "Closed category catalogue with localized labels, semantic colours and palette icons.",
    scopes: ["routines:read"],
    query: categoriesQuery,
    response: routineCatalogueSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/routines/participant-candidates",
    summary: "People with access to the routines module, for the participant selector.",
    scopes: ["routines:read"],
    query: candidatesQuery,
    response: participantCandidatesResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/routines/{id}",
    summary: "Routine detail with participants, my preference, next take and today counts.",
    scopes: ["routines:read"],
    response: routineDetailResponseSchema,
    auth: "session",
  },
  {
    method: "patch",
    path: "/routines/{id}",
    summary: "Edit a routine (any participant) and reproject pending takes from today on.",
    scopes: ["routines:read_write"],
    request: routineUpdateSchema,
    response: routineDetailResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/routines/{id}",
    summary: "Delete a routine and its history for everyone (any participant).",
    scopes: ["routines:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "get",
    path: "/routines/{id}/history",
    summary: "Transition history of a routine, newest first, cursor paginated.",
    scopes: ["routines:read"],
    query: historyQuery,
    response: historyResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/routines/{id}/occurrences",
    summary: "Materialised takes of a routine in a date range.",
    scopes: ["routines:read"],
    query: occurrencesQuery,
    response: occurrencesResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/routines/{id}/pause",
    summary: "Pause the routine and delete its pending takes from today onward.",
    scopes: ["routines:read_write"],
    response: routineDetailResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/routines/{id}/resume",
    summary: "Resume the routine; only today's future times are materialised.",
    scopes: ["routines:read_write"],
    response: routineDetailResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/routines/{id}/participants",
    summary: "Add a person with access to the module (creator only).",
    scopes: ["routines:read_write"],
    request: routineAddParticipantSchema,
    response: routineDetailResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/routines/{id}/participants/{userId}",
    summary: "Remove a participant (creator only; the creator is protected).",
    scopes: ["routines:read_write"],
    response: routineDetailResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/routines/{id}/leave",
    summary: "A participant leaves; the creator cannot (409 owner_cannot_leave).",
    scopes: ["routines:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "put",
    path: "/routines/{id}/preferences",
    summary: "Set my alarm mode and courtesy push for this routine.",
    scopes: ["routines:read_write"],
    request: routinePreferencesSchema,
    response: routineViewResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/routines/{id}/occurrences/resolve",
    summary: "Mark a take done or not done for everyone (optional marked_at for offline).",
    scopes: ["routines:read_write"],
    request: routineResolveSchema,
    response: occurrenceResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/routines/{id}/occurrences/correct",
    summary: "Correct an already closed take; audited in the history.",
    scopes: ["routines:read_write"],
    request: routineCorrectSchema,
    response: occurrenceResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/routines/{id}/occurrences/snooze",
    summary: "Snooze a pending take for the caller (personal, capped by snooze_max).",
    scopes: ["routines:read_write"],
    request: routineOccurrenceActionSchema,
    response: snoozeResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/routines/{id}/occurrences/dismiss",
    summary: "Dismiss the notice of a pending take for the caller (personal).",
    scopes: ["routines:read_write"],
    request: routineOccurrenceActionSchema,
    response: dismissResponseSchema,
    auth: "session",
  },
];
