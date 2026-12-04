import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { query, withClient } from "../pg.js";
import { listModules, reorderModules, type ModulesDeps } from "@027apps/core/modules/service.js";
import type { Caller } from "@027apps/core/api/types.js";

const admin: Caller = {
  kind: "session",
  userId: "00000000-0000-4000-8000-000000000001",
  role: "admin",
};

const uniq = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const digest = `sha256:${"0".repeat(64)}`;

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

function deps(c: ClientBase): ModulesDeps {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  return { db, withTransaction: (fn) => fn(db) };
}

async function seed(c: ClientBase, key: string, installedAt: string): Promise<void> {
  await query(
    c,
    `insert into public.module_registry
       (key, name, version, state, is_public, mcp_exposed, manifest_digest, installed_at)
     values ($1, $1, '1.0.0', 'active', true, 'read', $2, $3)`,
    [key, digest, installedAt],
  );
}

async function registryKeys(c: ClientBase): Promise<string[]> {
  const { rows } = await query(c, "select key from public.module_registry order by key");
  return rows.map((row) => String(row.key));
}

async function positions(c: ClientBase): Promise<Map<string, number>> {
  const { rows } = await query(c, "select key, sort_order from public.module_registry");
  return new Map(rows.map((row) => [String(row.key), Number(row.sort_order)]));
}

describe("module sort_order", () => {
  it("reorderModules writes 0..n-1 and listModules renders the new order", async () => {
    await inRollback(async (c) => {
      const a = `order-a-${uniq()}`;
      const b = `order-b-${uniq()}`;
      const d = `order-d-${uniq()}`;
      // Seeded against the visible order so the reorder has something to change.
      await seed(c, a, "2026-03-03T00:00:00.000Z");
      await seed(c, b, "2026-03-02T00:00:00.000Z");
      await seed(c, d, "2026-03-01T00:00:00.000Z");

      // The list must name every registry row, not only the new ones.
      const others = (await registryKeys(c)).filter((key) => ![a, b, d].includes(key));
      await reorderModules(deps(c), admin, [...others, d, a, b]);

      const sortOrder = await positions(c);
      expect(sortOrder.get(d)).toBe(others.length);
      expect(sortOrder.get(a)).toBe(others.length + 1);
      expect(sortOrder.get(b)).toBe(others.length + 2);

      const listed = await listModules(deps(c), admin, { limit: 100, offset: 0 });
      expect(listed.modules.slice(others.length, others.length + 3).map((module) => module.key)).toEqual([
        d,
        a,
        b,
      ]);
      // The view keeps its shape: the order is implicit in the list.
      expect(listed.modules[others.length]).not.toHaveProperty("sort_order");
    });
  });

  it("rejects a list that does not name every registry row", async () => {
    await inRollback(async (c) => {
      const key = `order-lonely-${uniq()}`;
      const other = `order-extra-${uniq()}`;
      // Two rows, so the list is missing one whatever the base registry holds
      // (a fresh CI database has none of the instance's modules).
      await seed(c, key, "2026-03-01T00:00:00.000Z");
      await seed(c, other, "2026-03-02T00:00:00.000Z");

      await expect(reorderModules(deps(c), admin, [key])).rejects.toMatchObject({
        code: "validation_failed",
        message: "the list must name every module",
      });
    });
  });

  it("the 0043 backfill preserves today's visible order", async () => {
    await inRollback(async (c) => {
      const older = `bf-old-${uniq()}`;
      const tieA = `bf-tie-a-${uniq()}`;
      const tieZ = `bf-tie-z-${uniq()}`;
      await seed(c, older, "2026-04-01T00:00:00.000Z");
      await seed(c, tieA, "2026-04-02T00:00:00.000Z");
      // Same instant: the key breaks the tie descending, as before the column.
      await seed(c, tieZ, "2026-04-02T00:00:00.000Z");

      const migration = readFileSync(
        new URL("../../../../supabase/migrations/0043_module_sort_order.sql", import.meta.url),
        "utf8",
      );
      // The ALTER is already applied: this transaction only proves the backfill.
      await c.query(migration.slice(migration.indexOf("update public.module_registry")));

      const { rows } = await query(
        c,
        "select sort_order from public.module_registry order by sort_order asc",
      );
      expect(rows.map((row) => Number(row.sort_order))).toEqual(rows.map((_, index) => index));

      const sortOrder = await positions(c);
      expect(sortOrder.get(tieZ)).toBeLessThan(sortOrder.get(tieA)!);
      expect(sortOrder.get(tieA)).toBeLessThan(sortOrder.get(older)!);
    });
  });
});
