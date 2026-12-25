/**
 * Real EventLinkPort adapter for the dates module (spec §8.2–§8.6).
 *
 * Core wraps this adapter with the availability probe and the null
 * implementation; the host registers `createEventLinkAdapter` in
 * `apps/admin/src/lib/module-ports.ts`. Every mutating operation opens a
 * SAVEPOINT inside the caller's transaction, writes the projection, its
 * reminders and the `dates_event_link_ops` trace, and rolls back to that savepoint
 * on failure before rethrowing the typed `EventLinkError`.
 *
 * Two owners, one field each: `create` seeds title and reminders only when the
 * terna does not exist; `update` rewrites the date and the reminder spec
 * (re-arming the new offsets and cancelling stale scheduled rows); `get`
 * reads; `remove` deletes the whole projection (dismissal included) and frees
 * the terna. A dismissed projection is never revived by `create` or `update`.
 */

import {
  EventLinkError,
  type EventLinkAdapter,
  type EventLinkInput,
  type EventLinkSource,
  type EventLinkView,
  type EventReminderSpec,
} from "@027apps/core/api/event-links.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { Caller } from "@027apps/core/api/types.js";
import { EventsDomainError } from "./domain/errors";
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
import {
  isCalendarDate,
  isValidTimeZone,
  resolveEventTime,
  type EventTime,
} from "./domain/time";

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?Z$/;

const TITLE_MAX = 120;
const MODULE_KEY_MAX = 64;
const RECORD_ID_MAX = 128;
const FIELD_MAX = 64;
const SAVEPOINT = "event_link_op";

interface ParsedStartsAt {
  allDay: boolean;
  startsOn: string | null;
  startsAt: string | null;
}

interface SourceRow {
  id: string;
  title: string;
  allDay: boolean;
  startsOn: string | null;
  startsAt: unknown;
  tz: string;
  reminderSpec: unknown;
  dismissedAt: unknown;
}

type LinkOp = "create" | "update" | "remove";

function invalidInput(): EventLinkError {
  return new EventLinkError("invalid_input");
}

function isBoundedString(value: unknown, maxLength: number): value is string {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= maxLength &&
    value.trim().length >= 1
  );
}

function assertValidSource(source: EventLinkSource): void {
  if (
    source === null ||
    typeof source !== "object" ||
    !isBoundedString(source.moduleKey, MODULE_KEY_MAX) ||
    !isBoundedString(source.recordId, RECORD_ID_MAX) ||
    !isBoundedString(source.field, FIELD_MAX)
  ) {
    throw invalidInput();
  }
}

function assertSourceMatchesInput(source: EventLinkSource, input: EventLinkInput): void {
  if (input === null || typeof input !== "object") throw invalidInput();
  if (input.moduleKey !== source.moduleKey || input.recordId !== source.recordId) {
    throw new EventLinkError("source_mismatch");
  }
}

function validateTitle(title: unknown): string {
  if (typeof title !== "string") throw invalidInput();
  const length = title.trim().length;
  if (length < 1 || length > TITLE_MAX) throw invalidInput();
  return title;
}

/**
 * Parses the two accepted `startsAt` shapes: a calendar date `YYYY-MM-DD`
 * (all-day event) or an ISO 8601 UTC instant ending in `Z` (timed event).
 * Anything else, including mixed or impossible values, is `invalid_input`.
 */
function parseStartsAt(value: unknown): ParsedStartsAt {
  if (typeof value !== "string") throw invalidInput();
  if (DATE_ONLY.test(value)) {
    if (!isCalendarDate(value)) throw invalidInput();
    return { allDay: true, startsOn: value, startsAt: null };
  }
  const instant = ISO_INSTANT.exec(value);
  if (!instant) throw invalidInput();
  const [, year, month, day, hour, minute, second] = instant;
  if (!isCalendarDate(`${year}-${month}-${day}`)) throw invalidInput();
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) throw invalidInput();
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) throw invalidInput();
  return { allDay: false, startsOn: null, startsAt: new Date(parsed).toISOString() };
}

function resolveTime(parsed: ParsedStartsAt, tz: string): EventTime {
  return resolveEventTime({
    allDay: parsed.allDay,
    ...(parsed.allDay
      ? { startsOn: parsed.startsOn }
      : { startsAt: parsed.startsAt }),
    tz,
    kind: "source",
    recurrence: "none",
  });
}

function normalizeReminders(value: unknown, max: number): EventReminderSpec[] {
  try {
    return validateReminderSpec(value as EventReminderSpec[], { max });
  } catch (error) {
    if (error instanceof EventsDomainError) throw invalidInput();
    throw error;
  }
}

