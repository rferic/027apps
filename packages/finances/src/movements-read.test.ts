import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  listMovementPage,
  MOVEMENT_PAGE_SIZE,
  movementListQuerySchema,
} from "./movements";

const USER = "33333333-3333-4333-8333-333333333333";
const OTHER_USER = "33333333-3333-4333-8333-444444444444";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER_ACCOUNT = "11111111-1111-4111-8111-222222222222";
const BANK = "22222222-2222-4222-8222-222222222222";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const membership = new Map<string, string>([
  [USER, ACCOUNT],
  [OTHER_USER, OTHER_ACCOUNT],
]);

function movementRow(index = 0, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const occurred = `2026-11-${String((index % 28) + 1).padStart(2, "0")}`;
  return {
    id: `44444444-4444-4444-8444-${String(index + 1).padStart(12, "0")}`,
    import_id: "55555555-5555-4555-8555-555555555555",
    account_id: ACCOUNT,
    bank_account_id: BANK,
    occurred_on: occurred,
    amount_minor: -4250 - index,
    currency: "EUR",
    concept: `COMPRA ${index}`,
    normalized_concept: `compra ${index}`,
    category_key: "food.groceries",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: ENVELOPE,
    matched_rule_id: null,
    occurrence: 1,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

function fakeDb(options: {
  rows?: Record<string, unknown>[];
  byUser?: Map<string, Record<string, unknown>[]>;
} = {}): { db: QueryClient; statements: { sql: string; params: unknown[] }[] } {
  const statements: { sql: string; params: unknown[] }[] = [];
  const db: QueryClient = {
    async query(sql, params = []) {
      statements.push({ sql, params });
      if (!sql.includes("from module_finances.movements")) {
        throw new Error(`unexpected query: ${sql}`);
      }
      if (options.byUser) {
        const own = new Set(
          [...membership]
            .filter(([user]) => user === String(params[0]))
            .map(([, account]) => account),
        );
        const rows = options.byUser.get(String(params[0])) ?? [];
        return { rows: rows.filter((row) => own.has(String(row.account_id))) };
      }
      return { rows: options.rows ?? [movementRow()] };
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

describe("listMovementPage filters", () => {
  it("passes every filter to the membership-scoped query", async () => {
    const { db, statements } = fakeDb();
    const result = await listMovementPage({ db }, USER, {
      account_id: ACCOUNT,
      from: "2026-01-01",
      to: "2026-12-31",
      category_key: ["vehicle.fuel", "vehicle.insurance"],
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
      beneficiary: "household",
      reimbursable: "no",
      envelope_id: ENVELOPE,
    });

    expect(result.next_cursor).toBeNull();
    expect(result.movements).toHaveLength(1);
    expect(result.movements[0]).toMatchObject({
      id: movementRow().id,
      account_id: ACCOUNT,
      amount_minor: -4250,
      category_key: "food.groceries",
    });
    const [statement] = statements;
    expect(statement!.sql).toContain("join module_finances.members m");
    expect(statement!.sql).toContain("m.user_id = $1");
    expect(statement!.sql).toContain("m.state = 'active'");
    expect(statement!.sql).toContain("mv.occurred_on >= $2::date");
    expect(statement!.sql).toContain("mv.occurred_on <= $3::date");
    expect(statement!.params).toEqual([
      USER,
      "2026-01-01",
      "2026-12-31",
      ACCOUNT,
      ["vehicle.fuel", "vehicle.insurance"],
      "one_off",
      "no",
      "variable",
      "household",
      "no",
      ENVELOPE,
      null,
      null,
      null,
      MOVEMENT_PAGE_SIZE + 1,
    ]);
  });

  it("accepts a single category key and leaves omitted filters null", async () => {
    const { db, statements } = fakeDb();
    await listMovementPage({ db }, USER, {
      from: "2026-01-01",
      to: "2026-01-31",
      category_key: "vehicle.fuel",
    });
    expect(statements[0]!.params).toEqual([
      USER,
      "2026-01-01",
      "2026-01-31",
      null,
      ["vehicle.fuel"],
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      MOVEMENT_PAGE_SIZE + 1,
    ]);
  });

  it("paginates with an opaque cursor and sends the keyset of the last row", async () => {
    const firstRows = Array.from({ length: MOVEMENT_PAGE_SIZE + 1 }, (_, index) =>
      movementRow(index),
    );
    const first = fakeDb({ rows: firstRows });
    const pageOne = await listMovementPage({ db: first.db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
    });
    expect(pageOne.movements).toHaveLength(MOVEMENT_PAGE_SIZE);
    expect(pageOne.next_cursor).toEqual(expect.any(String));
    const cursorPayload = JSON.parse(
      Buffer.from(pageOne.next_cursor!, "base64url").toString("utf8"),
    ) as Record<string, unknown>;
    expect(cursorPayload).toEqual({
      v: 1,
      occurred_on: movementRow(MOVEMENT_PAGE_SIZE - 1).occurred_on,
      created_at: "2026-12-01T10:00:00.000Z",
      id: movementRow(MOVEMENT_PAGE_SIZE - 1).id,
    });

    const second = fakeDb({ rows: [movementRow(MOVEMENT_PAGE_SIZE)] });
    const pageTwo = await listMovementPage({ db: second.db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      cursor: pageOne.next_cursor!,
    });
    expect(pageTwo.movements).toHaveLength(1);
    expect(pageTwo.next_cursor).toBeNull();
    expect(second.statements[0]!.params.slice(11, 14)).toEqual([
      cursorPayload.occurred_on,
      cursorPayload.created_at,
      cursorPayload.id,
    ]);
  });

  it("isolates movements between callers through membership", async () => {
    const rows = new Map<string, Record<string, unknown>[]>([
      [USER, [movementRow(0, { account_id: ACCOUNT, id: "44444444-4444-4444-8444-000000000001" })]],
      [
        OTHER_USER,
        [
          movementRow(1, {
            account_id: OTHER_ACCOUNT,
            id: "44444444-4444-4444-8444-000000000002",
          }),
        ],
      ],
    ]);
    const { db } = fakeDb({ byUser: rows });
    const own = await listMovementPage({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
    });
    const other = await listMovementPage({ db }, OTHER_USER, {
      from: "2026-01-01",
      to: "2026-12-31",
      account_id: ACCOUNT,
    });

    expect(own.movements.map((movement) => movement.account_id)).toEqual([ACCOUNT]);
    expect(other.movements.map((movement) => movement.account_id)).toEqual([OTHER_ACCOUNT]);
    expect(other.movements.map((movement) => movement.account_id)).not.toContain(ACCOUNT);
  });

  it("validates dates, attributes, strict keys and cursors", async () => {
    const { db, statements } = fakeDb();
    expect(
      (await domainError(() =>
        listMovementPage({ db }, USER, { from: "2026-12-31", to: "2026-01-01" }),
      )).code,
    ).toBe("validation_failed");
    expect(
      (await domainError(() =>
        listMovementPage({ db }, USER, {
          from: "2026-01-01",
          to: "2026-12-31",
          nature: "not-a-nature",
        }),
      )).code,
    ).toBe("validation_failed");
    expect(
      (await domainError(() =>
        listMovementPage({ db }, USER, {
          from: "2026-01-01",
          to: "2026-12-31",
          cursor: "not-a-cursor",
        }),
      )).code,
    ).toBe("validation_failed");
    expect(
      (await domainError(() =>
        listMovementPage({ db }, "not-a-uuid", { from: "2026-01-01", to: "2026-12-31" }),
      )).code,
    ).toBe("validation_failed");
    expect(statements).toHaveLength(0);
    expect(
      movementListQuerySchema.safeParse({
        from: "2026-01-01",
        to: "2026-12-31",
        write: true,
      }).success,
    ).toBe(false);
  });

  it("selects no IBAN, connector or extraction fields", async () => {
    const { db, statements } = fakeDb();
    const result = await listMovementPage({ db }, USER, {
      from: "2026-01-01",
      to: "2026-12-31",
    });
    expect(JSON.stringify(result)).not.toMatch(/iban|connector|extract/i);
    expect(statements[0]!.sql).not.toMatch(/iban|ai_connector|extraction|raw/i);
  });
});
