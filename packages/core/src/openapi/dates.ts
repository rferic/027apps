import { z } from "zod";
import type { OpenApiOperation } from "./registry";
import { component, overrideComponent } from "./schemas";

/**
 * Dates' published contract (sprint 27 spec §9.1). The bodies mirror
 * `packages/dates/src/domain/schemas.ts` and the views mirror the domain
 * service types; the Core cannot import a module package, so the two are kept
 * in step by hand and `check:openapi` fails as soon as a route stops being
 * documented.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoInstant = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/);
const eventCategoryKey = z.enum([
  "birthday",
  "anniversary",
  "child",
  "wedding",
  "school",
  "extracurricular",
  "medical",
  "vaccine",
  "party",
  "trip",
  "sport",
  "paperwork",
  "bill",
  "car",
  "home",
  "reminder",
  "work",
  "other",
]);
const eventKind = z.enum([
  "birthday",
  "anniversary",
  "child",
  "wedding",
  "school",
  "extracurricular",
  "medical",
  "vaccine",
  "party",
  "trip",
  "sport",
  "paperwork",
  "bill",
  "car",
  "home",
  "reminder",
  "work",
  "other",
  "source",
  "google",
]);
const eventGroupKey = z.enum(["family", "school", "health", "leisure_travel", "home_life", "other"]);
const categoryColor = z.enum([
  "teal",
  "emerald",
  "indigo",
  "violet",
  "amber",
  "rose",
  "sky",
  "slate",
  "graphite",
  "fuchsia",
]);
const categoryIcon = z.enum([
  "cake",
  "heart",
  "smile",
  "gem",
  "graduation-cap",
  "palette",
  "stethoscope",
  "syringe",
  "sparkles",
  "plane",
  "dumbbell",
  "file-text",
  "receipt",
  "car",
  "home",
  "bell",
  "briefcase",
  "tag",
  "users",
  "heart-pulse",
  "folder",
  "link",
]);
const eventRecurrence = z.enum(["none", "yearly"]);
const eventLocale = z.enum(["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"]);

export const eventCategorySchema = component(
  "EventCategory",
  z
    .object({
      key: eventKind,
      group_key: eventGroupKey.nullable(),
      color: categoryColor,
      icon: categoryIcon,
      group_color: categoryColor.nullable(),
      group_icon: categoryIcon.nullable(),
    })
    .strict(),
);

export const eventCatalogueSchema = component(
  "EventCatalogue",
  z
    .object({
      locale: eventLocale,
      groups: z.array(
        z
          .object({
            key: eventGroupKey,
            label: z.string(),
            sort_order: z.number().int(),
            color: categoryColor,
            icon: categoryIcon,
          })
          .strict(),
      ),
      categories: z.array(
        z
          .object({
            key: eventCategoryKey,
            group_key: eventGroupKey,
            label: z.string(),
            sort_order: z.number().int(),
            color: categoryColor,
            icon: categoryIcon,
          })
          .strict(),
      ),
      source: z
        .object({
          key: z.literal("source"),
          label: z.string(),
          color: categoryColor,
          icon: categoryIcon,
        })
        .strict(),
    })
    .strict(),
);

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
      category: eventCategorySchema,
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
      kind: eventCategoryKey,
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
      kind: eventCategoryKey.optional(),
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

const categoriesQuery = z
  .object({
    locale: z.string().max(16).optional(),
  })
  .strict();

export const googleConnectionSchema = component(
  "GoogleConnection",
  z
    .object({
      googleAccountEmail: z.string().nullable(),
      calendarId: z.string(),
      calendarSummary: z.string().nullable(),
      status: z.enum(["connected", "needs_reauth"]),
      lastSyncAt: isoInstant.nullable(),
      lastError: z.string().nullable(),
    })
    .strict(),
);

export const googleStatusResponseSchema = component(
  "GoogleStatusResponse",
  z
    .object({
      configured: z.boolean(),
      redirectUri: z.string(),
      connection: googleConnectionSchema.nullable(),
    })
    .strict(),
);

export const googleConnectResponseSchema = component(
  "GoogleConnectResponse",
  z.object({ authUrl: z.string(), redirectUri: z.string() }).strict(),
);

export const googleCalendarSchema = component(
  "GoogleCalendar",
  z
    .object({
      id: z.string(),
      summary: z.string(),
      primary: z.boolean(),
      accessRole: z.string(),
    })
    .strict(),
);

export const googleCalendarListResponseSchema = component(
  "GoogleCalendarListResponse",
  z.object({ calendars: z.array(googleCalendarSchema) }).strict(),
);

export const googleSelectCalendarSchema = component(
  "GoogleSelectCalendar",
  z.object({ calendarId: z.string().trim().min(1).max(512) }).strict(),
);

export const googleSelectCalendarResponseSchema = component(
  "GoogleSelectCalendarResponse",
  z.object({ connection: googleConnectionSchema }).strict(),
);

export const googleSyncResultSchema = component(
  "GoogleSyncResult",
  z
    .object({
      status: z.enum(["synced", "needs_reauth", "busy", "error"]),
      pushed: z.number().int(),
      pulled: z.number().int(),
      deleted: z.number().int(),
      lastSyncAt: isoInstant.nullable().optional(),
      lastError: z.string().nullable().optional(),
    })
    .strict(),
);

export const googleSyncResponseSchema = component(
  "GoogleSyncResponse",
  z
    .object({
      result: googleSyncResultSchema,
      connection: googleConnectionSchema.nullable(),
    })
    .strict(),
);

export const googleDisconnectResponseSchema = component(
  "GoogleDisconnectResponse",
  z.object({ disconnected: z.boolean() }).strict(),
);

export const googleEventSyncStateSchema = component(
  "GoogleEventSyncState",
  z
    .object({
      selected: z.boolean(),
      calendarId: z.string().nullable(),
      calendarSummary: z.string().nullable(),
      googleEventId: z.string().nullable(),
      status: z.enum([
        "not_connected",
        "not_selected",
        "pending",
        "synced",
        "needs_reauth",
        "error",
      ]),
      lastError: z.string().nullable(),
      lastSyncedAt: isoInstant.nullable(),
    })
    .strict(),
);

export const googleEventSelectSchema = component(
  "GoogleEventSelect",
  z
    .object({
      calendarId: z.string().trim().min(1).max(512).optional(),
    })
    .strict(),
);

export const googleEventSyncResponseSchema = component(
  "GoogleEventSyncResponse",
  z
    .object({
      configured: z.boolean(),
      connection: googleConnectionSchema.nullable(),
      sync: googleEventSyncStateSchema,
    })
    .strict(),
);

export const DATES_OPERATIONS: readonly OpenApiOperation[] = [
  {
    method: "get",
    path: "/dates",
    summary: "The caller's events occupying a calendar-day range (all-day days, timed overlap, yearly projection).",
    scopes: ["dates:read"],
    query: eventsQuery,
    response: eventListSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/dates",
    summary: "Create an event; the caller is its creator. A source projection cannot be created here.",
    scopes: ["dates:read_write"],
    request: eventCreateSchema,
    response: eventResponseSchema,
    auth: "session",
    status: 201,
  },
  {
    method: "get",
    path: "/dates/upcoming",
    summary: "The caller's upcoming events, ordered by start. Optional days (1..365) bounds the window; without it, all future events up to 50 are returned.",
    scopes: ["dates:read"],
    query: upcomingQuery,
    response: eventListSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/dates/categories",
    summary:
      "Closed event catalogue (6 groups and 18 selectable categories, with the reserved source kind apart) with labels translated to the request locale and each group/category colour and icon.",
    scopes: ["dates:read"],
    query: categoriesQuery,
    response: eventCatalogueSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/dates/participant-candidates",
    summary: "People with access to the dates module, for the participant selector.",
    scopes: ["dates:read"],
    query: candidatesQuery,
    response: eventParticipantCandidateListSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/dates/{id}",
    summary: "Event detail with reminders and source, if the caller is audience.",
    scopes: ["dates:read"],
    response: eventResponseSchema,
    auth: "session",
  },
  {
    method: "patch",
    path: "/dates/{id}",
    summary: "Edit an event (any audience); a source event rejects any date field with source_managed.",
    scopes: ["dates:read_write"],
    request: eventUpdateSchema,
    response: eventResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/dates/{id}",
    summary: "Archive an event, or dismiss a source projection (any audience).",
    scopes: ["dates:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "post",
    path: "/dates/{id}/leave",
    summary: "A participant leaves the event; the creator cannot (409 owner_cannot_leave).",
    scopes: ["dates:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "get",
    path: "/dates/google/status",
    summary:
      "Google Calendar configuration (configured boolean from deployment env vars or stored settings, exact redirect URI) and the caller's connection; tokens are never returned.",
    scopes: ["dates:read"],
    response: googleStatusResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/dates/google/connect",
    summary: "Starts the Google OAuth flow: stores a single-use state and returns the authorization URL.",
    scopes: ["dates:read_write"],
    response: googleConnectResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/dates/google/callback",
    summary:
      "Google OAuth redirect target: verifies state, exchanges the code and stores encrypted tokens, then redirects (302) to /app/dates/google.",
    scopes: [],
    auth: "public",
    status: 204,
    responses: {
      "302": { description: "Redirect to /app/dates/google with google=connected or google=error&code=..." },
    },
    errorDefault: false,
  },
  {
    method: "post",
    path: "/dates/google/disconnect",
    summary: "Revokes the refresh token at Google when possible and deletes the local connection; events stay.",
    scopes: ["dates:read_write"],
    response: googleDisconnectResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/dates/google/calendars",
    summary: "The caller's writable Google calendars (primary first).",
    scopes: ["dates:read"],
    response: googleCalendarListResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/dates/google/calendar",
    summary:
      "Selects the connection's default calendar (new selections and Google→Dates import); changing it archives the user's imported google events, removes their links/selections and resets the token while explicit per-event selections stay.",
    scopes: ["dates:read_write"],
    request: googleSelectCalendarSchema,
    response: googleSelectCalendarResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/dates/google/sync",
    summary:
      "Runs the caller's Google Calendar sync now: pulls the default calendar and pushes only the caller's explicit per-event selections (busy when a cron tick holds the claim).",
    scopes: ["dates:read_write"],
    response: googleSyncResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/dates/{id}/google",
    summary:
      "The caller's own Google Calendar sync state for one visible event (selected, calendar, link/status); 404 when the event is not visible.",
    scopes: ["dates:read"],
    response: googleEventSyncResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/dates/{id}/google",
    summary:
      "Selects the caller's Google sync for one visible event on a writable calendar (defaults to the connection calendar); re-selecting another calendar moves the Google copy without duplicates.",
    scopes: ["dates:read_write"],
    request: googleEventSelectSchema,
    response: googleEventSyncResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/dates/{id}/google",
    summary:
      "Removes only the caller's selection and Google copy (best-effort) with a link tombstone; the local event remains.",
    scopes: ["dates:read_write"],
    response: googleEventSyncResponseSchema,
    auth: "session",
  },
];
