import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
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
import type { Caller } from "@027apps/core/api/types.js";

/**
 * The real Routines package (T02): manifest, digests, 1.0.0 schema, service-only
 * RLS, checks, unique identities, cascades, profile nulling, SQL DST helper,
 * function signatures and clean uninstall/reinstall.
 */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../routines");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];
const TABLES = [
  "routine_history",
  "routine_occurrences",
  "routine_participants",
  "routine_person_states",
  "routine_times",
  "routines",
];
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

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
  const { id } = await createTestUser(c, { email: `routines-${role}-${uniq()}@test.local`, role });
  return { kind: "session", userId: id, role };
}

async function setup(c: ClientBase) {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
  const admin = await session(c, "admin");
  const superAdmin = await session(c, "super_admin");
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'routines'",
  );
  if (installed[0]) {
    await uninstallModule(moduleDeps(c), superAdmin, "routines", manifest, true);
  }
  await installModule(moduleDeps(c), admin, manifest);
  await activateModule(moduleDeps(c), admin, "routines");
  return { manifest, admin, superAdmin };
}

async function expectReject(
  c: ClientBase,
  sql: string,
  params: unknown[],
  pattern: RegExp,
): Promise<void> {
  await c.query("savepoint reject_case");
  try {
    await expect(query(c, sql, params)).rejects.toThrow(pattern);
  } finally {
    await c.query("rollback to savepoint reject_case");
  }
}

async function seedRoutine(
  c: ClientBase,
  overrides: {
    title?: string;
    createdBy?: string | null;
    lastEditedBy?: string | null;
    weekdays?: string;
    startDate?: string;
    endDate?: string | null;
  } = {},
): Promise<string> {
  const { rows } = await query(
    c,
    `insert into module_routines.routines
       (title, category, start_date, end_date, weekdays, tz, created_by, last_edited_by)
     values ($1, 'medication', $2, $3, $4::smallint[], 'Europe/Madrid', $5, $6)
     returning id`,
    [
      overrides.title ?? "Medication",
      overrides.startDate ?? "2026-04-12",
      overrides.endDate === undefined ? null : overrides.endDate,
      overrides.weekdays ?? "{1,2,3,4,5,6,7}",
      overrides.createdBy ?? null,
      overrides.lastEditedBy ?? null,
    ],
  );
  return String(rows[0]!.id);
}