function isoInstant(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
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

function toSourceRow(row: Record<string, unknown>): SourceRow {
  return {
    id: String(row.id),
    title: String(row.title),
    allDay: row.all_day === true,
    startsOn: typeof row.starts_on_text === "string" ? row.starts_on_text : null,
    startsAt: row.starts_at,
    tz: String(row.tz),
    reminderSpec: row.reminder_spec,
    dismissedAt: row.dismissed_at ?? null,
  };
}

async function findSource(db: QueryClient, source: EventLinkSource): Promise<SourceRow | null> {
  const { rows } = await db.query(
    `select id, title, all_day,
            to_char(starts_on, 'YYYY-MM-DD') as starts_on_text,
            starts_at, tz, reminder_spec, dismissed_at
       from module_dates.dates_events
      where kind = 'source'
        and source_module_key = $1
        and source_record_id = $2
        and source_field = $3
      limit 1`,
    [source.moduleKey, source.recordId, source.field],
  );
  return rows[0] ? toSourceRow(rows[0]) : null;
}

async function readNow(db: QueryClient): Promise<Date> {
  const { rows } = await db.query("select now() as now", []);
  const value = rows[0]?.now;
  return value instanceof Date ? value : new Date(String(value));
}

async function readInstanceTimezone(db: QueryClient): Promise<string> {
  const { rows } = await db.query("select value from public.settings where key = $1", [
    "localization.timezone",
  ]);
  const value = rows[0]?.value;
  return typeof value === "string" && isValidTimeZone(value) ? value : "UTC";
}

async function readMaxReminders(db: QueryClient): Promise<number> {
  const { rows } = await db.query("select value from public.settings where key = $1", [
    "dates.max_reminders",
  ]);
  const value = rows[0]?.value;
  if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_REMINDERS_LIMIT) {
    return value;
  }
  return DEFAULT_MAX_REMINDERS;
}

