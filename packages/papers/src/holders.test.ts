import { describe, expect, it } from "vitest";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { DocumentsDomainError } from "./errors";
import { createHolder, deleteHolder, listHolders, updateHolder } from "./holders";

const ACTOR = "33333333-3333-4333-8333-333333333333";
const HOLDER = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const OTHER_USER = "44444444-4444-4444-8444-444444444444";

type Call = { sql: string; params: unknown[] };

function codeOf(run: () => Promise<unknown>): Promise<string | null> {
  return run().then(
    () => null,
    (error) => {
      if (error instanceof DocumentsDomainError) return error.code;
      throw error;
    },
  );
}

function fakeDb(handler: (sql: string, params: unknown[]) => unknown): {
  db: QueryClient;
  calls: Call[];
} {
  const calls: Call[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      const result = handler(sql, params);
      if (result instanceof Error) throw result;
      return { rows: (result as Record<string, unknown>[]) ?? [] };
    },
  };
  return { db, calls };
}

const holderRow = {
  id: HOLDER,
  display_name: "Ana",
  user_id: USER,
  archived_at: null,
  created_by: ACTOR,
  created_at: new Date("2026-12-20T10:00:00.000Z"),
  updated_at: new Date("2026-12-20T10:00:00.000Z"),
};

describe("holder use cases", () => {
  it("lists only the caller's holders with their document count and orders active holders first", async () => {
    const { db, calls } = fakeDb(() => [{ ...holderRow, document_count: 2 }]);
    const holders = await listHolders({ db, now: () => new Date("2026-12-20T12:00:00.000Z") }, ACTOR);

    expect(holders).toEqual([
      {
        id: HOLDER,
        display_name: "Ana",
        user_id: USER,
        archived_at: null,
        created_by: ACTOR,
        created_at: "2026-12-20T10:00:00.000Z",
        updated_at: "2026-12-20T10:00:00.000Z",
        document_count: 2,
      },
    ]);
    expect(calls[0]!.sql).toContain("where h.owner_id = $1");
    expect(calls[0]!.sql).toContain("d.holder_id = h.id and d.owner_id = $1");
    expect(calls[0]!.sql).toContain("order by (h.archived_at is not null) asc");
    expect(calls[0]!.params).toEqual([ACTOR]);
  });

  it("creates a holder with a trimmed name and validates the input before touching the database", async () => {
    const { db, calls } = fakeDb(() => [{ ...holderRow, display_name: "Ana", user_id: null }]);
    const holder = await createHolder(
      { db, now: () => new Date("2026-12-20T12:00:00.000Z") },
      ACTOR,
      { display_name: "  Ana  " },
    );
    expect(holder.display_name).toBe("Ana");
    expect(calls[0]!.sql).toContain("insert into module_papers.paper_holders");
    expect(calls[0]!.sql).toContain("owner_id");
    expect(calls[0]!.params).toEqual([
      "Ana",
      null,
      ACTOR,
      "2026-12-20T12:00:00.000Z",
    ]);

    const untouched = fakeDb(() => []);
    expect(await codeOf(() => createHolder(untouched, ACTOR, { display_name: "   " }))).toBe(
      "validation_failed",
    );
    expect(
      await codeOf(() => createHolder(untouched, ACTOR, { display_name: "x".repeat(81) })),
    ).toBe("validation_failed");
    expect(
      await codeOf(() =>
        createHolder(untouched, ACTOR, { display_name: "Ana", user_id: "not-a-uuid" }),
      ),
    ).toBe("validation_failed");
    expect(untouched.calls).toHaveLength(0);
  });

  it("maps a duplicate active name to conflict and an unknown user_id to validation_failed", async () => {
    for (const [code, expected] of [
      ["23505", "conflict"],
      ["23503", "validation_failed"],
    ] as const) {
      const error = Object.assign(new Error("db error"), { code });
      const { db } = fakeDb(() => error);
      expect(await codeOf(() => createHolder({ db }, ACTOR, { display_name: "Ana" }))).toBe(
        expected,
      );
    }
  });

  it("updates name, user and archive state without touching state of documents", async () => {
    let updatedParams: unknown[] = [];
    const { db } = fakeDb((sql, params) => {
      if (sql.includes("for update")) return [holderRow];
      if (sql.includes("update module_papers.paper_holders")) {
        updatedParams = params;
        return [{ ...holderRow, display_name: "Ana María", archived_at: new Date("2026-12-20T12:00:00.000Z") }];
      }
      return [];
    });
    const holder = await updateHolder(
      { db, now: () => new Date("2026-12-20T12:00:00.000Z") },
      ACTOR,
      HOLDER,
      { display_name: "  Ana María ", archived: true },
    );
    expect(holder.display_name).toBe("Ana María");
    expect(holder.archived_at).toBe("2026-12-20T12:00:00.000Z");
    expect(updatedParams).toEqual([
      HOLDER,
      "Ana María",
      USER,
      "2026-12-20T12:00:00.000Z",
      "2026-12-20T12:00:00.000Z",
      ACTOR,
    ]);
  });

  it("relinks or unlinks a holder without changing ownership or document access", async () => {
    let updatedSql = "";
    let updatedParams: unknown[] = [];
    const { db } = fakeDb((sql, params) => {
      if (sql.includes("for update")) return [holderRow];
      if (sql.includes("update module_papers.paper_holders")) {
        updatedSql = sql;
        updatedParams = params;
        return [{ ...holderRow, user_id: OTHER_USER }];
      }
      return [];
    });
    const holder = await updateHolder({ db }, ACTOR, HOLDER, { user_id: OTHER_USER });
    expect(holder.user_id).toBe(OTHER_USER);
    expect(updatedSql).toContain("where id = $1 and owner_id = $6");
    expect(updatedParams[2]).toBe(OTHER_USER);
    expect(updatedParams[5]).toBe(ACTOR);
    expect(updatedSql).not.toContain("visibility");
  });

  it("updates and deletes only the caller's own holders", async () => {
    const { db, calls } = fakeDb((sql) => {
      if (sql.includes("for update")) return [];
      return [];
    });
    expect(await codeOf(() => updateHolder({ db }, ACTOR, HOLDER, { archived: true }))).toBe(
      "not_found",
    );
    expect(await codeOf(() => deleteHolder({ db }, ACTOR, HOLDER))).toBe("not_found");
    expect(calls[0]!.sql).toContain("where id = $1 and owner_id = $2");
    expect(calls[0]!.params).toEqual([HOLDER, ACTOR]);
    expect(calls[1]!.sql).toContain("where id = $1 and owner_id = $2");
    expect(calls[1]!.params).toEqual([HOLDER, ACTOR]);
  });

  it("rejects an empty patch and a malformed holder id", async () => {
    const { db } = fakeDb(() => [holderRow]);
    expect(await codeOf(() => updateHolder({ db }, ACTOR, HOLDER, {}))).toBe("validation_failed");
    expect(
      await codeOf(() => updateHolder({ db }, ACTOR, "not-a-uuid", { archived: true })),
    ).toBe("validation_failed");
  });

  it("deletes an empty holder and refuses one with documents", async () => {
    const withDocs = fakeDb((sql) => {
      if (sql.includes("for update")) return [{ id: HOLDER }];
      if (sql.includes("count(*)")) return [{ total: 2 }];
      return [];
    });
    expect(await codeOf(() => deleteHolder({ db: withDocs.db }, ACTOR, HOLDER))).toBe(
      "holder_has_documents",
    );

    const empty = fakeDb((sql) => {
      if (sql.includes("for update")) return [{ id: HOLDER }];
      if (sql.includes("count(*)")) return [{ total: 0 }];
      return [];
    });
    await expect(deleteHolder({ db: empty.db }, ACTOR, HOLDER)).resolves.toEqual({
      id: HOLDER,
      deleted: true,
    });
    expect(empty.calls.at(-1)!.sql).toContain("delete from module_papers.paper_holders");
    expect(empty.calls.at(-1)!.sql).toContain("owner_id = $2");
  });
});
