import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ClientBase } from "pg";
import { count, createTestUser, impersonate, impersonateAnon, query, withClient } from "../pg.js";

/**
 * `public.admin_actions` is the audit trail behind every administration write.
 * Migration 0050 creates it and revokes every privilege from `anon` and
 * `authenticated` on purpose: only the service pool reads or writes it. These
 * tests pin the migration (it applies and reverses), the closed RLS boundary,
 * the indexes the readers rely on, and the constraints that keep a row honest.
 *
 * A denial needs a savepoint: a failed statement aborts its transaction.
 */

const migrations = new URL("../../../../supabase/migrations/", import.meta.url);
const UP = readFileSync(fileURLToPath(new URL("0050_admin_actions.sql", migrations)), "utf8");
const DOWN = readFileSync(fileURLToPath(new URL("down/0050_admin_actions.sql", migrations)), "utf8");

const hash = "a".repeat(64);

const COLUMNS = [
  "id",
  "actor_kind",
  "actor_id",
  "actor_role",
  "action",
  "module_key",
  "target_kind",
  "target_id",
  "payload_hash",
  "via",
  "request_id",
  "outcome",
  "error_code",
  "created_at",
  "completed_at",
];

const INDEXES = [
  "admin_actions_action_idx",
  "admin_actions_created_idx",
  "admin_actions_open_idx",
  "admin_actions_pkey",
  "admin_actions_target_idx",
];

async function denies(c: ClientBase, run: () => Promise<unknown>, pattern: RegExp): Promise<void> {
  await c.query("SAVEPOINT denied");
  await expect(run()).rejects.toThrow(pattern);
  await c.query("ROLLBACK TO SAVEPOINT denied");
  await c.query("RELEASE SAVEPOINT denied");
}

function insertAction(c: ClientBase, actorId: string, requestId = "req-1") {
  return query(
    c,
    `insert into public.admin_actions
       (actor_kind, actor_id, actor_role, action, payload_hash, via, request_id)
     values ('session', $1, 'admin', 'module.update', $2, 'panel', $3)`,
    [actorId, hash, requestId],
  );
}

describe("admin_actions: the migration applies and reverses", () => {
  it("drops the table and rebuilds it with the same columns, indexes and closed RLS", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query(DOWN);
        const gone = await query(c, "select to_regclass('public.admin_actions') as name");
        expect(gone.rows[0]?.name).toBeNull();

        await c.query(UP);
        const back = await query(c, "select to_regclass('public.admin_actions') as name");
        expect(back.rows[0]?.name).toBe("admin_actions");

        const columns = await query(
          c,
          `select column_name
             from information_schema.columns
            where table_schema = 'public' and table_name = 'admin_actions'
            order by ordinal_position`,
        );
        expect(columns.rows.map((row) => row.column_name)).toEqual(COLUMNS);

        const indexes = await query(
          c,
          `select indexname
             from pg_indexes
            where schemaname = 'public' and tablename = 'admin_actions'
            order by indexname`,
        );
        expect(indexes.rows.map((row) => row.indexname)).toEqual(INDEXES);

        const rls = await query(
          c,
          "select relrowsecurity from pg_class where oid = 'public.admin_actions'::regclass",
        );
        expect(rls.rows[0]?.relrowsecurity).toBe(true);
        expect(
          await count(c, "select count(*) from pg_policies where schemaname = 'public' and tablename = 'admin_actions'"),
        ).toBe(0);
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});

describe("admin_actions: client roles cannot reach the table", () => {
  it("refuses anon and authenticated, and keeps the service role as the only writer", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        const actor = await createTestUser(c, {
          email: `rls-admin-actions-${Date.now()}@test.local`,
          displayName: "Admin Actions RLS",
          role: "admin",
        });

        await impersonate(c, actor.id);
        await denies(c, () => count(c, "select count(*) from public.admin_actions"), /permission denied/i);
        await denies(c, () => insertAction(c, actor.id), /permission denied/i);
        await denies(c, () => query(c, "update public.admin_actions set outcome = 'failed'"), /permission denied/i);
        await denies(c, () => query(c, "delete from public.admin_actions"), /permission denied/i);
        await c.query("RESET ROLE");

        await impersonateAnon(c);
        await denies(c, () => count(c, "select count(*) from public.admin_actions"), /permission denied/i);
        await c.query("RESET ROLE");

        const privileges = await query(
          c,
          `select
             has_table_privilege('anon', 'public.admin_actions', 'select') as anon_select,
             has_table_privilege('authenticated', 'public.admin_actions', 'insert') as authenticated_insert,
             has_table_privilege('service_role', 'public.admin_actions', 'select') as service_select,
             has_table_privilege('service_role', 'public.admin_actions', 'insert') as service_insert,
             has_table_privilege('service_role', 'public.admin_actions', 'update') as service_update,
             has_table_privilege('service_role', 'public.admin_actions', 'delete') as service_delete`,
        );
        expect(privileges.rows[0]).toEqual({
          anon_select: false,
          authenticated_insert: false,
          service_select: true,
          service_insert: true,
          service_update: true,
          service_delete: true,
        });

        await c.query("SET LOCAL ROLE service_role");
        await insertAction(c, actor.id);
        await expect(count(c, "select count(*) from public.admin_actions")).resolves.toBe(1);
        await c.query("RESET ROLE");
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});

describe("admin_actions: constraints that keep a row honest", () => {
  it("rejects a payload hash that is not sha256 hex, an unknown outcome, and completion drift", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        await denies(
          c,
          () =>
            query(
              c,
              `insert into public.admin_actions (actor_kind, actor_id, action, payload_hash, via, request_id)
               values ('session', 'user-1', 'module.update', 'not-a-hash', 'panel', 'req-1')`,
            ),
          /admin_actions_payload_hash_check/,
        );

        await denies(
          c,
          () =>
            query(
              c,
              `insert into public.admin_actions (actor_kind, actor_id, action, payload_hash, via, request_id, outcome)
               values ('session', 'user-1', 'module.update', $1, 'panel', 'req-1', 'done')`,
              [hash],
            ),
          /admin_actions_outcome_check/,
        );

        // A resolved outcome without completed_at is a half-written row.
        await denies(
          c,
          () =>
            query(
              c,
              `insert into public.admin_actions (actor_kind, actor_id, action, payload_hash, via, request_id, outcome)
               values ('session', 'user-1', 'module.update', $1, 'panel', 'req-1', 'succeeded')`,
              [hash],
            ),
          /admin_actions_outcome_matches_completion/,
        );

        // Completion cannot predate the claim.
        await denies(
          c,
          () =>
            query(
              c,
              `insert into public.admin_actions
                 (actor_kind, actor_id, action, payload_hash, via, request_id, outcome, created_at, completed_at)
               values ('session', 'user-1', 'module.update', $1, 'panel', 'req-1', 'succeeded',
                       now(), now() - interval '1 second')`,
              [hash],
            ),
          /admin_actions_completed_after_created/,
        );
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});
