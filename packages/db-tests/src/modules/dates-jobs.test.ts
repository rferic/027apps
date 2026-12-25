import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, query, withClient } from "../pg.js";
import {
  activateModule,
  deactivateModule,
  installModule,
  uninstallModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import { runDueModuleJobs } from "@027apps/core/modules/jobs.js";
import type { Caller } from "@027apps/core/api/types.js";

/** The real Dates package: manifest, digests, 1.0.0 DDL and jobs as shipped. */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dates");
const email = (name: string) => `dates-jobs-${name}-${Date.now()}-${Math.random()}@test.local`;

async function inRollback(fn: (c: ClientBase) => Promise<void>): Promise<void> {
  await withClient(async (c) => {
    await c.query("BEGIN");
    try {
      await fn(c);
    } finally {
      await c.query("ROLLBACK");
    }
  });
}

function moduleDeps(c: ClientBase): ModulesDeps {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  return {
    db,
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => {
      await c.query("savepoint module_op");
      try {
        const result = await fn(db);
        await c.query("release savepoint module_op");
        return result;
      } catch (error) {
        await c.query("rollback to savepoint module_op");
        throw error;
      }
    },
    moduleRoot: () => ROOT,
    readFile: (path) => readFile(path, "utf8"),
  };
}

async function session(
  c: ClientBase,
  role: "super_admin" | "admin" | "user",
): Promise<Caller & { kind: "session" }> {
  const { id } = await createTestUser(c, { email: email(role), role });
  return { kind: "session", userId: id, role };
}

async function setup(c: ClientBase) {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
  const admin = await session(c, "admin");
  const superAdmin = await session(c, "super_admin");
  const { rows: installed } = await query(
    c,
    "select state from public.module_registry where key = 'dates'",
  );
  if (installed[0]) {
    await uninstallModule(moduleDeps(c), superAdmin, "dates", manifest, true);
  }
  await installModule(moduleDeps(c), admin, manifest);
  await activateModule(moduleDeps(c), admin, "dates");
  return { manifest, admin, superAdmin };
}

async function txNow(c: ClientBase): Promise<Date> {
  const { rows } = await query(c, "select now() as now");
  return new Date(String(rows[0]!.now));
}

interface EventOptions {
  title?: string;
  kind?: string;
  recurrence?: string;
  allDay?: boolean;
  startsOn?: string | null;
  endsOn?: string | null;
  startsAt?: string;
  endsAt?: string | null;
  tz?: string;
  reminderSpec?: unknown;
  createdBy?: string | null;
  archivedAt?: string | null;
  dismissedAt?: string | null;
  dismissedBy?: string | null;
  sourceModuleKey?: string | null;
  sourceRecordId?: string | null;
  sourceField?: string | null;
}

async function insertEvent(c: ClientBase, overrides: EventOptions = {}): Promise<string> {
  const row = {
    title: "Family dinner",
    kind: "reminder",
    recurrence: "none",
    allDay: false,
    startsOn: null,
    endsOn: null,
    startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    endsAt: null,
    tz: "UTC",
    reminderSpec: [],
    createdBy: null,
    archivedAt: null,
    dismissedAt: null,
    dismissedBy: null,
    sourceModuleKey: null,
    sourceRecordId: null,
    sourceField: null,
    ...overrides,
  };
  const { rows } = await query(
    c,
    `insert into module_dates.dates_events
       (title, kind, recurrence, all_day, starts_on, ends_on, starts_at, ends_at,
        tz, reminder_spec, created_by, archived_at, dismissed_at, dismissed_by,
        source_module_key, source_record_id, source_field)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14, $15, $16, $17)
     returning id`,
    [
      row.title,
      row.kind,
      row.recurrence,
      row.allDay,
      row.startsOn,
      row.endsOn,
      row.startsAt,
      row.endsAt,
      row.tz,
      JSON.stringify(row.reminderSpec),
      row.createdBy,
      row.archivedAt,
      row.dismissedAt,
      row.dismissedBy,
      row.sourceModuleKey,
      row.sourceRecordId,
      row.sourceField,
    ],
  );
  return String(rows[0]!.id);
}

async function addParticipant(
  c: ClientBase,
  eventId: string,
  displayName: string,
  userId: string | null = null,
): Promise<void> {
  await query(
    c,
    `insert into module_dates.dates_event_participants (event_id, display_name, user_id)
     values ($1, $2, $3)`,
    [eventId, displayName, userId],
  );
}

interface ReminderOptions {
  value?: number;
  unit?: "hours" | "days";
  occurrenceAt?: string;
  remindAt?: string;
  state?: "scheduled" | "sent" | "cancelled" | "skipped";
  sentAt?: string | null;
  reasonCode?: string | null;
  updatedAt?: string | null;
}

async function insertReminder(
  c: ClientBase,
  eventId: string,
  overrides: ReminderOptions,
): Promise<string> {
  const startsAt = overrides.occurrenceAt ?? new Date(Date.now() + 86_400_000).toISOString();
  const row = {
    value: 1,
    unit: "days" as const,
    occurrenceAt: startsAt,
    remindAt: new Date(Date.parse(startsAt) - 86_400_000).toISOString(),
    state: "scheduled" as const,
    sentAt: null,
    reasonCode: null,
    updatedAt: null,
    ...overrides,
  };
  const { rows } = await query(
    c,
    `insert into module_dates.dates_event_reminders
       (event_id, value, unit, occurrence_at, remind_at, state, sent_at, reason_code, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, coalesce($9::timestamptz, now()))
     returning id`,
    [
      eventId,
      row.value,
      row.unit,
      row.occurrenceAt,
      row.remindAt,
      row.state,
      row.sentAt,
      row.reasonCode,
      row.updatedAt,
    ],
  );
  return String(rows[0]!.id);
}

type JobNotice = {
  type: string;
  target: string;
  subject_id: string;
  resource: Record<string, unknown>;
  notify: string[];
};

type RemindResult = { notices: JobNotice[] };

type ReconcileResult = {
  advanced: number;
  cancelled: number;
  inserted: number;
  pruned_events: number;
  pruned_reminders: number;
};

async function runRemind(c: ClientBase): Promise<RemindResult> {
  await c.query("set local search_path = module_dates, public");
  const { rows } = await query(c, "select job_remind() as result");
  return rows[0]?.result as RemindResult;
}

async function runReconcile(c: ClientBase): Promise<ReconcileResult> {
  await c.query("set local search_path = module_dates, public");
  const { rows } = await query(c, "select job_reconcile() as result");
  return rows[0]?.result as ReconcileResult;
}

describe("dates remind job", () => {
  it("claims due reminders once and returns one push notice per recipient", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const now = await txNow(c);
      const startsAt = new Date(now.getTime() + 86_400_000).toISOString();
      const eventId = await insertEvent(c, {
        title: "Dentist",
        startsAt,
        createdBy: ana.userId!,
      });
      await addParticipant(c, eventId, "Luis", luis.userId!);
      // The creator listed again is still one recipient; a free-text name gets nothing.
      await addParticipant(c, eventId, "Ana", ana.userId!);
      await addParticipant(c, eventId, "Grandma");
      await insertReminder(c, eventId, {
        value: 2,
        unit: "hours",
        occurrenceAt: startsAt,
        remindAt: new Date(now.getTime() - 60_000).toISOString(),
      });

      const result = await runRemind(c);
      expect(result.notices).toHaveLength(2);
      expect(result.notices.map((notice) => notice.subject_id).sort()).toEqual(
        [ana.userId!, luis.userId!].sort(),
      );
      for (const notice of result.notices) {
        expect(notice).toMatchObject({
          type: "dates.reminder",
          target: "user",
          notify: ["push"],
          resource: {
            event_id: eventId,
            title: "Dentist",
            value: 2,
            unit: "hours",
          },
        });
        expect(Number.isNaN(Date.parse(String(notice.resource.starts_at)))).toBe(false);
        expect(Date.parse(String(notice.resource.starts_at))).toBe(Date.parse(startsAt));
      }

      const { rows: claimed } = await query(
        c,
        `select state, sent_at is not null as sent from module_dates.dates_event_reminders
          where event_id = $1`,
        [eventId],
      );
      expect(claimed).toEqual([{ state: "sent", sent: true }]);

      // A second run in the same minute finds nothing scheduled.
      expect((await runRemind(c)).notices).toEqual([]);
      const { rows: after } = await query(
        c,
        "select count(*)::int as n from module_dates.dates_event_reminders where event_id = $1",
        [eventId],
      );
      expect(after[0]?.n).toBe(1);
    });
  });

  it("sends a reminder up to 24 hours late when the dispatcher tick was sparse", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");
      const now = await txNow(c);
      const startsAt = new Date(now.getTime() + 86_400_000).toISOString();
      const eventId = await insertEvent(c, {
        title: "Passport renewal",
        startsAt,
        createdBy: ana.userId!,
      });
      const reminderId = await insertReminder(c, eventId, {
        value: 60,
        unit: "days",
        occurrenceAt: startsAt,
        // The GitHub-driven dispatcher lands hours after the 09:00 anchor.
        remindAt: new Date(now.getTime() - 6 * 3_600_000).toISOString(),
      });

      const result = await runRemind(c);
      expect(result.notices).toHaveLength(1);
      expect(result.notices[0]).toMatchObject({
        type: "dates.reminder",
        target: "user",
        subject_id: ana.userId!,
        resource: { event_id: eventId, title: "Passport renewal", value: 60, unit: "days" },
      });
      const { rows } = await query(
        c,
        "select state, sent_at is not null as sent from module_dates.dates_event_reminders where id = $1",
        [reminderId],
      );
      expect(rows[0]).toEqual({ state: "sent", sent: true });
      expect((await runRemind(c)).notices).toEqual([]);
    });
  });

  it("skips late reminders and reminders with no recipients", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");
      const now = await txNow(c);
      const startsAt = new Date(now.getTime() + 86_400_000).toISOString();
      const due = new Date(now.getTime() - 60_000).toISOString();

      const lateEvent = await insertEvent(c, { createdBy: ana.userId!, startsAt });
      // More than the 24-hour grace: the next tick can no longer announce it.
      const lateReminder = await insertReminder(c, lateEvent, {
        occurrenceAt: startsAt,
        remindAt: new Date(now.getTime() - 25 * 3_600_000).toISOString(),
      });

      const emptyEvent = await insertEvent(c, { createdBy: null, startsAt });
      await addParticipant(c, emptyEvent, "Grandma");
      const emptyReminder = await insertReminder(c, emptyEvent, {
        occurrenceAt: startsAt,
        remindAt: due,
      });

      const archivedEvent = await insertEvent(c, {
        createdBy: ana.userId!,
        startsAt,
        archivedAt: new Date(now.getTime() - 1_000).toISOString(),
      });
      const archivedReminder = await insertReminder(c, archivedEvent, {
        occurrenceAt: startsAt,
        remindAt: due,
      });

      // A dismissed source projection is hidden from its audience and must not
      // claim or announce a reminder either.
      const dismissedEvent = await insertEvent(c, {
        kind: "source",
        recurrence: "none",
        createdBy: ana.userId!,
        startsAt,
        dismissedAt: new Date(now.getTime() - 1_000).toISOString(),
        dismissedBy: ana.userId!,
        sourceModuleKey: "papers",
        sourceRecordId: "doc-dismissed",
        sourceField: "expires_on",
      });
      const dismissedReminder = await insertReminder(c, dismissedEvent, {
        occurrenceAt: startsAt,
        remindAt: due,
      });

      const futureEvent = await insertEvent(c, { createdBy: ana.userId!, startsAt });
      const futureReminder = await insertReminder(c, futureEvent, {
        occurrenceAt: startsAt,
        remindAt: new Date(now.getTime() + 600_000).toISOString(),
      });

      const result = await runRemind(c);
      expect(result.notices).toEqual([]);

      const { rows } = await query(
        c,
        `select id, state, reason_code
           from module_dates.dates_event_reminders
          where id = any($1::uuid[])`,
        [[lateReminder, emptyReminder, archivedReminder, dismissedReminder, futureReminder]],
      );
      const byId = new Map(rows.map((row) => [String(row.id), row]));
      expect(byId.get(lateReminder)).toMatchObject({ state: "skipped", reason_code: "late" });
      expect(byId.get(emptyReminder)).toMatchObject({
        state: "skipped",
        reason_code: "no_recipients",
      });
      expect(byId.get(archivedReminder)).toMatchObject({
        state: "skipped",
        reason_code: "no_recipients",
      });
      expect(byId.get(dismissedReminder)).toMatchObject({
        state: "skipped",
        reason_code: "no_recipients",
      });
      expect(byId.get(futureReminder)).toMatchObject({ state: "scheduled", reason_code: null });
    });
  });

  it("cuts the batch by total recipients and leaves the overflow scheduled", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const marta = await session(c, "user");
      const now = await txNow(c);
      const startsAt = new Date(now.getTime() + 86_400_000).toISOString();
      const due = new Date(now.getTime() - 60_000).toISOString();

      await query(
        c,
        `insert into module_dates.dates_events
           (title, kind, recurrence, starts_at, tz, created_by)
         select 'Event ' || g, 'reminder', 'none', $1, 'UTC', $2
           from generate_series(1, 200) g`,
        [startsAt, ana.userId!],
      );
      await query(
        c,
        `insert into module_dates.dates_event_participants (event_id, display_name, user_id, sort_order)
         select e.id, p.name, p.uid, p.ord
           from module_dates.dates_events e
           cross join (values ('Luis', $1::uuid, 1), ('Marta', $2::uuid, 2)) as p(name, uid, ord)`,
        [luis.userId!, marta.userId!],
      );
      await query(
        c,
        `insert into module_dates.dates_event_reminders
           (event_id, value, unit, occurrence_at, remind_at)
         select e.id, 1, 'days', e.starts_at, $1
           from module_dates.dates_events e`,
        [due],
      );

      // 200 rows x 3 recipients = 600 notices; each tick fits 400.
      const first = await runRemind(c);
      expect(first.notices).toHaveLength(399);
      const { rows: afterFirst } = await query(
        c,
        `select state, count(*)::int as n
           from module_dates.dates_event_reminders
          group by state
          order by state`,
      );
      expect(afterFirst).toEqual([
        { state: "scheduled", n: 67 },
        { state: "sent", n: 133 },
      ]);

      const second = await runRemind(c);
      expect(second.notices).toHaveLength(201);
      const { rows: afterSecond } = await query(
        c,
        `select state, count(*)::int as n
           from module_dates.dates_event_reminders
          group by state
          order by state`,
      );
      expect(afterSecond).toEqual([{ state: "sent", n: 200 }]);

      expect((await runRemind(c)).notices).toEqual([]);
    });
  });

  it("leaves the reminder scheduled when the claiming transaction reverts", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");
      const now = await txNow(c);
      const startsAt = new Date(now.getTime() + 86_400_000).toISOString();
      const eventId = await insertEvent(c, { createdBy: ana.userId!, startsAt });
      const reminderId = await insertReminder(c, eventId, {
        occurrenceAt: startsAt,
        remindAt: new Date(now.getTime() - 60_000).toISOString(),
      });

      await c.query("savepoint job_transaction");
      const result = await runRemind(c);
      expect(result.notices).toHaveLength(1);
      await c.query("rollback to savepoint job_transaction");

      const { rows } = await query(
        c,
        `select state, sent_at from module_dates.dates_event_reminders where id = $1`,
        [reminderId],
      );
      expect(rows).toEqual([{ state: "scheduled", sent_at: null }]);
    });
  });

  it("is dispatched only for an active module and enqueues its notices", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await session(c, "user");
      const now = await txNow(c);
      const startsAt = new Date(now.getTime() + 86_400_000).toISOString();
      const eventId = await insertEvent(c, {
        title: "Pay rent",
        createdBy: ana.userId!,
        startsAt,
      });
      await insertReminder(c, eventId, {
        occurrenceAt: startsAt,
        remindAt: new Date(now.getTime() - 60_000).toISOString(),
      });

      await deactivateModule(moduleDeps(c), admin, "dates");
      const inactive = await runDueModuleJobs(moduleDeps(c), new Date("2026-12-03T10:05:10Z"));
      expect(inactive.runs.filter((run) => run.module_key === "dates")).toEqual([]);
      const { rows: still } = await query(
        c,
        "select state from module_dates.dates_event_reminders where event_id = $1",
        [eventId],
      );
      expect(still[0]?.state).toBe("scheduled");

      await activateModule(moduleDeps(c), admin, "dates");
      const active = await runDueModuleJobs(moduleDeps(c), new Date("2026-12-03T10:05:10Z"));
      expect(active.runs.filter((run) => run.module_key === "dates")).toEqual([
        {
          module_key: "dates",
          job_key: "remind",
          status: "ok",
          duration_ms: expect.any(Number),
        },
      ]);
      const { rows: outbox } = await query(
        c,
        `select type, target, subject_id, resource, notify
           from public.event_outbox
          where module_key = 'dates' and type = 'dates.reminder'`,
      );
      expect(outbox).toHaveLength(1);
      expect(outbox[0]).toMatchObject({
        type: "dates.reminder",
        target: "user",
        subject_id: ana.userId,
        notify: ["push"],
        resource: { event_id: eventId, title: "Pay rent", value: 1, unit: "days" },
      });

      // The next five-minute tick finds the row already sent.
      const later = await runDueModuleJobs(moduleDeps(c), new Date("2026-12-03T10:10:10Z"));
      expect(later.runs.filter((run) => run.module_key === "dates")).toEqual([
        {
          module_key: "dates",
          job_key: "remind",
          status: "ok",
          duration_ms: expect.any(Number),
        },
      ]);
      const { rows: after } = await query(
        c,
        `select count(*)::int as n
           from public.event_outbox
          where module_key = 'dates' and type = 'dates.reminder'`,
      );
      expect(after[0]?.n).toBe(1);
    });
  });
});

