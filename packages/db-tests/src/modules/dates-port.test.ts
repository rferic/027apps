import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, query, withClient } from "../pg.js";
import {
  activateModule,
  deactivateModule,
  grantUserModule,
  installModule,
  uninstallModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import {
  EVENT_LINK_MODULE_KEY,
  EventLinkError,
  registerEventLinkFactory,
  resolveEventLinkPort,
  unregisterEventLinkFactory,
  type EventLinkErrorCode,
  type EventLinkInput,
  type EventLinkPort,
  type EventLinkSource,
} from "@027apps/core/api/event-links.js";
import type { Caller } from "@027apps/core/api/types.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { createEventLinkAdapter } from "@027apps/dates/port.js";

/**
 * Sprint 27 task 07: the real EventLinkPort adapter and the host factory.
 * P1–P6 of spec §8.6 with `packages/fixture` as the fake origin module: the
 * consumer keeps a record with two date fields (`expires_on`, `issued_on`) and
 * calls the port inside its own transaction, as documents will.
 */
const DATES_ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dates");
const FIXTURE_ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../fixture");
const email = (name: string) => `dates-port-${name}-${Date.now()}-${Math.random()}@test.local`;

const ORIGIN_MODULE = "fixture";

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

function dbClient(c: ClientBase): QueryClient {
  return { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
}

function moduleDeps(c: ClientBase, root: string): ModulesDeps {
  const db = dbClient(c);
  return {
    db,
    withTransaction: async <T,>(fn: (tx: QueryClient) => Promise<T>): Promise<T> => {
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
    moduleRoot: () => root,
    readFile: (path) => readFile(path, "utf8"),
  };
}

async function manifestFor(root: string) {
  return JSON.parse(await readFile(resolve(root, "manifest.json"), "utf8")) as {
    key: string;
    version: string;
    migrations: unknown[];
    [key: string]: unknown;
  };
}

async function session(
  c: ClientBase,
  role: "super_admin" | "admin" | "user",
): Promise<Caller & { kind: "session" }> {
  const { id } = await createTestUser(c, { email: email(role), role });
  return { kind: "session", userId: id, role };
}

async function installFresh(
  c: ClientBase,
  deps: ModulesDeps,
  admin: Caller,
  superAdmin: Caller,
  root: string,
) {
  const manifest = await manifestFor(root);
  const { rows: installed } = await query(
    c,
    "select state from public.module_registry where key = $1",
    [manifest.key],
  );
  if (installed[0]) {
    await uninstallModule(deps, superAdmin, manifest.key, manifest, true);
  }
  await installModule(deps, admin, manifest);
  await activateModule(deps, admin, manifest.key);
  return manifest;
}

interface Setup {
  admin: Caller & { kind: "session" };
  superAdmin: Caller & { kind: "session" };
  eventsManifest: Awaited<ReturnType<typeof manifestFor>>;
  fixtureManifest: Awaited<ReturnType<typeof manifestFor>>;
}

async function setup(c: ClientBase): Promise<Setup> {
  const admin = await session(c, "admin");
  const superAdmin = await session(c, "super_admin");
  const eventsManifest = await installFresh(
    c,
    moduleDeps(c, DATES_ROOT),
    admin,
    superAdmin,
    DATES_ROOT,
  );
  const fixtureManifest = await installFresh(
    c,
    moduleDeps(c, FIXTURE_ROOT),
    admin,
    superAdmin,
    FIXTURE_ROOT,
  );
  await query(
    c,
    `update public.settings set value = '"Asia/Tokyo"'::jsonb where key = 'localization.timezone'`,
  );
  return { admin, superAdmin, eventsManifest, fixtureManifest };
}

async function grantedUser(
  c: ClientBase,
  admin: Caller,
): Promise<Caller & { kind: "session" }> {
  const user = await session(c, "user");
  await grantUserModule(moduleDeps(c, DATES_ROOT), admin, user.userId, "dates");
  return user;
}

async function portFor(c: ClientBase, caller: Caller): Promise<EventLinkPort> {
  return resolveEventLinkPort({ caller, db: dbClient(c) });
}

async function rejectionCode(promise: Promise<unknown>): Promise<EventLinkErrorCode | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    expect(error).toBeInstanceOf(EventLinkError);
    return (error as EventLinkError).code;
  }
}

async function txNow(c: ClientBase): Promise<Date> {
  const { rows } = await query(c, "select now() as now");
  return rows[0]!.now instanceof Date ? (rows[0]!.now as Date) : new Date(String(rows[0]!.now));
}

function utcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

/** 09:00 of Asia/Tokyo (UTC+9, no DST) on a calendar date, as UTC ISO. */
function tokyoAnchor(date: string): string {
  return `${date}T00:00:00.000Z`;
}

interface FakeRecord {
  id: string;
  issuedOn: string;
  expiresOn: string;
  lastError: string | null;
}

function fakeRecord(id: string, expiresOn: string, issuedOn: string): FakeRecord {
  return { id, expiresOn, issuedOn, lastError: null };
}

function sourceOf(record: FakeRecord, field: "expires_on" | "issued_on"): EventLinkSource {
  return { moduleKey: ORIGIN_MODULE, recordId: record.id, field };
}

function inputOf(
  record: FakeRecord,
  field: "expires_on" | "issued_on",
  overrides: Partial<EventLinkInput> = {},
): EventLinkInput {
  return {
    moduleKey: ORIGIN_MODULE,
    recordId: record.id,
    title: field === "expires_on" ? "Passport expiry" : "Passport issued",
    startsAt: field === "expires_on" ? record.expiresOn : record.issuedOn,
    reminders: [{ value: 2, unit: "days" }],
    ...overrides,
  };
}

async function runRemind(c: ClientBase): Promise<{ notices: Record<string, unknown>[] }> {
  await c.query("set local search_path = module_dates, public");
  const { rows } = await query(c, "select job_remind() as result");
  return rows[0]?.result as { notices: Record<string, unknown>[] };
}

async function runReconcile(c: ClientBase): Promise<Record<string, unknown>> {
  await c.query("set local search_path = module_dates, public");
  const { rows } = await query(c, "select job_reconcile() as result");
  return rows[0]?.result as Record<string, unknown>;
}

beforeEach(() => {
  registerEventLinkFactory(EVENT_LINK_MODULE_KEY, createEventLinkAdapter);
});

afterEach(() => {
  unregisterEventLinkFactory(EVENT_LINK_MODULE_KEY);
});

describe("dates EventLinkPort adapter (P1)", () => {
  it("moves only the date of a linked all-day event and re-arms the same offsets", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await grantedUser(c, admin);
      const port = await portFor(c, ana);
      await expect(port.available()).resolves.toBe(true);

      const now = await txNow(c);
      const oldDate = utcDate(addDays(now, 40));
      const newDate = utcDate(addDays(now, 20));
      const record = fakeRecord("doc-p1", oldDate, "2020-01-01");
      const source = sourceOf(record, "expires_on");
      const reminders = [
        { value: 25, unit: "days" as const },
        { value: 2, unit: "days" as const },
      ];
      await port.create(
        source,
        inputOf(record, "expires_on", {
          title: "Passport expiry",
          reminders,
        }),
      );

      const created = await query(
        c,
        `select id, title, all_day, to_char(starts_on, 'YYYY-MM-DD') as starts_on,
                starts_at, tz, reminder_spec
           from module_dates.dates_events
          where source_module_key = 'fixture' and source_record_id = 'doc-p1'
            and source_field = 'expires_on'`,
      );
      expect(created.rows).toHaveLength(1);
      const eventId = String(created.rows[0]!.id);
      expect(created.rows[0]).toMatchObject({
        title: "Passport expiry",
        all_day: true,
        starts_on: oldDate,
        tz: "Asia/Tokyo",
        reminder_spec: reminders,
      });
      expect(new Date(String(created.rows[0]!.starts_at)).toISOString()).toBe(
        tokyoAnchor(oldDate),
      );

      const initialReminders = await query(
        c,
        `select value, unit, state, reason_code, occurrence_at, remind_at
           from module_dates.dates_event_reminders
          where event_id = $1
          order by value desc`,
        [eventId],
      );
      expect(initialReminders.rows).toHaveLength(2);
      expect(initialReminders.rows.map((row) => row.state)).toEqual(["scheduled", "scheduled"]);
      expect(
        initialReminders.rows.map((row) => new Date(String(row.occurrence_at)).toISOString()),
      ).toEqual([tokyoAnchor(oldDate), tokyoAnchor(oldDate)]);

      // The consumer changes its date and calls update in the same transaction.
      // The title stays owned by create; the reminder spec is validated and kept.
      record.expiresOn = newDate;
      await port.update(
        source,
        inputOf(record, "expires_on", {
          title: "Attempted rename",
          reminders,
        }),
      );

      const updated = await query(
        c,
        `select title, all_day, to_char(starts_on, 'YYYY-MM-DD') as starts_on,
                starts_at, tz, reminder_spec
           from module_dates.dates_events where id = $1`,
        [eventId],
      );
      expect(updated.rows[0]).toMatchObject({
        title: "Passport expiry",
        all_day: true,
        starts_on: newDate,
        tz: "Asia/Tokyo",
        reminder_spec: reminders,
      });
      expect(new Date(String(updated.rows[0]!.starts_at)).toISOString()).toBe(
        tokyoAnchor(newDate),
      );

      const rowsAfter = await query(
        c,
        `select value, unit, state, reason_code, occurrence_at, remind_at
           from module_dates.dates_event_reminders
          where event_id = $1
          order by value desc, state`,
        [eventId],
      );
      // The 25-day offset would land in the past for the new date: its old row
      // is cancelled and no new row is materialized nor left skipped.
      expect(rowsAfter.rows).toHaveLength(3);
      const byValue = (value: number) =>
        rowsAfter.rows.filter((row) => Number(row.value) === value);
      expect(byValue(25)).toHaveLength(1);
      expect(byValue(25)[0]).toMatchObject({ state: "cancelled", reason_code: "date_changed" });
      expect(new Date(String(byValue(25)[0]!.occurrence_at)).toISOString()).toBe(
        tokyoAnchor(oldDate),
      );

      const twoDayRows = byValue(2);
      expect(twoDayRows).toHaveLength(2);
      const oldTwo = twoDayRows.find(
        (row) => new Date(String(row.occurrence_at)).toISOString() === tokyoAnchor(oldDate),
      );
      const newTwo = twoDayRows.find(
        (row) => new Date(String(row.occurrence_at)).toISOString() === tokyoAnchor(newDate),
      );
      expect(oldTwo).toMatchObject({ state: "cancelled", reason_code: "date_changed" });
      expect(newTwo).toMatchObject({ state: "scheduled", reason_code: null });
      expect(new Date(String(newTwo!.remind_at)).toISOString()).toBe(
        new Date(Date.parse(tokyoAnchor(newDate)) - 2 * 86_400_000).toISOString(),
      );
      expect(rowsAfter.rows.some((row) => row.state === "skipped")).toBe(false);

      await expect(port.get(source)).resolves.toEqual({
        eventId,
        startsAt: newDate,
        title: "Passport expiry",
        reminders,
      });
    });
  });

  it("applies a new reminder spec on update, cancelling stale scheduled offsets with spec_changed", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await grantedUser(c, admin);
      const port = await portFor(c, ana);
      const now = await txNow(c);
      const date = utcDate(addDays(now, 100));
      const record = fakeRecord("doc-p1-spec", date, "2020-01-01");
      const source = sourceOf(record, "expires_on");
      await port.create(
        source,
        inputOf(record, "expires_on", {
          reminders: [
            { value: 30, unit: "days" },
            { value: 7, unit: "days" },
          ],
        }),
      );
      const { rows: created } = await query(
        c,
        "select id from module_dates.dates_events where source_record_id = 'doc-p1-spec' and source_field = 'expires_on'",
      );
      const eventId = String(created[0]!.id);

      await port.update(
        source,
        inputOf(record, "expires_on", {
          reminders: [
            { value: 60, unit: "days" },
            { value: 14, unit: "days" },
          ],
        }),
      );

      const { rows: eventRows } = await query(
        c,
        "select reminder_spec from module_dates.dates_events where id = $1",
        [eventId],
      );
      expect(eventRows[0]!.reminder_spec).toEqual([
        { value: 60, unit: "days" },
        { value: 14, unit: "days" },
      ]);
      const { rows: reminderRows } = await query(
        c,
        `select value, state, reason_code
           from module_dates.dates_event_reminders
          where event_id = $1
          order by value desc, state`,
        [eventId],
      );
      const scheduled = reminderRows.filter((row) => row.state === "scheduled");
      expect(scheduled.map((row) => Number(row.value)).sort((a, b) => b - a)).toEqual([60, 14]);
      const cancelled = reminderRows.filter((row) => row.state === "cancelled");
      expect(cancelled).toHaveLength(2);
      expect(cancelled.every((row) => row.reason_code === "spec_changed")).toBe(true);

      // An invalid reminder spec is rejected with invalid_input and leaves the event unchanged.
      await expect(
        rejectionCode(
          port.update(
            source,
            inputOf(record, "expires_on", { reminders: [{ value: 0, unit: "days" }] }),
          ),
        ),
      ).resolves.toBe("invalid_input");
      const after = await query(
        c,
        "select reminder_spec from module_dates.dates_events where id = $1",
        [eventId],
      );
      expect(after.rows[0]!.reminder_spec).toEqual([
        { value: 60, unit: "days" },
        { value: 14, unit: "days" },
      ]);
    });
  });
});

