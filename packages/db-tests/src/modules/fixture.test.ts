import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, impersonate, query, withClient } from "../pg.js";
import {
  activateModule,
  grantUserModule,
  installModule,
  moduleScopesForCaller,
  uninstallModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import { getDashboardWidgets } from "@027apps/core/modules/widgets.js";
import { seedDemo, type DemoDeps } from "@027apps/core/demo/service.js";
import type { Caller } from "@027apps/core/api/types.js";

/** The real package on disk, not an inline manifest: digests, docs and guard included. */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../fixture");

const email = (name: string) => `fixture-${name}-${Date.now()}-${Math.random()}@test.local`;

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
      await c.query("savepoint module_install");
      try {
        const result = await fn(db);
        await c.query("release savepoint module_install");
        return result;
      } catch (error) {
        await c.query("rollback to savepoint module_install");
        throw error;
      }
    },
    moduleRoot: () => ROOT,
    readFile: (path) => readFile(path, "utf8"),
  };
}

function demoDeps(c: ClientBase): DemoDeps {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  return {
    db,
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => {
      await c.query("savepoint demo_op");
      try {
        const result = await fn(db);
        await c.query("release savepoint demo_op");
        return result;
      } catch (error) {
        await c.query("rollback to savepoint demo_op");
        throw error;
      }
    },
    auth: {
      async createUser(email) {
        const id = randomUUID();
        await c.query(
          `insert into auth.users (id, instance_id, email, encrypted_password, email_confirmed_at,
                                   raw_app_meta_data, raw_user_meta_data, aud, role)
           values ($1, '00000000-0000-0000-0000-000000000000', $2, 'x', now(),
                   '{"provider":"email","providers":["email"]}', '{}', 'authenticated', 'authenticated')`,
          [id, email],
        );
        return { userId: id };
      },
      async deleteUser(userId) {
        await c.query("delete from auth.users where id = $1", [userId]);
      },
    },
  };
}

async function session(
  c: ClientBase,
  role: "super_admin" | "admin" | "user",
): Promise<Caller & { kind: "session" }> {
  const { id } = await createTestUser(c, { email: email(role), role });
  return { kind: "session", userId: id, role };
}

