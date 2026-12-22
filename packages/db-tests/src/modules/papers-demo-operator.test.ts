import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, impersonate, query, withClient } from "../pg.js";
import {
  activateModule,
  installModule,
  uninstallModule,
  upgradeModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import type { Caller } from "@027apps/core/api/types.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { clearDemo, seedDemo, type DemoDeps } from "@027apps/core/demo/service.js";
import { listDocumentSummaries } from "@027apps/papers/service.js";

/** Papers 1.7.0: holder-less demo documents owned by the installing operator. */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../papers");
const email = (name: string) => `documents-demo-${name}-${Date.now()}-${Math.random()}@test.local`;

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
): Promise<Caller & { kind: "session"; userId: string; email: string }> {
  const address = email(name);
  const { id } = await createTestUser(c, { email: address, role });
  return { kind: "session", userId: id, role, email: address };
}

function documentsDeps(c: ClientBase) {
  const db: QueryClient = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  let savepoints = 0;
  return {
    db,
    withTransaction: async <T,>(fn: (tx: QueryClient) => Promise<T>): Promise<T> => {
      const name = `papers_demo_${++savepoints}`;
      await c.query(`savepoint ${name}`);
      try {
        const result = await fn(db);
        await c.query(`release savepoint ${name}`);
        return result;
      } catch (error) {
        await c.query(`rollback to savepoint ${name}`);
        throw error;
      }
    },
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
      async createUser(userEmail) {
        const id = crypto.randomUUID();
        await c.query(
          `insert into auth.users (id, instance_id, email, encrypted_password, email_confirmed_at,
                                   raw_app_meta_data, raw_user_meta_data, aud, role)
           values ($1, '00000000-0000-0000-0000-000000000000', $2, 'x', now(),
                   '{"provider":"email","providers":["email"]}', '{}', 'authenticated', 'authenticated')`,
          [id, userEmail],
        );
        return { userId: id };
      },
      async deleteUser(userId) {
        await c.query("delete from auth.users where id = $1", [userId]);
      },
    },
  };
}

async function enableDemo(c: ClientBase): Promise<void> {
  await c.query(
    `insert into public.settings (category_key, key, label, value, is_secret, is_public, mcp_access, sort_order)
     values ('instance', 'demo.enabled', 'Demo data', 'true'::jsonb, false, false, 'none', 30)
     on conflict (category_key, key) do update set value = excluded.value`,
  );
}

async function installLatest(c: ClientBase, manifest?: Record<string, unknown>) {
  const parsed = manifest ?? (JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8")) as Record<string, unknown>);
  const admin = await session(c, "admin", "root");
  const superAdmin = await session(c, "super_admin", "super");
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'papers'",
  );
  if (installed[0]) {
    await uninstallModule(moduleDeps(c), { ...superAdmin }, "papers", parsed, true);
  }
  await installModule(moduleDeps(c), admin, parsed);
  await activateModule(moduleDeps(c), admin, "papers");
  return { manifest: parsed, admin, superAdmin };
}

async function papersCounts(c: ClientBase) {
  const { rows } = await query(
    c,
    `select
       (select count(*)::int from module_papers.papers) as documents,
       (select count(*)::int from module_papers.paper_renewals) as renewals`,
  );
  return rows[0];
}

async function widget(c: ClientBase, fn: "widget_metric" | "widget_summary", uid: string | null) {
  const { rows } = await query(c, `select module_papers.${fn}($1::uuid) as data`, [uid]);
  return rows[0]!.data as Record<string, unknown>;
}

async function hasHoldersSchema(c: ClientBase): Promise<boolean> {
  const { rows } = await query(
    c,
    `select 1 from information_schema.tables
      where table_schema = 'module_papers' and table_name = 'paper_holders'`,
  );
  return rows.length > 0;
}

