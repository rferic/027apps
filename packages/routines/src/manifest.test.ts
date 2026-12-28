import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { ICON_NAMES, iconPath } from "@027apps/core/icons";
import { assertSafeModuleSql, validateManifest } from "@027apps/core/modules/manifest.js";
import {
  ROUTINE_CATEGORIES,
  ROUTINE_CATEGORY_COLORS,
  ROUTINE_CATEGORY_ICONS,
  ROUTINE_CATEGORY_KEYS,
  ROUTINE_LOCALES,
  ROUTINE_PALETTE_ICONS,
  categoryLabel,
  categoryStyleFor,
  isRoutineCategory,
  localizedCatalogue,
} from "./catalogue";

/**
 * The Routines package contract (T02, T07): valid manifest, exact digests, safe
 * SQL, the 1.0.0 schema with its checks, unique indexes and service-only RLS,
 * the 1.1.0 demo hooks, the closed category catalogue with nine-locale labels,
 * documented capabilities and the nine locale maps.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];
const TABLES = [
  "routines",
  "routine_times",
  "routine_participants",
  "routine_occurrences",
  "routine_person_states",
  "routine_history",
];

type Setting = {
  key: string;
  type: string;
  control?: string;
  options?: { value: string; label: string }[];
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
  dashboard_widgets: { key: string; type: string; surface: string; title: string; icon: string; order: number; data_fn: string }[];
  i18n: string[];
  docs: Record<string, string>;
  requires?: unknown[];
  mcp?: unknown;
  mcp_tools?: unknown[];
  admin_pages?: unknown[];
  admin_screens?: unknown[];
  app_actions?: unknown[];
  demo?: unknown;
};

let raw: string;
let manifest: Manifest;

beforeAll(() => {
  raw = readFileSync(resolve(ROOT, "manifest.json"), "utf8");
  manifest = JSON.parse(raw) as Manifest;
});

const sha = (file: string) =>
  `sha256:${createHash("sha256").update(readFileSync(resolve(ROOT, file))).digest("hex")}`;
const flat = (sql: string) => sql.replace(/\s+/g, " ");
const readLocale = (locale: string) =>
  JSON.parse(readFileSync(resolve(ROOT, "locales", `${locale}.json`), "utf8")) as Record<string, string>;

describe("routines manifest", () => {
  it("validates against the Core contract with the routines identity", () => {
    const parsed = validateManifest(JSON.parse(raw));
    expect(parsed.key).toBe("routines");
    expect(parsed.name).toBe("Routines");
    expect(parsed.version).toBe("1.1.0");
    expect(parsed.contract).toBe(1);
    expect(parsed.is_public).toBe(false);
    expect(parsed.branding).toEqual({
      description: "Family routines with several daily times, shared marking and alarms.",
      icon: "assets/icon.svg",
      color: "amber",
    });
    expect(parsed.app).toEqual({ visible: true });
    expect(parsed.scopes).toEqual(["routines:read", "routines:read_write"]);
    expect([...parsed.i18n].sort()).toEqual([...LOCALES].sort());
    expect(parsed.requires).toEqual([]);
    expect(parsed.admin_pages).toEqual([
      { route: "today", label: "Today", icon: "check", group: "module", role: "admin" },
      { route: "all", label: "All routines", icon: "clock", group: "module", role: "admin" },
    ]);
    expect(parsed.admin_screens).toEqual([
      { key: "today", title: "Today", api_route: "/api/v1/routines/today" },
    ]);
    expect(parsed.app_actions).toEqual([
      { key: "new_routine", label: "New routine", icon: "add", screen: "new_routine" },
    ]);
    expect((manifest as Manifest).demo).toEqual({ seed_fn: "seed_demo", clear_fn: "clear_demo" });
    expect((manifest as Manifest).mcp).toMatchObject({
      description:
        "Family routines with several daily times, shared take marking and an alarm on Android.",
    });
    expect((manifest as Manifest).mcp_tools).toHaveLength(8);
    const tools = (manifest as Manifest).mcp_tools as {
      name: string;
      kind: string;
      exposure: string;
      scopes: string[];
      audience: string;
    }[];
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "routines_correct",
      "routines_create",
      "routines_delete",
      "routines_history",
      "routines_list",
      "routines_mark",
      "routines_today",
      "routines_update",
    ]);
    for (const tool of tools) {
      expect(tool.audience).toBe("user");
      expect(tool.scopes).toEqual([
        tool.kind === "read" ? "routines:read" : "routines:read_write",
      ]);
      expect(tool.exposure).toBe(
        tool.name === "routines_history" || tool.name === "routines_delete"
          ? "optional"
          : "default",
      );
    }
  });

  it("stands alone: no dependency on another module or another module schema", () => {
    expect(manifest.requires ?? []).toEqual([]);
    for (const migration of manifest.migrations) {
      const sql = readFileSync(resolve(ROOT, migration.up), "utf8").replaceAll(
        "app.module_settings",
        "app.settings",
      );
      expect(sql).not.toMatch(/\bmodule_(?!routines\b)[a-z0-9_]+\b/);
    }
  });

  it("declares the 1.0.0 and 1.1.0 migrations with matching digests", () => {
    expect(manifest.migrations.map((migration) => migration.version)).toEqual([
      "1.0.0",
      "1.1.0",
    ]);
    const [foundation, demo] = manifest.migrations;
    expect(foundation?.up).toBe("./sql/001-init.sql");
    expect(foundation?.down).toBe("./sql/001-init.down.sql");
    expect(sha(foundation!.up), "1.0.0 up").toBe(foundation?.digest);
    expect(sha(foundation!.down), "1.0.0 down").toBe(foundation?.down_digest);
    expect(demo?.up).toBe("./sql/002-demo.sql");
    expect(demo?.down).toBe("./sql/002-demo.down.sql");
    expect(sha(demo!.up), "1.1.0 up").toBe(demo?.digest);
    expect(sha(demo!.down), "1.1.0 down").toBe(demo?.down_digest);
  });

  it("ships the seed_demo and clear_demo hooks in 1.1.0", () => {
    const up = flat(readFileSync(resolve(ROOT, "sql/002-demo.sql"), "utf8"));
    expect(up).toContain("create or replace function seed_demo(ids jsonb) returns jsonb");
    expect(up).toContain("create or replace function clear_demo() returns jsonb");
    expect(up).toContain("'Demo · Morning and evening medication'");
    expect(up).toContain("'Demo · Baby bath'");
    expect(up).toContain("'Demo · Laundry'");
    expect(up).toContain("'correction'");
    const down = flat(readFileSync(resolve(ROOT, "sql/002-demo.down.sql"), "utf8"));
    expect(down).toContain("drop function if exists clear_demo()");
    expect(down).toContain("drop function if exists seed_demo(jsonb)");
  });

  it("keeps every migration file inside what the installer allows", async () => {
    for (const migration of manifest.migrations) {
      for (const file of [migration.up, migration.down]) {
        const sql = readFileSync(resolve(ROOT, file), "utf8");
        expect(() => assertSafeModuleSql(sql, "routines"), file).not.toThrow();
        const audited = sql
          .replace(/public\s*\.\s*core_current_user_id\s*\(/gi, "core_current_user_id(")
          .replace(/references\s+public\s*\.\s*profiles\s*\(/gi, "references profiles(");
        expect(audited, file).not.toMatch(/\bpublic\s*\./i);
      }
    }
  });

  it("ships the six tables, checks, unique indexes and service-only RLS in 1.0.0", () => {
    const up = flat(readFileSync(resolve(ROOT, "sql/001-init.sql"), "utf8"));
    for (const table of TABLES) {
      expect(up, table).toContain(`create table ${table} (`);
      expect(up, table).toContain(`alter table ${table} enable row level security`);
    }
    expect(up).not.toMatch(/create\s+policy/i);
    expect(up).not.toMatch(/for\s+(select|insert|update|delete)\s+to\s+(authenticated|anon)/i);

    for (const check of [
      "check (length(btrim(title)) between 1 and 120)",
      "check (category in ( 'medication', 'baby', 'hygiene', 'home', 'food', 'exercise', 'pets', 'other' ))",
      "check (notes is null or length(notes) between 1 and 2000)",
      "check (end_date is null or end_date >= start_date)",
      "check (routine_weekdays_valid(weekdays))",
      "check (length(btrim(tz)) between 1 and 64)",
      "check (default_alarm_mode in ('full_screen', 'notification', 'none'))",
      "check (extract(second from time_of_day) = 0)",
      "check (time_of_day between time '00:00' and time '23:59')",
      "check (alarm_mode in ('inherit', 'full_screen', 'notification', 'none'))",
      "check (state in ('pending', 'done', 'skipped', 'missed'))",
      "check ((state = 'pending') = (resolved_at is null))",
      "check (state <> 'missed' or resolved_by is null)",
      "check (snooze_count between 0 and 10)",
      "check (from_state is null or from_state in ('done', 'skipped', 'missed'))",
      "check (to_state in ('done', 'skipped', 'missed'))",
      "check (source in ('manual', 'correction', 'auto_missed', 'late_sync'))",
      "check (note is null or length(note) between 1 and 280)",
    ]) {
      expect(up, check).toContain(check);
    }

    for (const index of [
      "create index routines_active on routines (paused_at, end_date) where paused_at is null",
      "create index routines_created_by on routines (created_by)",
      "create index routine_times_order on routine_times (routine_id, sort_order)",
      "unique (routine_id, time_of_day)",
      "create unique index routine_participants_routine_user on routine_participants (routine_id, user_id) where user_id is not null",
      "create unique index routine_participants_creator on routine_participants (routine_id) where is_creator",
      "create index routine_participants_user on routine_participants (user_id) where user_id is not null",
      "unique (routine_id, occurrence_date, scheduled_time)",
      "create index routine_occurrences_history on routine_occurrences (routine_id, occurrence_date desc, scheduled_time desc)",
      "create index routine_occurrences_due on routine_occurrences (scheduled_at) where state = 'pending'",
      "create index routine_occurrences_notify on routine_occurrences (scheduled_at) where state = 'pending' and take_notified_at is null",
      "create unique index routine_person_states_once on routine_person_states (occurrence_id, user_id) where user_id is not null",
      "create index routine_history_routine on routine_history (routine_id, created_at desc)",
    ]) {
      expect(up, index).toContain(index);
    }

    // Every user reference to profiles nulls on account deletion.
    expect(up.match(/references public\.profiles\(id\) on delete set null/g)).toHaveLength(6);
    expect(up).not.toMatch(/references public\.profiles\(id\)(?! on delete set null)/);
  });

  it("ships the scheduled instant, weekday, job and widget function signatures", () => {
    const up = flat(readFileSync(resolve(ROOT, "sql/001-init.sql"), "utf8"));
    for (const signature of [
      "create function routine_weekdays_valid(days smallint[]) returns boolean",
      "create function routine_scheduled_at(p_date date, p_time time, p_tz text) returns timestamptz",
      "create function job_tick() returns jsonb",
      "create function widget_next(user_id uuid) returns jsonb",
      "create function widget_pending(user_id uuid) returns jsonb",
      "create function widget_next_app(user_id uuid) returns jsonb",
      "create function widget_today_app(user_id uuid) returns jsonb",
    ]) {
      expect(up, signature).toContain(signature);
    }
    expect(up).toContain("routine_weekdays_valid(days smallint[]) returns boolean language sql immutable");
    expect(up).toContain("'label', 'Next routine'");
    expect(up).toContain("'label', 'Pending today'");
    expect(up).toContain("'type', 'routines.take'");
    expect(up).toContain("'auto_missed'");
    expect(up).toContain("interval '5 minutes'");
  });

  it("reverses 1.0.0 in dependency order and drops every routine function", () => {
    const down = flat(readFileSync(resolve(ROOT, "sql/001-init.down.sql"), "utf8"));
    for (const statement of [
      "drop function if exists job_tick()",
      "drop function if exists widget_next(uuid)",
      "drop function if exists widget_pending(uuid)",
      "drop function if exists widget_next_app(uuid)",
      "drop function if exists widget_today_app(uuid)",
      "drop table if exists routine_history",
      "drop table if exists routine_person_states",
      "drop table if exists routine_occurrences",
      "drop table if exists routine_participants",
      "drop table if exists routine_times",
      "drop table if exists routines",
      "drop function if exists routine_weekdays_valid(smallint[])",
      "drop function if exists routine_scheduled_at(date, time, text)",
    ]) {
      expect(down, statement).toContain(statement);
    }
    const dropRoutine = down.indexOf("drop table if exists routines");
    expect(down.indexOf("drop table if exists routine_history")).toBeLessThan(
      down.indexOf("drop table if exists routine_occurrences"),
    );
    expect(down.indexOf("drop table if exists routine_occurrences")).toBeLessThan(
      down.indexOf("drop table if exists routine_participants"),
    );
    expect(down.indexOf("drop table if exists routine_participants")).toBeLessThan(
      down.indexOf("drop table if exists routine_times"),
    );
    expect(down.indexOf("drop table if exists routine_times")).toBeLessThan(dropRoutine);
    expect(dropRoutine).toBeLessThan(down.indexOf("drop function if exists routine_weekdays_valid"));
    expect(down.indexOf("drop function if exists job_tick()")).toBeLessThan(
      down.indexOf("drop table if exists routine_history"),
    );
  });

  it("declares the settings, scopes, events, job and widgets of the module", () => {
    expect(manifest.settings.map((group) => group.category)).toEqual(["routines"]);
    const [group] = manifest.settings;
    expect(group?.label).toBe("Routines");
    expect(group?.icon).toBe("clock");
    expect(group?.sort_order).toBe(110);
    expect(group?.settings.map((setting) => setting.key)).toEqual([
      "default_alarm_mode",
      "snooze_minutes",
      "snooze_max",
      "missed_after_minutes",
      "max_times_per_routine",
    ]);
    const settings = new Map(group!.settings.map((setting) => [setting.key, setting]));
    expect(settings.get("default_alarm_mode")).toMatchObject({
      type: "string",
      control: "select",
      default: "full_screen",
      options: [
        { value: "full_screen", label: "Full screen" },
        { value: "notification", label: "Notification only" },
        { value: "none", label: "None" },
      ],
      label: "Default alarm mode",
      help: "Alarm type a new routine proposes.",
    });
    expect(settings.get("snooze_minutes")).toMatchObject({ type: "int", min: 5, max: 60, default: 10 });
    expect(settings.get("snooze_max")).toMatchObject({ type: "int", min: 1, max: 5, default: 3 });
    expect(settings.get("missed_after_minutes")).toMatchObject({
      type: "int",
      min: 30,
      max: 240,
      default: 60,
    });
    expect(settings.get("max_times_per_routine")).toMatchObject({
      type: "int",
      min: 1,
      max: 24,
      default: 12,
    });
    for (const setting of group!.settings) {
      expect(setting.is_public).toBe(false);
      expect(setting.is_secret).toBe(false);
      expect(setting.mcp_access).toBe("read");
    }

    expect(manifest.events).toEqual([
      { type: "routines.take", target: "user", notify: ["push"] },
      { type: "routines.courtesy", target: "user", notify: ["push"] },
    ]);
    expect(manifest.jobs).toEqual([
      { key: "tick", schedule: "*/5 * * * *", fn: "job_tick", timeout_seconds: 60 },
    ]);
    expect(manifest.dashboard_widgets).toEqual([
      {
        key: "routines.next",
        type: "summary",
        surface: "panel",
        title: "Next routine",
        icon: "clock",
        order: 25,
        data_fn: "widget_next",
      },
      {
        key: "routines.pending",
        type: "metric",
        surface: "panel",
        title: "Pending today",
        icon: "check",
        order: 26,
        data_fn: "widget_pending",
      },
      {
        key: "routines.next_app",
        type: "summary",
        surface: "app",
        title: "Next routine",
        icon: "clock",
        order: 25,
        data_fn: "widget_next_app",
      },
      {
        key: "routines.today_app",
        type: "summary",
        surface: "app",
        title: "Pending today",
        icon: "check",
        order: 26,
        data_fn: "widget_today_app",
      },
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

  it("ships an A1 icon the branding points at", () => {
    expect(manifest.branding.description.trim().length).toBeGreaterThan(0);
    const iconPath = resolve(ROOT, manifest.branding.icon);
    expect(existsSync(iconPath)).toBe(true);
    const svg = readFileSync(iconPath, "utf8");
    expect(svg).toMatch(/<svg[\s>]/i);
    expect(svg).toContain("currentColor");
    expect(svg).toContain('viewBox="0 0 24 24"');
  });

  it("ships the closed 8-category catalogue with colour, icon and nine-locale labels", () => {
    expect(ROUTINE_CATEGORIES).toHaveLength(8);
    expect(ROUTINE_CATEGORY_KEYS).toEqual([
      "medication",
      "baby",
      "hygiene",
      "home",
      "food",
      "exercise",
      "pets",
      "other",
    ]);
    expect(ROUTINE_CATEGORY_COLORS).toEqual([
      "sky",
      "rose",
      "cyan",
      "indigo",
      "emerald",
      "amber",
      "teal",
      "slate",
    ]);
    expect(ROUTINE_CATEGORY_ICONS).toEqual([
      "pill",
      "baby",
      "droplet",
      "home",
      "utensils",
      "dumbbell",
      "paw",
      "tag",
    ]);
    expect(ROUTINE_PALETTE_ICONS).toEqual([
      ...ROUTINE_CATEGORY_ICONS,
      "routines-cycle",
    ]);
    expect(ROUTINE_CATEGORIES.map((row) => [row.key, row.color, row.icon])).toEqual([
      ["medication", "sky", "pill"],
      ["baby", "rose", "baby"],
      ["hygiene", "cyan", "droplet"],
      ["home", "indigo", "home"],
      ["food", "emerald", "utensils"],
      ["exercise", "amber", "dumbbell"],
      ["pets", "teal", "paw"],
      ["other", "slate", "tag"],
    ]);
    for (const row of ROUTINE_CATEGORIES) {
      expect(ROUTINE_CATEGORY_COLORS).toContain(row.color);
      expect(ROUTINE_CATEGORY_ICONS).toContain(row.icon);
      for (const locale of LOCALES) {
        expect(
          row.labels[locale as keyof typeof row.labels].trim().length,
          `${row.key}:${locale}`,
        ).toBeGreaterThan(0);
      }
      const path = readFileSync(resolve(ROOT, "src/catalogue.ts"), "utf8");
      expect(path).toContain(row.key);
    }
    for (const name of ROUTINE_PALETTE_ICONS) {
      expect(ICON_NAMES, name).toContain(name);
      const path = iconPath(name);
      expect(path.startsWith("M"), name).toBe(true);
      expect(path, name).not.toContain("currentColor");
      expect(path.length, name).toBeGreaterThan(10);
    }

    const spanish = localizedCatalogue("es");
    expect(spanish.locale).toBe("es");
    expect(spanish.categories.map((row) => row.key)).toEqual([...ROUTINE_CATEGORY_KEYS]);
    expect(spanish.categories.find((row) => row.key === "medication")).toMatchObject({
      label: "Medicación / salud",
      color: "sky",
      icon: "pill",
    });
    expect(spanish.categories.find((row) => row.key === "baby")).toMatchObject({
      label: "Bebé / cuidados",
      color: "rose",
      icon: "baby",
    });
    expect(categoryLabel("pets", "en")).toBe("Pets");
    expect(categoryLabel("pets", "fr-FR")).toBe("Animaux");
    expect(isRoutineCategory("medication")).toBe(true);
    expect(isRoutineCategory("source")).toBe(false);
    expect(categoryStyleFor("other")).toEqual({ key: "other", color: "slate", icon: "tag" });
  });

  it("resolves every catalogue icon name from the shared registry", () => {
    for (const icon of ROUTINE_PALETTE_ICONS) {
      expect(ICON_NAMES, icon).toContain(icon);
      expect(iconPath(icon), icon).toMatch(/^M/);
    }
  });

  it("ships all nine locales with the same keys, real translations and Routines untranslated", () => {
    expect([...manifest.i18n].sort()).toEqual([...ROUTINE_LOCALES].sort());
    const english = readLocale("en");
    for (const key of [
      "Routines",
      "Medication & health",
      "Baby & care",
      "Hygiene",
      "Home",
      "Food",
      "Exercise",
      "Pets",
      "Other",
      "Default alarm mode",
      "Alarm type a new routine proposes.",
      "Full screen",
      "Notification only",
      "None",
      "Snooze minutes",
      "Maximum snoozes per take",
      "Minutes before a take is missed",
      "Maximum times per routine",
      "Next routine",
      "Pending today",
      "Next: {title}",
      "{title}",
    ]) {
      expect(english[key], key).toBe(key);
    }
    for (const locale of LOCALES) {
      expect(existsSync(resolve(ROOT, "locales", `${locale}.json`)), locale).toBe(true);
      const copy = readLocale(locale);
      expect(Object.keys(copy).sort(), locale).toEqual(Object.keys(english).sort());
      for (const [key, value] of Object.entries(copy)) {
        expect(typeof value, `${locale}: ${key}`).toBe("string");
        expect(value.trim().length, `${locale}: ${key}`).toBeGreaterThan(0);
      }
      expect(copy["Routines"], `${locale}: brand`).toBe("Routines");
      expect(copy["Next: {title}"], `${locale}: widget placeholder`).toContain("{title}");
      expect(copy["{title}"], `${locale}: widget title placeholder`).toBe("{title}");
      for (const category of ROUTINE_CATEGORIES) {
        expect(copy[category.label], `${locale}: ${category.label}`).toBe(
          category.labels[locale as keyof typeof category.labels],
        );
      }
    }
    const spanish = readLocale("es");
    expect(spanish["Medication & health"]).toBe("Medicación / salud");
    expect(spanish["Next routine"]).toBe("Próxima rutina");
    expect(spanish["Pending today"]).toBe("Pendientes de hoy");
  });
});