describe("dates EventLinkPort adapter (P2)", () => {
  it("removes the event and its reminders, traces remove/ok and stays idempotent", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await grantedUser(c, admin);
      const port = await portFor(c, ana);
      const now = await txNow(c);
      const record = fakeRecord("doc-p2", utcDate(addDays(now, 40)), "2020-01-01");
      const source = sourceOf(record, "expires_on");

      // A reminder due right at the transaction start: if the event survived,
      // the job would emit it.
      const startsAt = new Date(now.getTime() + 3_600_000).toISOString();
      await port.create(
        source,
        inputOf(record, "expires_on", {
          title: "Passport expiry",
          startsAt,
          reminders: [{ value: 1, unit: "hours" }],
        }),
      );
      const before = await port.get(source);
      expect(before).not.toBeNull();
      const eventId = before!.eventId;

      // The origin deletes its own record and calls remove in the same transaction.
      await port.remove(source);

      const { rows: eventsLeft } = await query(
        c,
        `select id from module_dates.dates_events
          where source_module_key = 'fixture' and source_record_id = 'doc-p2'
            and source_field = 'expires_on'`,
      );
      expect(eventsLeft).toEqual([]);
      const { rows: remindersLeft } = await query(
        c,
        "select id from module_dates.dates_event_reminders where event_id = $1",
        [eventId],
      );
      expect(remindersLeft).toEqual([]);
      const { rows: trace } = await query(
        c,
        `select op, outcome, actor_id from module_dates.dates_event_link_ops
          where source_module_key = 'fixture' and source_record_id = 'doc-p2'
            and source_field = 'expires_on'
          order by created_at, id`,
      );
      expect(trace.map((row) => [row.op, row.outcome]).sort()).toEqual([
        ["create", "ok"],
        ["remove", "ok"],
      ]);
      expect(trace[1]!.actor_id).toBe(ana.userId);

      await expect(port.get(source)).resolves.toBeNull();
      expect((await runRemind(c)).notices).toEqual([]);
      await runReconcile(c);
      const { rows: afterJobs } = await query(
        c,
        `select id from module_dates.dates_events
          where source_module_key = 'fixture' and source_record_id = 'doc-p2'
            and source_field = 'expires_on'`,
      );
      expect(afterJobs).toEqual([]);

      // A second remove of the same terna is success too.
      await expect(port.remove(source)).resolves.toBeUndefined();
      const { rows: removeTraces } = await query(
        c,
        `select op, outcome from module_dates.dates_event_link_ops
          where source_module_key = 'fixture' and source_record_id = 'doc-p2'
            and source_field = 'expires_on' and op = 'remove'`,
      );
      expect(removeTraces).toHaveLength(2);
      expect(removeTraces.every((row) => row.outcome === "ok")).toBe(true);
    });
  });
});