describe("Papers 1.7.0 operator-owned demo data", () => {
  it("seeds operator-owned demo papers visible only to the operator, repeats as a no-op and clears cleanly", async () => {
    await inRollback(async (c) => {
      await enableDemo(c);
      const { manifest, admin } = await installLatest(c);
      expect(manifest.version).toBe("1.8.0");
      const other = await session(c, "user", "other");
      const deps = demoDeps(c);
      const docsDeps = documentsDeps(c);

      const seeded = await seedDemo(deps, { operatorId: admin.userId });
      expect(seeded.seeded).toBe(true);
      expect(seeded.modules.find((entry) => entry.module_key === "papers")?.result).toEqual({
        documents: 3,
        renewals: 1,
      });

      // Ownership and authorship belong to the installing admin, without holders.
      const { rows: demoUsers } = await query(
        c,
        `select id, email from auth.users
          where email in ('demo.ana@example.test', 'demo.luis@example.test', 'demo.marta@example.test')`,
      );
      const demoId = (address: string) => String(demoUsers.find((row) => row.email === address)!.id);
      expect(await hasHoldersSchema(c)).toBe(false);

      const { rows: documents } = await query(
        c,
        `select title, subject, category_key, state, owner_id, created_by, updated_by,
                expires_on - current_date as days_left
           from module_papers.papers
          order by title`,
      );
      expect(documents).toEqual([
        {
          title: "Demo · Identity card",
          subject: null,
          category_key: "personal.dni",
          state: "pending",
          owner_id: admin.userId,
          created_by: admin.userId,
          updated_by: admin.userId,
          days_left: 45,
        },
        {
          title: "Demo · Travel insurance",
          subject: null,
          category_key: "travel.travel_insurance",
          state: "renewed",
          owner_id: admin.userId,
          created_by: admin.userId,
          updated_by: admin.userId,
          days_left: 200,
        },
        {
          title: "Demo · Vehicle inspection",
          subject: null,
          category_key: "vehicle.inspection",
          state: "pending",
          owner_id: admin.userId,
          created_by: admin.userId,
          updated_by: admin.userId,
          days_left: 12,
        },
      ]);
      const { rows: renewals } = await query(
        c,
        `select count(*)::int as total from module_papers.paper_renewals`,
      );
      expect(renewals).toEqual([{ total: 1 }]);

      // The operator sees the three documents in their own lists and widgets;
      // the demo accounts and any other user see none of them.
      expect(
        (await listDocumentSummaries(docsDeps, admin.userId)).map((row) => row.title).sort(),
      ).toEqual([
        "Demo · Identity card",
        "Demo · Travel insurance",
        "Demo · Vehicle inspection",
      ]);
      expect(await widget(c, "widget_summary", admin.userId)).toMatchObject({
        value: 12,
        label: "Next renewal",
        detail: "Demo · Vehicle inspection",
      });
      expect(await widget(c, "widget_metric", admin.userId)).toMatchObject({
        value: 2,
        params: { in_progress: 0, expired: 0 },
      });

      for (const outsider of [
        demoId("demo.ana@example.test"),
        demoId("demo.luis@example.test"),
        demoId("demo.marta@example.test"),
        other.userId,
      ]) {
        expect(await listDocumentSummaries(docsDeps, outsider)).toEqual([]);
        expect(await widget(c, "widget_summary", outsider)).toEqual({
          value: 0,
          label: "No expiry date",
        });
        expect(await widget(c, "widget_metric", outsider)).toMatchObject({
          value: 0,
          params: { in_progress: 0, expired: 0 },
        });
      }
      await impersonate(c, demoId("demo.ana@example.test"));
      expect((await query(c, "select id from module_papers.papers")).rows).toEqual([]);
      await c.query("reset role");

      // A repeated seed for the same operator is a no-op and keeps ownership.
      const again = await seedDemo(deps, { operatorId: admin.userId });
      expect(again.modules.find((entry) => entry.module_key === "papers")?.result).toEqual({
        documents: 0,
        renewals: 0,
      });
      expect(await papersCounts(c)).toEqual({ documents: 3, renewals: 1 });
      const { rows: ownersAfterRepeat } = await query(
        c,
        "select distinct owner_id from module_papers.papers",
      );
      expect(ownersAfterRepeat).toEqual([{ owner_id: admin.userId }]);

      // A real document with another title survives the demo clear.
      await query(
        c,
        `insert into module_papers.papers (category_key, title, owner_id, created_by)
         values ('other.other', 'Real document', $1, $1)`,
        [other.userId],
      );

      // Clearing removes the operator-owned demo rows by their fixed titles.
      const cleared = await clearDemo(deps);
      expect(cleared.seeded).toBe(false);
      expect(await papersCounts(c)).toEqual({ documents: 1, renewals: 0 });
      expect(
        (await query(c, "select title from module_papers.papers")).rows,
      ).toEqual([{ title: "Real document" }]);

      // Installing again under the operator works after the clear.
      const reinstalled = await seedDemo(deps, { operatorId: admin.userId });
      expect(reinstalled.modules.find((entry) => entry.module_key === "papers")?.result).toEqual({
        documents: 3,
        renewals: 1,
      });
      expect(await papersCounts(c)).toEqual({ documents: 4, renewals: 1 });
      const { rows: ownersAfterReinstall } = await query(
        c,
        `select owner_id, count(*)::int as total from module_papers.papers group by owner_id order by owner_id`,
      );
      expect(ownersAfterReinstall).toEqual(
        [
          { owner_id: admin.userId, total: 3 },
          { owner_id: other.userId, total: 1 },
        ].sort((a, b) => a.owner_id.localeCompare(b.owner_id)),
      );
    });
  });

  it("honours ids.operator_id when present and keeps the 1.6.0 demo-user fallback when absent", async () => {
    await inRollback(async (c) => {
      await installLatest(c);
      const ana = await session(c, "user", "ana-direct");
      const luis = await session(c, "user", "luis-direct");
      const marta = await session(c, "user", "marta-direct");
      const admin = await session(c, "admin", "operator-direct");
      const legacyIds = {
        category_id: null,
        invitation_id: null,
        users: [
          { email: "demo.ana@example.test", id: ana.userId },
          { email: "demo.luis@example.test", id: luis.userId },
          { email: "demo.marta@example.test", id: marta.userId },
        ],
      };

      // An old caller without operator_id keeps each demo user as owner.
      const { rows: legacyResult } = await query(
        c,
        "select module_papers.seed_demo($1::jsonb) as result",
        [JSON.stringify(legacyIds)],
      );
      expect(legacyResult[0]!.result).toEqual({ documents: 3, renewals: 1 });
      const { rows: legacyDocs } = await query(
        c,
        `select owner_id, created_by, updated_by from module_papers.papers order by owner_id`,
      );
      expect(legacyDocs).toEqual(
        [ana.userId, luis.userId, marta.userId]
          .sort()
          .map((id) => ({ owner_id: id, created_by: id, updated_by: id })),
      );
      await query(c, "select module_papers.clear_demo()");

      // With operator_id the three rows belong to the installing admin.
      const { rows: operatorResult } = await query(
        c,
        "select module_papers.seed_demo($1::jsonb) as result",
        [JSON.stringify({ ...legacyIds, operator_id: admin.userId })],
      );
      expect(operatorResult[0]!.result).toEqual({ documents: 3, renewals: 1 });
      const { rows: operatorOwners } = await query(
        c,
        "select distinct owner_id from module_papers.papers",
      );
      expect(operatorOwners).toEqual([{ owner_id: admin.userId }]);
      await query(c, "select module_papers.clear_demo()");
      expect(await papersCounts(c)).toEqual({ documents: 0, renewals: 0 });
    });
  });

  it("upgrades from the 1.6.0 demo rows, drops holders, keeps documents and re-owns after clear and reinstall", async () => {
    await inRollback(async (c) => {
      await enableDemo(c);
      const current = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8")) as {
        version: string;
        migrations: { version: string }[];
      };
      const previous = {
        ...current,
        version: "1.6.0",
        migrations: current.migrations.filter((migration) =>
          ["1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0", "1.5.0", "1.6.0"].includes(migration.version),
        ),
      };
      const { admin } = await installLatest(c, previous);
      const deps = demoDeps(c);
      const docsDeps = documentsDeps(c);

      // The old seed assigns each document and holder to a demo account.
      const oldSeed = await seedDemo(deps);
      expect(oldSeed.modules.find((entry) => entry.module_key === "papers")?.result).toEqual({
        documents: 3,
        holders: 3,
        renewals: 1,
      });
      const { rows: oldOwners } = await query(
        c,
        `select distinct d.owner_id
           from module_papers.papers d
           join module_papers.paper_holders h on h.id = d.holder_id
          where h.display_name in ('Ana Demo', 'Luis Demo', 'Marta Demo')`,
      );
      expect(oldOwners).toHaveLength(3);
      expect(oldOwners.map((row) => row.owner_id)).not.toContain(admin.userId);
      const { rows: beforeUpgrade } = await query(
        c,
        "select count(*)::int as total from module_papers.papers where owner_id = $1",
        [admin.userId],
      );
      expect(beforeUpgrade).toEqual([{ total: 0 }]);

      // Applying 1.7.0 drops holders and keeps the existing documents and owners.
      const manifest = current as Record<string, unknown>;
      const upgraded = await upgradeModule(moduleDeps(c), admin, "papers", manifest);
      expect(upgraded.version).toBe("1.8.0");
      expect(await hasHoldersSchema(c)).toBe(false);
      expect(await papersCounts(c)).toEqual({ documents: 3, renewals: 1 });
      expect(await listDocumentSummaries(docsDeps, admin.userId)).toEqual([]);

      // Clear removes the old demo-owned rows and installing again creates one
      // operator-owned set, with no orphans left behind.
      await clearDemo(deps);
      expect(await papersCounts(c)).toEqual({ documents: 0, renewals: 0 });
      const fresh = await seedDemo(deps, { operatorId: admin.userId });
      expect(fresh.modules.find((entry) => entry.module_key === "papers")?.result).toEqual({
        documents: 3,
        renewals: 1,
      });
      expect(await papersCounts(c)).toEqual({ documents: 3, renewals: 1 });
      const { rows: freshOwners } = await query(
        c,
        "select distinct owner_id from module_papers.papers",
      );
      expect(freshOwners).toEqual([{ owner_id: admin.userId }]);
      expect((await listDocumentSummaries(docsDeps, admin.userId)).map((row) => row.title).sort()).toEqual([
        "Demo · Identity card",
        "Demo · Travel insurance",
        "Demo · Vehicle inspection",
      ]);
    });
  });

  it("restores the holder demo hooks with the 1.7.0 down SQL and re-applies the holder-less 1.7.0 seed", async () => {
    await inRollback(async (c) => {
      await installLatest(c);
      const ana = await session(c, "user", "down-ana");
      const luis = await session(c, "user", "down-luis");
      const marta = await session(c, "user", "down-marta");
      const admin = await session(c, "admin", "down-operator");
      const ids = {
        users: [
          { email: "demo.ana@example.test", id: ana.userId },
          { email: "demo.luis@example.test", id: luis.userId },
          { email: "demo.marta@example.test", id: marta.userId },
        ],
        operator_id: admin.userId,
      };

      // 1.8.0 down restores the 1.7.0 demo bodies; 1.7.0 down restores 1.6.1
      // holders and seed; 1.6.1 down restores the 1.6.0 demo-user ownership fallback.
      await c.query("set local search_path = module_papers, public");
      await c.query(await readFile(resolve(ROOT, "sql/010-model-renewals.down.sql"), "utf8"));
      await c.query(await readFile(resolve(ROOT, "sql/009-remove-holders.down.sql"), "utf8"));
      await c.query(await readFile(resolve(ROOT, "sql/008-demo-operator.down.sql"), "utf8"));
      await c.query("reset search_path");
      expect(await hasHoldersSchema(c)).toBe(true);
      await query(c, "select module_papers.seed_demo($1::jsonb)", [JSON.stringify(ids)]);
      const { rows: downOwners } = await query(
        c,
        "select distinct owner_id from module_papers.papers order by owner_id",
      );
      expect(downOwners.map((row) => row.owner_id).sort()).toEqual(
        [ana.userId, luis.userId, marta.userId].sort(),
      );
      await query(c, "select module_papers.clear_demo()");

      // Re-apply the migrations in order to reach 1.8.0 again.
      await c.query("set local search_path = module_papers, public");
      await c.query(await readFile(resolve(ROOT, "sql/008-demo-operator.sql"), "utf8"));
      await c.query(await readFile(resolve(ROOT, "sql/009-remove-holders.sql"), "utf8"));
      await c.query(await readFile(resolve(ROOT, "sql/010-model-renewals.sql"), "utf8"));
      await c.query("reset search_path");
      expect(await hasHoldersSchema(c)).toBe(false);
      await query(c, "select module_papers.seed_demo($1::jsonb)", [JSON.stringify(ids)]);
      const { rows: upOwners } = await query(
        c,
        "select distinct owner_id from module_papers.papers",
      );
      expect(upOwners).toEqual([{ owner_id: admin.userId }]);
    });
  });
});
