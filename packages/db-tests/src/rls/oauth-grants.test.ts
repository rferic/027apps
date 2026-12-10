import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { withClient, query, count, impersonate, impersonateAnon, createTestUser } from "../pg.js";

/**
 * `public.oauth_grants` is the MCP gate's source of truth: one row per
 * `(user, client)` naming the module scopes that client may use. Migration 0049
 * revokes every privilege from `anon` and `authenticated` on purpose; only the
 * service pool reads or writes it. These tests pin that boundary and the
 * constraints the consent path relies on, against the real database.
 *
 * The table has no RLS policy, so a client role is refused by privilege, not
 * filtered to zero rows. Every denial needs a savepoint: a failed statement
 * aborts its transaction.
 */

const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

async function denies(c: ClientBase, run: () => Promise<unknown>, pattern: RegExp): Promise<void> {
  await c.query("SAVEPOINT denied");
  await expect(run()).rejects.toThrow(pattern);
  await c.query("ROLLBACK TO SAVEPOINT denied");
  await c.query("RELEASE SAVEPOINT denied");
}

async function grant(c: ClientBase, userId: string, clientId: string, scopes: string[] = ["todo:read"]) {
  await query(
    c,
    "insert into public.oauth_grants (user_id, client_id, scopes) values ($1, $2, $3::jsonb)",
    [userId, clientId, JSON.stringify(scopes)],
  );
}

async function user(c: ClientBase): Promise<string> {
  const created = await createTestUser(c, {
    email: `rls-oauth-${uniq()}@test.local`,
    displayName: "OAuth RLS",
    role: "user",
  });
  return created.id;
}

describe("oauth_grants: client roles cannot reach the table", () => {
  it("refuses select, insert and update to authenticated, and select to anon", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        const owner = await user(c);
        await grant(c, owner, "client-1");

        await impersonate(c, owner);
        await denies(c, () => count(c, "select count(*) from public.oauth_grants"), /permission denied/i);
        await denies(
          c,
          () =>
            query(c, "insert into public.oauth_grants (user_id, client_id) values ($1, $2)", [
              owner,
              "client-2",
            ]),
          /permission denied/i,
        );
        await denies(
          c,
          () => query(c, "update public.oauth_grants set revoked_at = now() where user_id = $1", [owner]),
          /permission denied/i,
        );
        await c.query("RESET ROLE");

        await impersonateAnon(c);
        await denies(c, () => count(c, "select count(*) from public.oauth_grants"), /permission denied/i);
        await c.query("RESET ROLE");

        // The service pool the app uses does read it, and the row is intact.
        await c.query("SET LOCAL ROLE service_role");
        await expect(
          count(c, "select count(*) from public.oauth_grants where user_id = $1 and client_id = $2", [
            owner,
            "client-1",
          ]),
        ).resolves.toBe(1);
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});

describe("oauth_grants: constraints the consent path depends on", () => {
  it("rejects an empty client id and a scopes value that is not an array", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        const owner = await user(c);

        await denies(
          c,
          () =>
            query(c, "insert into public.oauth_grants (user_id, client_id) values ($1, $2)", [
              owner,
              "   ",
            ]),
          /oauth_grants_client_id_not_empty/,
        );
        await denies(
          c,
          () =>
            query(c, "insert into public.oauth_grants (user_id, client_id, scopes) values ($1, $2, $3::jsonb)", [
              owner,
              "client-1",
              JSON.stringify("todo:read"),
            ]),
          /oauth_grants_scopes_is_array/,
        );
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });

  it("removes the grant when the account is deleted", async () => {
    await withClient(async (c) => {
      await c.query("BEGIN");
      try {
        const owner = await user(c);
        await grant(c, owner, "client-1");

        await c.query("delete from auth.users where id = $1", [owner]);

        await expect(
          count(c, "select count(*) from public.oauth_grants where user_id = $1", [owner]),
        ).resolves.toBe(0);
      } finally {
        await c.query("ROLLBACK");
      }
    });
  });
});
