import { randomUUID } from "node:crypto";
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
import {
  clearDemo,
  seedDemo,
  type DemoDeps,
  type DemoModuleResult,
} from "@027apps/core/demo/service.js";
import type { Caller } from "@027apps/core/api/types.js";

/**
 * The real Routines package demo (T07): the 1.1.0 seed_demo/clear_demo hooks
 * install with the module, seed three shared English routines with one audited
 * correction, stay idempotent, clear only their own rows and drop cleanly.
 */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../routines");
const email = (name: string) => `routines-demo-${name}-${Date.now()}-${Math.random()}@test.local`;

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

function modulesDeps(c: ClientBase): ModulesDeps {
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
        const id = randomUUID();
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

async function session(
  c: ClientBase,
  role: "super_admin" | "admin",
): Promise<Caller & { kind: "session"; userId: string }> {
  const { id } = await createTestUser(c, { email: email(role), role });
  return { kind: "session", userId: id, role };
}

async function installRoutines(
  c: ClientBase,
): Promise<{ manifest: Record<string, unknown>; admin: Caller & { kind: "session"; userId: string }; superAdmin: Caller & { kind: "session"; userId: string } }> {
  const manifest = JSON.parse(
    await readFile(resolve(ROOT, "manifest.json"), "utf8"),
  ) as Record<string, unknown>;
  const admin = await session(c, "admin");
  const superAdmin = await session(c, "super_admin");
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'routines'",
  );
  if (installed[0]) {
    await uninstallModule(modulesDeps(c), superAdmin, "routines", manifest, true);
  }
  await installModule(modulesDeps(c), admin, manifest);
  await activateModule(modulesDeps(c), admin, "routines");
  return { manifest, admin, superAdmin };
}

function routinesResult(status: { modules: DemoModuleResult[] }): Record<string, unknown> {
  const entry = status.modules.find((module) => module.module_key === "routines");
  return (entry?.result ?? {}) as Record<string, unknown>;
}

