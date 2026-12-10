import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import {
  ADMIN_ACTION_RETENTION_DAYS,
  createPostgresAdminActionStore,
  type AdminActionInput,
} from "@027apps/core/api/admin-actions.js";
import { count, query, withClient } from "../pg.js";

/**
 * The Postgres adapter of the administration audit, exercised against the real
 * table. The protocol is claim -> complete: one row before the write, its
 * outcome after. A repeated claim id is refused by the primary key, a second
 * completion is refused because the row is no longer unresolved, and a claim
 * prunes everything past the 365-day window without touching unresolved rows.
 */

const hash = "b".repeat(64);

function input(overrides: Partial<AdminActionInput> = {}): AdminActionInput {
  return {
    actorKind: "service",
    actorId: "key-1",
    actorRole: "admin",
    action: "module.update",
    moduleKey: "todo",
    targetKind: "module",
    targetId: "todo",
    payloadHash: hash,
    via: "mcp",
    requestId: "req-1",
    ...overrides,
  };
}

function store(c: ClientBase) {
  return createPostgresAdminActionStore({ query: (sql, params = []) => query(c, sql, params) });
}

async function row(c: ClientBase, id: string): Promise<Record<string, unknown> | undefined> {
  const { rows } = await query(c, "select * from public.admin_actions where id = $1::uuid", [id]);
  return rows[0];
}

describe("admin_actions: claim and complete", () => {
  it("claims one row and records the outcome once", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        const audit = store(c);
        const id = crypto.randomUUID();

        await expect(audit.claim(input(), { id })).resolves.toEqual({ status: "claimed", id });

        const pending = await row(c, id);
        expect(pending).toMatchObject({
          actor_kind: "service",
          actor_id: "key-1",
          actor_role: "admin",
          action: "module.update",
          module_key: "todo",
          target_kind: "module",
          target_id: "todo",
          payload_hash: hash,
          via: "mcp",
          request_id: "req-1",
          outcome: "pending",
          completed_at: null,
        });

        await expect(audit.complete(id, "succeeded", { targetId: "todo-2" })).resolves.toBe(true);

        const done = await row(c, id);
        expect(done).toMatchObject({ outcome: "succeeded", target_id: "todo-2" });
        expect(done?.completed_at).not.toBeNull();

        // The row is no longer unresolved, so the outcome cannot be written twice.
        await expect(audit.complete(id, "failed", { errorCode: "boom" })).resolves.toBe(false);
        expect((await row(c, id))?.outcome).toBe("succeeded");
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });

  it("cannot claim the same id twice", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        const audit = store(c);
        const id = crypto.randomUUID();

        await expect(audit.claim(input(), { id })).resolves.toEqual({ status: "claimed", id });
        await expect(audit.claim(input({ requestId: "req-2" }), { id })).resolves.toEqual({
          status: "already_claimed",
          id,
        });

        await expect(
          count(c, "select count(*) from public.admin_actions where id = $1::uuid", [id]),
        ).resolves.toBe(1);
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });

  it("completes a previewed row into its resolution", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        const audit = store(c);
        const id = crypto.randomUUID();

        await audit.claim(input({ action: "module.uninstall" }), { id, state: "previewed" });
        await expect(audit.complete(id, "expired")).resolves.toBe(true);

        expect(await row(c, id)).toMatchObject({ outcome: "expired" });
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});

describe("admin_actions: retention", () => {
  it(`prunes resolved rows older than ${ADMIN_ACTION_RETENTION_DAYS} days and keeps unresolved ones`, async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        const audit = store(c);

        const old = crypto.randomUUID();
        await audit.claim(input({ action: "invitation.create" }), { id: old });
        await audit.complete(old, "succeeded");

        const unresolved = crypto.randomUUID();
        await audit.claim(input({ action: "module.uninstall" }), { id: unresolved, state: "previewed" });

        const fresh = crypto.randomUUID();
        await audit.claim(input({ action: "module.activate" }), { id: fresh });
        await audit.complete(fresh, "succeeded");

        // Age the rows after claiming: every successful claim prunes.
        await query(
          c,
          `update public.admin_actions
              set created_at = now() - interval '366 days',
                  completed_at = now() - interval '366 days'
            where id = $1::uuid`,
          [old],
        );
        await query(
          c,
          `update public.admin_actions set created_at = now() - interval '366 days' where id = $1::uuid`,
          [unresolved],
        );
        await query(
          c,
          `update public.admin_actions
              set created_at = now() - interval '364 days',
                  completed_at = now() - interval '364 days'
            where id = $1::uuid`,
          [fresh],
        );

        const trigger = crypto.randomUUID();
        await audit.claim(input({ action: "module.deactivate", requestId: "req-prune" }), { id: trigger });

        await expect(count(c, "select count(*) from public.admin_actions where id = $1::uuid", [old])).resolves.toBe(0);
        await expect(
          count(c, "select count(*) from public.admin_actions where id = $1::uuid", [unresolved]),
        ).resolves.toBe(1);
        await expect(count(c, "select count(*) from public.admin_actions where id = $1::uuid", [fresh])).resolves.toBe(1);
        await expect(
          count(c, "select count(*) from public.admin_actions where id = $1::uuid", [trigger]),
        ).resolves.toBe(1);
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});