describe("dates EventLinkPort adapter (P3)", () => {
  it("returns the null implementation after uninstalling dates and leaves the origin's data", async () => {
    await inRollback(async (c) => {
      const { admin, superAdmin, eventsManifest } = await setup(c);
      const ana = await grantedUser(c, admin);
      const port = await portFor(c, ana);
      const now = await txNow(c);
      const record = fakeRecord("doc-p3", utcDate(addDays(now, 40)), "2020-01-01");
      const source = sourceOf(record, "expires_on");
      await port.create(source, inputOf(record, "expires_on"));
      expect(await port.get(source)).not.toBeNull();

      await uninstallModule(moduleDeps(c, DATES_ROOT), superAdmin, "dates", eventsManifest, true);

      const after = await portFor(c, ana);
      await expect(after.available()).resolves.toBe(false);
      for (const operation of [
        after.create(source, inputOf(record, "expires_on")),
        after.update(source, inputOf(record, "expires_on")),
        after.get(source),
        after.remove(source),
      ]) {
        await expect(rejectionCode(operation)).resolves.toBe("unavailable");
      }

      // The consumer keeps its own record; the UI hides the option when unavailable.
      expect(record.expiresOn).toBe(utcDate(addDays(now, 40)));
      const { rows: schema } = await query(
        c,
        "select 1 from pg_namespace where nspname = 'module_dates'",
      );
      expect(schema).toHaveLength(0);

      // Reinstalling starts empty; the origin's next create seeds the link again.
      await installModule(moduleDeps(c, DATES_ROOT), admin, eventsManifest);
      await activateModule(moduleDeps(c, DATES_ROOT), admin, "dates");
      await grantUserModule(moduleDeps(c, DATES_ROOT), admin, ana.userId, "dates");
      const restored = await portFor(c, ana);
      await expect(restored.available()).resolves.toBe(true);
      await expect(restored.get(source)).resolves.toBeNull();
      await restored.create(source, inputOf(record, "expires_on"));
      await expect(restored.get(source)).resolves.toMatchObject({
        startsAt: record.expiresOn,
        title: "Passport expiry",
      });
    });
  });
});