describe("routines demo data (T07)", () => {
  it("seeds the shared demo routines, stays idempotent and clears only its own rows", async () => {
    await inRollback(async (c) => {
      await enableDemo(c);
      const { manifest, superAdmin } = await installRoutines(c);
      expect(manifest.version).toBe("1.1.0");
      const deps = demoDeps(c);

      const seeded = await seedDemo(deps);
      const result = routinesResult(seeded);
      expect(result.routines).toBe(3);
      expect(result.times).toBe(4);
      expect(result.participants).toBe(9);
      expect(result.occurrences).toBe(9);
      expect(Number(result.history)).toBeGreaterThanOrEqual(5);

      // The three neutral routines with their categories.
      const { rows: routines } = await query(
        c,
        `select title, category from module_routines.routines order by title`,
      );
      expect(routines).toEqual([
        { title: "Demo · Baby bath", category: "baby" },
        { title: "Demo · Laundry", category: "home" },
        { title: "Demo · Morning and evening medication", category: "medication" },
      ]);

      // Medication has its two takes, morning and evening.
      const { rows: medicationTimes } = await query(
        c,
        `select to_char(t.time_of_day, 'HH24:MI') as time_of_day, t.sort_order
           from module_routines.routine_times t
           join module_routines.routines r on r.id = t.routine_id
          where r.category = 'medication'
          order by t.sort_order`,
      );
      expect(medicationTimes).toEqual([
        { time_of_day: "08:00", sort_order: 0 },
        { time_of_day: "20:00", sort_order: 1 },
      ]);

      // Every routine shares Ana (creator), Luis and Marta.
      const { rows: demoUsers } = await query(
        c,
        `select id, email from auth.users where email like 'demo.%@example.test'`,
      );
      const demoId = (address: string) =>
        String(demoUsers.find((row) => row.email === address)!.id);
      const anaId = demoId("demo.ana@example.test");
      const luisId = demoId("demo.luis@example.test");
      const martaId = demoId("demo.marta@example.test");

      const participantCounts = `select r.category,
        count(*) filter (where p.is_creator)::int as creators,
        count(*)::int as total
        from module_routines.routine_participants p
        join module_routines.routines r on r.id = p.routine_id
        group by r.category
        order by r.category`;
      const { rows: participants } = await query(c, participantCounts);
      expect(participants).toEqual([
        { category: "baby", creators: 1, total: 3 },
        { category: "home", creators: 1, total: 3 },
        { category: "medication", creators: 1, total: 3 },
      ]);
      const { rows: creators } = await query(
        c,
        `select p.user_id from module_routines.routine_participants p where p.is_creator`,
      );
      expect(creators.map((row) => row.user_id)).toEqual([anaId, anaId, anaId]);
      const { rows: members } = await query(
        c,
        `select distinct p.user_id from module_routines.routine_participants p where not p.is_creator order by p.user_id`,
      );
      expect(members.map((row) => row.user_id)).toEqual([luisId, martaId].sort());

      // Occurrences cover every state.
      const { rows: states } = await query(
        c,
        `select state, count(*)::int as total
           from module_routines.routine_occurrences
          group by state`,
      );
      const statesByKey = new Map(states.map((row) => [String(row.state), Number(row.total)]));
      for (const state of ["done", "missed", "skipped", "pending"]) {
        expect(statesByKey.get(state), state).toBeGreaterThanOrEqual(1);
      }

      // Exactly one audited correction: done -> skipped, with a reason.
      const { rows: corrections } = await query(
        c,
        `select count(*)::int as total from module_routines.routine_history where source = 'correction'`,
      );
      expect(corrections[0]?.total).toBe(1);
      const { rows: correction } = await query(
        c,
        `select from_state, to_state, note, source
           from module_routines.routine_history
          where source = 'correction'`,
      );
      expect(correction[0]).toEqual({
        from_state: "done",
        to_state: "skipped",
        note: "Not given; marked as done by mistake.",
        source: "correction",
      });

      // A second seed is a no-op and reports zero for every counter.
      const again = await seedDemo(deps);
      expect(routinesResult(again)).toEqual({
        routines: 0,
        times: 0,
        participants: 0,
        occurrences: 0,
        history: 0,
      });
      const counts = `select
        (select count(*)::int from module_routines.routines) as routines,
        (select count(*)::int from module_routines.routine_times) as times,
        (select count(*)::int from module_routines.routine_occurrences) as occurrences,
        (select count(*)::int from module_routines.routine_history) as history`;
      const beforeClear = (await query(c, counts)).rows[0] as Record<string, number>;

      // A real routine with another title survives the clear.
      const otherId = String((await createTestUser(c, { email: email("other") })).id);
      await query(
        c,
        `insert into module_routines.routines (title, category, start_date, tz, created_by)
         values ('Real routine', 'home', '2026-01-01', 'Europe/Madrid', $1)`,
        [otherId],
      );

      const cleared = await clearDemo(deps);
      expect(cleared.seeded).toBe(false);
      const { rows: remaining } = await query(
        c,
        `select title from module_routines.routines`,
      );
      expect(remaining).toEqual([{ title: "Real routine" }]);
      const afterClear = (await query(c, counts)).rows[0] as Record<string, number>;
      expect(afterClear).toEqual({ routines: 1, times: 0, occurrences: 0, history: 0 });
      expect(afterClear.routines).toBe(1);
      expect(beforeClear.routines).toBe(3);

      // A clean uninstall leaves no schema behind.
      await uninstallModule(modulesDeps(c), superAdmin, "routines", manifest, true);
      const { rows: schema } = await query(
        c,
        `select 1 from pg_namespace where nspname = 'module_routines'`,
      );
      expect(schema).toHaveLength(0);
      const { rows: registry } = await query(
        c,
        `select 1 from public.module_registry where key = 'routines'`,
      );
      expect(registry).toHaveLength(0);
    });
  });

  it("drops the demo hooks with the 1.1.0 down SQL and re-applies them cleanly", async () => {
    await inRollback(async (c) => {
      await installRoutines(c);

      const hooks = async () => {
        const { rows } = await query(
          c,
          `select p.proname
             from pg_proc p
             join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'module_routines' and p.proname in ('seed_demo', 'clear_demo')
            order by p.proname`,
        );
        return rows.map((row) => String(row.proname));
      };

      expect(await hooks()).toEqual(["clear_demo", "seed_demo"]);

      await c.query("set local search_path = module_routines, public");
      await c.query(await readFile(resolve(ROOT, "sql/002-demo.down.sql"), "utf8"));
      await c.query("reset search_path");
      expect(await hooks()).toEqual([]);

      await c.query("set local search_path = module_routines, public");
      await c.query(await readFile(resolve(ROOT, "sql/002-demo.sql"), "utf8"));
      await c.query("reset search_path");
      expect(await hooks()).toEqual(["clear_demo", "seed_demo"]);
    });
  });
});
