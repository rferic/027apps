import {
  createPostgresIdempotencyStore,
  parseIdempotencyKey,
  withIdempotency,
  type IdempotencyStore,
} from "@027apps/core/api/idempotency.js";
import {
  createEvent,
  deleteEvent,
  getEvent,
  leaveEvent,
  listEvents,
  participantCandidates,
  upcomingEvents,
  updateEvent,
  type CreateEventData,
  type EventView,
  type EventsDeps,
  type ListEventsQuery,
  type ParticipantCandidate,
  type ParticipantCandidatesQuery,
  type UpcomingEventsQuery,
  type UpdateEventData,
} from "@027apps/events/service.js";

export interface EventsCaseDeps {
  events: EventsDeps;
  /** Defaults to the Core Postgres adopter over `public.api_idempotency`. */
  idempotencyStore?: IdempotencyStore;
}

function runIdempotent<T>(args: {
  deps: EventsCaseDeps;
  userId: string;
  key: string | null | undefined;
  endpoint: string;
  payload: unknown;
  run: () => Promise<T>;
}): Promise<T> {
  const parsed = parseIdempotencyKey(args.key);
  if (!parsed) return args.run();
  const store = args.deps.idempotencyStore ?? createPostgresIdempotencyStore(args.deps.events.db);
  return withIdempotency(
    store,
    { callerKind: "delegated", callerId: args.userId, endpoint: args.endpoint, key: parsed },
    args.payload,
    args.run,
  );
}

export async function listEventsCase(
  deps: EventsCaseDeps,
  userId: string,
  query: ListEventsQuery,
): Promise<{ events: EventView[] }> {
  return { events: await listEvents(deps.events, userId, query) };
}

export async function upcomingEventsCase(
  deps: EventsCaseDeps,
  userId: string,
  query: UpcomingEventsQuery,
): Promise<{ events: EventView[] }> {
  return { events: await upcomingEvents(deps.events, userId, query) };
}

export async function participantCandidatesCase(
  deps: EventsCaseDeps,
  query: ParticipantCandidatesQuery,
): Promise<{ candidates: ParticipantCandidate[] }> {
  return { candidates: await participantCandidates(deps.events, query) };
}

export async function getEventCase(
  deps: EventsCaseDeps,
  userId: string,
  eventId: string,
): Promise<{ event: EventView }> {
  return { event: await getEvent(deps.events, userId, eventId) };
}

export async function createEventCase(
  deps: EventsCaseDeps,
  args: {
    userId: string;
    body: CreateEventData;
    idempotencyKey?: string | null;
  },
): Promise<{ event: EventView }> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: "events/create",
    payload: args.body,
    run: async () => ({ event: await createEvent(deps.events, args.userId, args.body) }),
  });
}

export async function updateEventCase(
  deps: EventsCaseDeps,
  args: {
    userId: string;
    eventId: string;
    body: UpdateEventData;
    idempotencyKey?: string | null;
  },
): Promise<{ event: EventView }> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `events/update/${args.eventId}`,
    payload: { event_id: args.eventId, ...args.body },
    run: async () => ({
      event: await updateEvent(deps.events, args.userId, args.eventId, args.body),
    }),
  });
}

export async function deleteEventCase(
  deps: EventsCaseDeps,
  args: {
    userId: string;
    eventId: string;
    idempotencyKey?: string | null;
  },
): Promise<{ deleted: true }> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `events/delete/${args.eventId}`,
    payload: { event_id: args.eventId },
    run: async () => {
      await deleteEvent(deps.events, args.userId, args.eventId);
      return { deleted: true as const };
    },
  });
}

export async function leaveEventCase(
  deps: EventsCaseDeps,
  args: {
    userId: string;
    eventId: string;
    idempotencyKey?: string | null;
  },
): Promise<{ left: true }> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `events/leave/${args.eventId}`,
    payload: { event_id: args.eventId },
    run: async () => {
      await leaveEvent(deps.events, args.userId, args.eventId);
      return { left: true as const };
    },
  });
}