describe("dates EventLinkPort adapter (P4)", () => {
  it("keeps projections when the origin is uninstalled and re-seeds idempotently on reinstall", async () => {
    await inRollback(async (c) => {
      const { admin, superAdmin, fixtureManifest } = await setup(c);
      const ana = await grantedUser(c, admin);
      const port = await portFor(c, ana);
      const now = await txNow(c);
      const record = fakeRecord("doc-p4", utcDate(addDays(now, 40)), "2020-01-01");
      const source = sourceOf(record, "expires_on");
      await port.create(source, inputOf(record, "expires_on"));
      const first = await port.get(source);
      expect(first).not.toBeNull();

      // Uninstalling the origin does not call remove and does not touch events.
      await uninstallModule(
        moduleDeps(c, FIXTURE_ROOT),
        superAdmin,
        "fixture",
        fixtureManifest,
        true,
      );
      const { rows: stillThere } = await query(
        c,
        `select id, title from module_dates.dates_events
          where source_module_key = 'fixture' and source_record_id = 'doc-p4'
            and source_field = 'expires_on'`,
      );
      expect(stillThere).toEqual([{ id: first!.eventId, title: "Passport expiry" }]);
      await expect(port.get(source)).resolves.toEqual(first);
      expect(record.expiresOn).toBe(utcDate(addDays(now, 40)));

      // Reinstalling the origin and retrying create is idempotent: no duplicate.
      await installModule(moduleDeps(c, FIXTURE_ROOT), admin, fixtureManifest);
      await activateModule(moduleDeps(c, FIXTURE_ROOT), admin, "fixture");
      await port.create(source, inputOf(record, "expires_on"));
      const { rows: afterReinstall } = await query(
        c,
        `select id, title from module_dates.dates_events
          where source_module_key = 'fixture' and source_record_id = 'doc-p4'
            and source_field = 'expires_on'`,
      );
      expect(afterReinstall).toEqual([{ id: first!.eventId, title: "Passport expiry" }]);

      // Bridge down: the consumer records a pending delete and drains it when
      // available() comes back, without losing its own record meanwhile.
      await deactivateModule(moduleDeps(c, DATES_ROOT), admin, "dates");
      const down = await portFor(c, ana);
      await expect(down.available()).resolves.toBe(false);
      await expect(rejectionCode(down.remove(source))).resolves.toBe("unavailable");
      record.lastError = "pending_delete";
      expect(record.expiresOn).toBeTruthy();
      await activateModule(moduleDeps(c, DATES_ROOT), admin, "dates");
      const back = await portFor(c, ana);
      await expect(back.available()).resolves.toBe(true);
      await back.remove(source);
      record.lastError = null;
      await expect(back.get(source)).resolves.toBeNull();
    });
  });
});

