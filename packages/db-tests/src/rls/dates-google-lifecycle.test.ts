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
import { purgeUser, type UsersDeps } from "@027apps/core/users/service.js";
import { createPostgresGoogleStore } from "@027apps/dates/google/store-postgres.js";

/**
 * F-01/F-04 lifecycle gates: the independent Google tick claims a due
 * connection only for an active profile that still has Dates access (active
 * module AND public OR active grant OR administration role), and purge runs the
 * module pre-purge hook that deletes the connection, credentials and OAuth
 * states before `auth.users` is removed.
 */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dates");
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const TOKEN = "v1:AAAAAAAAAAAAAAAA:BBBBBBBBBBBBBBBBBBBBBB:CCCCCCCCCCCCCCCC";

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
): Promise<Caller & { kind: "session" }> {
  const { id } = await createTestUser(c, { email: `gl-${role}-${uniq()}@test.local`, role });
  return { kind: "session", userId: id, role };
}

async function setup(c: ClientBase) {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
  const admin = await session(c, "admin");
  const superAdmin = await session(c, "super_admin");
  const { rows: installed } = await query(c, "select 1 from public.module_registry where key = 'dates'");
  if (installed[0]) {
    await uninstallModule(moduleDeps(c), superAdmin, "dates", manifest, true);
  }
  await installModule(moduleDeps(c), admin, manifest);
  await activateModule(moduleDeps(c), admin, "dates");
  return { admin, superAdmin };
}

function store(c: ClientBase) {
  return createPostgresGoogleStore({
    db: { query: (sql: string, params: unknown[] = []) => query(c, sql, params) },
  });
}

async function seedConnection(c: ClientBase, userId: string): Promise<string> {
  const { rows } = await query(
    c,
    `insert into module_dates.dates_google_connections
       (user_id, google_account_email, calendar_id)
     values ($1, 'ana@example.com', 'primary')
     returning id`,
    [userId],
  );
  const connectionId = String(rows[0]!.id);
  await query(
    c,
    `insert into module_dates.dates_google_credentials
       (connection_id, refresh_token_encrypted, access_token_encrypted, access_token_expires_at)
     values ($1, $2, $2, now() + interval '1 hour')`,
    [connectionId, TOKEN],
  );
  await query(
    c,
    `insert into module_dates.dates_google_oauth_states (state, user_id, expires_at)
     values ($1, $2, now() + interval '10 minutes')`,
    ["x".repeat(43), userId],
  );
  return connectionId;
}

async function grantDates(c: ClientBase, userId: string, by: string): Promise<void> {
  await query(c, "insert into public.user_modules (user_id, module_key, granted_by) values ($1, 'dates', $2)", [
    userId,
    by,
  ]);
}

describe("Google sync lifecycle gates (F-01)", () => {
  it("claims a due connection only for an active profile with Dates access", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await createTestUser(c, { email: `claim-${uniq()}@test.local` });
      await grantDates(c, ana.id, admin.userId);
      const connectionId = await seedConnection(c, ana.id);
      const s = store(c);
      const now = new Date().toISOString();
      const stale = new Date(Date.now() - 60_000).toISOString();

      const claimed = await s.claimDueConnection(now, stale, []);
      expect(claimed?.id).toBe(connectionId);
      await s.releaseClaim(connectionId, now);
    });
  });

  it("skips a deactivated owner", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await createTestUser(c, { email: `off-${uniq()}@test.local` });
      await grantDates(c, ana.id, admin.userId);
      await seedConnection(c, ana.id);
      const s = store(c);
      const now = new Date().toISOString();
      const stale = new Date(Date.now() - 60_000).toISOString();

      await query(c, "update public.profiles set deactivated_at = now() where id = $1", [ana.id]);
      expect(await s.claimDueConnection(now, stale, [])).toBeNull();
    });
  });

  it("skips an owner whose Dates grant was revoked", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await createTestUser(c, { email: `grant-${uniq()}@test.local` });
      await grantDates(c, ana.id, admin.userId);
      await seedConnection(c, ana.id);
      const s = store(c);
      const now = new Date().toISOString();
      const stale = new Date(Date.now() - 60_000).toISOString();

      await query(c, "update public.user_modules set revoked_at = now() where user_id = $1 and module_key = 'dates'", [
        ana.id,
      ]);
      expect(await s.claimDueConnection(now, stale, [])).toBeNull();
    });
  });

  it("skips every owner while Dates is globally deactivated", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await createTestUser(c, { email: `global-${uniq()}@test.local` });
      await grantDates(c, ana.id, admin.userId);
      await seedConnection(c, ana.id);
      const s = store(c);
      const now = new Date().toISOString();
      const stale = new Date(Date.now() - 60_000).toISOString();

      await query(c, "update public.module_registry set state = 'disabled' where key = 'dates'");
      expect(await s.claimDueConnection(now, stale, [])).toBeNull();
    });
  });
});

describe("user purge Google cleanup (F-04)", () => {
  it("runs the pre-purge hook that deletes the connection, credentials and OAuth states before auth.users", async () => {
    await inRollback(async (c) => {
      const { admin } = await setup(c);
      const ana = await createTestUser(c, { email: `purge-${uniq()}@test.local` });
      await query(c, "update public.profiles set deactivated_at = now() where id = $1", [ana.id]);
      await seedConnection(c, ana.id);

      const order: string[] = [];
      const usersDeps: UsersDeps = {
        db: { query: (sql: string, params: unknown[] = []) => query(c, sql, params) },
        prePurge: async (txDb, userId) => {
          order.push(`prePurge:${userId}`);
          await txDb.query("delete from module_dates.dates_google_oauth_states where user_id = $1", [userId]);
          await txDb.query("delete from module_dates.dates_google_connections where user_id = $1", [userId]);
        },
      };
      const caller: Caller & { kind: "session" } = {
        kind: "session",
        userId: admin.userId,
        role: "super_admin",
      };

      await purgeUser(usersDeps, caller, ana.id);

      expect(order).toEqual([`prePurge:${ana.id}`]);
      const { rows: conns } = await query(
        c,
        "select 1 from module_dates.dates_google_connections where user_id = $1",
        [ana.id],
      );
      expect(conns.length).toBe(0);
      const { rows: creds } = await query(c, "select 1 from module_dates.dates_google_credentials");
      expect(creds.length).toBe(0);
      const { rows: states } = await query(
        c,
        "select 1 from module_dates.dates_google_oauth_states where user_id = $1",
        [ana.id],
      );
      expect(states.length).toBe(0);
    });
  });
});
