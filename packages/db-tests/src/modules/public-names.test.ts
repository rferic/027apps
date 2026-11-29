import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, query, withClient } from "../pg.js";
import {
  activateModule,
  getModule,
  installModule,
  updateModule,
  upgradeModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import { sha256 } from "@027apps/core/modules/manifest.js";
import type { Caller } from "@027apps/core/api/types.js";

const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];
const UP1 = "create table items (id uuid primary key default gen_random_uuid(), name text not null);";
const DOWN1 = "drop table if exists items;";
const UP2 = "alter table items add column note text;";
const DOWN2 = "alter table items drop column note;";

const email = (name: string) => `pn-${name}-${Date.now()}-${Math.random()}@test.local`;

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

function deps(c: ClientBase): ModulesDeps {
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
    moduleRoot: (key) => `/modules/${key}`,
    readFile: async (path) => {
      if (path.endsWith(".svg")) {
        return '<svg xmlns="http://www.w3.org/2000/svg" fill="currentColor"></svg>';
      }
      return "# Module";
    },
  };
}

function manifest(overrides: Record<string, unknown> = {}) {
  return {
    key: "demo-module",
    name: "Demo",
    branding: { description: "Demo", icon: "assets/icon.svg", color: "teal" },
    version: "1.0.0",
    contract: 1,
    is_public: false,
    migrations: [
      { version: "1.0.0", up: UP1, down: DOWN1, digest: sha256(UP1), down_digest: sha256(DOWN1) },
    ],
    settings: [],
    i18n: ["en"],
    scopes: [],
    mcp_tools: [],
    channels: [],
    events: [],
    admin_pages: [],
    dashboard_widgets: [],
    docs: { readme: "README.md" },
    ...overrides,
  };
}

async function session(c: ClientBase): Promise<Caller & { kind: "session" }> {
  const { id } = await createTestUser(c, { email: email("admin"), role: "admin" });
  return { kind: "session", userId: id, role: "admin" };
}

/** The committed Core migration, so the copy is proven by its own SQL. */
const MIGRATION = readFileSync(
  new URL("../../../../supabase/migrations/0042_module_public_names.sql", import.meta.url),
  "utf8",
);

describe("module public names", () => {
  it("copies the single name of #169 into the nine languages and drops the column", async () => {
    await inRollback(async (c) => {
      // The state #169 left behind: a single `public_name`, no per-language map.
      await c.query("alter table public.module_registry drop column public_names");
      await c.query("alter table public.module_registry add column public_name text");
      await query(
        c,
        `insert into public.module_registry (key, name, version, state, manifest_digest, public_name)
         values ('legacy-renamed', 'Legacy', '1.0.0', 'installed', $1, '  Deudas  ')`,
        [`sha256:${"a".repeat(64)}`],
      );

      await c.query(MIGRATION);

      const { rows } = await query(
        c,
        "select public_names from public.module_registry where key = 'legacy-renamed'",
      );
      const expected = Object.fromEntries(LOCALES.map((locale) => [locale, "Deudas"]));
      expect(rows).toEqual([{ public_names: expected }]);

      const { rows: columns } = await query(
        c,
        "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'module_registry'",
      );
      expect(columns.map((row) => row.column_name)).not.toContain("public_name");
    });
  });

  it("fixes one language, resolves it, and leaves the others on the factory name", async () => {
    await inRollback(async (c) => {
      const admin = await session(c);
      await installModule(deps(c), admin, manifest());

      const updated = await updateModule(deps(c), admin, "demo-module", {
        public_names: { es: "  Demostración  " },
      });
      expect(updated.public_names).toEqual({ es: "Demostración" });

      const es = await getModule(deps(c), admin, "demo-module", "es");
      expect(es.name).toBe("Demostración");
      expect(es.default_name).toBe("Demo");
      const en = await getModule(deps(c), admin, "demo-module", "en");
      expect(en.name).toBe("Demo");

      // A blank value returns only that language to the manifest's name.
      const cleared = await updateModule(deps(c), admin, "demo-module", {
        public_names: { es: "" },
      });
      expect(cleared.public_names).toEqual({});
      expect(cleared.name).toBe("Demo");
    });
  });

  it("keeps the map across an upgrade", async () => {
    await inRollback(async (c) => {
      const admin = await session(c);
      await installModule(deps(c), admin, manifest());
      await activateModule(deps(c), admin, "demo-module");
      await updateModule(deps(c), admin, "demo-module", { public_names: { ca: "Demostració" } });

      const upgraded = await upgradeModule(
        deps(c),
        admin,
        "demo-module",
        manifest({
          version: "1.1.0",
          migrations: [
            { version: "1.0.0", up: UP1, down: DOWN1, digest: sha256(UP1), down_digest: sha256(DOWN1) },
            { version: "1.1.0", up: UP2, down: DOWN2, digest: sha256(UP2), down_digest: sha256(DOWN2) },
          ],
        }),
      );

      expect(upgraded.version).toBe("1.1.0");
      expect(upgraded.public_names).toEqual({ ca: "Demostració" });
      const ca = await getModule(deps(c), admin, "demo-module", "ca");
      expect(ca.name).toBe("Demostració");
    });
  });
});
