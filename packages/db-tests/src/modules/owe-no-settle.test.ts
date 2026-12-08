import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Client, type ClientBase } from "pg";
import { createTestUser, dbUrl, query, withClient } from "../pg.js";
import {
  activateModule,
  installModule,
  uninstallModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import {
  acceptInvitation,
  addMember,
  addMovement,
  balances,
  createGroup,
  listMembers,
  listMovements,
  settleAllBalances,
  settlementPlan,
  type OweDb,
  type OweDeps,
} from "@027apps/owe-no/domain/service.js";
import type { Caller } from "@027apps/core/api/types.js";

/**
 * Sprint 23 batch 1 review fixes: stable pagination, an atomic and idempotent
 * "settle every balance", a plan recomputed on the server, and the creator-only
 * rule enforced outside the UI.
 */

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../owe-no");
const email = (name: string) => `owesettle-${name}-${Date.now()}-${Math.random()}@test.local`;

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
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => fn(db),
    moduleRoot: () => ROOT,
    readFile: (path) => readFile(path, "utf8"),
  };
}

/** Same as production: a thrown write rolls back to its savepoint. */
function oweDeps(c: ClientBase): OweDeps {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  return {
    db,
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => {
      await c.query("savepoint owe_op");
      try {
        const result = await fn(db);
        await c.query("release savepoint owe_op");
        return result;
      } catch (error) {
        await c.query("rollback to savepoint owe_op");
        throw error;
      }
    },
  };
}

async function setup(c: ClientBase) {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
  const root = await createTestUser(c, { email: email("root"), role: "super_admin" });
  const admin: Caller = { kind: "session", userId: root.id, role: "super_admin" };
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'owe-no'",
  );
  if (installed[0]) {
    await uninstallModule(modulesDeps(c), admin, "owe-no", manifest, true);
  }
  await installModule(modulesDeps(c), admin, manifest);
  await activateModule(modulesDeps(c), admin, "owe-no");
  const owner = await createTestUser(c, {
    email: email("owner"),
    role: "user",
    displayName: "Owner",
  });
  const group = await createGroup(oweDeps(c), owner.id, { name: "Casa", currency: "EUR" });
  return { group, owner, owe: oweDeps(c) };
}

async function count(c: ClientBase, sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await query(c, sql, params);
  const first = rows[0] as Record<string, unknown> | undefined;
  return first ? Number(Object.values(first)[0] ?? 0) : 0;
}

describe("owe-no movement pagination", () => {
  it("pages 500 rows with the same date and creation instant without repeating or skipping one", async () => {
    await inRollback(async (c) => {
      const { group, owner, owe } = await setup(c);
      const members = await listMembers(owe, owner.id, group.id);
      const ownerMember = members.find((member) => member.user_id === owner.id)!;
      // An import writes many rows in the same transaction: identical
      // `occurred_on` and `created_at`. Only `id` can break the tie.
      await c.query(
        `insert into module_owe_no.owe_no_movements
           (group_id, kind, description, amount_minor, currency, paid_by_member_id,
            occurred_on, created_by, created_at)
         select $1, 'expense', 'Fila ' || g, 100, 'EUR', $2,
                date '2026-01-01', $3, timestamptz '2026-01-01 00:00:00+00'
           from generate_series(1, 500) g`,
        [group.id, ownerMember.id, owner.id],
      );

      const seen: string[] = [];
      for (let offset = 0; offset < 500; offset += 50) {
        const page = await listMovements(owe, owner.id, group.id, { limit: 50, offset });
        expect(page, `page at ${offset}`).toHaveLength(50);
        seen.push(...page.map((movement) => movement.id));
      }

      const { rows } = await query(
        c,
        "select id from module_owe_no.owe_no_movements where group_id = $1 and deleted_at is null",
        [group.id],
      );
      const all = rows.map((row) => String(row.id));
      expect(seen).toHaveLength(500);
      expect(new Set(seen).size).toBe(500);
      expect(new Set(seen)).toEqual(new Set(all));
    });
  });
});

