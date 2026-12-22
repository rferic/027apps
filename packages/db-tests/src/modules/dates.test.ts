import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, query, withClient } from "../pg.js";
import {
  activateModule,
  installModule,
  uninstallModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import type { Caller } from "@027apps/core/api/types.js";

/** The real Dates package: manifest, digests, 1.4.0 DDL, RLS and demo hooks as shipped. */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dates");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];
const email = (name: string) => `dates-${name}-${Date.now()}-${Math.random()}@test.local`;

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

interface EventOverrides {
  title?: string;
  kind?: string;
  recurrence?: string;
  allDay?: boolean;
  startsOn?: string | null;
  endsOn?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  tz?: string;
  notes?: string | null;
  reminderSpec?: unknown;
  createdBy?: string | null;
}

async function insertEvent(c: ClientBase, overrides: EventOverrides = {}): Promise<string> {
  const row = {
    title: "Family dinner",
    kind: "reminder",
    recurrence: "none",
    allDay: false,
    startsOn: null,
    endsOn: null,
    startsAt: "2026-12-20T17:00:00Z",
    endsAt: null,
    tz: "UTC",
    notes: null,
    reminderSpec: [],
    createdBy: null,
    ...overrides,
  };
  const { rows } = await query(
    c,
    `insert into module_dates.dates_events
       (title, kind, recurrence, all_day, starts_on, ends_on, starts_at, ends_at,
        tz, notes, reminder_spec, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)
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
      row.notes,
      JSON.stringify(row.reminderSpec),
      row.createdBy,
    ],
  );
  return String(rows[0]!.id);
}

async function tryInsertEvent(
  c: ClientBase,
  overrides: EventOverrides = {},
): Promise<{ id?: string; error?: string }> {
  await c.query("savepoint expect_event");
  try {
    const id = await insertEvent(c, overrides);
    await c.query("release savepoint expect_event");
    return { id };
  } catch (error) {
    await c.query("rollback to savepoint expect_event");
    return { error: (error as Error).message };
  }
}

async function tryInsertParticipant(
  c: ClientBase,
  eventId: string,
  displayName = "Ana",
): Promise<string> {
  await c.query("savepoint expect_participant");
  try {
    await query(
      c,
      `insert into module_dates.dates_event_participants (event_id, display_name)
       values ($1, $2)`,
      [eventId, displayName],
    );
    await c.query("release savepoint expect_participant");
    return "";
  } catch (error) {
    await c.query("rollback to savepoint expect_participant");
    return (error as Error).message;
  }
}

interface ReminderOverrides {
  value?: number;
  unit?: string;
  occurrenceAt?: string;
  remindAt?: string;
  state?: string;
  sentAt?: string | null;
  reasonCode?: string | null;
}

async function tryInsertReminder(
  c: ClientBase,
  eventId: string,
  overrides: ReminderOverrides = {},
): Promise<string> {
  const row = {
    value: 1,
    unit: "days",
    occurrenceAt: "2026-12-20T17:00:00Z",
    remindAt: "2026-12-19T17:00:00Z",
    state: "scheduled",
    sentAt: null,
    reasonCode: null,
    ...overrides,
  };
  await c.query("savepoint expect_reminder");
  try {
    await query(
      c,
      `insert into module_dates.dates_event_reminders
         (event_id, value, unit, occurrence_at, remind_at, state, sent_at, reason_code)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        eventId,
        row.value,
        row.unit,
        row.occurrenceAt,
        row.remindAt,
        row.state,
        row.sentAt,
        row.reasonCode,
      ],
    );
    await c.query("release savepoint expect_reminder");
    return "";
  } catch (error) {
    await c.query("rollback to savepoint expect_reminder");
    return (error as Error).message;
  }
}