async function readReminderRows(db: QueryClient, eventId: string): Promise<ReminderRow[]> {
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

function callerActorId(caller: Caller): string | null {
  if (caller.kind === "session" || caller.kind === "delegated" || caller.kind === "oauth") {
    return caller.userId;
  }
  return null;
}

async function writeTrace(
  db: QueryClient,
  source: EventLinkSource,
  op: LinkOp,
  actorId: string | null,
  outcome: "ok" | "refused",
  code: string | null,
): Promise<void> {
  await db.query(
    `insert into module_dates.dates_event_link_ops
       (source_module_key, source_record_id, source_field, op, actor_id, outcome, code)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [source.moduleKey, source.recordId, source.field, op, actorId, outcome, code],
  );
  await db.query(
    "delete from module_dates.dates_event_link_ops where created_at < now() - interval '365 days'",
  );
}

async function insertReminder(
  db: QueryClient,
  eventId: string,
  insert: { value: number; unit: string; occurrenceAt: string; remindAt: string },
): Promise<void> {
  await db.query(
    `insert into module_dates.dates_event_reminders
       (event_id, value, unit, occurrence_at, remind_at, state)
     values ($1, $2, $3, $4, $5, 'scheduled')
     on conflict (event_id, value, unit, occurrence_at) where state <> 'cancelled' do nothing`,
    [eventId, insert.value, insert.unit, insert.occurrenceAt, insert.remindAt],
  );
}

/**
 * Runs one bridge operation inside a SAVEPOINT of the caller's transaction.
 * On a typed `EventLinkError` the savepoint is rolled back and a refused trace
 * row is recorded in the caller's transaction before rethrowing.
 */
async function runOperation(
  db: QueryClient,
  source: EventLinkSource,
  op: LinkOp,
  actorId: string | null,
  work: () => Promise<void>,
): Promise<void> {
  await db.query(`savepoint ${SAVEPOINT}`);
  try {
    await work();
    await writeTrace(db, source, op, actorId, "ok", null);
    await db.query(`release savepoint ${SAVEPOINT}`);
  } catch (error) {
    await db.query(`rollback to savepoint ${SAVEPOINT}`);
    await db.query(`release savepoint ${SAVEPOINT}`);
    if (error instanceof EventLinkError) {
      try {
        await writeTrace(db, source, op, actorId, "refused", error.code);
      } catch {
        // A trace write must never hide the typed contract error.
      }
    }
    throw error;
  }
}

async function applyReminderPlan(
  db: QueryClient,
  eventId: string,
  plan: ArmRemindersPlan,
): Promise<void> {
  for (const cancellation of plan.cancel) {
    await db.query(
      `update module_dates.dates_event_reminders
          set state = 'cancelled', reason_code = $2, updated_at = now()
        where id = $1 and state = 'scheduled'`,
      [cancellation.id, cancellation.reasonCode],
    );
  }
  for (const insert of plan.insert) {
    await insertReminder(db, eventId, insert);
  }
}

export function createEventLinkAdapter(deps: {
  caller: Caller;
  db: QueryClient;
}): EventLinkAdapter {
  const { caller, db } = deps;
  const actorId = callerActorId(caller);

  return {
    async create(source, input) {
      assertValidSource(source);
      await runOperation(db, source, "create", actorId, async () => {
        assertSourceMatchesInput(source, input);
        const title = validateTitle(input.title);
        const parsed = parseStartsAt(input.startsAt);
        const now = await readNow(db);
        const maxReminders = await readMaxReminders(db);
        const reminders = normalizeReminders(input.reminders, maxReminders);

        // Idempotent by terna, dismissed included: an existing projection is
        // never duplicated, rewritten or revived.
        const existing = await findSource(db, source);
        if (existing) return;

        const tz = await readInstanceTimezone(db);
        const time = resolveTime(parsed, tz);
        for (const reminder of reminders) {
          const remindAt = computeRemindAt({
            occurrenceAt: time.startsAt,
            value: reminder.value,
            unit: reminder.unit,
            tz,
          });
          if (Date.parse(remindAt) < now.getTime()) throw invalidInput();
        }

        const plan = armReminders({
          existing: [],
          spec: reminders,
          occurrenceAt: time.startsAt,
          tz,
          now: now.toISOString(),
          maxReminders,
        });
        if (plan.insert.length !== reminders.length) throw invalidInput();

        const { rows } = await db.query(
          `insert into module_dates.dates_events
             (title, kind, recurrence, all_day, starts_on, ends_on, starts_at, ends_at,
              tz, reminder_spec, created_by, last_edited_by, last_edited_at,
              source_module_key, source_record_id, source_field)
           values ($1, 'source', 'none', $2, $3, $4, $5, $6,
                   $7, $8::jsonb, $9, $10, now(),
                   $11, $12, $13)
           returning id`,
          [
            title,
            time.allDay,
            time.startsOn,
            time.endsOn,
            time.startsAt,
            time.endsAt,
            tz,
            JSON.stringify(reminders),
            actorId,
            actorId,
            source.moduleKey,
            source.recordId,
            source.field,
          ],
        );
        const eventId = String(rows[0]!.id);
        await applyReminderPlan(db, eventId, plan);
      });
    },

    async update(source, input) {
      assertValidSource(source);
      await runOperation(db, source, "update", actorId, async () => {
        assertSourceMatchesInput(source, input);
        const parsed = parseStartsAt(input.startsAt);
        const existing = await findSource(db, source);
        if (!existing) throw invalidInput();
        // Dismissed: idempotent success, the projection is never revived.
        if (existing.dismissedAt !== null) return;

        const tz = existing.tz;
        const time = resolveTime(parsed, tz);
        const now = await readNow(db);
        const maxReminders = await readMaxReminders(db);
        const spec = normalizeReminders(input.reminders, maxReminders);
        const rows = await readReminderRows(db, existing.id);
        const plan = armReminders({
          existing: rows,
          spec,
          occurrenceAt: time.startsAt,
          tz,
          now: now.toISOString(),
          maxReminders,
        });

        await db.query(
          `update module_dates.dates_events
              set all_day = $2, starts_on = $3, ends_on = $4,
                  starts_at = $5, ends_at = $6,
                  last_edited_by = $7, last_edited_at = now(), updated_at = now(),
                  reminder_spec = $8::jsonb
            where id = $1`,
          [
            existing.id,
            time.allDay,
            time.startsOn,
            time.endsOn,
            time.startsAt,
            time.endsAt,
            actorId,
            JSON.stringify(spec),
          ],
        );
        await applyReminderPlan(db, existing.id, plan);
      });
    },

    async get(source) {
      assertValidSource(source);
      const existing = await findSource(db, source);
      if (!existing || existing.dismissedAt !== null) return null;
      const view: EventLinkView = {
        eventId: existing.id,
        startsAt: existing.allDay
          ? String(existing.startsOn)
          : isoInstant(existing.startsAt),
        title: existing.title,
        reminders: storedReminderSpec(existing.reminderSpec),
      };
      return view;
    },

    async remove(source) {
      assertValidSource(source);
      await runOperation(db, source, "remove", actorId, async () => {
        const existing = await findSource(db, source);
        if (!existing) return;
        await db.query("delete from module_dates.dates_events where id = $1", [existing.id]);
      });
    },
  };
}