describe("routines module lifecycle and schema (T02)", () => {
  it("installs, activates, deactivates, uninstalls cleanly and reinstalls", async () => {
    await inRollback(async (c) => {
      const { manifest, admin, superAdmin } = await setup(c);
      const testUser = await createTestUser(c, {
        email: `routines-owner-${uniq()}@test.local`,
      });

      // Six tables and six service-only RLS tables with zero policies.
      const { rows: tableRows } = await query(
        c,
        `select table_name from information_schema.tables
          where table_schema = 'module_routines' and table_type = 'BASE TABLE'
          order by table_name`,
      );
      expect(tableRows.map((row) => String(row.table_name))).toEqual(TABLES);

      const { rows: rls } = await query(
        c,
        `select c.relname, c.relrowsecurity
           from pg_class c
           join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'module_routines'
            and c.relname = any($1::text[])
          order by c.relname`,
        [TABLES],
      );
      expect(rls.map((row) => row.relname)).toEqual(TABLES);
      for (const row of rls) expect(row.relrowsecurity).toBe(true);

      const { rows: policies } = await query(
        c,
        `select tablename, cmd, roles from pg_policies where schemaname = 'module_routines'`,
      );
      expect(policies).toEqual([]);

      // Every FK to profiles nulls on delete (six references).
      const { rows: profileFks } = await query(
        c,
        `select c.conname, c.confdeltype
           from pg_constraint c
           join pg_class t on t.oid = c.conrelid
           join pg_namespace n on n.oid = t.relnamespace
          where n.nspname = 'module_routines'
            and c.contype = 'f'
            and c.confrelid = 'public.profiles'::regclass
          order by c.conname`,
      );
      expect(profileFks).toHaveLength(6);
      for (const fk of profileFks) expect(fk.confdeltype, String(fk.conname)).toBe("n");

      // Required columns exist in every table.
      const { rows: columns } = await query(
        c,
        `select table_name, column_name from information_schema.columns
          where table_schema = 'module_routines' order by table_name, column_name`,
      );
      const byTable = new Map<string, string[]>();
      for (const row of columns) {
        const table = String(row.table_name);
        byTable.set(table, [...(byTable.get(table) ?? []), String(row.column_name)]);
      }
      for (const column of [
        "id",
        "title",
        "category",
        "notes",
        "start_date",
        "end_date",
        "weekdays",
        "tz",
        "default_alarm_mode",
        "sound_enabled",
        "vibrate_enabled",
        "paused_at",
        "created_by",
        "last_edited_by",
        "last_edited_at",
        "created_at",
        "updated_at",
      ]) {
        expect(byTable.get("routines"), column).toContain(column);
      }
      for (const column of ["routine_id", "time_of_day", "sort_order"]) {
        expect(byTable.get("routine_times"), column).toContain(column);
      }
      for (const column of [
        "routine_id",
        "user_id",
        "is_creator",
        "alarm_mode",
        "courtesy_push",
      ]) {
        expect(byTable.get("routine_participants"), column).toContain(column);
      }
      for (const column of [
        "routine_id",
        "occurrence_date",
        "scheduled_time",
        "scheduled_at",
        "state",
        "resolved_by",
        "resolved_at",
        "take_notified_at",
      ]) {
        expect(byTable.get("routine_occurrences"), column).toContain(column);
      }
      for (const column of [
        "occurrence_id",
        "user_id",
        "snooze_count",
        "snoozed_until",
        "dismissed_at",
      ]) {
        expect(byTable.get("routine_person_states"), column).toContain(column);
      }
      for (const column of [
        "routine_id",
        "occurrence_id",
        "occurrence_date",
        "scheduled_time",
        "from_state",
        "to_state",
        "actor_id",
        "source",
        "note",
        "created_at",
      ]) {
        expect(byTable.get("routine_history"), column).toContain(column);
      }

      // Settings seeded with the owner's defaults.
      const { rows: settings } = await query(
        c,
        `select key, value from public.settings where category_key = 'routines' order by key`,
      );
      expect(settings).toEqual([
        { key: "routines.default_alarm_mode", value: "full_screen" },
        { key: "routines.max_times_per_routine", value: 12 },
        { key: "routines.missed_after_minutes", value: 60 },
        { key: "routines.snooze_max", value: 3 },
        { key: "routines.snooze_minutes", value: 10 },
      ]);

      const { rows: registry } = await query(
        c,
        "select version, jobs, public_names, state from public.module_registry where key = 'routines'",
      );
      expect(registry[0]?.version).toBe("1.1.0");
      expect(registry[0]?.state).toBe("active");
      expect(registry[0]?.jobs).toEqual([
        { key: "tick", schedule: "*/5 * * * *", fn: "job_tick", timeout_seconds: 60 },
      ]);
      expect(registry[0]?.public_names).toEqual(
        Object.fromEntries(LOCALES.map((locale) => [locale, "Routines"])),
      );

      const { rows: translations } = await query(
        c,
        `select locale, translated_text from public.translations
          where source = 'module:routines' and text_en = 'Routines'
          order by locale`,
      );
      expect(translations.map((row) => row.locale)).toEqual([...LOCALES].sort());
      for (const row of translations) expect(row.translated_text).toBe("Routines");

      // The job and widget stubs keep their final signatures.
      const { rows: job } = await query(c, "select module_routines.job_tick() as result");
      expect(job[0]?.result).toEqual({ notices: [] });
      for (const widget of ["widget_next", "widget_next_app"]) {
        const { rows } = await query(
          c,
          `select module_routines.${widget}($1) as result`,
          [testUser.id],
        );
        expect(rows[0]?.result).toEqual({ value: 0, label: "Next routine" });
      }
      for (const widget of ["widget_pending", "widget_today_app"]) {
        const { rows } = await query(
          c,
          `select module_routines.${widget}($1) as result`,
          [testUser.id],
        );
        expect(rows[0]?.result).toEqual({ value: 0, label: "Pending today" });
      }

      // Deactivate and reactivate leave the installed module intact.
      await deactivateModule(moduleDeps(c), admin, "routines");
      const disabled = await query(
        c,
        "select state from public.module_registry where key = 'routines'",
      );
      expect(disabled.rows[0]?.state).toBe("disabled");
      await activateModule(moduleDeps(c), admin, "routines");
      const active = await query(
        c,
        "select state from public.module_registry where key = 'routines'",
      );
      expect(active.rows[0]?.state).toBe("active");

      await uninstallModule(moduleDeps(c), superAdmin, "routines", manifest, true);
      for (const check of [
        "select 1 from pg_namespace where nspname = 'module_routines'",
        "select 1 from public.module_registry where key = 'routines'",
        "select 1 from public.settings where category_key = 'routines'",
        "select 1 from public.translations where source = 'module:routines'",
      ]) {
        const { rows } = await query(c, check);
        expect(rows, check).toHaveLength(0);
      }

      // Reinstall works after a clean uninstall.
      await installModule(moduleDeps(c), admin, manifest);
      await activateModule(moduleDeps(c), admin, "routines");
      const { rows: reinstalled } = await query(
        c,
        "select state from public.module_registry where key = 'routines'",
      );
      expect(reinstalled[0]?.state).toBe("active");
      const { rows: tablesAfter } = await query(
        c,
        "select count(*)::int as count from information_schema.tables where table_schema = 'module_routines'",
      );
      expect(tablesAfter[0]?.count).toBe(6);
    });
  });

  it("enforces the schema checks, unique identities and cascades", async () => {
    await inRollback(async (c) => {
      await setup(c);
      const ana = await createTestUser(c, { email: `routines-schema-${uniq()}@test.local` });
      const luis = await createTestUser(c, { email: `routines-schema-2-${uniq()}@test.local` });

      // weekday helper
      const { rows: weekdayChecks } = await query(
        c,
        `select
           module_routines.routine_weekdays_valid('{1,2,3,4,5,6,7}'::smallint[]) as full,
           module_routines.routine_weekdays_valid('{7}'::smallint[]) as one,
           module_routines.routine_weekdays_valid('{}'::smallint[]) as empty,
           module_routines.routine_weekdays_valid(null::smallint[]) as nil,
           module_routines.routine_weekdays_valid('{0}'::smallint[]) as zero,
           module_routines.routine_weekdays_valid('{8}'::smallint[]) as eight,
           module_routines.routine_weekdays_valid('{1,1}'::smallint[]) as duplicate,
           module_routines.routine_weekdays_valid('{1,NULL}'::smallint[]) as with_null`,
      );
      expect(weekdayChecks[0]).toEqual({
        full: true,
        one: true,
        empty: false,
        nil: false,
        zero: false,
        eight: false,
        duplicate: false,
        with_null: false,
      });

      // SQL DST helper matches the shared TS table case by case.
      const cases = JSON.parse(
        readFileSync(resolve(ROOT, "src/domain/dst-cases.json"), "utf8"),
      ) as { name: string; date: string; time: string; tz: string; expected: string }[];
      for (const entry of cases) {
        const { rows } = await query(
          c,
          `select to_char(
             module_routines.routine_scheduled_at($1::date, $2::time, $3) at time zone 'UTC',
             'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
           ) as instant`,
          [entry.date, entry.time, entry.tz],
        );
        expect(rows[0]?.instant, entry.name).toBe(entry.expected);
      }

      // routines checks
      const routineId = await seedRoutine(c, {
        createdBy: ana.id,
        lastEditedBy: ana.id,
      });
      const { rows: defaults } = await query(
        c,
        `select weekdays, default_alarm_mode, sound_enabled, vibrate_enabled, paused_at
           from module_routines.routines where id = $1`,
        [routineId],
      );
      expect(defaults[0]).toEqual({
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        default_alarm_mode: "full_screen",
        sound_enabled: true,
        vibrate_enabled: true,
        paused_at: null,
      });

      const routineInsert = `insert into module_routines.routines
        (title, category, notes, start_date, end_date, weekdays, tz, default_alarm_mode, sound_enabled, vibrate_enabled)
        values ($1, $2, $3, $4, $5, $6::smallint[], $7, $8, $9, $10)`;
      const base = [
        "Valid",
        "medication",
        null,
        "2026-04-12",
        null,
        "{1,2,3,4,5,6,7}",
        "UTC",
        "full_screen",
        true,
        true,
      ];
      await expectReject(c, routineInsert, ["   ", ...base.slice(1)], /check constraint/i);
      await expectReject(c, routineInsert, ["x".repeat(121), ...base.slice(1)], /check constraint/i);
      await expectReject(c, routineInsert, [base[0], "custom", ...base.slice(2)], /check constraint/i);
      await expectReject(c, routineInsert, [base[0], base[1], "n".repeat(2001), ...base.slice(3)], /check constraint/i);
      await expectReject(
        c,
        routineInsert,
        [base[0], base[1], null, "2026-04-12", "2026-04-11", ...base.slice(5)],
        /check constraint/i,
      );
      await expectReject(c, routineInsert, [...base.slice(0, 5), "{}", ...base.slice(6)], /check constraint/i);
      await expectReject(c, routineInsert, [...base.slice(0, 5), "{1,1}", ...base.slice(6)], /check constraint/i);
      await expectReject(c, routineInsert, [...base.slice(0, 5), "{0}", ...base.slice(6)], /check constraint/i);
      await expectReject(c, routineInsert, [...base.slice(0, 5), "{8}", ...base.slice(6)], /check constraint/i);
      await expectReject(c, routineInsert, [...base.slice(0, 6), "   ", ...base.slice(7)], /check constraint/i);
      await expectReject(c, routineInsert, [...base.slice(0, 7), "alarm", ...base.slice(8)], /check constraint/i);

      // routine_times checks and uniqueness
      const { rows: timeRows } = await query(
        c,
        `insert into module_routines.routine_times (routine_id, time_of_day, sort_order)
         values ($1, '09:00', 1) returning id`,
        [routineId],
      );
      const timeId = String(timeRows[0]!.id);
      expect(timeId.length).toBeGreaterThan(0);
      const timeInsert = `insert into module_routines.routine_times (routine_id, time_of_day) values ($1, $2)`;
      await expectReject(c, timeInsert, [routineId, "09:00"], /unique/i);
      await expectReject(c, timeInsert, [routineId, "09:00:30"], /check constraint/i);
      await expectReject(c, timeInsert, [routineId, "09:00:00.500"], /check constraint/i);
      await query(c, `insert into module_routines.routine_times (routine_id, time_of_day) values ($1, '21:00')`, [routineId]);

      // participants: one creator, unique user, null users allowed
      const participantInsert = `insert into module_routines.routine_participants
        (routine_id, user_id, is_creator, alarm_mode, courtesy_push)
        values ($1, $2, $3, $4, $5)`;
      await query(c, participantInsert, [routineId, ana.id, true, "inherit", true]);
      await expectReject(c, participantInsert, [routineId, luis.id, true, "inherit", true], /unique/i);
      await expectReject(c, participantInsert, [routineId, ana.id, false, "inherit", true], /unique/i);
      await expectReject(c, participantInsert, [routineId, luis.id, false, "alarm", true], /check constraint/i);
      const { rows: nullParticipants } = await query(
        c,
        `insert into module_routines.routine_participants (routine_id, user_id, is_creator)
         values ($1, null, false), ($1, null, false) returning id`,
        [routineId],
      );
      expect(nullParticipants).toHaveLength(2);
      await query(c, participantInsert, [routineId, luis.id, false, "notification", false]);

      // occurrences: identity, state coherence, schedule constraints
      const occurrenceInsert = `insert into module_routines.routine_occurrences
        (routine_id, occurrence_date, scheduled_time, scheduled_at, state, resolved_by, resolved_at)
        values ($1, $2, $3, $4, $5, $6, $7)`;
      const occurrenceId = String(
        (
          await query(
            c,
            `${occurrenceInsert} returning id`,
            [routineId, "2026-04-12", "09:00", "2026-04-12T07:00:00Z", "pending", null, null],
          )
        ).rows[0]!.id,
      );
      await expectReject(
        c,
        occurrenceInsert,
        [routineId, "2026-04-12", "09:00", "2026-04-12T07:00:00Z", "pending", null, null],
        /unique/i,
      );
      await expectReject(
        c,
        occurrenceInsert,
        [routineId, "2026-04-12", "09:00", "2026-04-12T07:00:00Z", "pending", null, "2026-04-12T07:05:00Z"],
        /check constraint/i,
      );
      await expectReject(
        c,
        occurrenceInsert,
        [routineId, "2026-04-12", "21:00", "2026-04-12T19:00:00Z", "done", ana.id, null],
        /check constraint/i,
      );
      await expectReject(
        c,
        occurrenceInsert,
        [routineId, "2026-04-12", "21:00", "2026-04-12T19:00:00Z", "missed", ana.id, "2026-04-12T19:00:00Z"],
        /check constraint/i,
      );
      await expectReject(
        c,
        occurrenceInsert,
        [routineId, "2026-04-12", "21:00", "2026-04-12T19:00:00Z", "cancelled", ana.id, "2026-04-12T19:00:00Z"],
        /check constraint/i,
      );
      await expectReject(
        c,
        occurrenceInsert,
        [routineId, "2026-04-12", "21:00:30", "2026-04-12T19:00:00Z", "pending", null, null],
        /check constraint/i,
      );
      const missedId = String(
        (
          await query(
            c,
            `${occurrenceInsert} returning id`,
            [routineId, "2026-04-12", "21:00", "2026-04-12T19:00:00Z", "missed", null, "2026-04-12T20:00:00Z"],
          )
        ).rows[0]!.id,
      );
      const resolvedOccurrenceId = String(
        (
          await query(
            c,
            `${occurrenceInsert} returning id`,
            [routineId, "2026-04-11", "09:00", "2026-04-11T07:00:00Z", "done", ana.id, "2026-04-11T07:05:00Z"],
          )
        ).rows[0]!.id,
      );

      // person states: unique per person and occurrence, snooze range
      const stateInsert = `insert into module_routines.routine_person_states
        (occurrence_id, user_id, snooze_count, snoozed_until, dismissed_at)
        values ($1, $2, $3, $4, $5)`;
      await query(c, stateInsert, [occurrenceId, ana.id, 0, null, null]);
      await expectReject(c, stateInsert, [occurrenceId, ana.id, 1, null, null], /unique/i);
      await query(c, stateInsert, [occurrenceId, null, 0, null, null]);
      await query(c, stateInsert, [occurrenceId, null, 0, null, null]);
      await expectReject(c, stateInsert, [missedId, luis.id, 11, null, null], /check constraint/i);
      await expectReject(c, stateInsert, [missedId, luis.id, -1, null, null], /check constraint/i);

      // history: state/source checks and note length
      const historyInsert = `insert into module_routines.routine_history
        (routine_id, occurrence_id, occurrence_date, scheduled_time, from_state, to_state, actor_id, source, note)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`;
      const historyId = String(
        (
          await query(
            c,
            `${historyInsert} returning id`,
            [routineId, occurrenceId, "2026-04-12", "09:00", null, "done", ana.id, "manual", null],
          )
        ).rows[0]!.id,
      );
      expect(historyId.length).toBeGreaterThan(0);
      await expectReject(
        c,
        historyInsert,
        [routineId, occurrenceId, "2026-04-12", "09:00", "pending", "done", ana.id, "manual", null],
        /check constraint/i,
      );
      await expectReject(
        c,
        historyInsert,
        [routineId, occurrenceId, "2026-04-12", "09:00", null, "pending", ana.id, "manual", null],
        /check constraint/i,
      );
      await expectReject(
        c,
        historyInsert,
        [routineId, occurrenceId, "2026-04-12", "09:00", null, "done", ana.id, "other", null],
        /check constraint/i,
      );
      await expectReject(
        c,
        historyInsert,
        [routineId, occurrenceId, "2026-04-12", "09:00", null, "done", ana.id, "manual", ""],
        /check constraint/i,
      );
      await expectReject(
        c,
        historyInsert,
        [routineId, occurrenceId, "2026-04-12", "09:00", null, "done", ana.id, "manual", "n".repeat(281)],
        /check constraint/i,
      );
      await query(
        c,
        historyInsert,
        [routineId, occurrenceId, "2026-04-12", "09:00", null, "done", null, "auto_missed", "n".repeat(280)],
      );

      // Deleting the profile nulls every user reference without losing the trace.
      await query(c, "delete from public.profiles where id = $1", [ana.id]);
      const { rows: nulledRoutine } = await query(
        c,
        "select created_by, last_edited_by from module_routines.routines where id = $1",
        [routineId],
      );
      expect(nulledRoutine[0]).toEqual({ created_by: null, last_edited_by: null });
      const { rows: nulledParticipant } = await query(
        c,
        "select user_id, is_creator from module_routines.routine_participants where routine_id = $1 and is_creator",
        [routineId],
      );
      expect(nulledParticipant[0]).toEqual({ user_id: null, is_creator: true });
      const { rows: nulledState } = await query(
        c,
        "select count(*)::int as count from module_routines.routine_person_states where user_id is null",
      );
      expect(Number(nulledState[0]?.count)).toBeGreaterThanOrEqual(2);
      const { rows: nulledHistory } = await query(
        c,
        "select actor_id from module_routines.routine_history where id = $1",
        [historyId],
      );
      expect(nulledHistory[0]?.actor_id).toBeNull();
      const { rows: nulledOccurrence } = await query(
        c,
        "select resolved_by, state from module_routines.routine_occurrences where id = $1",
        [resolvedOccurrenceId],
      );
      expect(nulledOccurrence[0]).toEqual({ resolved_by: null, state: "done" });

      // Deleting the routine cascades through every table.
      await query(c, "delete from module_routines.routines where id = $1", [routineId]);
      for (const table of [
        "routine_times",
        "routine_participants",
        "routine_occurrences",
        "routine_person_states",
        "routine_history",
      ]) {
        const { rows } = await query(
          c,
          `select count(*)::int as count from module_routines.${table}`,
        );
        expect(rows[0]?.count, table).toBe(0);
      }
    });
  });
});

