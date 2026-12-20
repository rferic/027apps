import { z } from "zod";
import type { OpenApiOperation } from "./registry";
import { component, overrideComponent } from "./schemas";

/**
 * Events' published contract (sprint 27 spec §9.1). The bodies mirror
 * `packages/events/src/domain/schemas.ts` and the views mirror the domain
 * service types; the Core cannot import a module package, so the two are kept
 * in step by hand and `check:openapi` fails as soon as a route stops being
 * documented.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoInstant = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/);
const eventKind = z.enum(["birthday", "anniversary", "reminder", "source"]);
const eventRecurrence = z.enum(["none", "yearly"]);

export const eventReminderSchema = component(
  "EventReminder",
  z
    .object({
      value: z.number().int().min(1).max(365),
      unit: z.enum(["hours", "days"]),
    })
    .strict(),
);

const participantInput = component(
  "EventParticipantInput",
  z
    .object({
      user_id: z.uuid().nullish(),
      display_name: z.string().trim().min(1).max(80).nullish(),
    })
    .strict(),
);

export const eventParticipantSchema = component(
  "EventParticipant",
  z
    .object({
      id: z.uuid(),
      displayName: z.string(),
      userId: z.uuid().nullable(),
      sortOrder: z.number().int(),
    })
    .strict(),
);

export const eventSourceSchema = component(
  "EventSource",
  z
    .object({
      moduleKey: z.string(),
      recordId: z.string(),
      field: z.string(),
    })
    .strict(),
);

export const eventSchema = component(
  "Event",
  z
    .object({
      id: z.uuid(),
      title: z.string(),
      kind: eventKind,
      recurrence: eventRecurrence,
      allDay: z.boolean(),
      startsOn: isoDate.nullable(),
      endsOn: isoDate.nullable(),
      startsAt: isoInstant,
      endsAt: isoInstant.nullable(),
      tz: z.string(),
      notes: z.string().nullable(),
      reminders: z.array(eventReminderSchema),
      participants: z.array(eventParticipantSchema),
      source: eventSourceSchema.nullable(),
      created_by: z.uuid().nullable(),
      last_edited_by: z.uuid().nullable(),
      last_edited_at: isoInstant.nullable(),
      created_at: isoInstant,
      updated_at: isoInstant,
    })
    .strict(),
);

export const eventListSchema = component(
  "EventList",
  z.object({ events: z.array(eventSchema) }).strict(),
);

export const eventResponseSchema = component(
  "EventResponse",
  z.object({ event: eventSchema }).strict(),
);

export const eventParticipantCandidateSchema = component(
  "EventParticipantCandidate",
  z
    .object({
      id: z.uuid(),
      displayName: z.string(),
    })
    .strict(),
);

export const eventParticipantCandidateListSchema = component(
  "EventParticipantCandidateList",
  z.object({ candidates: z.array(eventParticipantCandidateSchema) }).strict(),
);

export const eventCreateSchema = component(
  "EventCreate",
  z
    .object({
      title: z.string().trim().min(1).max(120),
      kind: z.enum(["birthday", "anniversary", "reminder"]),
      allDay: z.boolean().optional(),
      startsOn: isoDate.nullish(),
      endsOn: isoDate.nullish(),
      startsAt: isoInstant.nullish(),
      endsAt: isoInstant.nullish(),
      notes: z.string().trim().min(1).max(2000).nullish(),
      reminders: z.array(eventReminderSchema).max(10).optional(),
      participants: z.array(participantInput).max(100).optional(),
    })
    .strict(),
);

export const eventUpdateSchema = component(
  "EventUpdate",
  z
    .object({
      title: z.string().trim().min(1).max(120).optional(),
      allDay: z.boolean().optional(),
      startsOn: isoDate.nullish(),
      endsOn: isoDate.nullish(),
      startsAt: isoInstant.nullish(),
      endsAt: isoInstant.nullish(),
      notes: z.string().trim().min(1).max(2000).nullish(),
      reminders: z.array(eventReminderSchema).max(10).optional(),
      participants: z.array(participantInput).max(100).optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, { message: "nothing to update" }),
);
overrideComponent("EventUpdate", { minProperties: 1 });

const eventsQuery = z
  .object({
    from: isoDate,
    to: isoDate,
    kind: eventKind.optional(),
  })
  .strict();

const upcomingQuery = z
  .object({
    days: z.coerce.number().int().min(1).max(365).optional(),
  })
  .strict();

const candidatesQuery = z
  .object({
    q: z.string().trim().max(80).optional(),
  })
  .strict();

export const EVENTS_OPERATIONS: readonly OpenApiOperation[] = [
  {
    method: "get",
    path: "/events",
    summary: "The caller's events occupying a calendar-day range (all-day days, timed overlap, yearly projection).",
    scopes: ["events:read"],
    query: eventsQuery,
    response: eventListSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/events",
    summary: "Create an event; the caller is its creator. A source projection cannot be created here.",
    scopes: ["events:read_write"],
    request: eventCreateSchema,
    response: eventResponseSchema,
    auth: "session",
    status: 201,
  },
  {
    method: "get",
    path: "/events/upcoming",
    summary: "The caller's events starting in the next N days (1..365, default 30).",
    scopes: ["events:read"],
    query: upcomingQuery,
    response: eventListSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/events/participant-candidates",
    summary: "People with access to the events module, for the participant selector.",
    scopes: ["events:read"],
    query: candidatesQuery,
    response: eventParticipantCandidateListSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/events/{id}",
    summary: "Event detail with reminders and source, if the caller is audience.",
    scopes: ["events:read"],
    response: eventResponseSchema,
    auth: "session",
  },
  {
    method: "patch",
    path: "/events/{id}",
    summary: "Edit an event (any audience); a source event rejects any date field with source_managed.",
    scopes: ["events:read_write"],
    request: eventUpdateSchema,
    response: eventResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/events/{id}",
    summary: "Archive an event, or dismiss a source projection (any audience).",
    scopes: ["events:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "post",
    path: "/events/{id}/leave",
    summary: "A participant leaves the event; the creator cannot (409 owner_cannot_leave).",
    scopes: ["events:read_write"],
    auth: "session",
    status: 204,
  },
];
