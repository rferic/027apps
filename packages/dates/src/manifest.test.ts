import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { assertSafeModuleSql, validateManifest } from "@027apps/core/modules/manifest.js";
import { ICON_NAMES } from "@027apps/core/icons";

/**
 * The Dates package contract: valid manifest, exact digests, safe SQL, the
 * 1.0.0 foundation (three time shapes, participants, reminders, audience view
 * and policies), the 1.1.0 source projection (source columns, dismissal,
 * terna uniqueness and link trace), the 1.2.0 dashboard widgets, the 1.3.0
 * demo hooks and dismissed-projection job filters, the 1.4.0 category
 * catalogue, documented capabilities and the nine locales.
 */
import {
  EVENT_CATEGORIES,
  EVENT_CATEGORY_COLORS,
  EVENT_CATEGORY_KEYS,
  EVENT_GROUPS,
  localizedCatalogue,
} from "./catalogue";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];

type Setting = {
  key: string;
  type: string;
  default?: unknown;
  min?: number;
  max?: number;
  label: string;
  help?: string;
  is_public: boolean;
  is_secret: boolean;
  mcp_access: string;
  sort_order: number;
};

type Manifest = {
  key: string;
  name: string;
  version: string;
  contract: number;
  is_public: boolean;
  branding: { color: string; icon: string; description: string };
  migrations: { version: string; up: string; down: string; digest: string; down_digest: string }[];
  settings: { category: string; label: string; icon?: string; sort_order: number; settings: Setting[] }[];
  scopes: string[];
  events: { type: string; target: string; notify?: string[] }[];
  jobs: { key: string; schedule: string; fn: string; timeout_seconds: number }[];
  i18n: string[];
  docs: Record<string, string>;
  demo?: { seed_fn: string; clear_fn: string };
  requires?: unknown[];
  mcp?: { description: string; questions: string[] };
  mcp_tools?: unknown[];
  admin_pages?: unknown[];
  admin_screens?: unknown[];
  dashboard_widgets?: unknown[];
  app_actions?: unknown[];
};

let raw: string;
let manifest: Manifest;

beforeAll(async () => {
  raw = await readFile(resolve(ROOT, "manifest.json"), "utf8");
  manifest = JSON.parse(raw) as Manifest;
});

const sha = (file: string) =>
  `sha256:${createHash("sha256").update(readFileSync(resolve(ROOT, file))).digest("hex")}`;

const flat = (sql: string) => sql.replace(/\s+/g, " ");

