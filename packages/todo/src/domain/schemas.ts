import { z } from "zod";

/**
 * Edge validation for the NotNow endpoints (spec §6). Lengths are generous here
 * and exact in the domain, which counts code points: an emoji is one character.
 */

// A calendar date, not just four digits-two-two: "2026-02-31" used to reach
// PostgreSQL and come back as a 500 (`22008`).
const isoDate = z.iso.date();
/** A local time of day, 00:00–23:59. No seconds: the field is minutes. */
const localTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "expected HH:MM");
const period = z.enum(["infinite", "weekly", "monthly", "yearly"]);

/** A time without its day is refused with the offending field named. */
function timeNeedsDay(
  value: { planned_on?: unknown; planned_time?: unknown; due_on?: unknown; due_time?: unknown },
  ctx: z.RefinementCtx,
): void {
  if (value.planned_time != null && value.planned_on == null) {
    ctx.addIssue({
      code: "custom",
      path: ["planned_time"],
      message: "a planned time needs its day",
    });
  }
  if (value.due_time != null && value.due_on == null) {
    ctx.addIssue({ code: "custom", path: ["due_time"], message: "a due time needs its day" });
  }
}

export const createGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(240),
    timezone: z.string().min(1).max(64).optional(),
    power_enabled: z.boolean().optional(),
    power_period: period.optional(),
  })
  .strict();

export const updateGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(240).optional(),
    timezone: z.string().min(1).max(64).optional(),
    power_enabled: z.boolean().optional(),
    power_period: period.optional(),
  })
  .strict();

export const addMemberSchema = z.object({ user_id: z.uuid() }).strict();

export const createTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(240),
    notes: z.string().max(4000).nullish(),
    power: z.number().int().min(1).max(5).nullish(),
    assignee_id: z.uuid().nullish(),
    planned_on: isoDate.nullish(),
    planned_time: localTime.nullish(),
    due_on: isoDate.nullish(),
    due_time: localTime.nullish(),
    recurrence: z.enum(["none", "daily", "weekly", "monthly", "yearly"]).optional(),
    repeat_until: isoDate.nullish(),
    keep_assignee: z.boolean().optional(),
  })
  .strict()
  .superRefine(timeNeedsDay);

// A patch may set only the time of a day that already exists, so the pair is
// checked against the stored row by the domain; the edge only validates shapes.
export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(240).optional(),
    notes: z.string().max(4000).nullish(),
    power: z.number().int().min(1).max(5).nullish(),
    planned_on: isoDate.nullish(),
    planned_time: localTime.nullish(),
    due_on: isoDate.nullish(),
    due_time: localTime.nullish(),
    repeat_until: isoDate.nullish(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "nothing to update" });

export const reorderGroupsSchema = z
  .object({
    group_ids: z.array(z.uuid()).min(1).max(100),
  })
  .strict()
  .refine((value) => new Set(value.group_ids).size === value.group_ids.length, {
    message: "group_ids must not repeat",
  });

export const taskQuerySchema = z
  .object({
    state: z.enum(["pending", "done", "all"]).optional(),
    assignee: z.literal("me").optional(),
    overdue: z.enum(["1", "true"]).optional(),
    planned: z.enum(["1", "true"]).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    cursor: z.string().max(200).optional(),
  })
  .strict();

export const requestQuerySchema = z
  .object({ direction: z.enum(["incoming", "outgoing"]).default("incoming") })
  .strict();