describe("owe-no settle every balance", () => {
  async function seed(c: ClientBase) {
    const { group, owner, owe } = await setup(c);
    const luis = await createTestUser(c, { email: email("luis"), role: "user", displayName: "Luis" });
    await addMember(owe, owner.id, group.id, { displayName: "Luis", inviteeId: luis.id });
    await acceptInvitation(owe, luis.id, group.id);
    await addMember(owe, owner.id, group.id, { displayName: "Marta" });
    const members = await listMembers(owe, owner.id, group.id);
    const ownerMember = members.find((member) => member.user_id === owner.id)!;
    // 300 split three ways: the owner is owed 200, the other two owe 100 each,
    // so the plan has two transfers.
    await addMovement(owe, owner.id, group.id, {
      kind: "expense",
      description: "Cena",
      amount_minor: 300,
      occurred_on: "2026-12-08",
      paid_by: ownerMember.id,
      participants: members.map((member) => ({ memberId: member.id })),
    });
    return { owe, group, owner, ownerMember, luis };
  }

  it("is creator-only on the server", async () => {
    await inRollback(async (c) => {
      const { owe, group, luis } = await seed(c);

      await expect(
        settleAllBalances(owe, luis.id, group.id, {
          description: "Liquidar",
          occurred_on: "2026-12-08",
        }),
      ).rejects.toThrow(/only the creator/);
    });
  });

  it("writes nothing when a movement fails halfway, and a retry makes no duplicates", async () => {
    await inRollback(async (c) => {
      const { owe, group, owner, ownerMember } = await seed(c);
      const plan = await settlementPlan(owe, owner.id, group.id);
      expect(plan.transfers).toHaveLength(2);

      // A key that collides with another body makes the second settlement
      // throw after the first one was written.
      await c.query(
        `insert into module_owe_no.owe_no_idempotency (group_id, key, request_hash, result)
         values ($1, 'probe:1', 'different-body', '{}'::jsonb)`,
        [group.id],
      );

      await expect(
        settleAllBalances(
          owe,
          owner.id,
          group.id,
          { description: "Liquidar", occurred_on: "2026-12-08" },
          "probe",
        ),
      ).rejects.toThrow(/another body/);

      // Atomic: the first payment rolled back with the second.
      expect(
        await count(
          c,
          "select count(*) from module_owe_no.owe_no_movements where group_id = $1 and kind = 'settlement'",
          [group.id],
        ),
      ).toBe(0);
      const untouched = await balances(owe, owner.id, group.id);
      expect(untouched.get(ownerMember.id)).toBe(plan.transfers.reduce((sum, t) => sum + t.amount_minor, 0));

      // The server recomputes the plan itself; the caller sends no transfers.
      const created = await settleAllBalances(
        owe,
        owner.id,
        group.id,
        { description: "Liquidar", occurred_on: "2026-12-08" },
        "retry",
      );
      expect(
        created
          .map((movement) => ({
            from: movement.paid_by,
            to: movement.shares[0]?.memberId,
            amount: movement.amount_minor,
          }))
          .sort((left, right) => left.from.localeCompare(right.from)),
      ).toEqual(
        plan.transfers
          .map((transfer) => ({
            from: transfer.from,
            to: transfer.to,
            amount: transfer.amount_minor,
          }))
          .sort((left, right) => left.from.localeCompare(right.from)),
      );

      const settled = await balances(owe, owner.id, group.id);
      expect([...settled.values()].every((amount) => amount === 0)).toBe(true);

      // A retry after a committed run finds nothing left to pay and adds nothing.
      const again = await settleAllBalances(
        owe,
        owner.id,
        group.id,
        { description: "Liquidar", occurred_on: "2026-12-08" },
        "retry",
      );
      expect(again).toHaveLength(0);
      expect(
        await count(
          c,
          "select count(*) from module_owe_no.owe_no_movements where group_id = $1 and kind = 'settlement'",
          [group.id],
        ),
      ).toBe(2);
    });
  });

  it("refuses to write when the confirmed plan no longer matches the balances", async () => {
    await inRollback(async (c) => {
      const { owe, group, owner, ownerMember } = await seed(c);
      const plan = await settlementPlan(owe, owner.id, group.id);
      // The user confirmed a plan that is the reverse of the real one.
      const stale = plan.transfers.map((transfer) => ({
        from: transfer.to,
        to: transfer.from,
        amount_minor: transfer.amount_minor,
      }));

      await expect(
        settleAllBalances(
          owe,
          owner.id,
          group.id,
          { description: "Liquidar", occurred_on: "2026-12-08", expected: stale },
          "stale-plan",
        ),
      ).rejects.toThrow(/settlement plan changed/);

      expect(
        await count(
          c,
          "select count(*) from module_owe_no.owe_no_movements where group_id = $1 and kind = 'settlement'",
          [group.id],
        ),
      ).toBe(0);
      const untouched = await balances(owe, owner.id, group.id);
      expect(untouched.get(ownerMember.id)).toBe(
        plan.transfers.reduce((sum, transfer) => sum + transfer.amount_minor, 0),
      );
    });
  });
});

