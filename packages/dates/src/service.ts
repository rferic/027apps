/**
 * Dates use cases for the REST API (spec §5, §6, §9.1).
 *
 * Every read filters by the event audience (creator or participant with a
 * `user_id`); every write checks the same audience and records `last_edited_by`
 * and `last_edited_at`. The time shapes are validated by the shared temporal
 * domain (`resolveEventTime` / `retimeEvent`), reminders are re-armed with
 * `armReminders`, and a source projection's date is never written from here
 * (`source_managed`).
 */

import type {
  EventReminderSpec,
  EventReminderUnit,
} from "@027apps/core/api/event-links.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  categoryStyleFor,
  isAnnualKind,
  isEventKind,
  isLocalEventKind,
  type EventCategoryKey,
  type EventCategoryView,
} from "./catalogue";
import { EventsDomainError, validationError } from "./domain/errors";
import { nextAnnualOccurrence } from "./domain/occurrence";
import { overlapsRange } from "./domain/range";
import {
  armReminders,
  computeRemindAt,
  DEFAULT_MAX_REMINDERS,
  MAX_REMINDERS_LIMIT,
  validateReminderSpec,
  type ArmRemindersPlan,
  type ReminderReasonCode,
  type ReminderRow,
  type ReminderState,
} from "./domain/reminders";
import { assertSourceDateUnchanged } from "./domain/source";
import {
  isCalendarDate,
  isValidTimeZone,
  resolveEventTime,
  type EventKind,
  type EventRecurrence,
  type EventTime,
} from "./domain/time";

export const DATES_MODULE_KEY = "dates";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TITLE_MAX = 120;
const NOTES_MAX = 2000;
const CANDIDATE_LIMIT = 100;
/** Cap for an unbounded upcoming list so a long calendar never returns everything. */
const UPCOMING_LIMIT = 50;
const DAY_MS = 24 * 60 * 60 * 1000;
const TIME_FIELDS = ["allDay", "startsOn", "endsOn", "startsAt", "endsAt"] as const;

export interface EventsDb extends QueryClient {}

export interface EventsDeps {
  db: EventsDb;
  withTransaction?: <T>(fn: (db: EventsDb) => Promise<T>) => Promise<T>;
  /** Injected clock for deterministic tests; production uses the system clock. */
  now?: () => Date;
}

export interface EventParticipantView {
  id: string;
  displayName: string;
  userId: string | null;
  sortOrder: number;
}

export interface EventSourceView {
  moduleKey: string;
  recordId: string;
  field: string;
}

