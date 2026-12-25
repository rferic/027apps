import type { Caller } from "@027apps/core/api/types.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { moduleScopesForCaller } from "@027apps/core/modules/service.js";
import {
  readEventsFormSettings,
  type EventsFormSettings,
} from "@027apps/dates/panel.js";
import { monthRange } from "@027apps/dates/panel.js";
import {
  EventsDomainError,
} from "@027apps/dates/domain/errors.js";
import {
  getEvent,
  listEvents,
  participantCandidates,
  upcomingEvents,
  type EventView,
  type EventsDeps,
  type ParticipantCandidate,
} from "@027apps/dates/service.js";
import { getInfra, runInTransaction } from "@/lib/api/door";
import type { PanelUser } from "@/lib/panel-guard";

/**
 * Server-side data for the Dates screen of `/app`. It calls the same use
 * cases as the REST API and the panel (including the participant-candidates
 * use case behind endpoint 08) with the service pool, so the browser never
 * fetches `/api/v1` and never holds a token. Every read first checks that the
 * module is active and the caller has access; a revoked grant behaves like a
 * module that is off.
 */

export interface DatesEventsContext {
  db: QueryClient;
  events: EventsDeps;
}

function callerFor(user: PanelUser): Caller {
  return { kind: "session", userId: user.id, role: user.role };
}

export async function datesEventsContext(): Promise<DatesEventsContext> {
  const { settingsDeps } = await getInfra();
  const db = settingsDeps.db;
  return { db, events: { db, withTransaction: runInTransaction } };
}

/** Module `active` and an admin, public module or active grant for the caller. */
export async function hasDatesAccess(user: PanelUser): Promise<boolean> {
  const { db } = await datesEventsContext();
  const scopes = await moduleScopesForCaller({ db }, callerFor(user), "dates");
  return scopes !== null;
}

function isHidden(error: unknown): boolean {
  return (
    error instanceof EventsDomainError &&
    (error.code === "not_found" || error.code === "forbidden")
  );
}

/** The caller's upcoming events (all future, or bounded to `days`), or `null` without access. */
export async function loadDatesUpcoming(
  user: PanelUser,
  days?: number,
): Promise<EventView[] | null> {
  if (!(await hasDatesAccess(user))) return null;
  const { events } = await datesEventsContext();
  return upcomingEvents(events, user.id, days === undefined ? {} : { days });
}

/** Every event of the caller occupying any day of `month`, or `null` without access. */
export async function loadDatesCalendar(
  user: PanelUser,
  month: string,
): Promise<EventView[] | null> {
  if (!(await hasDatesAccess(user))) return null;
  const bounds = monthRange(month);
  const { events } = await datesEventsContext();
  return listEvents(events, user.id, bounds);
}

async function profileDisplayName(db: QueryClient, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const { rows } = await db.query(
    "select display_name from public.profiles where id = $1",
    [userId],
  );
  const name = rows[0]?.display_name;
  return typeof name === "string" && name.trim() !== "" ? name : null;
}

export interface DatesEventDetail {
  event: EventView;
  /** Display name of the last editor, or `null` when the profile is gone. */
  editorName: string | null;
}

/**
 * One event the caller is audience of, with its last editor's name. An unknown
 * id, a malformed id and an event outside the caller's audience are the same
 * `null`, which the page paints as a readable 404.
 */
export async function loadDatesEventDetail(
  user: PanelUser,
  eventId: string,
): Promise<DatesEventDetail | null> {
  if (!(await hasDatesAccess(user))) return null;
  const { events, db } = await datesEventsContext();
  let event: EventView;
  try {
    event = await getEvent(events, user.id, eventId);
  } catch (error) {
    if (isHidden(error)) return null;
    throw error;
  }
  return { event, editorName: await profileDisplayName(db, event.last_edited_by) };
}

export interface DatesFormContext {
  settings: EventsFormSettings;
  event: EventView | null;
  candidates: ParticipantCandidate[];
  isCreator: boolean;
}

/** Data for the create form: settings and the people with access. */
export async function loadDatesCreateContext(
  user: PanelUser,
): Promise<DatesFormContext | null> {
  if (!(await hasDatesAccess(user))) return null;
  const { db, events } = await datesEventsContext();
  const [settings, candidates] = await Promise.all([
    readEventsFormSettings(db),
    // The same use case as `GET /api/v1/dates/participant-candidates`: only
    // active profiles with access to the module.
    participantCandidates(events, {}),
  ]);
  return { settings, event: null, candidates, isCreator: true };
}

/**
 * Data for the edit form. The participant selector (endpoint 08) is read only
 * for the event's creator: anyone else can edit title, time and reminders, but
 * only the creator manages participants.
 */
export async function loadDatesEditContext(
  user: PanelUser,
  eventId: string,
): Promise<DatesFormContext | null> {
  if (!(await hasDatesAccess(user))) return null;
  const { db, events } = await datesEventsContext();
  let event: EventView;
  try {
    event = await getEvent(events, user.id, eventId);
  } catch (error) {
    if (isHidden(error)) return null;
    throw error;
  }
  const isCreator = event.created_by === user.id;
  const [settings, candidates] = await Promise.all([
    readEventsFormSettings(db),
    isCreator ? participantCandidates(events, {}) : Promise.resolve([]),
  ]);
  return { settings, event, candidates, isCreator };
}