describe("dates reconcile job", () => {
  it("advances an expired yearly occurrence and re-arms its reminders", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");
      const now = await txNow(c);
      // Pick a month/day roughly two months ahead so the next occurrence is
      // always in the future and its "1 day before" reminder is not due yet.
      const ahead = new Date(now.getTime() + 60 * 86_400_000);
      const month = String(ahead.getUTCMonth() + 1).padStart(2, "0");
      const day = String(ahead.getUTCDate()).padStart(2, "0");
      const startsOn = `2000-${month}-${day}`;
      const oldOccurrence = `2000-${month}-${day}T08:00:00Z`;
      const eventId = await insertEvent(c, {
        title: "Birthday",
        kind: "birthday",
        recurrence: "yearly",
        allDay: true,
        startsOn,
        startsAt: oldOccurrence,
        tz: "Europe/Madrid",
        reminderSpec: [{ value: 1, unit: "days" }],
        createdBy: ana.userId!,
      });
      const oldReminder = await insertReminder(c, eventId, {
        value: 1,
        unit: "days",
        occurrenceAt: oldOccurrence,
        remindAt: `1999-${month}-${day}T08:00:00Z`,
        state: "sent",
        sentAt: new Date(now.getTime() - 10 * 86_400_000).toISOString(),
      });

      const result = await runReconcile(c);
      expect(result.advanced).toBe(1);
      expect(result.pruned_events).toBe(0);

      const { rows: eventRow } = await query(
        c,
        `select to_char(starts_on, 'YYYY-MM-DD') as starts_on, starts_at, tz,
                to_char(starts_at at time zone tz, 'MM-DD HH24:MI') as local_anchor,
                starts_at > now() as future
           from module_dates.dates_events where id = $1`,
        [eventId],
      );
      expect(eventRow[0]?.starts_on).toBe(startsOn);
      expect(eventRow[0]?.local_anchor).toBe(`${month}-${day} 09:00`);
      expect(eventRow[0]?.future).toBe(true);

      // The new occurrence has its own live reminder; the sent one is history.
      const { rows: reminders } = await query(
        c,
        `select id, state, value, unit, occurrence_at, remind_at
           from module_dates.dates_event_reminders
          where event_id = $1
          order by state`,
        [eventId],
      );
      expect(reminders).toHaveLength(2);
      const sent = reminders.find((row) => row.id === oldReminder);
      expect(sent).toMatchObject({ state: "sent" });
      const scheduled = reminders.find((row) => row.state === "scheduled");
      expect(scheduled).toBeTruthy();
      expect(String(scheduled!.occurrence_at)).toBe(String(eventRow[0]?.starts_at));
      const { rows: timing } = await query(
        c,
        `select remind_at = ((occurrence_at at time zone 'Europe/Madrid')
                             - interval '1 day') at time zone 'Europe/Madrid' as same_local_time,
                remind_at > now() as future
           from module_dates.dates_event_reminders where id = $1`,
        [scheduled!.id],
      );
      expect(timing[0]).toEqual({ same_local_time: true, future: true });

      // Running again changes nothing.
      const again = await runReconcile(c);
      expect(again).toMatchObject({ advanced: 0, cancelled: 0, inserted: 0 });
    });
  });

  it("rolls 29 February to 28 February in a non-leap year", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");
      const { rows: nowRows } = await query(
        c,
        "select extract(year from now() at time zone 'UTC')::int as year, now() as now",
      );
      const currentYear = Number(nowRows[0]!.year);
      const eventId = await insertEvent(c, {
        title: "Leap birthday",
        kind: "birthday",
        recurrence: "yearly",
        allDay: true,
        startsOn: "2000-02-29",
        startsAt: "2000-02-29T09:00:00Z",
        tz: "UTC",
        createdBy: ana.userId!,
      });
      await runReconcile(c);
      const { rows } = await query(
        c,
        `select to_char(starts_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as anchor
           from module_dates.dates_events where id = $1`,
        [eventId],
      );
      const anchor = String(rows[0]?.anchor);
      const [dateText, timeText] = anchor.split(" ");
      const year = Number(dateText!.slice(0, 4));
      const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
      expect(year).toBeGreaterThanOrEqual(currentYear);
      expect(timeText).toBe("09:00");
      expect(anchor).toBe(`${year}-${isLeap ? "02-29" : "02-28"} 09:00`);
      const anchorDate = new Date(`${dateText}T${timeText}:00Z`);
      expect(anchorDate.getTime()).toBeGreaterThanOrEqual(new Date(String(nowRows[0]!.now)).getTime());
    });
  });

  it("repairs reminder_spec against scheduled rows and leaves archived events alone", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");
      const now = await txNow(c);
      const startsAt = new Date(now.getTime() + 10 * 86_400_000).toISOString();
      const eventId = await insertEvent(c, {
        startsAt,
        reminderSpec: [
          { value: 1, unit: "days" },
          { value: 6, unit: "hours" },
        ],
        createdBy: ana.userId!,
      });

      const staleOccurrence = await insertReminder(c, eventId, {
        value: 1,
        unit: "days",
        occurrenceAt: new Date(now.getTime() + 5 * 86_400_000).toISOString(),
        remindAt: new Date(now.getTime() + 4 * 86_400_000).toISOString(),
      });
      const extraOffset = await insertReminder(c, eventId, {
        value: 2,
        unit: "days",
        occurrenceAt: startsAt,
        remindAt: new Date(Date.parse(startsAt) - 2 * 86_400_000).toISOString(),
      });
      const alreadySent = await insertReminder(c, eventId, {
        value: 1,
        unit: "days",
        occurrenceAt: startsAt,
        remindAt: new Date(Date.parse(startsAt) - 86_400_000).toISOString(),
        state: "sent",
        sentAt: new Date(now.getTime() - 60_000).toISOString(),
      });

      const archivedId = await insertEvent(c, {
        startsAt,
        reminderSpec: [{ value: 1, unit: "days" }],
        createdBy: ana.userId!,
        archivedAt: new Date(now.getTime() - 1_000).toISOString(),
      });
      const dismissedId = await insertEvent(c, {
        kind: "source",
        recurrence: "none",
        startsAt,
        reminderSpec: [{ value: 1, unit: "days" }],
        createdBy: ana.userId!,
        dismissedAt: new Date(now.getTime() - 1_000).toISOString(),
        dismissedBy: ana.userId!,
        sourceModuleKey: "papers",
        sourceRecordId: "doc-dismissed",
        sourceField: "expires_on",
      });
      const pastId = await insertEvent(c, {
        startsAt: new Date(now.getTime() - 86_400_000).toISOString(),
        reminderSpec: [{ value: 1, unit: "days" }],
        createdBy: ana.userId!,
      });

      const result = await runReconcile(c);
      expect(result).toMatchObject({ advanced: 0, cancelled: 2, inserted: 1 });

      const { rows } = await query(
        c,
        `select id, state, reason_code, value, unit, occurrence_at, remind_at
           from module_dates.dates_event_reminders
          where event_id = $1
          order by state, value`,
        [eventId],
      );
      const byId = new Map(rows.map((row) => [String(row.id), row]));
      expect(byId.get(staleOccurrence)).toMatchObject({
        state: "cancelled",
        reason_code: "date_changed",
      });
      expect(byId.get(extraOffset)).toMatchObject({
        state: "cancelled",
        reason_code: "spec_changed",
      });
      expect(byId.get(alreadySent)).toMatchObject({ state: "sent" });

      const inserted = rows.find((row) => row.state === "scheduled");
      expect(inserted).toBeTruthy();
      expect(inserted).toMatchObject({ value: 6, unit: "hours" });
      expect(Date.parse(String(inserted!.occurrence_at))).toBe(Date.parse(startsAt));
      expect(Date.parse(String(inserted!.remind_at))).toBe(Date.parse(startsAt) - 6 * 3_600_000);

      // Sent rows are not replicated for the same offset and occurrence.
      expect(rows.filter((row) => row.value === 1 && row.unit === "days")).toHaveLength(2);

      for (const untouched of [archivedId, dismissedId, pastId]) {
        const { rows: untouchedRows } = await query(
          c,
          "select 1 from module_dates.dates_event_reminders where event_id = $1",
          [untouched],
        );
        expect(untouchedRows).toEqual([]);
      }
    });
  });

  it("prunes archived events after 30 days and terminal reminders after 365 days", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");
      const now = await txNow(c);
      const startsAt = new Date(now.getTime() + 10 * 86_400_000).toISOString();
      const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

      const oldArchived = await insertEvent(c, {
        title: "Old archived",
        startsAt,
        createdBy: ana.userId!,
        archivedAt: daysAgo(31),
      });
      await insertReminder(c, oldArchived, {
        value: 1,
        unit: "days",
        occurrenceAt: startsAt,
        remindAt: startsAt,
        state: "sent",
        sentAt: daysAgo(1),
        updatedAt: daysAgo(1),
      });
      const recentArchived = await insertEvent(c, {
        title: "Recent archived",
        startsAt,
        createdBy: ana.userId!,
        archivedAt: daysAgo(29),
      });

      const active = await insertEvent(c, {
        title: "Active",
        startsAt,
        reminderSpec: [],
        createdBy: ana.userId!,
      });
      const oldSent = await insertReminder(c, active, {
        value: 10,
        unit: "days",
        occurrenceAt: startsAt,
        remindAt: daysAgo(400),
        state: "sent",
        sentAt: daysAgo(400),
        updatedAt: daysAgo(400),
      });
      const oldCancelled = await insertReminder(c, active, {
        value: 11,
        unit: "days",
        occurrenceAt: startsAt,
        remindAt: daysAgo(400),
        state: "cancelled",
        reasonCode: "date_changed",
        updatedAt: daysAgo(400),
      });
      const oldSkipped = await insertReminder(c, active, {
        value: 12,
        unit: "days",
        occurrenceAt: startsAt,
        remindAt: daysAgo(400),
        state: "skipped",
        reasonCode: "late",
        updatedAt: daysAgo(400),
      });
      const recentSent = await insertReminder(c, active, {
        value: 13,
        unit: "days",
        occurrenceAt: startsAt,
        remindAt: daysAgo(10),
        state: "sent",
        sentAt: daysAgo(10),
        updatedAt: daysAgo(10),
      });
      const recentCancelled = await insertReminder(c, active, {
        value: 14,
        unit: "days",
        occurrenceAt: startsAt,
        remindAt: daysAgo(10),
        state: "cancelled",
        reasonCode: "spec_changed",
        updatedAt: daysAgo(10),
      });

      const result = await runReconcile(c);
      expect(result).toMatchObject({
        pruned_events: 1,
        pruned_reminders: 3,
        advanced: 0,
        cancelled: 0,
        inserted: 0,
      });

      const { rows: eventsLeft } = await query(
        c,
        "select id from module_dates.dates_events where id = any($1::uuid[]) order by id",
        [[oldArchived, recentArchived]],
      );
      expect(eventsLeft.map((row) => String(row.id))).toEqual([recentArchived]);

      const { rows: remindersLeft } = await query(
        c,
        `select id from module_dates.dates_event_reminders
          where id = any($1::uuid[])
          order by id`,
        [[oldSent, oldCancelled, oldSkipped, recentSent, recentCancelled]],
      );
      expect(remindersLeft.map((row) => String(row.id)).sort()).toEqual(
        [recentSent, recentCancelled].sort(),
      );
    });
  });

  it("derives the all-day 09:00 tz anchor and never arms reminders from a range end", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await session(c, "user");
      const now = await txNow(c);

      // 2027-03-29 09:00 in Madrid is 07:00Z (CEST). Two calendar days before
      // is 2027-03-27 09:00 in Madrid, 08:00Z (CET): 47 real hours, not 48.
      const allDayId = await insertEvent(c, {
        title: "Dentist day",
        allDay: true,
        startsOn: "2027-03-29",
        startsAt: "2027-03-29T07:00:00Z",
        tz: "Europe/Madrid",
        reminderSpec: [{ value: 2, unit: "days" }],
        createdBy: ana.userId!,
      });

      const rangeStart = new Date(now.getTime() + 10 * 86_400_000).toISOString();
      const rangeEnd = new Date(Date.parse(rangeStart) + 3 * 3_600_000).toISOString();
      const rangeId = await insertEvent(c, {
        title: "Trip",
        startsAt: rangeStart,
        endsAt: rangeEnd,
        tz: "UTC",
        reminderSpec: [{ value: 1, unit: "days" }],
        createdBy: ana.userId!,
      });

      const result = await runReconcile(c);
      expect(result.inserted).toBe(2);

      const { rows: allDayRows } = await query(
        c,
        `select occurrence_at, remind_at from module_dates.dates_event_reminders
          where event_id = $1`,
        [allDayId],
      );
      expect(allDayRows).toHaveLength(1);
      expect(new Date(String(allDayRows[0]?.occurrence_at)).toISOString()).toBe(
        "2027-03-29T07:00:00.000Z",
      );
      expect(new Date(String(allDayRows[0]?.remind_at)).toISOString()).toBe(
        "2027-03-27T08:00:00.000Z",
      );

      const { rows: rangeRows } = await query(
        c,
        `select value, unit, occurrence_at, remind_at from module_dates.dates_event_reminders
          where event_id = $1`,
        [rangeId],
      );
      expect(rangeRows).toHaveLength(1);
      expect(rangeRows[0]).toMatchObject({ value: 1, unit: "days" });
      expect(Date.parse(String(rangeRows[0]?.occurrence_at))).toBe(Date.parse(rangeStart));
      expect(Date.parse(String(rangeRows[0]?.remind_at))).toBe(Date.parse(rangeStart) - 86_400_000);
    });
  });
});