describe("dates EventLinkPort adapter (P5)", () => {
  it("emits exactly one dates.reminder per recipient and the fake consumer emits none", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await grantedUser(c, admin);
      const luis = await grantedUser(c, admin);
      const port = await portFor(c, ana);
      const now = await txNow(c);
      const startsAt = new Date(now.getTime() + 3_600_000).toISOString();
      const record = fakeRecord("doc-p5", utcDate(addDays(now, 40)), "2020-01-01");
      const source = sourceOf(record, "expires_on");
      await port.create(
        source,
        inputOf(record, "expires_on", {
          title: "Passport expiry",
          startsAt,
          reminders: [{ value: 1, unit: "hours" }],
        }),
      );
      const eventId = (await port.get(source))!.eventId;

      await query(
        c,
        `insert into module_dates.dates_event_participants (event_id, display_name, user_id, sort_order)
         values ($1, 'Luis', $2, 1), ($1, 'Grandma', null, 2)`,
        [eventId, luis.userId],
      );

      const first = await runRemind(c);
      expect(first.notices).toHaveLength(2);
      expect(first.notices.map((notice) => notice.subject_id).sort()).toEqual(
        [ana.userId, luis.userId].sort(),
      );
      for (const notice of first.notices) {
        expect(notice).toMatchObject({
          type: "dates.reminder",
          target: "user",
          notify: ["push"],
          resource: {
            event_id: eventId,
            title: "Passport expiry",
            value: 1,
            unit: "hours",
            starts_at: startsAt,
          },
        });
      }
      // Second tick in the same minute: nothing new, no duplicate notice.
      expect((await runRemind(c)).notices).toEqual([]);
      // The fake consumer only called the port: it has no outbox of its own.
      const { rows: outbox } = await query(
        c,
        `select count(*)::int as n from module_dates.dates_event_reminders
          where event_id = $1 and state = 'sent'`,
        [eventId],
      );
      expect(outbox[0]?.n).toBe(1);
    });
  });
});

