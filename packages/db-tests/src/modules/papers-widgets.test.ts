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

/** Documents 1.6.0 owner-only widgets: every count belongs to one user. */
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

describe("documents dashboard widgets (owner-only since 1.6.0)", () => {
  it("counts only the caller's own documents in the 60-day window, in progress and expired for the panel metric", async () => {
    await inRollback(async (c) => {
      const manifest = await install(c);
      expect(manifest.version).toBe("1.6.1");
      expect(manifest.dashboard_widgets.map((entry: { key: string }) => entry.key)).toEqual([
        "papers.summary",
        "papers.metric",
      ]);
      const up = await readFile(resolve(ROOT, "sql/007-owner-only.sql"), "utf8");
      expect(up).toContain("where d.owner_id = uid");
      expect(up).not.toContain("d.visibility = 'household'");
      const down = await readFile(resolve(ROOT, "sql/007-owner-only.down.sql"), "utf8");
      expect(down).toContain("d.visibility = 'household'");
      expect(down).toContain("h.user_id = uid");

      const ana = await session(c, "user", "ana");
      const luis = await session(c, "user", "luis");
      const { rows: holders } = await query(
        c,
        `insert into module_papers.paper_holders (display_name, user_id, owner_id, created_by)
         values ('Ana', $1, $1, $1), ('Luis', $2, $2, $2)
         returning id, display_name`,
        [ana.userId, luis.userId],
      );
      const anaHolder = String(holders.find((h) => h.display_name === "Ana")!.id);
      const luisHolder = String(holders.find((h) => h.display_name === "Luis")!.id);
      await query(
        c,
        `insert into module_papers.papers
           (holder_id, category_key, expires_on, state, owner_id, created_by)
         values
           ($1, 'personal.dni', current_date + 5, 'pending', $2, $2),
           ($1, 'personal.passport', current_date + 60, 'in_progress', $2, $2),
           ($1, 'personal.driving_licence', current_date + 61, 'pending', $2, $2),
           ($1, 'vehicle.insurance', current_date - 1, 'pending', $2, $2),
           ($1, 'home.lease', null, 'pending', $2, $2)`,
        [anaHolder, ana.userId],
      );
      // Archived documents never count.
      await query(
        c,
        `insert into module_papers.papers
           (holder_id, category_key, expires_on, state, owner_id, created_by, archived_at)
         values ($1, 'home.insurance', current_date + 5, 'pending', $2, $2, now())`,
        [anaHolder, ana.userId],
      );
      // Luis's documents must never leak into Ana's metric, even the active ones.
      await query(
        c,
        `insert into module_papers.papers
           (holder_id, category_key, expires_on, state, owner_id, created_by)
         values
           ($1, 'personal.passport', current_date + 10, 'in_progress', $2, $2),
           ($1, 'vehicle.insurance', current_date - 3, 'pending', $2, $2),
           ($1, 'home.lease', current_date + 80, 'pending', $2, $2)`,
        [luisHolder, luis.userId],
      );

      const anaData = await widget(c, "widget_metric", ana.userId);
      expect(anaData.value).toBe(2);
      expect(anaData.label).toBe("Renewals in window");
      expect(anaData.detail).toBe("In progress {in_progress} · Expired {expired}");
      expect(anaData.params).toEqual({ in_progress: 1, expired: 1 });

      // With no user context nothing is counted (never the whole instance).
      expect(await widget(c, "widget_metric", null)).toEqual({
        value: 0,
        label: "Renewals in window",
        detail: "In progress {in_progress} · Expired {expired}",
        params: { in_progress: 0, expired: 0 },
      });

      // Luis counts only his own three documents.
      const luisData = await widget(c, "widget_metric", luis.userId);
      expect(luisData.value).toBe(1);
      expect(luisData.params).toEqual({ in_progress: 1, expired: 1 });

      const other = await session(c, "user", "other");
      expect(await widget(c, "widget_metric", other.userId)).toMatchObject({
        value: 0,
        params: { in_progress: 0, expired: 0 },
      });
    });
  });

  it("returns the next renewal only among the caller's own documents for the app summary", async () => {
    await inRollback(async (c) => {
      await install(c);
      const ana = await session(c, "user", "ana");
      const luis = await session(c, "user", "luis");
      const { rows: holders } = await query(
        c,
        `insert into module_papers.paper_holders (display_name, user_id, owner_id, created_by)
         values ('Ana', $1, $1, $1), ('Luis', $2, $2, $2)
         returning id, display_name`,
        [ana.userId, luis.userId],
      );
      const anaHolder = String(holders.find((h) => h.display_name === "Ana")!.id);
      const luisHolder = String(holders.find((h) => h.display_name === "Luis")!.id);
      await query(
        c,
        `insert into module_papers.papers
           (holder_id, category_key, expires_on, owner_id, created_by)
         values
           ($1, 'personal.dni', current_date + 12, $3, $3),
           ($1, 'personal.passport', current_date + 4, $3, $3),
           ($2, 'vehicle.insurance', current_date + 2, $4, $4),
           ($1, 'home.lease', current_date - 3, $3, $3)`,
        [anaHolder, luisHolder, ana.userId, luis.userId],
      );

      const anaSummary = await widget(c, "widget_summary", ana.userId);
      expect(anaSummary).toEqual({ value: 4, label: "Next renewal", detail: "Passport" });

      // Luis sees only his own car policy, never Ana's closer passport.
      const luisSummary = await widget(c, "widget_summary", luis.userId);
      expect(luisSummary).toEqual({ value: 2, label: "Next renewal", detail: "Vehicle insurance" });

      const other = await session(c, "user", "other");
      expect(await widget(c, "widget_summary", other.userId)).toEqual({
        value: 0,
        label: "No expiry date",
      });
      expect(await widget(c, "widget_summary", null)).toEqual({
        value: 0,
        label: "No expiry date",
      });
    });
  });

  it("seeds and clears demo data per owner without touching real users' documents", async () => {
    await inRollback(async (c) => {
      await install(c);
      const ana = await session(c, "user", "ana");
      const luis = await session(c, "user", "luis");
      const marta = await session(c, "user", "marta");
      const real = await session(c, "user", "real");
      const { rows: realHolders } = await query(
        c,
        `insert into module_papers.paper_holders (display_name, owner_id, created_by)
         values ('Real holder', $1, $1) returning id`,
        [real.userId],
      );
      const { rows: realDocs } = await query(
        c,
        `insert into module_papers.papers
           (holder_id, category_key, subject, owner_id, created_by)
         values ($1, 'personal.dni', 'Demo · Identity card', $2, $2)
         returning id`,
        [realHolders[0]!.id, real.userId],
      );
      const ids = {
        users: [{ id: ana.userId }, { id: luis.userId }, { id: marta.userId }],
      };
      const { rows: seeded } = await query(
        c,
        "select module_papers.seed_demo($1::jsonb) as result",
        [JSON.stringify(ids)],
      );
      expect(seeded[0]!.result).toEqual({ documents: 3, holders: 3, renewals: 1 });
      const { rows: second } = await query(
        c,
        "select module_papers.seed_demo($1::jsonb) as result",
        [JSON.stringify(ids)],
      );
      expect(second[0]!.result).toEqual({ documents: 0, holders: 0, renewals: 0 });

      // Each demo user owns exactly one holder and one document.
      for (const [user, label] of [
        [ana, "Identity card"],
        [luis, "Vehicle inspection"],
        [marta, "Travel insurance"],
      ] as const) {
        const { rows: docs } = await query(
          c,
          `select subject from module_papers.papers where owner_id = $1`,
          [user.userId],
        );
        expect(docs.map((row) => row.subject)).toEqual([`Demo · ${label}`]);
        const { rows: holders } = await query(
          c,
          `select count(*)::int as total from module_papers.paper_holders where owner_id = $1`,
          [user.userId],
        );
        expect(holders[0]!.total).toBe(1);
      }

      const { rows: cleared } = await query(c, "select module_papers.clear_demo() as result");
      expect(cleared[0]!.result).toEqual({ documents: 3, holders: 3 });
      // The real user's row with the same fixed subject survives the demo clear.
      const { rows: realAfter } = await query(
        c,
        "select id from module_papers.papers where id = $1",
        [realDocs[0]!.id],
      );
      expect(realAfter).toHaveLength(1);
    });
  });
});