export interface EventView {
  id: string;
  title: string;
  kind: EventKind;
  category: EventCategoryView;
  recurrence: EventRecurrence;
  allDay: boolean;
  startsOn: string | null;
  endsOn: string | null;
  startsAt: string;
  endsAt: string | null;
  tz: string;
  notes: string | null;
  reminders: EventReminderSpec[];
  participants: EventParticipantView[];
  source: EventSourceView | null;
  created_by: string | null;
  last_edited_by: string | null;
  last_edited_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventParticipantInput {
  user_id?: string | null;
  display_name?: string | null;
}

export interface CreateEventData {
  title: string;
  kind: EventCategoryKey;
  allDay?: boolean;
  startsOn?: string | null;
  endsOn?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  notes?: string | null;
  reminders?: EventReminderSpec[];
  participants?: EventParticipantInput[];
}

export interface UpdateEventData {
  title?: string;
  kind?: EventCategoryKey;
  allDay?: boolean;
  startsOn?: string | null;
  endsOn?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  notes?: string | null;
  reminders?: EventReminderSpec[];
  participants?: EventParticipantInput[];
}

export interface ListEventsQuery {
  from: string;
  to: string;
  kind?: EventKind;
}

export interface UpcomingEventsQuery {
  days?: number;
}

export interface ParticipantCandidatesQuery {
  q?: string;
}

export interface ParticipantCandidate {
  id: string;
  displayName: string;
}

interface EventRow {
  id: string;
  title: string;
  kind: EventKind;
  recurrence: EventRecurrence;
  allDay: boolean;
  startsOn: string | null;
  endsOn: string | null;
  startsAt: string;
  endsAt: string | null;
  tz: string;
  notes: string | null;
  reminderSpec: EventReminderSpec[];
  createdBy: string | null;
  lastEditedBy: string | null;
  lastEditedAt: string | null;
  source: EventSourceView | null;
  archivedAt: string | null;
  dismissedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ResolvedParticipant {
  userId: string | null;
  displayName: string;
}

const EVENT_COLUMNS = `
  e.id, e.title, e.kind, e.recurrence, e.all_day,
  to_char(e.starts_on, 'YYYY-MM-DD') as starts_on_text,
  to_char(e.ends_on, 'YYYY-MM-DD') as ends_on_text,
  e.starts_at, e.ends_at, e.tz, e.notes, e.reminder_spec,
  e.created_by, e.last_edited_by, e.last_edited_at,
  e.source_module_key, e.source_record_id, e.source_field,
  e.archived_at, e.dismissed_at, e.created_at, e.updated_at
`;

const AUDIENCE_PREDICATE = `
  (e.created_by = $2 or exists (
    select 1 from module_dates.dates_event_participants p
     where p.event_id = e.id and p.user_id = $2
  ))
`;

function nowOf(deps: EventsDeps): Date {
  return deps.now ? deps.now() : new Date();
}

function isoInstant(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}

function isoOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return isoInstant(value);
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function isUuid(value: string): boolean {
  return UUID.test(value);
}

function storedReminderSpec(value: unknown): EventReminderSpec[] {
  let raw: unknown = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const spec: EventReminderSpec[] = [];
  for (const item of raw) {
    if (item === null || typeof item !== "object") continue;
    const { value: amount, unit } = item as { value?: unknown; unit?: unknown };
    if (typeof amount === "number" && (unit === "hours" || unit === "days")) {
      spec.push({ value: amount, unit });
    }
  }
  return spec;
}

function toEventRow(row: Record<string, unknown>): EventRow {
  const source =
    row.kind === "source" &&
    typeof row.source_module_key === "string" &&
    typeof row.source_record_id === "string" &&
    typeof row.source_field === "string"
      ? {
          moduleKey: row.source_module_key,
          recordId: row.source_record_id,
          field: row.source_field,
        }
      : null;
  return {
    id: String(row.id),
    title: String(row.title),
    kind: String(row.kind) as EventKind,
    recurrence: String(row.recurrence) as EventRecurrence,
    allDay: row.all_day === true,
    startsOn: textOrNull(row.starts_on_text ?? row.starts_on),
    endsOn: textOrNull(row.ends_on_text ?? row.ends_on),
    startsAt: isoInstant(row.starts_at),
    endsAt: isoOrNull(row.ends_at),
    tz: String(row.tz),
    notes: textOrNull(row.notes),
    reminderSpec: storedReminderSpec(row.reminder_spec),
    createdBy: textOrNull(row.created_by),
    lastEditedBy: textOrNull(row.last_edited_by),
    lastEditedAt: isoOrNull(row.last_edited_at),
    source,
    archivedAt: isoOrNull(row.archived_at),
    dismissedAt: isoOrNull(row.dismissed_at),
    createdAt: isoInstant(row.created_at),
    updatedAt: isoInstant(row.updated_at),
  };
}

function toEventView(row: EventRow, participants: EventParticipantView[]): EventView {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    category: categoryStyleFor(row.kind),
    recurrence: row.recurrence,
    allDay: row.allDay,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    tz: row.tz,
    notes: row.notes,
    reminders: row.reminderSpec,
    participants,
    source: row.source,
    created_by: row.createdBy,
    last_edited_by: row.lastEditedBy,
    last_edited_at: row.lastEditedAt,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

async function loadEventRowById(db: EventsDb, id: string): Promise<EventRow | null> {
  const { rows } = await db.query(
    `select ${EVENT_COLUMNS} from module_dates.dates_events e where e.id = $1 limit 1`,
    [id],
  );
  return rows[0] ? toEventRow(rows[0]) : null;
}

async function loadEventRowForAudience(
  db: EventsDb,
  id: string,
  userId: string,
): Promise<EventRow | null> {
  if (!isUuid(id)) return null;
  const { rows } = await db.query(
    `select ${EVENT_COLUMNS}
       from module_dates.dates_events e
      where e.id = $1
        and e.archived_at is null
        and e.dismissed_at is null
        and ${AUDIENCE_PREDICATE}
      limit 1`,
    [id, userId],
  );
  return rows[0] ? toEventRow(rows[0]) : null;
}

async function loadParticipants(
  db: EventsDb,
  eventIds: readonly string[],
): Promise<Map<string, EventParticipantView[]>> {
  const result = new Map<string, EventParticipantView[]>();
  if (eventIds.length === 0) return result;
  const { rows } = await db.query(
    `select id, event_id, display_name, user_id, sort_order
       from module_dates.dates_event_participants
      where event_id = any($1::uuid[])
      order by event_id, sort_order asc, created_at asc, id asc`,
    [eventIds],
  );
  for (const row of rows) {
    const eventId = String(row.event_id);
    const list = result.get(eventId) ?? [];
    list.push({
      id: String(row.id),
      displayName: String(row.display_name),
      userId: textOrNull(row.user_id),
      sortOrder: Number(row.sort_order ?? 0),
    });
    result.set(eventId, list);
  }
  return result;
}

async function loadEventView(db: EventsDb, id: string): Promise<EventView> {
  const row = await loadEventRowById(db, id);
  if (!row) throw new EventsDomainError("not_found", "event not found");
  const participants = await loadParticipants(db, [id]);
  return toEventView(row, participants.get(id) ?? []);
}

async function readInstanceTimezone(db: EventsDb): Promise<string> {
  const { rows } = await db.query("select value from public.settings where key = $1", [
    "localization.timezone",
  ]);
  const value = rows[0]?.value;
  return typeof value === "string" && isValidTimeZone(value) ? value : "UTC";
}

async function readMaxReminders(db: EventsDb): Promise<number> {
  const { rows } = await db.query("select value from public.settings where key = $1", [
    "dates.max_reminders",
  ]);
  const value = rows[0]?.value;
  if (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_REMINDERS_LIMIT
  ) {
    return value;
  }
  return DEFAULT_MAX_REMINDERS;
}

async function readParticipantProfile(
  db: EventsDb,
  userId: string,
): Promise<{ id: string; displayName: string } | null> {
  if (!isUuid(userId)) return null;
  const { rows } = await db.query(
    `select p.id, p.display_name
       from public.profiles p
       join public.module_registry m
         on m.key = $2 and m.state = 'active'
      where p.id = $1
        and p.deactivated_at is null
        and (
          p.role in ('admin', 'super_admin')
          or m.is_public
          or exists (
            select 1 from public.user_modules u
             where u.user_id = p.id and u.module_key = $2 and u.revoked_at is null
          )
        )
      limit 1`,
    [userId, DATES_MODULE_KEY],
  );
  const row = rows[0];
  if (!row) return null;
  return { id: String(row.id), displayName: String(row.display_name) };
}

async function resolveParticipants(
  db: EventsDb,
  inputs: readonly EventParticipantInput[] | undefined,
): Promise<ResolvedParticipant[]> {
  const resolved: ResolvedParticipant[] = [];
  const seenUsers = new Set<string>();
  for (const input of inputs ?? []) {
    if (input.user_id != null && input.user_id !== "") {
      if (seenUsers.has(input.user_id)) {
        throw validationError("a participant user is repeated", {
          field: "participants",
          user_id: input.user_id,
        });
      }
      const profile = await readParticipantProfile(db, input.user_id);
      if (!profile) {
        throw validationError("participant must have access to the dates module", {
          field: "participants",
          user_id: input.user_id,
        });
      }
      seenUsers.add(input.user_id);
      resolved.push({ userId: profile.id, displayName: profile.displayName });
      continue;
    }
    const name = (input.display_name ?? "").trim();
    if (name.length < 1 || name.length > 80) {
      throw validationError("participant display_name must be 1 to 80 characters", {
        field: "participants",
      });
    }
    resolved.push({ userId: null, displayName: name });
  }
  return resolved;
}

async function insertParticipants(
  db: EventsDb,
  eventId: string,
  participants: readonly ResolvedParticipant[],
): Promise<void> {
  for (let index = 0; index < participants.length; index += 1) {
    const participant = participants[index]!;
    await db.query(
      `insert into module_dates.dates_event_participants
         (event_id, display_name, user_id, sort_order)
       values ($1, $2, $3, $4)`,
      [eventId, participant.displayName, participant.userId, index],
    );
  }
}

function validateTitle(value: unknown): string {
  if (typeof value !== "string") throw validationError("title is required", { field: "title" });
  const title = value.trim();
  if (title.length < 1 || title.length > TITLE_MAX) {
    throw validationError("title must be 1 to 120 characters", { field: "title" });
  }
  return title;
}

function validateNotes(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw validationError("notes must be text", { field: "notes" });
  const notes = value.trim();
  if (notes.length < 1 || notes.length > NOTES_MAX) {
    throw validationError("notes must be 1 to 2000 characters", { field: "notes" });
  }
  return notes;
}

function validateReminders(
  value: unknown,
  maxReminders: number,
): EventReminderSpec[] {
  return validateReminderSpec((value ?? []) as EventReminderSpec[], { max: maxReminders });
}

function occurrenceStart(
  time: EventTime,
  recurrence: EventRecurrence,
  tz: string,
  now: Date,
): string {
  if (recurrence === "yearly" && time.allDay) {
    return nextAnnualOccurrence({ startsOn: time.startsOn, tz, now: now.toISOString() }).startsAt;
  }
  return time.startsAt;
}

async function readReminderRows(db: EventsDb, eventId: string): Promise<ReminderRow[]> {
  const { rows } = await db.query(
    `select id, value, unit, occurrence_at, remind_at, state, reason_code, sent_at
       from module_dates.dates_event_reminders
      where event_id = $1`,
    [eventId],
  );
  return rows.map((row) => ({
    id: String(row.id),
    value: Number(row.value),
    unit: row.unit === "hours" ? "hours" : "days",
    occurrenceAt: isoInstant(row.occurrence_at),
    remindAt: isoInstant(row.remind_at),
    state: String(row.state) as ReminderState,
    reasonCode: (row.reason_code as ReminderReasonCode | null) ?? null,
    sentAt: row.sent_at == null ? null : isoInstant(row.sent_at),
  }));
}

async function insertReminder(
  db: EventsDb,
  eventId: string,
  insert: { value: number; unit: EventReminderUnit; occurrenceAt: string; remindAt: string },
): Promise<void> {
  await db.query(
    `insert into module_dates.dates_event_reminders
       (event_id, value, unit, occurrence_at, remind_at, state)
     values ($1, $2, $3, $4, $5, 'scheduled')
     on conflict (event_id, value, unit, occurrence_at) where state <> 'cancelled' do nothing`,
    [eventId, insert.value, insert.unit, insert.occurrenceAt, insert.remindAt],
  );
}

async function applyReminderPlan(
  db: EventsDb,
  eventId: string,
  plan: ArmRemindersPlan,
  nowIso: string,
): Promise<void> {
  for (const cancellation of plan.cancel) {
    await db.query(
      `update module_dates.dates_event_reminders
          set state = 'cancelled', reason_code = $2, updated_at = $3
        where id = $1 and state = 'scheduled'`,
      [cancellation.id, cancellation.reasonCode, nowIso],
    );
  }
  for (const insert of plan.insert) {
    await insertReminder(db, eventId, insert);
  }
}

function runInTransaction<T>(deps: EventsDeps, fn: (db: EventsDb) => Promise<T>): Promise<T> {
  if (deps.withTransaction) return deps.withTransaction(fn);
  return fn(deps.db);
}

export async function createEvent(
  deps: EventsDeps,
  userId: string,
  input: CreateEventData,
): Promise<EventView> {
  if (!isUuid(userId)) throw new EventsDomainError("forbidden", "caller is not a user");
  if (!isLocalEventKind(input.kind)) {
    throw validationError("kind must be a known event category", { field: "kind" });
  }
  const title = validateTitle(input.title);
  const notes = validateNotes(input.notes);
  const kind = input.kind as EventKind;
  const recurrence: EventRecurrence = isAnnualKind(kind) ? "yearly" : "none";
  const now = nowOf(deps);
  const nowIso = now.toISOString();

  return runInTransaction(deps, async (db) => {
    const tz = await readInstanceTimezone(db);
    const maxReminders = await readMaxReminders(db);
    const time = resolveEventTime({
      allDay: input.allDay === true,
      startsOn: input.startsOn ?? null,
      endsOn: input.endsOn ?? null,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
      tz,
      kind,
      recurrence,
    });
    const startsAt = occurrenceStart(time, recurrence, tz, now);
    const reminders = validateReminders(input.reminders, maxReminders);
    for (const reminder of reminders) {
      const remindAt = computeRemindAt({
        occurrenceAt: startsAt,
        value: reminder.value,
        unit: reminder.unit,
        tz,
      });
      if (Date.parse(remindAt) < now.getTime()) {
        throw validationError("reminder offset is already in the past", {
          field: "reminders",
          value: reminder.value,
          unit: reminder.unit,
        });
      }
    }
    const participants = await resolveParticipants(db, input.participants);

    const { rows } = await db.query(
      `insert into module_dates.dates_events
         (title, kind, recurrence, all_day, starts_on, ends_on, starts_at, ends_at,
          tz, notes, reminder_spec, created_by, last_edited_by, last_edited_at,
          created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $12, $13, $13, $13)
       returning id`,
      [
        title,
        kind,
        recurrence,
        time.allDay,
        time.startsOn,
        time.endsOn,
        startsAt,
        time.endsAt,
        tz,
        notes,
        JSON.stringify(reminders),
        userId,
        nowIso,
      ],
    );
    const eventId = String(rows[0]!.id);
    for (const reminder of reminders) {
      const remindAt = computeRemindAt({
        occurrenceAt: startsAt,
        value: reminder.value,
        unit: reminder.unit,
        tz,
      });
      await insertReminder(db, eventId, {
        value: reminder.value,
        unit: reminder.unit,
        occurrenceAt: startsAt,
        remindAt,
      });
    }
    await insertParticipants(db, eventId, participants);
    return loadEventView(db, eventId);
  });
}

export async function updateEvent(
  deps: EventsDeps,
  userId: string,
  eventId: string,
  patch: UpdateEventData,
): Promise<EventView> {
  if (!isUuid(userId)) throw new EventsDomainError("forbidden", "caller is not a user");
  if (!isUuid(eventId)) throw new EventsDomainError("not_found", "event not found");
  const now = nowOf(deps);
  const nowIso = now.toISOString();

  return runInTransaction(deps, async (db) => {
    const event = await loadEventRowForAudience(db, eventId, userId);
    if (!event) throw new EventsDomainError("not_found", "event not found");

    if (event.kind === "source" && patch.kind !== undefined) {
      throw new EventsDomainError(
        "source_managed",
        "the category of a source event is managed by its origin module",
        { fields: ["kind"] },
      );
    }
    if (patch.kind !== undefined && !isLocalEventKind(patch.kind)) {
      throw validationError("kind must be a known event category", { field: "kind" });
    }
    assertSourceDateUnchanged(event, patch as unknown as Record<string, unknown>);

    const title = patch.title === undefined ? event.title : validateTitle(patch.title);
    const notes = patch.notes === undefined ? event.notes : validateNotes(patch.notes);
    const kind: EventKind = patch.kind === undefined ? event.kind : patch.kind;
    const kindChanged = kind !== event.kind;
    const recurrence: EventRecurrence =
      kind === "source" || kind === "google"
        ? event.recurrence
        : isAnnualKind(kind)
          ? "yearly"
          : "none";
    const maxReminders = await readMaxReminders(db);
    const remindersChanged = patch.reminders !== undefined;
    const reminders = remindersChanged
      ? validateReminders(patch.reminders, maxReminders)
      : event.reminderSpec;

    const timeTouched = TIME_FIELDS.some(
      (field) => Object.prototype.hasOwnProperty.call(patch, field) && patch[field] !== undefined,
    );

    let allDay = event.allDay;
    let startsOn = event.startsOn;
    let endsOn = event.endsOn;
    let startsAt = event.startsAt;
    let endsAt = event.endsAt;

    if (timeTouched) {
      const time = resolveEventTime({
        allDay: patch.allDay === undefined ? event.allDay : patch.allDay,
        startsOn: patch.startsOn === undefined ? null : patch.startsOn,
        endsOn: patch.endsOn === undefined ? null : patch.endsOn,
        startsAt: patch.startsAt === undefined ? null : patch.startsAt,
        endsAt: patch.endsAt === undefined ? null : patch.endsAt,
        tz: event.tz,
        kind,
        recurrence,
      });
      allDay = time.allDay;
      startsOn = time.startsOn;
      endsOn = time.endsOn;
      startsAt = occurrenceStart(time, recurrence, event.tz, now);
      endsAt = time.endsAt;
    } else if (kindChanged) {
      const time = resolveEventTime({
        allDay: event.allDay,
        startsOn: event.startsOn,
        endsOn: event.endsOn,
        startsAt: event.allDay ? null : event.startsAt,
        endsAt: event.allDay ? null : event.endsAt,
        tz: event.tz,
        kind,
        recurrence,
      });
      // A yearly date stores its birth/anniversary year in `starts_on` and the
      // upcoming occurrence in `starts_at`. Changing to a non-annual category
      // keeps that upcoming occurrence instead of moving the event back to it.
      if (isAnnualKind(kind)) {
        allDay = time.allDay;
        startsOn = time.startsOn;
        endsOn = time.endsOn;
        startsAt = occurrenceStart(time, recurrence, event.tz, now);
        endsAt = time.endsAt;
      }
    }

    if (patch.participants !== undefined) {
      if (event.createdBy !== userId) {
        throw new EventsDomainError("forbidden", "only the creator can manage participants");
      }
      const resolved = await resolveParticipants(db, patch.participants);
      await db.query("delete from module_dates.dates_event_participants where event_id = $1", [eventId]);
      await insertParticipants(db, eventId, resolved);
    }

    if (timeTouched || remindersChanged || kindChanged) {
      const existing = await readReminderRows(db, eventId);
      const plan = armReminders({
        existing,
        spec: reminders,
        occurrenceAt: startsAt,
        tz: event.tz,
        now: nowIso,
        maxReminders,
      });
      await applyReminderPlan(db, eventId, plan, nowIso);
    }

    await db.query(
      `update module_dates.dates_events
          set title = $2,
              notes = $3,
              kind = $4,
              recurrence = $5,
              all_day = $6,
              starts_on = $7,
              ends_on = $8,
              starts_at = $9,
              ends_at = $10,
              reminder_spec = $11::jsonb,
              last_edited_by = $12,
              last_edited_at = $13,
              updated_at = $13
        where id = $1`,
      [
        eventId,
        title,
        notes,
        kind,
        recurrence,
        allDay,
        startsOn,
        endsOn,
        startsAt,
        endsAt,
        JSON.stringify(reminders),
        userId,
        nowIso,
      ],
    );
    return loadEventView(db, eventId);
  });
}

export async function deleteEvent(
  deps: EventsDeps,
  userId: string,
  eventId: string,
): Promise<void> {
  if (!isUuid(userId)) throw new EventsDomainError("forbidden", "caller is not a user");
  if (!isUuid(eventId)) throw new EventsDomainError("not_found", "event not found");
  const nowIso = nowOf(deps).toISOString();

  await runInTransaction(deps, async (db) => {
    const event = await loadEventRowForAudience(db, eventId, userId);
    if (!event) throw new EventsDomainError("not_found", "event not found");
    if (event.kind === "source") {
      await db.query(
        `update module_dates.dates_events
            set dismissed_at = $2, dismissed_by = $3,
                reminder_spec = '[]'::jsonb,
                last_edited_by = $3, last_edited_at = $2, updated_at = $2
          where id = $1`,
        [eventId, nowIso, userId],
      );
      await db.query(
        `update module_dates.dates_event_reminders
            set state = 'cancelled', reason_code = 'dismissed', updated_at = $2
          where event_id = $1 and state = 'scheduled'`,
        [eventId, nowIso],
      );
      return;
    }
    await db.query(
      `update module_dates.dates_events
          set archived_at = $2, last_edited_by = $3, last_edited_at = $2, updated_at = $2
        where id = $1`,
      [eventId, nowIso, userId],
    );
    await db.query(
      `update module_dates.dates_event_reminders
          set state = 'cancelled', reason_code = 'archived', updated_at = $2
        where event_id = $1 and state = 'scheduled'`,
      [eventId, nowIso],
    );
  });
}

export async function leaveEvent(
  deps: EventsDeps,
  userId: string,
  eventId: string,
): Promise<void> {
  if (!isUuid(userId)) throw new EventsDomainError("forbidden", "caller is not a user");
  if (!isUuid(eventId)) throw new EventsDomainError("not_found", "event not found");
  const nowIso = nowOf(deps).toISOString();

  await runInTransaction(deps, async (db) => {
    const { rows } = await db.query(
      `select id, created_by
         from module_dates.dates_events e
        where e.id = $1 and e.archived_at is null and e.dismissed_at is null
        limit 1`,
      [eventId],
    );
    const event = rows[0];
    if (!event) throw new EventsDomainError("not_found", "event not found");
    if (textOrNull(event.created_by) === userId) {
      throw new EventsDomainError("owner_cannot_leave", "the event owner cannot leave");
    }
    const { rows: membership } = await db.query(
      `select id from module_dates.dates_event_participants
        where event_id = $1 and user_id = $2
        limit 1`,
      [eventId, userId],
    );
    if (!membership[0]) throw new EventsDomainError("not_found", "not a participant");
    await db.query(
      "delete from module_dates.dates_event_participants where event_id = $1 and user_id = $2",
      [eventId, userId],
    );
    await db.query(
      `update module_dates.dates_events
          set last_edited_by = $2, last_edited_at = $3, updated_at = $3
        where id = $1`,
      [eventId, userId, nowIso],
    );
  });
}

export async function getEvent(
  deps: EventsDeps,
  userId: string,
  eventId: string,
): Promise<EventView> {
  if (!isUuid(userId)) throw new EventsDomainError("forbidden", "caller is not a user");
  if (!isUuid(eventId)) throw new EventsDomainError("not_found", "event not found");
  const event = await loadEventRowForAudience(deps.db, eventId, userId);
  if (!event) throw new EventsDomainError("not_found", "event not found");
  const participants = await loadParticipants(deps.db, [eventId]);
  return toEventView(event, participants.get(eventId) ?? []);
}

export async function listEvents(
  deps: EventsDeps,
  userId: string,
  query: ListEventsQuery,
): Promise<EventView[]> {
  if (!isUuid(userId)) throw new EventsDomainError("forbidden", "caller is not a user");
  if (!isCalendarDate(query.from) || !isCalendarDate(query.to) || query.from > query.to) {
    throw validationError("from and to must be calendar dates with to on or after from", {
      field: "from",
    });
  }
  if (query.kind !== undefined && !isEventKind(query.kind)) {
    throw validationError("kind is not a known event category", { field: "kind" });
  }
  const { rows } = await deps.db.query(
    `select ${EVENT_COLUMNS}
       from module_dates.dates_events e
      where e.archived_at is null
        and e.dismissed_at is null
        and (
          e.created_by = $1 or exists (
            select 1 from module_dates.dates_event_participants p
             where p.event_id = e.id and p.user_id = $1
          )
        )
        and ($2::text is null or e.kind = $2)
      order by e.starts_at asc, e.id asc`,
    [userId, query.kind ?? null],
  );
  const events = rows
    .map(toEventRow)
    .filter((event) =>
      overlapsRange(
        {
          allDay: event.allDay,
          startsOn: event.startsOn,
          endsOn: event.endsOn,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
          tz: event.tz,
          recurrence: event.recurrence,
        },
        query.from,
        query.to,
      ),
    );
  const participants = await loadParticipants(
    deps.db,
    events.map((event) => event.id),
  );
  return events.map((event) => toEventView(event, participants.get(event.id) ?? []));
}

export async function upcomingEvents(
  deps: EventsDeps,
  userId: string,
  query: UpcomingEventsQuery = {},
): Promise<EventView[]> {
  if (!isUuid(userId)) throw new EventsDomainError("forbidden", "caller is not a user");
  if (query.days !== undefined && (!Number.isInteger(query.days) || query.days < 1 || query.days > 365)) {
    throw validationError("days must be an integer between 1 and 365", { field: "days" });
  }
  const now = nowOf(deps);
  // Upcoming means the next events regardless of how far away they are; an
  // explicit `days` keeps the bounded window for callers that want it.
  const until =
    query.days === undefined ? null : new Date(now.getTime() + query.days * DAY_MS).toISOString();
  const { rows } = await deps.db.query(
    `select ${EVENT_COLUMNS}
       from module_dates.dates_events e
      where e.archived_at is null
        and e.dismissed_at is null
        and (
          e.created_by = $1 or exists (
            select 1 from module_dates.dates_event_participants p
             where p.event_id = e.id and p.user_id = $1
          )
        )
        and e.starts_at >= $2
        and ($3::timestamptz is null or e.starts_at <= $3)
      order by e.starts_at asc, e.id asc
      limit ${UPCOMING_LIMIT}`,
    [userId, now.toISOString(), until],
  );
  const events = rows.map(toEventRow);
  const participants = await loadParticipants(
    deps.db,
    events.map((event) => event.id),
  );
  return events.map((event) => toEventView(event, participants.get(event.id) ?? []));
}

export async function participantCandidates(
  deps: EventsDeps,
  query: ParticipantCandidatesQuery = {},
): Promise<ParticipantCandidate[]> {
  const q = (query.q ?? "").trim();
  if (q.length > 80) throw validationError("search is too long", { field: "q" });
  const params: unknown[] = [DATES_MODULE_KEY];
  let filter = "";
  if (q.length > 0) {
    const pattern = `%${q.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
    params.push(pattern);
    filter = "and p.display_name ilike $2";
  }
  const { rows } = await deps.db.query(
    `select p.id, p.display_name
       from public.profiles p
       join public.module_registry m
         on m.key = $1 and m.state = 'active'
      where p.deactivated_at is null
        and (
          p.role in ('admin', 'super_admin')
          or m.is_public
          or exists (
            select 1 from public.user_modules u
             where u.user_id = p.id and u.module_key = $1 and u.revoked_at is null
          )
        )
        ${filter}
      order by p.display_name asc, p.id asc
      limit ${CANDIDATE_LIMIT}`,
    params,
  );
  return rows.map((row) => ({
    id: String(row.id),
    displayName: String(row.display_name),
  }));
}

