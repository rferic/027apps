import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { assertSafeModuleSql, validateManifest } from "@027apps/core/modules/manifest.js";

/**
 * The Papers package contract (docs/ai/module-system.md): the manifest
 * validates, its digests match the SQL on disk, the SQL is safe for the
 * installer, every declared capability has a document and the nine locales ship.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];

type Manifest = {
  key: string;
  name: string;
  version: string;
  contract: number;
  is_public: boolean;
  branding: { color: string; icon: string; description: string };
  migrations: { version: string; up: string; down: string; digest: string; down_digest: string }[];
  settings: {
    category: string;
    label: string;
    icon?: string;
    settings: {
      key: string;
      type?: string;
      control?: string;
      options?: { value: string; label: string }[];
      default: unknown;
      label?: string;
      help?: string;
    }[];
  }[];
  scopes: string[];
  i18n: string[];
  events?: unknown;
  channels?: unknown;
  requires?: unknown;
  demo?: { seed_fn: string; clear_fn: string };
  jobs?: { key: string; schedule: string; fn: string; timeout_seconds: number }[];
  admin_pages: { route: string; label: string; icon: string; group: string; role: string }[];
  admin_screens: { key: string; title: string; api_route?: string }[];
  dashboard_widgets: {
    key: string;
    type: string;
    surface: string;
    title: string;
    icon: string;
    order: number;
    data_fn: string;
  }[];
  app_actions?: { key: string; label: string; icon: string; screen: string }[];
  docs: Record<string, string>;
};

let raw: string;
let manifest: Manifest;

beforeAll(async () => {
  raw = await readFile(resolve(ROOT, "manifest.json"), "utf8");
  manifest = JSON.parse(raw) as Manifest;
});

const sha = (file: string) =>
  `sha256:${createHash("sha256").update(readFileSync(resolve(ROOT, file))).digest("hex")}`;

describe("papers manifest", () => {
  it("validates against the Core contract with the closed key", () => {
    const parsed = validateManifest(JSON.parse(raw));
    expect(parsed.key).toBe("papers");
    expect(parsed.name).toBe("Papers");
    expect(parsed.version).toBe("1.5.0");
    expect(parsed.contract).toBe(1);
    expect(parsed.is_public).toBe(false);
    expect(parsed.branding.color).toBe("cyan");
    expect(parsed.scopes).toEqual(["papers:read", "papers:read_write"]);
    expect(parsed.app_actions).toEqual([
      { key: "new_document", label: "New document", icon: "add", screen: "new_document" },
    ]);
  });

  it("does not declare events, channels or requires", () => {
    expect(manifest.events).toBeUndefined();
    expect(manifest.channels).toBeUndefined();
    expect(manifest.requires).toBeUndefined();
    expect(validateManifest(JSON.parse(raw)).events).toEqual([]);
    expect(validateManifest(JSON.parse(raw)).requires).toEqual([]);
  });

  it("points at an existing monochrome cyan icon", () => {
    expect(manifest.branding.icon).toBe("assets/icon.svg");
    const iconPath = resolve(ROOT, manifest.branding.icon);
    expect(existsSync(iconPath)).toBe(true);
    const svg = readFileSync(iconPath, "utf8");
    expect(svg).toMatch(/<svg[\s>]/i);
    expect(svg).toContain("currentColor");
    expect(svg.match(/fill=/g)).toHaveLength(1);
    expect(manifest.branding.description.trim().length).toBeGreaterThan(0);
  });

  it("declares the 1.0.0 foundation, 1.1.0 renewals, 1.2.0 event links, 1.3.0 widgets, 1.4.0 demo and 1.5.0 catalogue migrations with matching digests and safe SQL", async () => {
    expect(manifest.migrations.map((migration) => migration.version)).toEqual([
      "1.0.0",
      "1.1.0",
      "1.2.0",
      "1.3.0",
      "1.4.0",
      "1.5.0",
    ]);
    const foundation = manifest.migrations[0]!;
    expect(foundation.up).toBe("./sql/001-init.sql");
    expect(foundation.down).toBe("./sql/001-init.down.sql");
    const renewals = manifest.migrations[1]!;
    expect(renewals.up).toBe("./sql/002-renewals.sql");
    expect(renewals.down).toBe("./sql/002-renewals.down.sql");
    const eventLinks = manifest.migrations[2]!;
    expect(eventLinks.up).toBe("./sql/003-event-links.sql");
    expect(eventLinks.down).toBe("./sql/003-event-links.down.sql");
    const widgets = manifest.migrations[3]!;
    expect(widgets.up).toBe("./sql/004-widgets.sql");
    expect(widgets.down).toBe("./sql/004-widgets.down.sql");
    const demo = manifest.migrations[4]!;
    expect(demo.up).toBe("./sql/005-demo.sql");
    expect(demo.down).toBe("./sql/005-demo.down.sql");
    const catalogue = manifest.migrations[5]!;
    expect(catalogue.up).toBe("./sql/006-catalogue-expand.sql");
    expect(catalogue.down).toBe("./sql/006-catalogue-expand.down.sql");
    for (const migration of manifest.migrations) {
      expect(sha(migration.up), `${migration.version} up`).toBe(migration.digest);
      expect(sha(migration.down), `${migration.version} down`).toBe(migration.down_digest);
      for (const file of [migration.up, migration.down]) {
        const sql = await readFile(resolve(ROOT, file), "utf8");
        expect(() => assertSafeModuleSql(sql, manifest.key), file).not.toThrow();
        const audited = sql
          .replace(/public\s*\.\s*core_current_user_id\s*\(/gi, "core_current_user_id(")
          .replace(/references\s+public\s*\.\s*profiles\s*\(/gi, "references profiles(");
        expect(audited).not.toMatch(/\bpublic\s*\./i);
      }
    }
  });

  it("ships the 1.5.0 catalogue expansion, its rollback policy and the updated demo seed", async () => {
    const up = await readFile(resolve(ROOT, "sql/006-catalogue-expand.sql"), "utf8");
    const down = await readFile(resolve(ROOT, "sql/006-catalogue-expand.down.sql"), "utf8");
    expect(up).toContain("update papers set category_key = 'health.health_card' where category_key = 'personal.health_card';");
    expect(up).toContain("create or replace function seed_demo(ids jsonb) returns jsonb");
    expect(up).toContain("(marta_holder, 'travel.travel_insurance', 'Demo · Travel insurance', 'Demo',");
    expect(down).toContain("set category_key = 'other.other'");
    expect(down).toContain("update papers set category_key = 'personal.health_card' where category_key = 'health.health_card';");
    // The down restores the 1.4.0 demo hook under the old category key.
    expect(down).toContain("create or replace function seed_demo(ids jsonb) returns jsonb");
    expect(down).toContain("(marta_holder, 'health_travel.travel_insurance', 'Demo · Travel insurance', 'Demo',");
    expect(down).not.toContain("drop table");
  });

  it("declares the demo hooks and ships the 1.4.0 seed/clear functions and visibility-filtered widget metric", async () => {
    expect(manifest.demo).toEqual({ seed_fn: "seed_demo", clear_fn: "clear_demo" });
    const up = await readFile(resolve(ROOT, "sql/005-demo.sql"), "utf8");
    const down = await readFile(resolve(ROOT, "sql/005-demo.down.sql"), "utf8");
    expect(up).toContain("create or replace function seed_demo(ids jsonb) returns jsonb");
    expect(up).toContain("create or replace function clear_demo() returns jsonb");
    expect(up).toContain("create or replace function widget_metric(uid uuid) returns jsonb");
    expect(up).toContain("Demo · Identity card");
    expect(up).toContain("Demo · Vehicle inspection");
    expect(up).toContain("Demo · Travel insurance");
    expect(up).toContain("d.visibility = 'household'");
    expect(up).toContain("h.user_id = uid");
    expect(up).not.toContain("paper_numbers");
    expect(up).not.toContain("paper_files");
    expect(up).not.toContain("attachment");
    expect(up).not.toMatch(/\bpublic\s*\./i);
    expect(down).toContain("drop function if exists clear_demo();");
    expect(down).toContain("drop function if exists seed_demo(jsonb);");
    expect(down).toContain("create or replace function widget_metric(uid uuid) returns jsonb");
    expect(down).not.toContain("h.user_id = uid");
    expect(down).not.toMatch(/drop table/i);
  });

  it("defines the panel metric and app summary widgets in 1.3.0 without mentioning files or events", async () => {
    expect(manifest.dashboard_widgets).toEqual([
      {
        key: "papers.summary",
        type: "summary",
        surface: "app",
        title: "Next renewal",
        icon: "file",
        order: 40,
        data_fn: "widget_summary",
      },
      {
        key: "papers.metric",
        type: "metric",
        surface: "panel",
        title: "Renewals in window",
        icon: "file",
        order: 95,
        data_fn: "widget_metric",
      },
    ]);
    const up = await readFile(resolve(ROOT, "sql/004-widgets.sql"), "utf8");
    const down = await readFile(resolve(ROOT, "sql/004-widgets.down.sql"), "utf8");
    expect(up).toContain("create function widget_metric(uid uuid) returns jsonb");
    expect(up).toContain("create function widget_summary(uid uuid) returns jsonb");
    expect(up).toContain("current_date + 60");
    expect(up).toContain("'in_progress'");
    expect(up).toContain("'expired'");
    expect(up).not.toMatch(/\b(public|storage|auth|events?)\s*\./i);
    expect(down).toContain("drop function if exists widget_metric(uuid);");
    expect(down).toContain("drop function if exists widget_summary(uuid);");
  });

  it("declares the panel pages, admin screen and existing component files", async () => {
    expect(manifest.admin_pages.map((page) => page.route)).toEqual([
      "overview",
      "papers",
      "holders",
    ]);
    for (const page of manifest.admin_pages) {
      expect(page.group).toBe("module");
      expect(page.role).toBe("admin");
      const file = resolve(ROOT, "admin", page.route, "page.tsx");
      expect(existsSync(file), file).toBe(true);
      expect(statSync(file).size).toBeGreaterThan(0);
    }
    expect(manifest.admin_screens).toEqual([
      { key: "papers", title: "Papers", api_route: "/api/v1/papers" },
    ]);
  });

  it("declares only the daily retention job in the manifest", () => {
    expect(manifest.jobs).toEqual([
      {
        key: "retention",
        schedule: "30 3 * * *",
        fn: "job_retention",
        timeout_seconds: 60,
      },
    ]);
  });

  it("defines and drops the retention job function in the 1.1.0 migration", async () => {
    const up = await readFile(resolve(ROOT, "sql/002-renewals.sql"), "utf8");
    const down = await readFile(resolve(ROOT, "sql/002-renewals.down.sql"), "utf8");
    expect(up).toContain("create function job_retention() returns jsonb");
    expect(up).toContain("interval '30 days'");
    expect(down).toContain("drop function if exists job_retention();");
  });

  it("declares only the default_visibility setting under the papers category", () => {
    expect(manifest.settings).toHaveLength(1);
    expect(manifest.settings[0]!.category).toBe("papers");
    expect(manifest.settings[0]!.icon).toBe("file");
    expect(manifest.settings[0]!.settings).toHaveLength(1);
    expect(manifest.settings[0]!.settings[0]).toMatchObject({
      key: "default_visibility",
      type: "string",
      control: "select",
      options: [
        { value: "household", label: "Household" },
        { value: "private", label: "Private" },
      ],
      default: "household",
      label: "Default visibility",
      help: "household or private.",
    });
  });

  it("translates the visibility label, help and option labels in every locale", () => {
    const labels: Record<string, string> = {
      en: "Default visibility",
      es: "Visibilidad por defecto",
      ca: "Visibilitat per defecte",
      it: "Visibilità predefinita",
      fr: "Visibilité par défaut",
      de: "Standard-Sichtbarkeit",
      pt: "Visibilidade predefinida",
      gl: "Visibilidade por defecto",
      eu: "Ikusgarritasun lehenetsia",
    };
    const helps: Record<string, string> = {
      en: "household or private.",
      es: "Hogar o privado.",
      ca: "Llar o privat.",
      it: "Famiglia o privato.",
      fr: "Foyer ou privé.",
      de: "Haushalt oder privat.",
      pt: "Casa ou privado.",
      gl: "Fogar ou privado.",
      eu: "Etxea edo pribatua.",
    };
    const households: Record<string, string> = {
      en: "Household",
      es: "Hogar",
      ca: "Llar",
      it: "Famiglia",
      fr: "Foyer",
      de: "Haushalt",
      pt: "Casa",
      gl: "Fogar",
      eu: "Etxea",
    };
    const privates: Record<string, string> = {
      en: "Private",
      es: "Privado",
      ca: "Privat",
      it: "Privato",
      fr: "Privé",
      de: "Privat",
      pt: "Privado",
      gl: "Privado",
      eu: "Pribatua",
    };
    const setting = manifest.settings[0]!.settings[0]!;
    for (const locale of LOCALES) {
      const copy = JSON.parse(
        readFileSync(resolve(ROOT, "locales", `${locale}.json`), "utf8"),
      ) as Record<string, string>;
      expect(copy[setting.label!], `${locale} label`).toBe(labels[locale]);
      expect(copy[setting.help!], `${locale} help`).toBe(helps[locale]);
      for (const option of setting.options!) {
        const expected = option.value === "household" ? households[locale] : privates[locale];
        expect(copy[option.label], `${locale} ${option.value}`).toBe(expected);
      }
      if (locale !== "en") {
        // No mixed English key may survive in a translated help.
        expect(copy[setting.help!], `${locale} help`).not.toMatch(/\bhousehold\b/i);
      }
    }
  });

  it("documents every capability in its file and covers every declared scope and setting", async () => {
    for (const [capability, file] of Object.entries(manifest.docs)) {
      const path = resolve(ROOT, file);
      expect(existsSync(path), `${capability}: ${file}`).toBe(true);
      expect(statSync(path).size, `${capability}: ${file}`).toBeGreaterThan(0);
    }
    const api = await readFile(resolve(ROOT, manifest.docs.api!), "utf8");
    for (const scope of manifest.scopes) expect(api).toContain(scope);
    const settings = await readFile(resolve(ROOT, manifest.docs.settings!), "utf8");
    for (const group of manifest.settings) {
      for (const setting of group.settings) expect(settings).toContain(setting.key);
    }
  });

  it("ships the nine locales with the module name translated", () => {
    expect([...manifest.i18n].sort()).toEqual([...LOCALES].sort());
    const publicNames: Record<string, string> = {
      en: "Papers",
      es: "Papeles",
      ca: "Papers",
      it: "Carte",
      fr: "Papiers",
      de: "Papiere",
      pt: "Papéis",
      gl: "Papeis",
      eu: "Paperak",
    };
    for (const locale of manifest.i18n) {
      const path = resolve(ROOT, "locales", `${locale}.json`);
      expect(existsSync(path), locale).toBe(true);
      const copy = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
      for (const value of Object.values(copy)) expect(typeof value).toBe("string");
      expect(copy.Papers, locale).toBe(publicNames[locale]);
    }
    const files = readdirSync(resolve(ROOT, "locales")).filter((name) => name.endsWith(".json"));
    expect(files.sort()).toEqual([...LOCALES].map((locale) => `${locale}.json`).sort());
  });
});