describe("dates manifest", () => {
  it("validates against the Core contract with the dates identity", () => {
    const parsed = validateManifest(JSON.parse(raw));
    expect(parsed.key).toBe("dates");
    expect(parsed.name).toBe("Dates");
    expect(parsed.version).toBe("1.7.0");
    expect(parsed.contract).toBe(1);
    expect(parsed.is_public).toBe(false);
    expect(parsed.branding.color).toBe("fuchsia");    expect(parsed.scopes).toEqual(["dates:read", "dates:read_write"]);
    expect([...parsed.i18n].sort()).toEqual([...LOCALES].sort());
    expect(parsed.requires).toEqual([]);
    expect(parsed.mcp).toEqual({
      description:
        "Personal and shared family events: birthdays, anniversaries and upcoming reminders.",
      questions: [
        "What is coming up this month?",
        "When is the next birthday I share?",
        "Which reminders do I have in the next week?",
      ],
    });
    expect(parsed.mcp_tools).toEqual([
      {
        name: "dates_list_upcoming",
        kind: "read",
        audience: "user",
        exposure: "default",
        description: "List the caller's upcoming family events, optionally within the next N days.",
        scopes: ["dates:read"],
        examples: [
          "What is coming up this month?",
          "When is the next birthday I share?",
          "Which reminders do I have in the next week?",
        ],
      },
      {
        name: "dates_create",
        kind: "write",
        audience: "user",
        exposure: "default",
        description: "Create an all-day, timed or ranged event owned by the caller.",
        scopes: ["dates:read_write"],
        examples: [
          "Add my mother's birthday on 12 April.",
          "Create a reminder for the dentist next Tuesday at 17:00.",
          "Block 20 to 22 August as an all-day trip.",
        ],
      },
      {
        name: "dates_update",
        kind: "write",
        audience: "user",
        exposure: "default",
        description:
          "Change an event's title, time shape or date, or reminders; a sourced event's date is rejected.",
        scopes: ["dates:read_write"],
        examples: [
          "Move the dentist reminder to Wednesday at 18:00.",
          "Turn the trip into a timed range from 10:00 to 14:00.",
          "Add a reminder one day before the anniversary.",
        ],
      },
      {
        name: "dates_delete",
        kind: "write",
        audience: "user",
        exposure: "optional",
        description: "Delete an event.",
        scopes: ["dates:read_write"],
        examples: ["Delete the cancelled anniversary."],
      },
    ]);
    expect(parsed.admin_pages).toEqual([
      {
        route: "overview",
        label: "Calendar",
        icon: "calendar",
        group: "module",
        role: "admin",
      },
      {
        route: "upcoming",
        label: "Upcoming",
        icon: "calendar",
        group: "module",
        role: "admin",
      },
    ]);
    expect(parsed.admin_screens).toEqual([
      { key: "calendar", title: "Calendar", api_route: "/api/v1/dates" },
    ]);
    expect(parsed.dashboard_widgets).toEqual([
      {
        key: "dates.upcoming",
        type: "summary",
        surface: "panel",
        title: "Upcoming events",
        icon: "calendar",
        order: 20,
        data_fn: "widget_upcoming",
      },
      {
        key: "dates.next",
        type: "summary",
        surface: "app",
        title: "Days to next event",
        icon: "calendar",
        order: 20,
        data_fn: "widget_next",
      },
    ]);
    expect(parsed.app_actions).toEqual([
      { key: "new_event", label: "New event", icon: "add", screen: "new_event" },
    ]);
    expect(parsed.demo).toEqual({ seed_fn: "seed_demo", clear_fn: "clear_demo" });
  });

  it("stands alone: no dependency on another module", () => {
    expect(manifest.requires ?? []).toEqual([]);
    for (const migration of manifest.migrations) {
      const sql = readFileSync(resolve(ROOT, migration.up), "utf8");
      expect(sql).not.toMatch(/\bmodule_(?!dates\b)[a-z0-9_]+\b/);
    }
  });

  it("declares the 1.0.0 through 1.7.0 migrations with matching digests", () => {
    expect(manifest.migrations.map((migration) => migration.version)).toEqual([
      "1.0.0",
      "1.1.0",
      "1.2.0",
      "1.3.0",
      "1.4.0",
      "1.5.0",
      "1.6.0",
      "1.7.0",
    ]);
    const [foundation, source, widgets, demo, categories, google, selections, remindGrace] =
      manifest.migrations;
    expect(foundation).toBeDefined();
    expect(foundation?.up).toBe("./sql/001-init.sql");
    expect(foundation?.down).toBe("./sql/001-init.down.sql");
    expect(sha(foundation!.up), "1.0.0 up").toBe(foundation?.digest);
    expect(sha(foundation!.down), "1.0.0 down").toBe(foundation?.down_digest);
    expect(source).toBeDefined();
    expect(source?.up).toBe("./sql/002-source.sql");
    expect(source?.down).toBe("./sql/002-source.down.sql");
    expect(sha(source!.up), "1.1.0 up").toBe(source?.digest);
    expect(sha(source!.down), "1.1.0 down").toBe(source?.down_digest);
    expect(widgets).toBeDefined();
    expect(widgets?.up).toBe("./sql/003-widgets.sql");
    expect(widgets?.down).toBe("./sql/003-widgets.down.sql");
    expect(sha(widgets!.up), "1.2.0 up").toBe(widgets?.digest);
    expect(sha(widgets!.down), "1.2.0 down").toBe(widgets?.down_digest);
    expect(demo).toBeDefined();
    expect(demo?.up).toBe("./sql/004-demo.sql");
    expect(demo?.down).toBe("./sql/004-demo.down.sql");
    expect(sha(demo!.up), "1.3.0 up").toBe(demo?.digest);
    expect(sha(demo!.down), "1.3.0 down").toBe(demo?.down_digest);
    expect(categories).toBeDefined();
    expect(categories?.up).toBe("./sql/005-categories.sql");
    expect(categories?.down).toBe("./sql/005-categories.down.sql");
    expect(sha(categories!.up), "1.4.0 up").toBe(categories?.digest);
    expect(sha(categories!.down), "1.4.0 down").toBe(categories?.down_digest);
    expect(google).toBeDefined();
    expect(google?.up).toBe("./sql/006-google-calendar.sql");
    expect(google?.down).toBe("./sql/006-google-calendar.down.sql");
    expect(sha(google!.up), "1.5.0 up").toBe(google?.digest);
    expect(sha(google!.down), "1.5.0 down").toBe(google?.down_digest);
    expect(selections).toBeDefined();
    expect(selections?.up).toBe("./sql/007-google-event-selections.sql");
    expect(selections?.down).toBe("./sql/007-google-event-selections.down.sql");
    expect(sha(selections!.up), "1.6.0 up").toBe(selections?.digest);
    expect(sha(selections!.down), "1.6.0 down").toBe(selections?.down_digest);
    expect(remindGrace).toBeDefined();
    expect(remindGrace?.up).toBe("./sql/008-remind-grace.sql");
    expect(remindGrace?.down).toBe("./sql/008-remind-grace.down.sql");
    expect(sha(remindGrace!.up), "1.7.0 up").toBe(remindGrace?.digest);
    expect(sha(remindGrace!.down), "1.7.0 down").toBe(remindGrace?.down_digest);
  });

  it("ships the 1.7.0 reminder grace window and restores the 1.3.0 body on down", async () => {
    const up = flat(await readFile(resolve(ROOT, "sql/008-remind-grace.sql"), "utf8"));
    expect(up).toContain("create or replace function job_remind() returns jsonb");
    expect(up.match(/interval '24 hours'/g)).toHaveLength(3);
    expect(up).not.toContain("interval '1 hour'");
    const down = flat(
      await readFile(resolve(ROOT, "sql/008-remind-grace.down.sql"), "utf8"),
    );
    expect(down).toContain("create or replace function job_remind() returns jsonb");
    expect(down.match(/interval '1 hour'/g)).toHaveLength(3);
    expect(down).not.toContain("interval '24 hours'");
  });

  it("ships the 1.6.0 per-event Google selection table, RLS and active-link backfill", async () => {
    const up = flat(await readFile(resolve(ROOT, "sql/007-google-event-selections.sql"), "utf8"));
    expect(up).toContain("create table dates_google_event_selections");
    expect(up).toContain("state text not null default 'selected' check (state in ('selected', 'error'))");
    expect(up).toContain(
      "create unique index dates_google_event_selections_user_event on dates_google_event_selections (user_id, event_id)",
    );
    expect(up).toContain("alter table dates_google_event_selections enable row level security");
    expect(up).toContain(
      "using (user_id = public.core_current_user_id())",
    );
    expect(up).toContain("insert into dates_google_event_selections");
    expect(up).toContain("where l.user_id is not null and l.deleted_at is null");
    expect(up).not.toMatch(/create policy[^;]*for (insert|update|delete|all)/i);
    const down = flat(
      await readFile(resolve(ROOT, "sql/007-google-event-selections.down.sql"), "utf8"),
    );
    expect(down).toContain("drop table if exists dates_google_event_selections");
  });

  it("ships the 1.5.0 Google Calendar sync tables, RLS and reserved google kind", async () => {
    const up = flat(await readFile(resolve(ROOT, "sql/006-google-calendar.sql"), "utf8"));
    for (const table of [
      "create table dates_google_connections",
      "create table dates_google_credentials",
      "create table dates_google_oauth_states",
      "create table dates_google_links",
    ]) {
      expect(up, table).toContain(table);
    }
    expect(up).toContain("'google'");
    expect(up).toContain("kind in ('birthday', 'anniversary', 'google')");
    expect(up).toContain("refresh_token_encrypted");
    expect(up).toContain("create unique index dates_google_links_event on dates_google_links (user_id, event_id)");
    expect(up).toContain(
      "create unique index dates_google_links_google on dates_google_links (user_id, calendar_id, google_event_id)",
    );
    expect(up).toContain("using (user_id = public.core_current_user_id())");
    expect(up.match(/enable row level security/g)).toHaveLength(4);
    expect(up).not.toMatch(/create policy[^;]*for (insert|update|delete|all)/i);
    const down = flat(await readFile(resolve(ROOT, "sql/006-google-calendar.down.sql"), "utf8"));
    expect(down).toContain("drop table if exists dates_google_links");
    expect(down).toContain("delete from dates_events where kind = 'google'");
    expect(down).toContain("'source'");
    expect(down).not.toContain(
      "check (recurrence = 'none' or kind in ('birthday', 'anniversary', 'google'))",
    );
  });

  it("expands the closed category check in 1.4.0 and reverses non-legacy kinds on down", async () => {
    const up = flat(await readFile(resolve(ROOT, "sql/005-categories.sql"), "utf8"));
    expect(up).toContain("alter table dates_events drop constraint if exists dates_events_kind_check");
    expect(up).toContain("add constraint dates_events_kind_check check (kind in (");
    for (const key of EVENT_CATEGORY_KEYS) {
      expect(up, key).toContain(`'${key}'`);
    }
    expect(up).toContain("'source'");
    expect(up).not.toContain("delete from");
    const down = flat(await readFile(resolve(ROOT, "sql/005-categories.down.sql"), "utf8"));
    expect(down).toContain("update dates_events set kind = 'reminder' where kind not in");
    expect(down).toContain(
      "check (kind in ('birthday','anniversary','reminder','source'))",
    );
  });

  it("keeps every migration file inside what the installer allows", async () => {
    for (const migration of manifest.migrations) {
      for (const file of [migration.up, migration.down]) {
        const sql = await readFile(resolve(ROOT, file), "utf8");
        expect(() => assertSafeModuleSql(sql, manifest.key), file).not.toThrow();
        const audited = sql
          .replace(/public\s*\.\s*core_current_user_id\s*\(/gi, "core_current_user_id(")
          .replace(/references\s+public\s*\.\s*profiles\s*\(/gi, "references profiles(");
        expect(audited, file).not.toMatch(/\bpublic\s*\./i);
      }
    }
  });

  it("ships the three time shapes, audience view and policies in 1.0.0", async () => {
    const up = flat(await readFile(resolve(ROOT, "sql/001-init.sql"), "utf8"));
    for (const column of [
      "all_day",
      "starts_on",
      "ends_on",
      "starts_at",
      "ends_at",
      "tz",
      "notes",
      "reminder_spec",
      "last_edited_by",
      "last_edited_at",
      "archived_at",
    ]) {
      expect(up, column).toContain(column);
    }
    for (const check of [
      "check (all_day = (starts_on is not null))",
      "check (ends_on is null or (all_day and ends_on >= starts_on))",
      "check (ends_at is null or (not all_day and ends_at > starts_at))",
      "check (recurrence = 'none' or all_day)",
      "check (recurrence = 'none' or kind in ('birthday','anniversary'))",
      "check (kind not in ('birthday','anniversary') or recurrence = 'yearly')",
      "check (jsonb_typeof(reminder_spec) = 'array')",
    ]) {
      expect(up, check).toContain(check);
    }
    expect(up).toContain("create table dates_events (");
    expect(up).toContain("create table dates_event_participants (");
    expect(up).toContain("create table dates_event_reminders (");
    expect(up).toContain("create view dates_my_events as");
    expect(up).toContain("e.archived_at is null");
    expect(up).toContain("on delete set null");
    expect(up).toContain("create index dates_events_owner on dates_events (created_by, starts_at)");
    expect(up).toContain("create index dates_events_owner_days on dates_events (created_by, starts_on)");
    expect(up).toContain("create index dates_events_starts_at on dates_events (starts_at)");
    expect(up).toContain("create index dates_events_yearly on dates_events (starts_at)");
    expect(up).toContain("create unique index dates_event_reminders_once");
    expect(up).toContain("alter table dates_events enable row level security");
    expect(up).toContain("alter table dates_event_participants enable row level security");
    expect(up).toContain("alter table dates_event_reminders enable row level security");
    expect(up).toContain("using (id in (select event_id from dates_my_events))");
    expect(up).toContain("using (event_id in (select event_id from dates_my_events))");
    expect(up).not.toMatch(/create policy[^;]*for (insert|update|delete|all)/i);
  });

  it("leaves the 1.1.0 source projection and dismissal out of the 1.0.0 migration", async () => {
    const up = await readFile(resolve(ROOT, "sql/001-init.sql"), "utf8");
    for (const future of [
      "source_module_key",
      "source_record_id",
      "source_field",
      "dismissed_at",
      "dismissed_by",
      "dates_source_unique",
      "dates_event_link_ops",
    ]) {
      expect(up, future).not.toContain(future);
    }
  });

  it("ships the 1.1.0 source projection, dismissal, terna uniqueness and link trace", async () => {
    const up = flat(await readFile(resolve(ROOT, "sql/002-source.sql"), "utf8"));
    for (const column of [
      "source_module_key",
      "source_record_id",
      "source_field",
      "dismissed_at",
      "dismissed_by",
    ]) {
      expect(up, column).toContain(column);
    }
    for (const check of [
      "(kind = 'source' and source_module_key is not null and source_record_id is not null and source_field is not null)",
      "kind <> 'source' and source_module_key is null and source_record_id is null and source_field is null",
      "check (dismissed_at is null or kind = 'source')",
      "check ((dismissed_at is null) = (dismissed_by is null))",
    ]) {
      expect(up, check).toContain(check);
    }
    expect(up).toContain(
      "create unique index dates_source_unique on dates_events (source_module_key, source_record_id, source_field) where kind = 'source'",
    );
    expect(up).toContain("create table dates_event_link_ops (");
    for (const column of [
      "source_module_key",
      "source_record_id",
      "source_field",
      "op",
      "actor_id",
      "outcome",
      "code",
      "created_at",
    ]) {
      expect(up, column).toContain(column);
    }
    expect(up).toContain("check (op in ('create','update','remove'))");
    expect(up).toContain("check (outcome in ('ok','refused'))");
    expect(up).toContain("references public.profiles(id) on delete set null");
    expect(up).toContain(
      "create index dates_event_link_ops_source on dates_event_link_ops (source_module_key, source_record_id, created_at desc)",
    );
    expect(up).toContain("alter table dates_event_link_ops enable row level security");
    expect(up).toContain("create or replace view dates_my_events as");
    expect(up.match(/e\.dismissed_at is null/g)).toHaveLength(2);
    expect(up).not.toMatch(/create\s+(or\s+replace\s+)?function/i);
    // The time shapes live in 1.0.0: 1.1.0 never touches their columns or checks.
    expect(up).not.toMatch(/\b(all_day|starts_on|ends_on|starts_at|ends_at)\b/);
  });

  it("reverses 1.1.0 cleanly, deleting only source projections", async () => {
    const down = flat(await readFile(resolve(ROOT, "sql/002-source.down.sql"), "utf8"));
    for (const statement of [
      "create or replace view dates_my_events as",
      "delete from dates_events where kind = 'source'",
      "drop index if exists dates_source_unique",
      "drop table if exists dates_event_link_ops",
      "drop column if exists dismissed_by",
      "drop column if exists dismissed_at",
      "drop column if exists source_module_key",
      "drop column if exists source_record_id",
      "drop column if exists source_field",
    ]) {
      expect(down, statement).toContain(statement);
    }
    expect(down).not.toContain("dismissed_at is null");
    expect(down).not.toMatch(/drop table if exists dates_events\b/i);
    expect(down).not.toMatch(/drop table if exists dates_event_reminders\b/i);
    expect(down).not.toMatch(/drop table if exists dates_event_participants\b/i);
    const viewAt = down.indexOf("create or replace view dates_my_events as");
    const columnAt = down.indexOf("drop column if exists dismissed_at");
    expect(viewAt).toBeGreaterThanOrEqual(0);
    expect(columnAt).toBeGreaterThan(viewAt);
    const deleteAt = down.indexOf("delete from dates_events where kind = 'source'");
    expect(deleteAt).toBeGreaterThan(viewAt);
    expect(deleteAt).toBeLessThan(down.indexOf("drop column if exists source_module_key"));
  });

  it("ships the per-user dashboard widgets in 1.2.0 and drops them on down", async () => {
    const up = flat(await readFile(resolve(ROOT, "sql/003-widgets.sql"), "utf8"));
    expect(up).toContain("create function widget_upcoming(user_id uuid) returns jsonb");
    expect(up).toContain("create function widget_next(user_id uuid) returns jsonb");
    // Both read the caller's audience and exclude archived and dismissed events.
    expect(up.match(/e\.archived_at is null/g)).toHaveLength(2);
    expect(up.match(/e\.dismissed_at is null/g)).toHaveLength(2);
    expect(up.match(/e\.created_by = \$1/g)).toHaveLength(2);
    expect(up.match(/p\.event_id = e\.id and p\.user_id = \$1/g)).toHaveLength(2);
    expect(up).toContain("interval '7 days'");
    expect(up).toContain("'label', 'Upcoming events'");
    expect(up).toContain("'Next: {title}'");
    expect(up).toContain("'label', 'Days to next event'");
    expect(up).toContain("'detail', '{title}'");
    expect(up).toContain("jsonb_build_object('title', title)");
    expect(up).not.toMatch(/\bpublic\s*\./i);
    const down = flat(await readFile(resolve(ROOT, "sql/003-widgets.down.sql"), "utf8"));
    expect(down).toContain("drop function if exists widget_upcoming(uuid)");
    expect(down).toContain("drop function if exists widget_next(uuid)");
    expect(down).not.toMatch(/drop table/i);
  });

  it("ships the 1.3.0 demo hooks and dismissed-projection job filters", async () => {
    const up = flat(await readFile(resolve(ROOT, "sql/004-demo.sql"), "utf8"));
    expect(up).toContain("create or replace function seed_demo(ids jsonb) returns jsonb");
    expect(up).toContain("create or replace function clear_demo() returns jsonb");
    expect(up).toContain("'Demo · Mum''s birthday'");
    expect(up).toContain("create or replace function job_remind() returns jsonb");
    expect(up).toContain("create or replace function job_reconcile() returns jsonb");
    const remind = up.slice(
      up.indexOf("create or replace function job_remind()"),
      up.indexOf("create or replace function job_reconcile()"),
    );
    const reconcile = up.slice(up.indexOf("create or replace function job_reconcile()"));
    // Remind never claims or skips dismissed projections as deliverable.
    expect((remind.match(/e\.dismissed_at is null/g) ?? []).length).toBeGreaterThanOrEqual(2);
    // Reconcile never advances, cancels or materializes reminders for dismissed projections.
    expect((reconcile.match(/e\.dismissed_at is null/g) ?? []).length).toBeGreaterThanOrEqual(3);
    // The demo hook only touches its own fixed neutral titles and is idempotent.
    expect(up).toContain("where created_by = ana");
    expect(up).toContain("title in (");
    expect(up).not.toMatch(/\bpublic\s*\./i);

    const down = flat(await readFile(resolve(ROOT, "sql/004-demo.down.sql"), "utf8"));
    expect(down).toContain("drop function if exists clear_demo()");
    expect(down).toContain("drop function if exists seed_demo(jsonb)");
    expect(down).toContain("create or replace function job_remind() returns jsonb");
    expect(down).toContain("create or replace function job_reconcile() returns jsonb");
    expect(down).not.toContain("dismissed_at is null");
    expect(down).not.toMatch(/drop table/i);
  });

  it("reverses the view before the tables it reads in the down migration", async () => {
    const down = await readFile(resolve(ROOT, "sql/001-init.down.sql"), "utf8");
    const viewAt = down.indexOf("drop view if exists dates_my_events");
    const reminderAt = down.indexOf("drop table if exists dates_event_reminders");
    const participantAt = down.indexOf("drop table if exists dates_event_participants");
    const eventAt = down.indexOf("drop table if exists dates_events");
    expect(viewAt).toBeGreaterThanOrEqual(0);
    expect(reminderAt).toBeGreaterThan(viewAt);
    expect(participantAt).toBeGreaterThan(reminderAt);
    expect(eventAt).toBeGreaterThan(participantAt);
  });

  it("ships the reminder and reconcile job functions in 1.0.0 and drops them on down", async () => {
    const up = flat(await readFile(resolve(ROOT, "sql/001-init.sql"), "utf8"));
    expect(up).toContain("create function job_remind() returns jsonb");
    expect(up).toContain("create function job_reconcile() returns jsonb");
    expect(up).toContain("dates.reminder");
    expect(up).toContain("jsonb_build_array('push')");
    expect(up).toContain("interval '1 hour'");
    expect(up).toContain("at time zone e.tz");
    expect(up).toContain("interval '30 days'");
    expect(up).toContain("interval '365 days'");
    const down = await readFile(resolve(ROOT, "sql/001-init.down.sql"), "utf8");
    expect(down).toContain("drop function if exists job_reconcile()");
    expect(down).toContain("drop function if exists job_remind()");
    expect(down.indexOf("drop function if exists job_remind()")).toBeLessThan(
      down.indexOf("drop table if exists dates_events"),
    );
  });

  it("declares the settings, scopes, event and base jobs of the module", () => {
    expect(manifest.settings.map((group) => group.category)).toEqual(["dates"]);
    const [group] = manifest.settings;
    expect(group?.label).toBe("Dates");
    expect(group?.icon).toBe("calendar");
    expect(group?.sort_order).toBe(100);
    expect(group?.settings.map((setting) => setting.key)).toEqual([
      "default_reminder_value",
      "default_reminder_unit",
      "max_reminders",
    ]);
    const settings = new Map(group!.settings.map((setting) => [setting.key, setting]));
    expect(settings.get("default_reminder_value")).toMatchObject({
      type: "int",
      min: 1,
      max: 365,
      default: 1,
      help: "Number of hours or days before the event.",
    });
    expect(settings.get("default_reminder_unit")).toMatchObject({
      type: "string",
      control: "select",
      options: [
        { value: "hours", label: "Hours" },
        { value: "days", label: "Days" },
      ],
      default: "days",
    });
    expect(settings.get("max_reminders")).toMatchObject({
      type: "int",
      min: 1,
      max: 10,
      default: 5,
    });
    for (const setting of group!.settings) {
      expect(setting.is_public).toBe(false);
      expect(setting.is_secret).toBe(false);
      expect(setting.mcp_access).toBe("read");
    }

    expect(manifest.events).toEqual([
      { type: "dates.reminder", target: "user", notify: ["push"] },
    ]);
    expect(manifest.jobs).toEqual([
      { key: "remind", schedule: "*/5 * * * *", fn: "job_remind", timeout_seconds: 60 },
      { key: "reconcile", schedule: "10 0 * * *", fn: "job_reconcile", timeout_seconds: 120 },
    ]);
  });

  it("points every capability document at a real file and covers what it declares", () => {
    expect(manifest.docs).toEqual({
      readme: "README.md",
      api: "docs/api.md",
      mcp: "docs/mcp.md",
      settings: "docs/settings.md",
      events: "docs/events.md",
    });
    for (const [capability, file] of Object.entries(manifest.docs)) {
      const path = resolve(ROOT, file);
      expect(existsSync(path), `${capability}: ${file}`).toBe(true);
      expect(statSync(path).size, `${capability}: ${file}`).toBeGreaterThan(0);
    }
    const api = readFileSync(resolve(ROOT, manifest.docs.api!), "utf8");
    for (const scope of manifest.scopes) expect(api).toContain(scope);
    const settings = readFileSync(resolve(ROOT, manifest.docs.settings!), "utf8");
    for (const setting of manifest.settings[0]!.settings) expect(settings).toContain(setting.key);
    const events = readFileSync(resolve(ROOT, manifest.docs.events!), "utf8");
    for (const event of manifest.events) expect(events).toContain(event.type);
  });

  it("ships an icon the branding points at", () => {
    expect(manifest.branding.description.trim().length).toBeGreaterThan(0);
    const iconPath = resolve(ROOT, manifest.branding.icon);
    expect(existsSync(iconPath)).toBe(true);
    const svg = readFileSync(iconPath, "utf8");
    expect(svg).toMatch(/<svg[\s>]/i);
    expect(svg).toContain("currentColor");
  });

  it("ships all nine locales with the same keys and real translations", () => {
    expect([...manifest.i18n].sort()).toEqual([...LOCALES].sort());
    const english = JSON.parse(readFileSync(resolve(ROOT, "locales/en.json"), "utf8")) as Record<
      string,
      string
    >;
    for (const required of [
      "Dates",
      "Default reminder value",
      "Default reminder unit",
      "Number of hours or days before the event.",
      "hours or days",
      "Maximum reminders per event",
      "Calendar",
      "Upcoming",
      "Upcoming events",
      "Days to next event",
      "Next: {title}",
      "{title}",
    ]) {
      expect(english[required], required).toBe(required);
    }
    for (const locale of LOCALES) {
      const path = resolve(ROOT, "locales", `${locale}.json`);
      expect(existsSync(path), locale).toBe(true);
      const copy = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>;
      expect(Object.keys(copy).sort(), locale).toEqual(Object.keys(english).sort());
      for (const [key, value] of Object.entries(copy)) {
        expect(typeof value, `${locale}: ${key}`).toBe("string");
        expect(value.trim().length, `${locale}: ${key}`).toBeGreaterThan(0);
      }
      // Widget placeholders survive every translation.
      expect(copy["Next: {title}"], `${locale}: Next: {title}`).toContain("{title}");
      expect(copy["{title}"], `${locale}: {title}`).toContain("{title}");
    }
    const spanish = JSON.parse(readFileSync(resolve(ROOT, "locales/es.json"), "utf8")) as Record<
      string,
      string
    >;
    expect(spanish.Dates).toBe("Fechas");
    expect(spanish["Upcoming events"]).toBe("Próximos eventos");
    expect(spanish["Days to next event"]).toBe("Días hasta el próximo evento");
    expect(spanish["Next: {title}"]).toBe("Próximo: {title}");
  });

  it("ships the 6-group, 18-category catalogue with colour, icon and nine-locale labels", () => {
    expect(EVENT_GROUPS).toHaveLength(6);
    expect(EVENT_CATEGORIES).toHaveLength(18);
    expect(EVENT_CATEGORY_KEYS).toEqual([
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
    const groupKeys = new Set(EVENT_GROUPS.map((group) => group.key));
    expect([...groupKeys]).toEqual([
      "family",
      "school",
      "health",
      "leisure_travel",
      "home_life",
      "other",
    ]);
    for (const row of [...EVENT_GROUPS, ...EVENT_CATEGORIES]) {
      expect(EVENT_CATEGORY_COLORS, row.key).toContain(row.color);
      expect(ICON_NAMES, row.key).toContain(row.icon);
      for (const locale of LOCALES) {
        expect(
          row.labels[locale as keyof typeof row.labels].trim().length,
          `${row.key}:${locale}`,
        ).toBeGreaterThan(0);
      }
    }
    for (const category of EVENT_CATEGORIES) {
      expect(groupKeys, category.key).toContain(category.group_key);
    }
    for (const legacy of ["birthday", "anniversary", "reminder"]) {
      expect(EVENT_CATEGORY_KEYS).toContain(legacy);
    }
    const spanish = localizedCatalogue("es");
    expect(spanish.locale).toBe("es");
    expect(spanish.groups.map((group) => group.label)).toEqual([
      "Familia",
      "Colegio",
      "Salud",
      "Ocio y viajes",
      "Casa y vida",
      "Otros",
    ]);
    expect(spanish.categories.find((category) => category.key === "bill")).toMatchObject({
      label: "Recibo/Pago",
      group_key: "home_life",
      color: "amber",
      icon: "receipt",
    });
    expect(spanish.categories.find((category) => category.key === "trip")).toMatchObject({
      label: "Viaje",
      color: "sky",
      icon: "plane",
    });
    expect(spanish.source).toEqual({
      key: "source",
      label: "Evento enlazado",
      color: "slate",
      icon: "link",
    });
    for (const locale of LOCALES) {
      const copy = JSON.parse(
        readFileSync(resolve(ROOT, "locales", `${locale}.json`), "utf8"),
      ) as Record<string, string>;
      for (const category of EVENT_CATEGORIES) {
        expect(copy[category.label], `${locale}: ${category.label}`).toBe(
          category.labels[locale as keyof typeof category.labels],
        );
      }
      expect(copy["Linked event"], `${locale}: Linked event`).toBeTruthy();
    }
  });

  it("ships the nine public names under the manifest's factory name", () => {
    const expected: Record<string, string> = {
      en: "Dates",
      es: "Fechas",
      ca: "Dates",
      it: "Date",
      fr: "Dates",
      pt: "Datas",
      gl: "Datas",
      eu: "Datak",
      de: "Termine",
    };
    for (const locale of LOCALES) {
      const copy = JSON.parse(
        readFileSync(resolve(ROOT, "locales", `${locale}.json`), "utf8"),
      ) as Record<string, string>;
      expect(copy[manifest.name], locale).toBe(expected[locale]);
    }
  });
});
