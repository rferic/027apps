import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { assertSafeModuleSql, validateManifest } from "@027apps/core/modules/manifest.js";

/**
 * The Finances package contract: valid manifest, exact digests, safe SQL,
 * documented capabilities, the nine locales and the chosen G icon copied byte
 * for byte from the branding proposal.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = resolve(ROOT, "../..");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];
const ICON_SOURCE = resolve(
  REPO,
  "docs/mockups/finances-branding-3/proposal-g-monogram-f-amber.svg",
);

type Manifest = {
  key: string;
  name: string;
  version: string;
  contract: number;
  is_public: boolean;
  branding: { color: string; icon: string; description: string };
  migrations: { version: string; up: string; down: string; digest: string; down_digest: string }[];
  demo?: { seed_fn: string; clear_fn: string };
  settings: { category: string; settings: { key: string }[] }[];
  scopes: string[];
  mcp: { description: string; questions: string[] };
  mcp_tools: {
    name: string;
    kind: string;
    audience: string;
    exposure: string;
    scopes: string[];
  }[];
  admin_pages: { route: string; label: string }[];
  admin_screens?: unknown;
  i18n: string[];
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

describe("finances manifest", () => {
  it("validates against the Core contract with the expected identity", () => {
    const parsed = validateManifest(JSON.parse(raw));
    expect(parsed.key).toBe("finances");
    expect(parsed.name).toBe("Finances");
    expect(parsed.version).toBe("1.14.0");
    expect(parsed.contract).toBe(1);
    expect(parsed.is_public).toBe(false);
    expect(parsed.branding.color).toBe("graphite");
    expect(parsed.scopes).toEqual(["finances:read", "finances:read_write"]);
    expect(parsed.admin_screens).toEqual([]);
  });

  it("points at the G icon and keeps it byte-identical to the proposal", () => {
    expect(manifest.branding.color).toBe("graphite");
    expect(manifest.branding.icon).toBe("assets/icon.svg");
    const iconPath = resolve(ROOT, manifest.branding.icon);
    expect(existsSync(iconPath)).toBe(true);
    expect(readFileSync(iconPath, "utf8")).toBe(readFileSync(ICON_SOURCE, "utf8"));
    const svg = readFileSync(iconPath, "utf8");
    expect(svg).toContain('fill="currentColor"');
    expect(svg.match(/fill=/g)).toHaveLength(1);
  });

  it("declares the 1.0.0 foundation, 1.1.0 rules, 1.2.0 imports, 1.3.0 concepts, 1.4.0 panel widget, 1.5.0 app widget, 1.6.0 demo hooks, 1.7.0 category icons/colours, 1.8.0 palette, 1.9.0 budgets, 1.10.0 recurring overrides, 1.11.0 statement reminders, 1.12.0 group-scoped widget, 1.13.0 shopping categories and 1.14.0 external transfers with matching digests", () => {
    expect(manifest.migrations.map((migration) => migration.version)).toEqual([
      "1.0.0",
      "1.1.0",
      "1.2.0",
      "1.3.0",
      "1.4.0",
      "1.5.0",
      "1.6.0",
      "1.7.0",
      "1.8.0",
      "1.9.0",
      "1.10.0",
      "1.11.0",
      "1.12.0",
      "1.13.0",
      "1.14.0",
    ]);
    const rules = manifest.migrations.find((migration) => migration.version === "1.1.0");
    expect(rules).toBeDefined();
    expect(rules?.up).toBe("./sql/002-rules.sql");
    expect(rules?.down).toBe("./sql/002-rules.down.sql");
    const imports = manifest.migrations.find((migration) => migration.version === "1.2.0");
    expect(imports).toBeDefined();
    expect(imports?.up).toBe("./sql/003-imports.sql");
    expect(imports?.down).toBe("./sql/003-imports.down.sql");
    const concepts = manifest.migrations.find((migration) => migration.version === "1.3.0");
    expect(concepts).toBeDefined();
    expect(concepts?.up).toBe("./sql/004-concepts.sql");
    expect(concepts?.down).toBe("./sql/004-concepts.down.sql");
    const widgets = manifest.migrations.find((migration) => migration.version === "1.4.0");
    expect(widgets).toBeDefined();
    expect(widgets?.up).toBe("./sql/005-widgets.sql");
    expect(widgets?.down).toBe("./sql/005-widgets.down.sql");
    const summary = manifest.migrations.find((migration) => migration.version === "1.5.0");
    expect(summary).toBeDefined();
    expect(summary?.up).toBe("./sql/006-summary.sql");
    expect(summary?.down).toBe("./sql/006-summary.down.sql");
    const demo = manifest.migrations.find((migration) => migration.version === "1.6.0");
    expect(demo).toBeDefined();
    expect(demo?.up).toBe("./sql/007-demo.sql");
    expect(demo?.down).toBe("./sql/007-demo.down.sql");
    expect(manifest.demo).toEqual({ seed_fn: "seed_demo", clear_fn: "clear_demo" });
    const icons = manifest.migrations.find((migration) => migration.version === "1.7.0");
    expect(icons).toBeDefined();
    expect(icons?.up).toBe("./sql/008-category-icons.sql");
    expect(icons?.down).toBe("./sql/008-category-icons.down.sql");
    const palette = manifest.migrations.find((migration) => migration.version === "1.8.0");
    expect(palette).toBeDefined();
    expect(palette?.up).toBe("./sql/009-category-palette.sql");
    expect(palette?.down).toBe("./sql/009-category-palette.down.sql");
    const budgets = manifest.migrations.find((migration) => migration.version === "1.9.0");
    expect(budgets).toBeDefined();
    expect(budgets?.up).toBe("./sql/010-budgets.sql");
    expect(budgets?.down).toBe("./sql/010-budgets.down.sql");
    const recurring = manifest.migrations.find((migration) => migration.version === "1.10.0");
    expect(recurring).toBeDefined();
    expect(recurring?.up).toBe("./sql/011-recurring.sql");
    expect(recurring?.down).toBe("./sql/011-recurring.down.sql");
    const reminders = manifest.migrations.find((migration) => migration.version === "1.11.0");
    expect(reminders).toBeDefined();
    expect(reminders?.up).toBe("./sql/012-statement-reminders.sql");
    expect(reminders?.down).toBe("./sql/012-statement-reminders.down.sql");
    const scopedWidget = manifest.migrations.find((migration) => migration.version === "1.12.0");
    expect(scopedWidget).toBeDefined();
    expect(scopedWidget?.up).toBe("./sql/013-widget-summary-group.sql");
    expect(scopedWidget?.down).toBe("./sql/013-widget-summary-group.down.sql");
    const shopping = manifest.migrations.find((migration) => migration.version === "1.13.0");
    expect(shopping).toBeDefined();
    expect(shopping?.up).toBe("./sql/014-shopping-categories.sql");
    expect(shopping?.down).toBe("./sql/014-shopping-categories.down.sql");
    const transfers = manifest.migrations.find((migration) => migration.version === "1.14.0");
    expect(transfers).toBeDefined();
    expect(transfers?.up).toBe("./sql/015-other-transfers.sql");
    expect(transfers?.down).toBe("./sql/015-other-transfers.down.sql");
    for (const migration of manifest.migrations) {
      expect(sha(migration.up), `${migration.version} up`).toBe(migration.digest);
      expect(sha(migration.down), `${migration.version} down`).toBe(migration.down_digest);
    }
  });

  it("keeps the applied 001, 008 and 009 migrations byte-identical to their frozen digests", () => {
    expect(sha("./sql/001-init.sql")).toBe(
      "sha256:ad811abc2f9f9e87bc69147798df0f7311930b8a86a2c169e51344ceb1e7fb7c",
    );
    expect(sha("./sql/001-init.down.sql")).toBe(
      "sha256:6e5f5bb5039c43d86b585f38b6025af86f69722cf3c1b084424ae72e5bb563e9",
    );
    expect(sha("./sql/008-category-icons.sql")).toBe(
      "sha256:71971b74a4f225a50a66fdcc85721288475212ef776c731bdade024dd99539ab",
    );
    expect(sha("./sql/008-category-icons.down.sql")).toBe(
      "sha256:51e6a0e8af50c70a19c7aeea6aac5c4f395c7d9a0527750dcdf437ec584a924d",
    );
    expect(sha("./sql/009-category-palette.sql")).toBe(
      "sha256:b414d047acc41f892ba3f8939dac5dc966f81cfc122e0812f5128cca75ff015c",
    );
    expect(sha("./sql/009-category-palette.down.sql")).toBe(
      "sha256:0ea5ad2e83204fda2333d47caeb3dbec84928608c84e0a347d8b093d044a6496",
    );
  });

  it("keeps every SQL file within what the installer allows", async () => {
    for (const migration of manifest.migrations) {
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

  it("declares the settings block and pages the spec lists, with their files", () => {
    expect(manifest.settings.map((group) => group.category)).toEqual(["finances"]);
    expect(manifest.settings[0]!.settings.map((setting) => setting.key)).toEqual([
      "default_currency",
      "ocr_enabled",
      "max_file_mb",
      "max_pages",
      "ai",
      "statement_reminder_enabled",
      "statement_reminder_days",
    ]);
    expect(manifest.admin_pages.map((page) => page.route)).toEqual([
      "overview",
      "movements",
      "report",
      "budgets",
      "recurring",
      "import",
      "imports",
      "bank-accounts",
      "members",
      "rules",
      "envelopes",
      "categories",
    ]);
    for (const page of manifest.admin_pages) {
      const file = resolve(ROOT, "admin", page.route, "page.tsx");
      expect(existsSync(file), file).toBe(true);
      expect(statSync(file).size).toBeGreaterThan(0);
    }
  });

  it("declares the statement reminder settings and job with a bounded day", () => {
    const parsed = validateManifest(JSON.parse(raw));
    const byKey = new Map(
      parsed.settings[0]!.settings.map((setting) => [setting.key, setting]),
    );
    expect(byKey.get("statement_reminder_enabled")).toMatchObject({
      type: "bool",
      default: true,
    });
    expect(byKey.get("statement_reminder_days")).toMatchObject({
      type: "int",
      min: 1,
      max: 31,
      default: 14,
    });
    expect(parsed.jobs).toEqual([
      {
        key: "statement_reminders",
        schedule: "*/30 * * * *",
        fn: "job_statement_reminders",
        timeout_seconds: 30,
      },
    ]);
    const base = JSON.parse(raw) as Record<string, unknown>;
    const withDays = (overrides: Record<string, unknown>) => {
      const copy = structuredClone(base);
      const group = (copy.settings as { settings: Record<string, unknown>[] }[])[0]!;
      group.settings = group.settings.map((setting) =>
        setting.key === "statement_reminder_days" ? { ...setting, ...overrides } : setting,
      );
      return validateManifest(copy);
    };
    expect(() => withDays({ default: 0 })).toThrow();
    expect(() => withDays({ default: 32 })).toThrow();
    expect(() => withDays({ min: 20 })).toThrow();
    expect(() => withDays({ max: 10 })).toThrow();
  });

  it("offers no app action from the global + button", () => {
    const parsed = validateManifest(JSON.parse(raw));
    expect(parsed.app_actions).toEqual([]);
    expect(raw).not.toContain("finances_import");
  });

  it("declares the three read-only finances_ MCP tools with finances:read", () => {
    expect(manifest.mcp_tools.map((tool) => tool.name)).toEqual([
      "finances_list_accounts",
      "finances_list_movements",
      "finances_report",
    ]);
    for (const tool of manifest.mcp_tools) {
      expect(tool.kind).toBe("read");
      expect(tool.audience).toBe("user");
      expect(tool.exposure).toBe("default");
      expect(tool.scopes).toEqual(["finances:read"]);
    }
    expect(manifest.mcp.questions).toHaveLength(5);
  });

  it("documents every capability in its file", async () => {
    for (const [capability, file] of Object.entries(manifest.docs)) {
      const path = resolve(ROOT, file);
      expect(existsSync(path), `${capability}: ${file}`).toBe(true);
      expect(statSync(path).size).toBeGreaterThan(0);
    }
    const api = await readFile(resolve(ROOT, manifest.docs.api!), "utf8");
    for (const scope of manifest.scopes) expect(api).toContain(scope);
    const mcp = await readFile(resolve(ROOT, manifest.docs.mcp!), "utf8");
    for (const tool of manifest.mcp_tools) expect(mcp).toContain(tool.name);
    const settings = await readFile(resolve(ROOT, manifest.docs.settings!), "utf8");
    for (const group of manifest.settings) {
      for (const setting of group.settings) expect(settings).toContain(setting.key);
    }
  });

  it("ships the nine locales with the module name translated", () => {
    expect([...manifest.i18n].sort()).toEqual([...LOCALES].sort());
    for (const locale of manifest.i18n) {
      const path = resolve(ROOT, "locales", `${locale}.json`);
      expect(existsSync(path), locale).toBe(true);
      const copy = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
      for (const value of Object.values(copy)) expect(typeof value).toBe("string");
      expect(typeof copy.Finances).toBe("string");
    }
    const files = readdirSync(resolve(ROOT, "locales")).filter((name) => name.endsWith(".json"));
    expect(files.sort()).toEqual([...LOCALES].map((locale) => `${locale}.json`).sort());
  });
});
