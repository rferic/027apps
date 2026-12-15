import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { getImport, listImports } from "./imports";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const IMPORT_ID = "44444444-4444-4444-8444-444444444444";

interface Statement {
  sql: string;
  params: unknown[];
}

function importRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: IMPORT_ID,
    account_id: ACCOUNT,
    bank_account_id: BANK,
    period_start: "2026-11-01",
    period_end: "2026-11-30",
    currency: "EUR",
    movements_created: 2,
    movements_skipped: 1,
    movements_count: 2,
    ai_connector_id: null,
    ai_model: null,
    ai_prompt_version: null,
    checksum_ok: true,
    checksum_ack_reason: null,
    created_by: USER,
    created_at: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

function fakeDb(options: {
  member?: boolean;
  imports?: Record<string, unknown>[];
} = {}): { db: QueryClient; statements: Statement[] } {
  const statements: Statement[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (!/^\s*select\b/i.test(sql)) throw new Error(`unexpected write: ${sql}`);
      if (sql.includes("from module_finances.members")) {
        return { rows: options.member === false ? [] : [{ "?column?": 1 }] };
      }
      if (sql.includes("from module_finances.imports")) {
        return { rows: options.imports ?? [importRow()] };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { db, statements };
}

async function domainError(run: () => Promise<unknown>): Promise<DomainError> {
  return run().then(
    () => {
      throw new Error("expected a DomainError");
    },
    (error: unknown) => {
      if (error instanceof DomainError) return error;
      throw error;
    },
  );
}

describe("finances import history use cases", () => {
  it("lists imports visible through active membership, newest first", async () => {
    const { db, statements } = fakeDb();
    const imports = await listImports({ db }, USER);

    expect(imports).toEqual([
      {
        id: IMPORT_ID,
        account_id: ACCOUNT,
        bank_account_id: BANK,
        period_start: "2026-11-01",
        period_end: "2026-11-30",
        currency: "EUR",
        movements_created: 2,
        movements_skipped: 1,
        movements_count: 2,
        ai_connector_id: null,
        ai_model: null,
        ai_prompt_version: null,
        checksum_ok: true,
        checksum_ack_reason: null,
        created_by: USER,
        created_at: "2026-12-01T10:00:00.000Z",
      },
    ]);
    expect(statements[0]!.sql).toContain("join module_finances.members m");
    expect(statements[0]!.sql).toContain("m.user_id = $1");
    expect(statements[0]!.sql).toContain("m.state = 'active'");
    expect(statements[0]!.sql).not.toMatch(/left join module_finances\.members/i);
    expect(statements[0]!.sql).toContain("order by i.created_at desc");
    expect(statements[0]!.params).toEqual([USER]);
  });

  it("filters by account and verifies membership first", async () => {
    const { db, statements } = fakeDb();
    const imports = await listImports({ db }, USER, { accountId: ACCOUNT });
    expect(imports).toHaveLength(1);
    expect(statements[0]!.sql).toContain("from module_finances.members");
    expect(statements[0]!.params).toEqual([ACCOUNT, USER]);
    expect(statements[1]!.params).toEqual([USER, ACCOUNT]);
    expect(statements[1]!.sql).toContain("where i.account_id = $2");
  });

  it("answers not_found for an account the caller does not belong to", async () => {
    const { db, statements } = fakeDb({ member: false });
    const error = await domainError(() => listImports({ db }, USER, { accountId: ACCOUNT }));
    expect(error.code).toBe("not_found");
    expect(statements).toHaveLength(1);
    expect(statements[0]!.sql).toContain("from module_finances.members");
  });

  it("returns one visible import with its movement count", async () => {
    const { db, statements } = fakeDb({
      imports: [
        importRow({
          checksum_ok: null,
          checksum_ack_reason: "unverifiable",
          ai_model: "vision-model",
          movements_created: 0,
          movements_skipped: 3,
          movements_count: 0,
        }),
      ],
    });
    const view = await getImport({ db }, USER, IMPORT_ID);
    expect(view).toMatchObject({
      id: IMPORT_ID,
      checksum_ok: null,
      checksum_ack_reason: "unverifiable",
      ai_model: "vision-model",
      movements_created: 0,
      movements_skipped: 3,
      movements_count: 0,
    });
    expect(statements[0]!.sql).toContain("module_finances.members");
    expect(statements[0]!.params).toEqual([USER, IMPORT_ID]);
  });

  it("hides an unknown import and rejects a malformed id as not_found", async () => {
    const missing = fakeDb({ imports: [] });
    expect((await domainError(() => getImport({ db: missing.db }, USER, IMPORT_ID))).code).toBe(
      "not_found",
    );
    const malformed = fakeDb();
    expect(
      (await domainError(() => getImport({ db: malformed.db }, USER, "not-a-uuid"))).code,
    ).toBe("not_found");
    expect(malformed.statements).toHaveLength(0);
  });
});
