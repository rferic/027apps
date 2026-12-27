import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  correctMovement,
  listImportOptions,
  listMovements,
  movementCorrectionSchema,
} from "./movements";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER_ACCOUNT = "11111111-1111-4111-8111-222222222222";
const BANK = "22222222-2222-4222-8222-222222222222";
const MOVEMENT = "44444444-4444-4444-8444-444444444444";
const RULE = "66666666-6666-4666-8666-666666666666";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const NOW = "2026-12-14T10:00:00.000Z";

interface Statement {
  sql: string;
  params: unknown[];
}

function movementRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: MOVEMENT,
    import_id: "55555555-5555-4555-8555-555555555555",
    account_id: ACCOUNT,
    bank_account_id: BANK,
    occurred_on: "2026-11-03",
    amount_minor: "-4250",
    currency: "EUR",
    concept: "COMPRA MERCADONA",
    normalized_concept: "mercadona",
    dedupe_concept: "compra mercadona",
    normalization_version: 1,
    category_key: "food.groceries",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: null,
    matched_rule_id: RULE,
    dedupe_key: "a".repeat(64),
    occurrence: 1,
    created_by: USER,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    role: "member",
    ...overrides,
  };
}

function fakeDb(options: {
  movement?: Record<string, unknown> | null;
  category?: boolean;
  envelope?: boolean;
  accounts?: Record<string, unknown>[];
  banks?: Record<string, unknown>[];
  envelopes?: Record<string, unknown>[];
  movements?: Record<string, unknown>[];
  total?: number;
} = {}): { db: QueryClient; statements: Statement[] } {
  const statements: Statement[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("from module_finances.categories")) {
        return { rows: options.category === false ? [] : [{ key: "food.groceries" }] };
      }
      if (sql.includes("from module_finances.envelopes")) {
        if (sql.includes("where account_id = any")) return { rows: options.envelopes ?? [] };
        return { rows: options.envelope === false ? [] : [{ id: ENVELOPE }] };
      }
      if (sql.includes("from module_finances.movements") && sql.includes("join module_finances.members")) {
        if (sql.includes("count(*)")) return { rows: [{ total: options.total ?? 1 }] };
        if (sql.includes("for update")) {
          const row = options.movement === undefined ? movementRow() : options.movement;
          return { rows: row ? [row] : [] };
        }
        return { rows: options.movements ?? [movementRow()] };
      }
      if (sql.includes("from module_finances.accounts")) {
        return { rows: options.accounts ?? [] };
      }
      if (sql.includes("from module_finances.bank_accounts")) {
        return { rows: options.banks ?? [] };
      }
      if (sql.includes("update module_finances.movements")) {
        return { rows: [{ updated_at: NOW }] };
      }
      if (sql.includes("insert into module_finances.movement_decisions")) {
        return { rows: [] };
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

describe("movement correction", () => {
  it("updates only the classification and records an override decision", async () => {
    const { db, statements } = fakeDb({
      movement: movementRow({ envelope_id: ENVELOPE, role: "owner" }),
      category: true,
      envelope: true,
    });
    const view = await correctMovement(
      { db, now: () => new Date(NOW) },
      USER,
      MOVEMENT,
      {
        category_key: "vehicle.fuel",
        nature: "one_off",
        recurring: "no",
        cost_type: "variable",
        beneficiary: "household",
        reimbursable: "no",
        envelope_id: null,
      },
    );

    expect(view).toMatchObject({
      id: MOVEMENT,
      category_key: "vehicle.fuel",
      envelope_id: null,
      amount_minor: -4250,
      concept: "COMPRA MERCADONA",
      updated_at: NOW,
    });

    const update = statements.find((entry) => entry.sql.includes("update module_finances.movements"));
    expect(update).toBeDefined();
    expect(update!.sql).toContain("category_key = $2");
    expect(update!.sql).not.toContain("amount_minor =");
    expect(update!.params.slice(0, 8)).toEqual([
      MOVEMENT,
      "vehicle.fuel",
      "one_off",
      "no",
      "variable",
      "household",
      "no",
      null,
    ]);

    const decision = statements.find((entry) =>
      entry.sql.includes("insert into module_finances.movement_decisions"),
    );
    expect(decision).toBeDefined();
    expect(decision!.sql).toContain("'override'");
    expect(decision!.params).toEqual(
      expect.arrayContaining([MOVEMENT, ACCOUNT, USER, RULE, NOW]),
    );
    const before = JSON.parse(String(decision!.params[4])) as Record<string, unknown>;
    const after = JSON.parse(String(decision!.params[5])) as Record<string, unknown>;
    expect(before).toEqual({
      category_key: "food.groceries",
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
      beneficiary: "household",
      reimbursable: "no",
      envelope_id: ENVELOPE,
    });
    expect(after).toEqual({ ...before, category_key: "vehicle.fuel", envelope_id: null });
  });

  it("merges a partial patch with the stored classification", async () => {
    const { db, statements } = fakeDb();
    const view = await correctMovement({ db }, USER, MOVEMENT, { beneficiary: "children" });
    expect(view).toMatchObject({
      category_key: "food.groceries",
      nature: "one_off",
      beneficiary: "children",
      reimbursable: "no",
    });
    expect(statements.some((entry) => entry.sql.includes("insert into module_finances.movement_decisions"))).toBe(true);
  });

  it("rejects a viewer, a hidden movement, an unknown category and bad invariants", async () => {
    const viewer = fakeDb({ movement: movementRow({ role: "viewer" }) });
    expect(
      (await domainError(() => correctMovement({ db: viewer.db }, USER, MOVEMENT, { beneficiary: "me" }))).code,
    ).toBe("forbidden");
    expect(
      viewer.statements.some((entry) => entry.sql.includes("update module_finances.movements")),
    ).toBe(false);

    const hidden = fakeDb({ movement: null });
    expect(
      (await domainError(() => correctMovement({ db: hidden.db }, USER, MOVEMENT, { beneficiary: "me" }))).code,
    ).toBe("not_found");

    const unknownCategory = fakeDb({ category: false });
    expect(
      (
        await domainError(() =>
          correctMovement({ db: unknownCategory.db }, USER, MOVEMENT, { category_key: "nope.nope" }),
        )
      ).code,
    ).toBe("validation_failed");

    const failedCategory = fakeDb({ category: false });
    const unknown = await domainError(() =>
      correctMovement({ db: failedCategory.db }, USER, MOVEMENT, { category_key: "nope.nope" }),
    );
    expect(unknown.details).toMatchObject({ reason: "invalid_category" });

    const badReimbursable = fakeDb();
    const reimbursable = await domainError(() =>
      correctMovement({ db: badReimbursable.db }, USER, MOVEMENT, { reimbursable: "yes" }),
    );
    expect(reimbursable.details).toMatchObject({ reason: "reimbursable_requires_work_category" });

    const badEnvelope = fakeDb({ envelope: false });
    const envelope = await domainError(() =>
      correctMovement({ db: badEnvelope.db }, USER, MOVEMENT, { envelope_id: ENVELOPE }),
    );
    expect(envelope.details).toMatchObject({ reason: "invalid_envelope" });
  });

  it("normalises an internal transfer to the transfer nature", async () => {
    const { db, statements } = fakeDb();
    const view = await correctMovement({ db }, USER, MOVEMENT, {
      category_key: "internal.transfer",
      nature: "one_off",
    });
    expect(view).toMatchObject({
      category_key: "internal.transfer",
      nature: "transfer",
    });
    const update = statements.find((entry) =>
      entry.sql.includes("update module_finances.movements"),
    );
    expect(update?.params[1]).toBe("internal.transfer");
    expect(update?.params[2]).toBe("transfer");
  });

  it("does not write a decision when nothing changes", async () => {
    const { db, statements } = fakeDb();
    const view = await correctMovement({ db }, USER, MOVEMENT, {
      category_key: "food.groceries",
      beneficiary: "household",
    });
    expect(view.category_key).toBe("food.groceries");
    expect(statements.some((entry) => entry.sql.includes("update module_finances.movements"))).toBe(false);
    expect(statements.some((entry) => entry.sql.includes("insert into module_finances.movement_decisions"))).toBe(false);
  });

  it("keeps the patch schema strict: only classification fields are accepted", () => {
    expect(
      movementCorrectionSchema.safeParse({ concept: "OTHER", amount_minor: 100 }).success,
    ).toBe(false);
    expect(movementCorrectionSchema.safeParse({}).success).toBe(false);
    expect(
      movementCorrectionSchema.safeParse({ category_key: "food.groceries", envelope_id: ENVELOPE })
        .success,
    ).toBe(true);
  });
});

describe("finances panel queries", () => {
  it("lists the caller's active accounts with their bank accounts and envelopes", async () => {
    const { db, statements } = fakeDb({
      accounts: [
        { id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner" },
      ],
      banks: [
        {
          id: BANK,
          account_id: ACCOUNT,
          name: "Cuenta nómina",
          institution: "Banco",
          kind: "checking",
          currency: "EUR",
          iban_last4: "1234",
        },
      ],
      envelopes: [
        { id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" },
      ],
    });
    const options = await listImportOptions({ db }, USER);
    expect(options.accounts).toEqual([
      {
        id: ACCOUNT,
        name: "Familia",
        base_currency: "EUR",
        role: "owner",
        bank_accounts: [
          {
            id: BANK,
            name: "Cuenta nómina",
            institution: "Banco",
            kind: "checking",
            currency: "EUR",
            iban_last4: "1234",
          },
        ],
      },
    ]);
    expect(options.envelopes).toEqual([
      { id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" },
    ]);
    expect(statements[0]!.sql).toContain("join module_finances.members m");
    expect(statements[0]!.sql).toContain("m.user_id = $1");
    expect(statements[0]!.sql).toContain("m.state = 'active'");
    expect(statements[0]!.sql).not.toMatch(/left join module_finances\.members/i);
    expect(statements[0]!.params).toEqual([USER]);
  });

  it("returns empty options without querying banks when the caller has no accounts", async () => {
    const { db, statements } = fakeDb({ accounts: [] });
    await expect(listImportOptions({ db }, USER)).resolves.toEqual({ accounts: [], envelopes: [] });
    expect(statements).toHaveLength(1);
  });

  it("lists movements through active membership with filters and pagination", async () => {
    const { db, statements } = fakeDb({
      movements: [movementRow()],
      total: 30,
      banks: [{ id: BANK, account_id: ACCOUNT }],
    });
    const result = await listMovements(
      { db },
      USER,
      { accountId: ACCOUNT, bankAccountId: BANK, importId: null, limit: 25, offset: 25 },
    );
    expect(result.total).toBe(30);
    expect(result.movements).toHaveLength(1);
    expect(result.movements[0]).toMatchObject({ id: MOVEMENT, amount_minor: -4250 });
    expect(statements[0]!.sql).toContain("from module_finances.bank_accounts");
    expect(statements[1]!.sql).toContain("count(*)::int as total");
    expect(statements[1]!.sql).toContain("join module_finances.members m");
    expect(statements[1]!.sql).toContain("m.user_id = $1");
    expect(statements[1]!.sql).toContain("m.state = 'active'");
    expect(statements[1]!.sql).not.toMatch(/left join module_finances\.members/i);
    expect(statements[1]!.params).toEqual([USER, ACCOUNT, BANK]);
    expect(statements[2]!.params).toEqual([USER, ACCOUNT, BANK, 25, 25]);
  });


  it("filters movements by date range, categories, closed attributes and envelope", async () => {
    const { db, statements } = fakeDb({ movements: [movementRow()], total: 1 });
    const result = await listMovements({ db }, USER, {
      from: "2026-11-01",
      to: "2026-11-30",
      categories: ["food.groceries", "food.cafes"],
      nature: "one_off",
      recurring: "no",
      costType: "variable",
      beneficiary: "household",
      reimbursable: "no",
      envelopeId: ENVELOPE,
      limit: 25,
      offset: 0,
    });
    expect(result.total).toBe(1);
    expect(result.movements).toHaveLength(1);
    const count = statements[0]!;
    expect(count.sql).toContain("mv.occurred_on >= $2::date");
    expect(count.sql).toContain("mv.occurred_on <= $3::date");
    expect(count.sql).toContain("mv.category_key = any($4::text[])");
    expect(count.sql).toContain("mv.envelope_id = $10::uuid");
    expect(count.params).toEqual([
      USER,
      "2026-11-01",
      "2026-11-30",
      ["food.groceries", "food.cafes"],
      "one_off",
      "no",
      "variable",
      "household",
      "no",
      ENVELOPE,
    ]);
    expect(statements[2]!.sql).toContain("group by mv.currency");
    expect(result.totals).toEqual([{ currency: "EUR", amount_minor: -4250 }]);

    const noEnvelope = fakeDb({ movements: [movementRow({ envelope_id: null })] });
    await listMovements({ db: noEnvelope.db }, USER, { noEnvelope: true });
    expect(noEnvelope.statements[0]!.sql).toContain("mv.envelope_id is null");
  });

  it("rejects malformed movement filters before querying the database", async () => {
    const { db, statements } = fakeDb();
    for (const query of [
      { from: "not-a-date" },
      { from: "2026-11-30", to: "2026-11-01" },
      { categories: ["not a key"] },
      { nature: "monthly" },
      { envelopeId: ENVELOPE, noEnvelope: true },
    ]) {
      const error = await domainError(() => listMovements({ db }, USER, query as never));
      expect(error.code).toBe("validation_failed");
    }
    expect(statements).toHaveLength(0);
  });

  it("rejects malformed, foreign or cross-group bank account filters without leaking data", async () => {
    const malformedDb = fakeDb();
    const malformed = await domainError(() =>
      listMovements({ db: malformedDb.db }, USER, {
        accountId: ACCOUNT,
        bankAccountId: "not-a-uuid",
      }),
    );
    expect(malformed.code).toBe("validation_failed");
    expect(malformedDb.statements).toHaveLength(0);

    const foreignDb = fakeDb({ banks: [] });
    const foreign = await domainError(() =>
      listMovements({ db: foreignDb.db }, USER, {
        accountId: ACCOUNT,
        bankAccountId: BANK,
      }),
    );
    expect(foreign.code).toBe("not_found");
    expect(foreignDb.statements.some((entry) => entry.sql.includes("from module_finances.movements"))).toBe(false);

    const otherGroupDb = fakeDb({ banks: [{ id: BANK, account_id: OTHER_ACCOUNT }] });
    const crossGroup = await domainError(() =>
      listMovements({ db: otherGroupDb.db }, USER, {
        accountId: ACCOUNT,
        bankAccountId: BANK,
      }),
    );
    expect(crossGroup.code).toBe("not_found");
    expect(otherGroupDb.statements.some((entry) => entry.sql.includes("from module_finances.movements"))).toBe(false);
  });

  it("rejects a malformed id before touching the database", async () => {
    const { db, statements } = fakeDb();
    expect(
      (await domainError(() => correctMovement({ db }, USER, "not-a-uuid", { beneficiary: "me" }))).code,
    ).toBe("validation_failed");
    expect(statements).toHaveLength(0);
  });
});