/**
 * Deps with a real connection per transaction, so two confirmations can
 * overlap. Savepoints on one connection cannot hold an advisory lock in another
 * session.
 */
async function liveDeps(): Promise<{ deps: OweDeps; close: () => Promise<void> }> {
  const clients: Client[] = [];
  const open = async (): Promise<Client> => {
    const client = new Client({ connectionString: dbUrl() });
    await client.connect();
    clients.push(client);
    return client;
  };
  const base = await open();
  return {
    deps: {
      db: {
        query: (sql: string, params: unknown[] = []) => query(base, sql, params),
      },
      withTransaction: async <T,>(fn: (tx: OweDb) => Promise<T>): Promise<T> => {
        const client = await open();
        await client.query("BEGIN");
        try {
          const tx: OweDb = {
            query: (sql: string, params: unknown[] = []) => query(client, sql, params),
          };
          const result = await fn(tx);
          await client.query("COMMIT");
          return result;
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      },
    },
    close: async () => {
      for (const client of clients) await client.end();
    },
  };
}

/** Dependency order: a movement's payer is not cascaded by its group. */
async function deleteTestGroup(c: ClientBase, groupId: string): Promise<void> {
  await c.query(
    "delete from module_owe_no.owe_no_movement_shares where movement_id in (select id from module_owe_no.owe_no_movements where group_id = $1)",
    [groupId],
  );
  await c.query("delete from module_owe_no.owe_no_movements where group_id = $1", [groupId]);
  await c.query("delete from module_owe_no.owe_no_idempotency where group_id = $1", [groupId]);
  await c.query("delete from module_owe_no.owe_no_categories where group_id = $1", [groupId]);
  await c.query("delete from module_owe_no.owe_no_blocks where group_id = $1", [groupId]);
  await c.query("delete from module_owe_no.owe_no_members where group_id = $1", [groupId]);
  await c.query("delete from module_owe_no.owe_no_groups where id = $1", [groupId]);
}

describe("owe-no settle-all concurrency", () => {
  it("two confirmations queue on the group lock and write the plan once", async () => {
    const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
    const live: Array<{ close: () => Promise<void> }> = [];
    let blocker: Client | null = null;
    let monitor: Client | null = null;
    let adminId = "";
    let ownerId = "";
    let groupId = "";
    let root: Caller | null = null;
    let installedByTest = false;

    try {
      await withClient(async (c) => {
        const admin = await createTestUser(c, {
          email: email("race-root"),
          role: "super_admin",
          displayName: "Root",
        });
        adminId = admin.id;
        ownerId = (
          await createTestUser(c, { email: email("race-owner"), role: "user", displayName: "Ana" })
        ).id;
        root = { kind: "session", userId: admin.id, role: "super_admin" };
      });

      const { rows: registry } = await withClient((c) =>
        query(c, "select 1 from public.module_registry where key = 'owe-no'"),
      );
      installedByTest = registry.length === 0;
      if (installedByTest) {
        await withClient(async (c) => {
          await c.query("BEGIN");
          try {
            await installModule(modulesDeps(c), root!, manifest);
            await activateModule(modulesDeps(c), root!, "owe-no");
            await c.query("COMMIT");
          } catch (error) {
            await c.query("ROLLBACK");
            throw error;
          }
        });
      }

      // Committed: both overlapping transactions must see it from their own
      // connections. Luis pays; Ana owes half.
      await withClient(async (c) => {
        await c.query("BEGIN");
        try {
          const deps = oweDeps(c);
          const group = await createGroup(deps, ownerId, { name: "Carrera", currency: "EUR" });
          groupId = group.id;
          await addMember(deps, ownerId, groupId, { displayName: "Luis" });
          const members = await listMembers(deps, ownerId, groupId);
          const owner = members.find((member) => member.user_id === ownerId)!;
          const luis = members.find((member) => member.display_name === "Luis")!;
          await addMovement(deps, ownerId, groupId, {
            kind: "expense",
            description: "Cena",
            amount_minor: 1000,
            occurred_on: "2026-12-08",
            paid_by: luis.id,
            participants: [{ memberId: owner.id }, { memberId: luis.id }],
          });
          await c.query("COMMIT");
        } catch (error) {
          await c.query("ROLLBACK");
          throw error;
        }
      });

      // Hold the group's lock so both confirmations queue behind it; without
      // the lock they would both read the same debt and write it twice.
      blocker = new Client({ connectionString: dbUrl() });
      await blocker.connect();
      await blocker.query("BEGIN");
      await blocker.query("select pg_advisory_xact_lock(hashtext($1::text))", [groupId]);

      const first = await liveDeps();
      const second = await liveDeps();
      live.push(first, second);
      const attempts = Promise.allSettled([
        settleAllBalances(
          first.deps,
          ownerId,
          groupId,
          { description: "Liquidar", occurred_on: "2026-12-08" },
          "tab-a",
        ),
        settleAllBalances(
          second.deps,
          ownerId,
          groupId,
          { description: "Liquidar", occurred_on: "2026-12-08" },
          "tab-b",
        ),
      ]);

      monitor = new Client({ connectionString: dbUrl() });
      await monitor.connect();
      const deadline = Date.now() + 5_000;
      let waiting = 0;
      while (Date.now() < deadline) {
        waiting = await count(
          monitor,
          `select count(*) from pg_stat_activity
            where datname = current_database()
              and wait_event_type = 'Lock'
              and query ilike '%pg_advisory_xact_lock%'`,
        );
        if (waiting >= 2) break;
        await new Promise((wake) => setTimeout(wake, 25));
      }
      expect(waiting).toBeGreaterThanOrEqual(2);

      await blocker.query("ROLLBACK");
      const results = await attempts;
      expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);

      await withClient(async (c) => {
        expect(
          await count(
            c,
            "select count(*) from module_owe_no.owe_no_movements where group_id = $1 and kind = 'settlement'",
            [groupId],
          ),
        ).toBe(1);
      });
    } finally {
      for (const item of live) await item.close().catch(() => undefined);
      if (blocker) {
        await blocker.query("ROLLBACK").catch(() => undefined);
        await blocker.end().catch(() => undefined);
      }
      if (monitor) await monitor.end().catch(() => undefined);
      await withClient(async (c) => {
        await c.query("BEGIN");
        try {
          if (groupId) {
            await deleteTestGroup(c, groupId);
            await c.query("delete from public.event_outbox where resource->>'group_id' = $1", [
              groupId,
            ]);
          }
          if (ownerId) {
            await c.query("delete from public.profiles where id = any($1::uuid[])", [
              [adminId, ownerId],
            ]);
            await c.query("delete from auth.users where id = any($1::uuid[])", [
              [adminId, ownerId],
            ]);
          }
          if (installedByTest && root) {
            await uninstallModule(modulesDeps(c), root, "owe-no", manifest, true);
          }
          await c.query("COMMIT");
        } catch (error) {
          await c.query("ROLLBACK");
          throw error;
        }
      }).catch(() => undefined);
    }
  });
});
