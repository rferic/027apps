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

/** Documents 1.3.0 widgets, with the 1.4.0 visibility-filtered panel metric. */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../papers");
const email = (name: string) => `documents-widgets-${name}-${Date.now()}-${Math.random()}@test.local`;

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
  name: string = role,
): Promise<Caller & { kind: "session"; email: string }> {
  const address = email(name);
  const { id } = await createTestUser(c, { email: address, role });
  return { kind: "session", userId: id, role, email: address };
}

async function install(c: ClientBase) {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
  const admin = await session(c, "admin", "root");
  const superAdmin = await session(c, "super_admin", "super");
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'papers'",
  );
  if (installed[0]) {
    await uninstallModule(moduleDeps(c), { ...superAdmin }, "papers", manifest, true);
  }
  await installModule(moduleDeps(c), admin, manifest);
  await activateModule(moduleDeps(c), admin, "papers");
  return manifest;
}

async function widget(c: ClientBase, fn: "widget_metric" | "widget_summary", uid: string | null) {
  const { rows } = await query(c, `select module_papers.${fn}($1::uuid) as data`, [uid]);
  return rows[0]!.data as Record<string, unknown>;
}

describe("documents dashboard widgets (1.3.0)", () => {
  it("declares the panel and app widgets in the manifest with their 1.3.0 functions", async () => {
    const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
    expect(manifest.version).toBe("1.5.0");
    expect(manifest.dashboard_widgets.map((entry: { key: string }) => entry.key)).toEqual([
      "papers.summary",
      "papers.metric",
    ]);
    const down = await readFile(resolve(ROOT, "sql/004-widgets.down.sql"), "utf8");
    expect(down).toContain("drop function if exists widget_summary(uuid);");
    expect(down).toContain("drop function if exists widget_metric(uuid);");
  });

  it("counts visible documents only in the 60-day window, in progress and expired for the panel metric", async () => {
    await inRollback(async (c) => {
      await install(c);
      const ana = await session(c, "user", "ana");
      const luis = await session(c, "user", "luis");
      const { rows: holders } = await query(
        c,
        `insert into module_papers.paper_holders (display_name, user_id)
         values ('Ana', $1), ('Luis', $2)
         returning id, display_name`,
        [ana.userId, luis.userId],
      );
      const anaHolder = String(holders.find((h) => h.display_name === "Ana")!.id);
      const luisHolder = String(holders.find((h) => h.display_name === "Luis")!.id);
      await query(
        c,
        `insert into module_papers.papers
           (holder_id, category_key, expires_on, state, visibility)
         values
           ($1, 'personal.dni', current_date + 5, 'pending', 'household'),
           ($1, 'personal.passport', current_date + 60, 'in_progress', 'household'),
           ($1, 'personal.driving_licence', current_date + 61, 'pending', 'household'),
           ($1, 'vehicle.insurance', current_date - 1, 'pending', 'household'),
           ($1, 'home.lease', null, 'pending', 'household')`,
        [anaHolder],
      );
      // Archived documents never count.
      await query(
        c,
        `insert into module_papers.papers
           (holder_id, category_key, expires_on, state, visibility, archived_at)
         values ($1, 'home.insurance', current_date + 5, 'pending', 'household', now())`,
        [anaHolder],
      );
      // Luis's private documents must not leak into Ana's (or the panel's) metric.
      await query(
        c,
        `insert into module_papers.papers
           (holder_id, category_key, expires_on, state, visibility)
         values
           ($1, 'personal.passport', current_date + 10, 'in_progress', 'private'),
           ($1, 'vehicle.insurance', current_date - 3, 'pending', 'private'),
           ($1, 'home.lease', current_date + 80, 'pending', 'private')`,
        [luisHolder],
      );

      const anaData = await widget(c, "widget_metric", ana.userId);
      expect(anaData.value).toBe(2);
      expect(anaData.label).toBe("Renewals in window");
      expect(anaData.detail).toBe("In progress {in_progress} · Expired {expired}");
      expect(anaData.params).toEqual({ in_progress: 1, expired: 1 });

      // The same visibility rule holds with no user context (service caller).
      expect(await widget(c, "widget_metric", null)).toEqual(anaData);

      // Luis sees the household documents plus his own three private ones.
      const luisData = await widget(c, "widget_metric", luis.userId);
      expect(luisData.value).toBe(3);
      expect(luisData.params).toEqual({ in_progress: 2, expired: 2 });
    });
  });

  it("returns the next visible renewal and days left for the app summary", async () => {
    await inRollback(async (c) => {
      await install(c);
      const ana = await session(c, "user", "ana");
      const luis = await session(c, "user", "luis");
      const { rows: holders } = await query(
        c,
        `insert into module_papers.paper_holders (display_name, user_id)
         values ('Ana', $1), ('Luis', $2)
         returning id, display_name`,
        [ana.userId, luis.userId],
      );
      const anaHolder = String(holders.find((h) => h.display_name === "Ana")!.id);
      const luisHolder = String(holders.find((h) => h.display_name === "Luis")!.id);
      await query(
        c,
        `insert into module_papers.papers
           (holder_id, category_key, expires_on, visibility)
         values
           ($1, 'personal.dni', current_date + 12, 'household'),
           ($1, 'personal.passport', current_date + 4, 'private'),
           ($2, 'vehicle.insurance', current_date + 2, 'private'),
           ($1, 'home.lease', current_date - 3, 'household')`,
        [anaHolder, luisHolder],
      );

      const anaSummary = await widget(c, "widget_summary", ana.userId);
      expect(anaSummary).toEqual({ value: 4, label: "Next renewal", detail: "Passport" });

      // Luis sees the household DNI (12 days) and his own private car policy (2).
      const luisSummary = await widget(c, "widget_summary", luis.userId);
      expect(luisSummary).toEqual({
        value: 2,
        label: "Next renewal",
        detail: "Vehicle insurance",
      });

      const other = await session(c, "user", "other");
      const otherSummary = await widget(c, "widget_summary", other.userId);
      expect(otherSummary).toEqual({ value: 12, label: "Next renewal", detail: "Identity card" });
    });
  });
});
