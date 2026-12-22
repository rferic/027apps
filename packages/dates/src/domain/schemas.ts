/**
 * Edge validation for the events REST API (spec §9.1).
 *
 * The schemas check shape and literal formats; the shared domain validation in
 * `time.ts`, `reminders.ts` and `source.ts` checks the cross-field invariants
 * (the three time shapes, `yearly` → all-day, reminder offsets, source date
 * ownership) at the use case as well, so a caller outside HTTP gets the same
 * rules.
 */

import { z } from "zod";
import { EVENT_CATEGORY_KEYS, EVENT_KINDS } from "../catalogue";
import { isCalendarDate, isIsoInstant } from "./time";

const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "expected a YYYY-MM-DD calendar date")
  .refine(isCalendarDate, "expected a real calendar date");

const isoInstant = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/,
    "expected an ISO 8601 UTC instant ending in Z",
  )
  .refine(isIsoInstant, "expected a real ISO 8601 UTC instant");

const reminderSchema = z
  .object({
    value: z.number().int().min(1).max(365),
    unit: z.enum(["hours", "days"]),
  })
  .strict();

const participantInput = z
  .object({
    user_id: z.uuid().nullish(),
    display_name: z.string().trim().min(1).max(80).nullish(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.user_id == null && value.display_name == null) {
      ctx.addIssue({
        code: "custom",
        path: ["display_name"],
        message: "each participant needs a user_id or a display_name",
      });
    }
  });

export const createEventSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    kind: z.enum(EVENT_CATEGORY_KEYS),
    allDay: z.boolean().optional(),
    startsOn: calendarDate.nullish(),
    endsOn: calendarDate.nullish(),
    startsAt: isoInstant.nullish(),
    endsAt: isoInstant.nullish(),
    notes: z.string().trim().min(1).max(2000).nullish(),
    reminders: z.array(reminderSchema).max(10).optional(),
    participants: z.array(participantInput).max(100).optional(),
  })
  .strict();

export const updateEventSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    kind: z.enum(EVENT_CATEGORY_KEYS).optional(),
    allDay: z.boolean().optional(),
    startsOn: calendarDate.nullish(),
    endsOn: calendarDate.nullish(),
    startsAt: isoInstant.nullish(),
    endsAt: isoInstant.nullish(),
    notes: z.string().trim().min(1).max(2000).nullish(),
    reminders: z.array(reminderSchema).max(10).optional(),
    participants: z.array(participantInput).max(100).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "nothing to update" });

export const eventKindSchema = z.enum(EVENT_KINDS);

export const categoriesQuerySchema = z
  .object({
    locale: z.string().max(16).optional(),
  })
  .strict();

export const listEventsQuerySchema = z
  .object({
    from: calendarDate,
    to: calendarDate,
    kind: eventKindSchema.optional(),
  })
  .strict()
  .refine((value) => value.from <= value.to, {
    message: "to must be on or after from",
    path: ["to"],
  });

export const upcomingEventsQuerySchema = z
  .object({
    days: z.coerce.number().int().min(1).max(365).optional(),
  })
  .strict();

export const participantCandidatesQuerySchema = z
  .object({
    q: z.string().trim().max(80).optional(),
  })
  .strict();

export type ReminderInput = z.infer<typeof reminderSchema>;
export type ParticipantInput = z.infer<typeof participantInput>;
export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type ListEventsQuery = z.infer<typeof listEventsQuerySchema>;
export type UpcomingEventsQuery = z.infer<typeof upcomingEventsQuerySchema>;
export type ParticipantCandidatesQuery = z.infer<typeof participantCandidatesQuerySchema>;
