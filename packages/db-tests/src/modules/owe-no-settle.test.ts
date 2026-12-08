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
  acceptInvitation,
  addMember,
  addMovement,
  balances,
  createGroup,
  listMembers,
  listMovements,
  settleAllBalances,
  settlementPlan,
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
});