describe("fixture package", () => {
  it("installs from disk, isolates notes per user and uninstalls", async () => {
    await inRollback(async (c) => {
      const admin = await session(c, "admin");
      const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));

      // The developer may have the Demo installed in their local instance: this
      // test needs a clean slate, and the surrounding transaction restores it.
      const { rows: installed } = await query(
        c,
        "select state from public.module_registry where key = 'fixture'",
      );
      if (installed[0]) {
        const superAdmin = await session(c, "super_admin");
        await uninstallModule(deps(c), superAdmin, "fixture", manifest, true);
      }

      await installModule(deps(c), admin, manifest);
      await activateModule(deps(c), admin, "fixture");

      const ana = await session(c, "user");
      const luis = await session(c, "user");

      expect(await moduleScopesForCaller(deps(c), ana, "fixture")).toBeNull();
      await grantUserModule(deps(c), admin, ana.userId, "fixture");
      expect(await moduleScopesForCaller(deps(c), ana, "fixture")).toEqual([
        "notes:read",
        "notes:write",
      ]);

      // The package's `locales/es.json` lands in `translations` as module copy.
      const { rows: copy } = await query(
        c,
        `select translated_text from public.translations
          where source = 'module:fixture' and locale = 'es' and text_en = 'Slider limit'`,
      );
      expect(copy[0]?.translated_text).toBe("Límite del deslizador");

      await impersonate(c, ana.userId);
      await query(c, "insert into module_fixture.notes (user_id, body) values ($1, 'ana')", [
        ana.userId,
      ]);
      expect((await query(c, "select body from module_fixture.notes")).rows).toHaveLength(1);

      await impersonate(c, luis.userId);
      expect((await query(c, "select body from module_fixture.notes")).rows).toHaveLength(0);

      await c.query("reset role");

      // 1.3.0 adds a widget: the manifest, the registry and the function agree.
      expect(await getDashboardWidgets(deps(c), ana, "panel")).toEqual([
        {
          key: "fixture.notes",
          type: "metric",
          surface: "panel",
          title: "Your notes",
          icon: "note",
          order: 90,
          module_key: "fixture",
          data: { value: 1, label: "notes", detail: "owned by you" },
        },
      ]);

      const superAdmin = await session(c, "super_admin");
      await uninstallModule(deps(c), superAdmin, "fixture", manifest, true);
      const { rows } = await query(c, "select 1 from pg_namespace where nspname = 'module_fixture'");
      expect(rows).toHaveLength(0);
      const { rows: leftovers } = await query(
        c,
        "select 1 from public.translations where source = 'module:fixture'",
      );
      expect(leftovers).toHaveLength(0);
    });
  });

  it("enables RLS on every table, including the service-only job_log (F-12)", async () => {
    await inRollback(async (c) => {
      const admin = await session(c, "admin");
      const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
      const { rows: installed } = await query(
        c,
        "select state from public.module_registry where key = 'fixture'",
      );
      if (installed[0]) {
        await uninstallModule(deps(c), await session(c, "super_admin"), "fixture", manifest, true);
      }
      await installModule(deps(c), admin, manifest);
      await activateModule(deps(c), admin, "fixture");

      const { rows: tables } = await query(
        c,
        `select c.relname, c.relrowsecurity
           from pg_class c
           join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'module_fixture'
            and c.relkind = 'r'`,
      );
      expect(tables.length).toBeGreaterThan(0);
      for (const table of tables) {
        expect(String(table.relname)).toBeTruthy();
        expect(table.relrowsecurity).toBe(true);
      }
    });
  });

  it("seeds its demo hooks and clears them before the schema goes", async () => {
    await inRollback(async (c) => {
      const admin = await session(c, "admin");
      const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
      const { rows: installed } = await query(
        c,
        "select state from public.module_registry where key = 'fixture'",
      );
      if (installed[0]) {
        await uninstallModule(deps(c), await session(c, "super_admin"), "fixture", manifest, true);
      }

      await installModule(deps(c), admin, manifest);
      await activateModule(deps(c), admin, "fixture");
      await query(
        c,
        `insert into public.settings (category_key, key, label, value, is_secret, is_public, mcp_access, sort_order)
         values ('instance', 'demo.enabled', 'Demo data', 'true', false, false, 'none', 30)
         on conflict (category_key, key) do update set value = 'true'`,
      );

      // Other modules with demo hooks may be installed on this database (the
      // owner's local instance has OweNo): assert on fixture, not on "only".
      const first = await seedDemo(demoDeps(c));
      expect(first.modules.filter((module) => module.module_key === "fixture")).toEqual([
        { module_key: "fixture", result: { notes: 1 } },
      ]);
      const second = await seedDemo(demoDeps(c));
      expect(second.modules.filter((module) => module.module_key === "fixture")).toEqual([
        { module_key: "fixture", result: { notes: 0 } },
      ]);

      // Uninstall calls `clear_demo` before dropping the schema.
      const statements: string[] = [];
      const inner = deps(c);
      const recording: ModulesDeps = {
        ...inner,
        db: {
          query: (sql: string, params?: unknown[]) => {
            statements.push(sql);
            return inner.db.query(sql, params ?? []);
          },
        },
        withTransaction: async <T,>(fn: (tx: typeof inner.db) => Promise<T>): Promise<T> =>
          inner.withTransaction!(async () => fn(recording.db)),
      };
      await uninstallModule(recording, await session(c, "super_admin"), "fixture", manifest, true);
      const clearAt = statements.findIndex((sql) => sql.includes("clear_demo"));
      const dropAt = statements.findIndex((sql) => sql.includes("drop schema"));
      expect(clearAt).toBeGreaterThanOrEqual(0);
      expect(dropAt).toBeGreaterThan(clearAt);
    });
  });
});