describe("dates package", () => {
  it("installs the 1.6.0 package, seeds settings and translations, and uninstalls cleanly", async () => {
    await inRollback(async (c) => {
      const { manifest, superAdmin } = await setup(c);

      const { rows: tables } = await query(
        c,
        `select table_name from information_schema.tables
          where table_schema = 'module_dates' and table_type = 'BASE TABLE'
          order by table_name`,
      );
      expect(tables.map((row) => row.table_name)).toEqual([
        "dates_event_link_ops",
        "dates_event_participants",
        "dates_event_reminders",
        "dates_events",
        "dates_google_connections",
        "dates_google_credentials",
        "dates_google_event_selections",
        "dates_google_links",
        "dates_google_oauth_states",
      ]);

      const { rows: columns } = await query(
        c,
        `select column_name from information_schema.columns
          where table_schema = 'module_dates' and table_name = 'dates_events'
          order by column_name`,
      );
      const names = columns.map((row) => row.column_name);
      for (const expected of [
        "all_day",
        "archived_at",
        "created_at",
        "created_by",
        "dismissed_at",
        "dismissed_by",
        "ends_at",
        "ends_on",
        "id",
        "kind",
        "last_edited_at",
        "last_edited_by",
        "notes",
        "recurrence",
        "reminder_spec",
        "source_field",
        "source_module_key",
        "source_record_id",
        "starts_at",
        "starts_on",
        "title",
        "tz",
        "updated_at",
      ]) {
        expect(names, expected).toContain(expected);
      }

      // Every foreign key to profiles nulls the reference on delete (D16).
      const { rows: profileFks } = await query(
        c,
        `select c.conname, c.confdeltype
           from pg_constraint c
           join pg_class t on t.oid = c.conrelid
           join pg_namespace n on n.oid = t.relnamespace
          where n.nspname = 'module_dates'
            and c.contype = 'f'
            and c.confrelid = 'public.profiles'::regclass
          order by c.conname`,
      );
      expect(profileFks).toHaveLength(9);
      for (const fk of profileFks) expect(fk.confdeltype, String(fk.conname)).toBe("n");

      // Every table is under RLS; only the three audience tables carry a SELECT policy.
      const { rows: rls } = await query(
        c,
        `select c.relname, c.relrowsecurity
           from pg_class c
           join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'module_dates'
            and c.relname in ('dates_events', 'dates_event_participants', 'dates_event_reminders', 'dates_event_link_ops')
          order by c.relname`,
      );
      expect(rls).toEqual([
        { relname: "dates_event_link_ops", relrowsecurity: true },
        { relname: "dates_event_participants", relrowsecurity: true },
        { relname: "dates_event_reminders", relrowsecurity: true },
        { relname: "dates_events", relrowsecurity: true },
      ]);

      const { rows: policies } = await query(
        c,
        `select tablename, cmd, roles
           from pg_policies
          where schemaname = 'module_dates'
          order by tablename`,
      );
      expect(policies).toHaveLength(6);
      for (const policy of policies) {
        expect(policy.cmd, String(policy.tablename)).toBe("SELECT");
        expect(String(policy.roles)).toContain("authenticated");
      }

      const { rows: view } = await query(
        c,
        `select definition from pg_views
          where schemaname = 'module_dates' and viewname = 'dates_my_events'`,
      );
      expect(view).toHaveLength(1);
      expect(String(view[0]!.definition)).toContain("archived_at");
      expect(String(view[0]!.definition)).toContain("dismissed_at");

      const { rows: checkDefs } = await query(
        c,
        `select c.conname, pg_get_constraintdef(c.oid) as definition
           from pg_constraint c
          where c.conrelid = 'module_dates.dates_events'::regclass and c.contype = 'c'`,
      );
      const definitions = checkDefs.map((row) => String(row.definition));
      expect(definitions.some((def) => def.includes("all_day") && def.includes("starts_on"))).toBe(
        true,
      );
      expect(definitions.some((def) => def.includes("ends_on") && def.includes("starts_on"))).toBe(
        true,
      );
      expect(definitions.some((def) => def.includes("ends_at") && def.includes("starts_at"))).toBe(
        true,
      );
      expect(definitions.some((def) => def.includes("recurrence"))).toBe(true);
      expect(definitions.some((def) => def.includes("reminder_spec"))).toBe(true);

      // Settings land in public.settings with their defaults.
      const { rows: settings } = await query(
        c,
        `select key, value from public.settings
          where category_key = 'dates'
          order by key`,
      );
      expect(settings).toEqual([
        { key: "dates.default_reminder_unit", value: "days" },
        { key: "dates.default_reminder_value", value: 1 },
        { key: "dates.max_reminders", value: 5 },
      ]);

      const { rows: registry } = await query(
        c,
        "select version, jobs, public_names from public.module_registry where key = 'dates'",
      );
      expect(registry[0]?.version).toBe("1.6.0");
      expect(registry[0]?.jobs).toEqual([
        { key: "remind", schedule: "*/5 * * * *", fn: "job_remind", timeout_seconds: 60 },
        { key: "reconcile", schedule: "10 0 * * *", fn: "job_reconcile", timeout_seconds: 120 },
      ]);
      expect(registry[0]?.public_names).toEqual({
        en: "Dates",
        es: "Fechas",
        ca: "Dates",
        it: "Date",
        fr: "Dates",
        de: "Termine",
        pt: "Datas",
        gl: "Datas",
        eu: "Datak",
      });

      // The nine locale files are mirrored into public.translations.
      const { rows: translations } = await query(
        c,
        `select locale, translated_text from public.translations
          where source = 'module:dates' and text_en = 'Dates'
          order by locale`,
      );
      expect(translations.map((row) => row.locale)).toEqual([...LOCALES].sort());
      expect(translations.find((row) => row.locale === "es")?.translated_text).toBe("Fechas");

      await uninstallModule(moduleDeps(c), superAdmin, "dates", manifest, true);
      const { rows: schemaLeft } = await query(
        c,
        "select 1 from pg_namespace where nspname = 'module_dates'",
      );
      expect(schemaLeft).toHaveLength(0);
      const { rows: registryLeft } = await query(
        c,
        "select 1 from public.module_registry where key = 'dates'",
      );
      expect(registryLeft).toHaveLength(0);
      const { rows: settingsLeft } = await query(
        c,
        "select 1 from public.settings where category_key = 'dates'",
      );
      expect(settingsLeft).toHaveLength(0);
      const { rows: translationsLeft } = await query(
        c,
        "select 1 from public.translations where source = 'module:dates'",
      );
      expect(translationsLeft).toHaveLength(0);
    });
  });

  it("accepts the three time shapes and rejects every incoherent shape in the schema", async () => {
    await inRollback(async (c) => {
      await setup(c);

      // The three shapes, plus the annual all-day events.
      const allDay = await tryInsertEvent(c, {
        kind: "reminder",
        allDay: true,
        startsOn: "2026-12-20",
        startsAt: "2026-12-20T08:00:00Z",
      });
      expect(allDay.error).toBeUndefined();
      const allDayRange = await tryInsertEvent(c, {
        kind: "reminder",
        allDay: true,
        startsOn: "2026-12-20",
        endsOn: "2026-12-22",
        startsAt: "2026-12-20T08:00:00Z",
      });
      expect(allDayRange.error).toBeUndefined();
      const timed = await tryInsertEvent(c, {});
      expect(timed.error).toBeUndefined();
      const ranged = await tryInsertEvent(c, { endsAt: "2026-12-20T19:00:00Z" });
      expect(ranged.error).toBeUndefined();
      const birthday = await tryInsertEvent(c, {
        title: "Ana's birthday",
        kind: "birthday",
        recurrence: "yearly",
        allDay: true,
        startsOn: "1985-04-12",
        startsAt: "2026-04-12T08:00:00Z",
      });
      expect(birthday.error).toBeUndefined();
      const anniversary = await tryInsertEvent(c, {
        kind: "anniversary",
        recurrence: "yearly",
        allDay: true,
        startsOn: "2010-06-01",
        startsAt: "2026-06-01T08:00:00Z",
      });
      expect(anniversary.error).toBeUndefined();
      const bill = await tryInsertEvent(c, {
        title: "Electricity bill",
        kind: "bill",
        allDay: true,
        startsOn: "2026-12-20",
        startsAt: "2026-12-20T08:00:00Z",
      });
      expect(bill.error).toBeUndefined();

      const invalidShapes: EventOverrides[] = [
        // all_day and starts_on go together.
        {
          allDay: true,
          startsOn: null,
          startsAt: "2026-12-20T08:00:00Z",
        },
        {
          allDay: false,
          startsOn: "2026-12-20",
        },
        // ends_on only for all-day ranges and never before starts_on.
        { allDay: false, endsOn: "2026-12-21" },
        {
          allDay: true,
          startsOn: "2026-12-20",
          endsOn: "2026-12-19",
          startsAt: "2026-12-20T08:00:00Z",
        },
        // ends_at only without all_day and strictly after starts_at.
        {
          allDay: true,
          startsOn: "2026-12-20",
          startsAt: "2026-12-20T08:00:00Z",
          endsAt: "2026-12-20T09:00:00Z",
        },
        { endsAt: "2026-12-20T17:00:00Z" },
        { endsAt: "2026-12-20T16:00:00Z" },
        // Yearly only for birthdays and anniversaries, and always all-day.
        { recurrence: "yearly" },
        {
          kind: "birthday",
          recurrence: "none",
          allDay: true,
          startsOn: "1985-04-12",
          startsAt: "2026-04-12T08:00:00Z",
        },
        {
          kind: "reminder",
          recurrence: "yearly",
          allDay: true,
          startsOn: "2026-12-20",
          startsAt: "2026-12-20T08:00:00Z",
        },
        // Remaining field constraints.
        { title: "   " },
        { title: "x".repeat(121) },
        { kind: "coffee" },
        { recurrence: "weekly" },
        { tz: "" },
        { tz: "x".repeat(65) },
        { notes: "" },
        { notes: "x".repeat(2001) },
        { reminderSpec: { value: 1, unit: "days" } },
        { startsAt: null },
      ];
      for (const shape of invalidShapes) {
        const result = await tryInsertEvent(c, shape);
        expect(result.error, JSON.stringify(shape)).toBeTruthy();
      }

      const eventId = allDay.id!;
      for (const bad of [
        "   ",
        "x".repeat(81),
      ]) {
        expect(await tryInsertParticipant(c, eventId, bad)).toBeTruthy();
      }
      expect(await tryInsertParticipant(c, eventId, "Ana")).toBe("");

      // Reminder constraints.
      expect(await tryInsertReminder(c, eventId)).toBe("");
      expect(
        await tryInsertReminder(c, eventId, {
          value: 6,
          unit: "hours",
          state: "sent",
          sentAt: "2026-12-19T17:05:00Z",
        }),
      ).toBe("");
      for (const reminder of [
        { value: 0 },
        { value: 366 },
        { unit: "minutes" },
        { remindAt: "2026-12-20T17:00:01Z" },
        { state: "sent", sentAt: null },
        { state: "paused" },
        { state: "skipped", reasonCode: "unknown" },
      ] satisfies ReminderOverrides[]) {
        expect(
          await tryInsertReminder(c, eventId, {
            value: 8,
            unit: "days",
            ...reminder,
          }),
          JSON.stringify(reminder),
        ).toBeTruthy();
      }
    });
  });
});