describe("dates EventLinkPort adapter (P6)", () => {
  it("handles date-only and instant shapes, idempotent create, access and validation", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await grantedUser(c, admin);
      const port = await portFor(c, ana);
      const now = await txNow(c);
      const future = utcDate(addDays(now, 40));
      const reference = utcDate(addDays(now, 60));

      // A date-only startsAt is an all-day event with the 09:00 tz anchor.
      const allDayRecord = fakeRecord("doc-p6-all-day", future, reference);
      const allDaySource = sourceOf(allDayRecord, "expires_on");
      await port.create(
        allDaySource,
        inputOf(allDayRecord, "expires_on", {
          title: "All-day document",
          reminders: [{ value: 2, unit: "days" }],
        }),
      );
      const { rows: allDayRows } = await query(
        c,
        `select id, title, all_day, to_char(starts_on, 'YYYY-MM-DD') as starts_on,
                to_char(ends_on, 'YYYY-MM-DD') as ends_on, starts_at, ends_at, tz, reminder_spec
           from module_dates.dates_events
          where source_record_id = 'doc-p6-all-day' and source_field = 'expires_on'`,
      );
      expect(allDayRows).toHaveLength(1);
      expect(allDayRows[0]).toMatchObject({
        title: "All-day document",
        all_day: true,
        starts_on: future,
        ends_on: null,
        ends_at: null,
        tz: "Asia/Tokyo",
        reminder_spec: [{ value: 2, unit: "days" }],
      });
      expect(new Date(String(allDayRows[0]!.starts_at)).toISOString()).toBe(tokyoAnchor(future));
      const allDayId = String(allDayRows[0]!.id);
      await expect(port.get(allDaySource)).resolves.toEqual({
        eventId: allDayId,
        startsAt: future,
        title: "All-day document",
        reminders: [{ value: 2, unit: "days" }],
      });

      // The same record's second date field is an independent projection.
      const instant = "2030-06-10T12:34:56.000Z";
      const instantSource = sourceOf(allDayRecord, "issued_on");
      await port.create(
        instantSource,
        inputOf(allDayRecord, "issued_on", {
          title: "Instant document",
          startsAt: instant,
          reminders: [],
        }),
      );
      const { rows: instantRows } = await query(
        c,
        `select id, all_day, starts_on, starts_at, ends_on, ends_at
           from module_dates.dates_events
          where source_record_id = 'doc-p6-all-day' and source_field = 'issued_on'`,
      );
      expect(instantRows).toHaveLength(1);
      expect(instantRows[0]).toMatchObject({
        all_day: false,
        starts_on: null,
        ends_on: null,
        ends_at: null,
      });
      expect(new Date(String(instantRows[0]!.starts_at)).toISOString()).toBe(instant);
      await expect(port.get(instantSource)).resolves.toMatchObject({
        startsAt: instant,
        title: "Instant document",
        reminders: [],
      });

      // create is idempotent per terna: no duplicate and no overwrite.
      const { rows: beforeRetry } = await query(
        c,
        "select count(*)::int as n from module_dates.dates_events where source_module_key = 'fixture' and source_record_id = 'doc-p6-all-day'",
      );
      expect(beforeRetry[0]?.n).toBe(2);
      await port.create(
        allDaySource,
        inputOf(allDayRecord, "expires_on", {
          title: "Ignored on retry",
          reminders: [],
        }),
      );
      const { rows: afterRetry } = await query(
        c,
        `select id, title, reminder_spec from module_dates.dates_events
          where source_record_id = 'doc-p6-all-day' and source_field = 'expires_on'`,
      );
      expect(afterRetry).toEqual([
        {
          id: allDayId,
          title: "All-day document",
          reminder_spec: [{ value: 2, unit: "days" }],
        },
      ]);

      // get of a missing terna returns null without creating or correcting.
      const absent = fakeRecord("doc-p6-absent", future, reference);
      const absentSource = sourceOf(absent, "expires_on");
      const { rows: countBefore } = await query(
        c,
        "select count(*)::int as n from module_dates.dates_events",
      );
      await expect(port.get(absentSource)).resolves.toBeNull();
      const { rows: countAfter } = await query(
        c,
        "select count(*)::int as n from module_dates.dates_events",
      );
      expect(countAfter[0]?.n).toBe(countBefore[0]?.n);

      // update on a missing terna is invalid_input.
      await expect(
        rejectionCode(
          port.update(absentSource, inputOf(absent, "expires_on", { startsAt: reference })),
        ),
      ).resolves.toBe("invalid_input");

      // source/input mismatch and invalid input are typed.
      await expect(
        rejectionCode(
          port.create(allDaySource, {
            ...inputOf(allDayRecord, "expires_on"),
            moduleKey: "other",
          }),
        ),
      ).resolves.toBe("source_mismatch");
      await expect(
        rejectionCode(
          port.update(allDaySource, {
            ...inputOf(allDayRecord, "expires_on"),
            recordId: "other-record",
          }),
        ),
      ).resolves.toBe("source_mismatch");

      for (const badStartsAt of [
        "2030-02-30",
        "2030-06-10T10:00:00+02:00",
        "2030-06-10T10:00:00",
        "2030-06-10T24:00:00Z",
        "2030-06-10 10:00:00Z",
        "not-a-date",
      ]) {
        const badRecord = fakeRecord(`doc-p6-bad-${badStartsAt}`, future, reference);
        await expect(
          rejectionCode(
            port.create(
              sourceOf(badRecord, "expires_on"),
              inputOf(badRecord, "expires_on", { startsAt: badStartsAt }),
            ),
          ),
          badStartsAt,
        ).resolves.toBe("invalid_input");
      }
      await expect(
        rejectionCode(
          port.create(allDaySource, inputOf(allDayRecord, "expires_on", { title: "   " })),
        ),
      ).resolves.toBe("invalid_input");
      await expect(
        rejectionCode(
          port.create(
            allDaySource,
            inputOf(allDayRecord, "expires_on", {
              reminders: [
                { value: 1, unit: "days" },
                { value: 1, unit: "days" },
              ],
            }),
          ),
        ),
      ).resolves.toBe("invalid_input");
      await expect(
        rejectionCode(
          port.create(
            allDaySource,
            inputOf(allDayRecord, "expires_on", {
              reminders: Array.from({ length: 6 }, (_, index) => ({
                value: index + 1,
                unit: "days" as const,
              })),
            }),
          ),
        ),
      ).resolves.toBe("invalid_input");

      // An offset already due in the past is invalid_input, not silently ignored.
      const expiredRecord = fakeRecord("doc-p6-expired", future, reference);
      await expect(
        rejectionCode(
          port.create(
            sourceOf(expiredRecord, "expires_on"),
            inputOf(expiredRecord, "expires_on", {
              startsAt: new Date(now.getTime() + 3_600_000).toISOString(),
              reminders: [{ value: 2, unit: "hours" }],
            }),
          ),
        ),
      ).resolves.toBe("invalid_input");
      const { rows: expiredRows } = await query(
        c,
        "select id from module_dates.dates_events where source_record_id = 'doc-p6-expired'",
      );
      expect(expiredRows).toEqual([]);
      const { rows: refusedTrace } = await query(
        c,
        `select op, outcome, code from module_dates.dates_event_link_ops
          where source_record_id = 'doc-p6-expired' and source_field = 'expires_on'`,
      );
      expect(refusedTrace).toEqual([
        { op: "create", outcome: "refused", code: "invalid_input" },
      ]);

      // Each bridge operation prunes trace rows older than 365 days.
      await query(
        c,
        `insert into module_dates.dates_event_link_ops
           (source_module_key, source_record_id, source_field, op, outcome, created_at)
         values ('fixture', 'doc-p6-old-trace', 'expires_on', 'create', 'ok',
                 now() - interval '400 days')`,
      );

      // remove twice is success.
      await expect(port.remove(allDaySource)).resolves.toBeUndefined();
      await expect(port.remove(allDaySource)).resolves.toBeUndefined();
      const { rows: oldTrace } = await query(
        c,
        "select id from module_dates.dates_event_link_ops where source_record_id = 'doc-p6-old-trace'",
      );
      expect(oldTrace).toEqual([]);
    });
  });

  it("rolls back with the consumer transaction and retries after last_error", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await grantedUser(c, admin);
      const port = await portFor(c, ana);
      const now = await txNow(c);
      const expiresOn = utcDate(addDays(now, 40));
      const record = fakeRecord("doc-p6-rollback", expiresOn, "2020-01-01");
      const source = sourceOf(record, "expires_on");

      // A consumer savepoint that reverts also reverts the projection and trace.
      await c.query("savepoint consumer_tx");
      await port.create(source, inputOf(record, "expires_on"));
      await c.query("rollback to savepoint consumer_tx");
      await c.query("release savepoint consumer_tx");
      await expect(port.get(source)).resolves.toBeNull();
      const { rows: rolledBack } = await query(
        c,
        `select id from module_dates.dates_events where source_record_id = 'doc-p6-rollback'`,
      );
      expect(rolledBack).toEqual([]);

      // If the port fails, the consumer keeps its record with last_error and a
      // later retry creates (and then updates) the projection.
      try {
        await port.create(
          source,
          inputOf(record, "expires_on", {
            startsAt: new Date(now.getTime() + 3_600_000).toISOString(),
            reminders: [{ value: 2, unit: "hours" }],
          }),
        );
      } catch (error) {
        expect(error).toBeInstanceOf(EventLinkError);
        record.lastError = (error as EventLinkError).code;
      }
      expect(record.lastError).toBe("invalid_input");
      expect(record.expiresOn).toBe(expiresOn);

      record.lastError = null;
      await port.create(source, inputOf(record, "expires_on"));
      const created = await port.get(source);
      expect(created).not.toBeNull();
      expect(record.lastError).toBeNull();

      // A failing update leaves the projection untouched; fixing it updates.
      record.expiresOn = utcDate(addDays(now, 50));
      try {
        await port.update(source, inputOf(record, "expires_on", { startsAt: "2030-02-30" }));
      } catch (error) {
        expect(error).toBeInstanceOf(EventLinkError);
        record.lastError = (error as EventLinkError).code;
      }
      expect(record.lastError).toBe("invalid_input");
      await expect(port.get(source)).resolves.toEqual(created);
      record.lastError = null;
      await port.update(source, inputOf(record, "expires_on"));
      await expect(port.get(source)).resolves.toMatchObject({
        eventId: created!.eventId,
        startsAt: record.expiresOn,
      });
    });
  });

  it("lets a member with module access who is not creator or participant update and remove", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await grantedUser(c, admin);
      const luis = await grantedUser(c, admin);
      const anaPort = await portFor(c, ana);
      const luisPort = await portFor(c, luis);
      const now = await txNow(c);
      const record = fakeRecord("doc-p6-access", utcDate(addDays(now, 40)), "2020-01-01");
      const source = sourceOf(record, "expires_on");
      await anaPort.create(source, inputOf(record, "expires_on"));
      const eventId = (await anaPort.get(source))!.eventId;

      const { rows: audience } = await query(
        c,
        `select created_by from module_dates.dates_events where id = $1`,
        [eventId],
      );
      expect(audience[0]?.created_by).toBe(ana.userId);
      const { rows: participants } = await query(
        c,
        "select id from module_dates.dates_event_participants where event_id = $1",
        [eventId],
      );
      expect(participants).toEqual([]);

      await expect(luisPort.available()).resolves.toBe(true);
      await expect(luisPort.get(source)).resolves.not.toBeNull();
      record.expiresOn = utcDate(addDays(now, 55));
      await luisPort.update(source, inputOf(record, "expires_on"));
      await expect(luisPort.get(source)).resolves.toMatchObject({ startsAt: record.expiresOn });
      await luisPort.remove(source);
      await expect(luisPort.get(source)).resolves.toBeNull();

      const { rows: trace } = await query(
        c,
        `select op, actor_id from module_dates.dates_event_link_ops
          where source_record_id = 'doc-p6-access' and outcome = 'ok'
          order by created_at, id`,
      );
      expect(
        trace.map((row) => [row.op, row.actor_id]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
      ).toEqual([
        ["create", ana.userId],
        ["remove", luis.userId],
        ["update", luis.userId],
      ]);
    });
  });

  it("freezes a dismissed projection, then remove frees the terna and create regenerates it", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await grantedUser(c, admin);
      const port = await portFor(c, ana);
      const now = await txNow(c);
      const originalDate = utcDate(addDays(now, 40));
      const movedDate = utcDate(addDays(now, 45));
      const record = fakeRecord("doc-p6-dismiss", originalDate, "2020-01-01");
      const source = sourceOf(record, "expires_on");
      const originalReminders = [{ value: 2, unit: "days" as const }];
      await port.create(
        source,
        inputOf(record, "expires_on", {
          title: "Original title",
          reminders: originalReminders,
        }),
      );
      const first = (await port.get(source))!;

      // A user deletes the projection from events: it is dismissed, not removed.
      await query(
        c,
        `update module_dates.dates_events
            set dismissed_at = now(), dismissed_by = $2
          where id = $1`,
        [first.eventId, ana.userId],
      );
      await expect(port.get(source)).resolves.toBeNull();

      // create and update from the origin are idempotent successes that do not revive it.
      record.expiresOn = movedDate;
      await expect(port.create(source, inputOf(record, "expires_on", { title: "Retry title" }))).resolves.toBeUndefined();
      await expect(port.update(source, inputOf(record, "expires_on", { title: "Retry title" }))).resolves.toBeUndefined();
      const { rows: frozen } = await query(
        c,
        `select id, title, all_day, to_char(starts_on, 'YYYY-MM-DD') as starts_on,
                reminder_spec, dismissed_at is not null as dismissed
           from module_dates.dates_events where source_module_key = 'fixture'
            and source_record_id = 'doc-p6-dismiss' and source_field = 'expires_on'`,
      );
      expect(frozen).toEqual([
        {
          id: first.eventId,
          title: "Original title",
          all_day: true,
          starts_on: originalDate,
          reminder_spec: originalReminders,
          dismissed: true,
        },
      ]);
      await expect(port.get(source)).resolves.toBeNull();

      // remove deletes the projection entirely, dismissal included, and frees the terna.
      await port.remove(source);
      const { rows: gone } = await query(
        c,
        "select id from module_dates.dates_events where id = $1",
        [first.eventId],
      );
      expect(gone).toEqual([]);
      await expect(port.get(source)).resolves.toBeNull();

      // The next create regenerates it as a brand-new event.
      record.expiresOn = movedDate;
      await port.create(
        source,
        inputOf(record, "expires_on", {
          title: "Regenerated title",
          reminders: [{ value: 3, unit: "days" }],
        }),
      );
      const second = await port.get(source);
      expect(second).toEqual({
        eventId: expect.any(String),
        startsAt: movedDate,
        title: "Regenerated title",
        reminders: [{ value: 3, unit: "days" }],
      });
      expect(second!.eventId).not.toBe(first.eventId);
    });
  });
});
