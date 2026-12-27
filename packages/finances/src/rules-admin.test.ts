import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { IdempotencyScope, IdempotencyStore } from "@027apps/core/api/idempotency.js";
import { createRule, deleteRule, listRules, updateRule } from "./rules-admin";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const RULE = "66666666-6666-4666-8666-666666666666";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const NOW = new Date("2026-12-15T10:00:00.000Z");

function duplicateError(): Error & { code: string } {
  return Object.assign(new Error("duplicate key"), { code: "23505" });
}

function ruleRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: RULE,
    account_id: ACCOUNT,
    bank_account_id: null,
    origin: "confirmation",
    pattern: "mercadona",
    match: "exact",
    amount_minor: null,
    category_key: "food.groceries",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: null,
    active: true,
    precedence: 0,
    normalization_version: 1,
    hits: 2,
    last_hit_at: null,
    learned_from: null,
    created_by: USER,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    role: "owner",
    ...overrides,
  };
}

function fakeDb(options: {
  rules?: Record<string, unknown>[];
  rule?: Record<string, unknown> | null;
  role?: string;
  member?: boolean;
  category?: boolean;
  accountArchived?: boolean;
  envelope?: boolean;
  envelopeArchived?: boolean;
  duplicate?: boolean;
  insertedRule?: Record<string, unknown>;
} = {}): { db: QueryClient; statements: { sql: string; params: unknown[] }[] } {
  const statements: { sql: string; params: unknown[] }[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("select 1 from module_finances.members")) {
        return { rows: options.member === false ? [] : [{ "?column?": 1 }] };
      }
      if (sql.includes("select a.id, a.archived_at, m.role")) {
        if (options.member === false) return { rows: [] };
        return {
          rows: [
            {
              id: ACCOUNT,
              archived_at: options.accountArchived ? "2026-12-02T10:00:00.000Z" : null,
              role: options.role ?? "owner",
            },
          ],
        };
      }
      if (sql.includes("from module_finances.categories")) {
        return { rows: options.category === false ? [] : [{ key: params[0] }] };
      }
      if (sql.includes("from module_finances.envelopes")) {
        if (sql.includes("archived_at is null") && options.envelopeArchived) return { rows: [] };
        return { rows: options.envelope === false ? [] : [{ id: params[1] }] };
      }
      if (sql.includes("insert into module_finances.rules")) {
        if (options.duplicate) throw duplicateError();
        return {
          rows: [
            options.insertedRule ??
              ruleRow({
                id: params[0],
                origin: "manual",
                pattern: params[4],
                match: params[5],
                category_key: params[7],
                nature: params[8],
                recurring: params[9],
                cost_type: params[10],
                beneficiary: params[11],
                reimbursable: params[12],
                envelope_id: params[13],
                active: params[14],
                hits: 0,
                created_by: params[20],
                created_at: params[21],
                updated_at: params[22],
              }),
          ],
        };
      }
      if (sql.includes("update module_finances.rules")) {
        return { rows: options.rules ?? [ruleRow()] };
      }
      if (sql.includes("delete from module_finances.rules")) return { rows: [] };
      if (sql.includes("from module_finances.rules r")) {
        if (sql.includes("where r.id = $1")) {
          const row = options.rule === undefined ? ruleRow({ role: options.role ?? "owner" }) : options.rule;
          return { rows: row ? [row] : [] };
        }
        return { rows: options.rules ?? [ruleRow()] };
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

describe("rules administration", () => {
  it("lists rules through active membership and filters by account", async () => {
    const { db, statements } = fakeDb();
    const rules = await listRules({ db }, USER);
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({ id: RULE, pattern: "mercadona", category_key: "food.groceries" });
    expect(statements[0]!.sql).toContain("m.state = 'active'");

    const filtered = fakeDb();
    await listRules({ db: filtered.db }, USER, { accountId: ACCOUNT });
    expect(filtered.statements[0]!.sql).toContain("select 1 from module_finances.members");
    expect(filtered.statements[1]!.params).toEqual([USER, ACCOUNT]);

    const outsider = fakeDb({ member: false });
    expect(
      (await domainError(() => listRules({ db: outsider.db }, USER, { accountId: ACCOUNT }))).code,
    ).toBe("not_found");
  });

  it("edits pattern and category, normalising the pattern and keeping past movements intact", async () => {
    const updated = ruleRow({
      pattern: "mercadona express",
      category_key: "food.restaurants",
      updated_at: NOW.toISOString(),
    });
    const { db, statements } = fakeDb({ rules: [updated] });
    const rule = await updateRule(
      { db, now: () => NOW },
      USER,
      RULE,
      { pattern: "MERCADONA EXPRESS", category_key: "food.restaurants" },
    );
    expect(rule).toMatchObject({ pattern: "mercadona express", category_key: "food.restaurants" });
    const update = statements.find((entry) => entry.sql.includes("update module_finances.rules"))!;
    expect(update.params).toEqual([
      RULE,
      "mercadona express",
      "food.restaurants",
      true,
      NOW.toISOString(),
      ACCOUNT,
    ]);
    expect(statements.some((entry) => entry.sql.includes("movements"))).toBe(false);
  });

  it("silences and reactivates a rule and rejects a viewer or unknown category", async () => {
    const silenced = fakeDb({ rules: [ruleRow({ active: false })] });
    const rule = await updateRule({ db: silenced.db }, USER, RULE, { active: false });
    expect(rule.active).toBe(false);

    const viewer = fakeDb({ role: "viewer" });
    expect(
      (await domainError(() => updateRule({ db: viewer.db }, USER, RULE, { active: false }))).code,
    ).toBe("forbidden");

    const unknown = fakeDb({ category: false });
    const error = await domainError(() =>
      updateRule({ db: unknown.db }, USER, RULE, { category_key: "nope.nope" }),
    );
    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({ reason: "invalid_category" });
  });

  it("deletes manual rules only and keeps learned rules", async () => {
    const manual = fakeDb({ rule: ruleRow({ origin: "manual" }) });
    await deleteRule({ db: manual.db }, USER, RULE);
    expect(manual.statements.some((entry) => entry.sql.includes("delete from module_finances.rules"))).toBe(true);

    const learned = fakeDb({ rule: ruleRow({ origin: "confirmation" }) });
    const error = await domainError(() => deleteRule({ db: learned.db }, USER, RULE));
    expect(error.code).toBe("conflict");
    expect(error.details).toMatchObject({ reason: "rule_not_manual" });
    expect(learned.statements.some((entry) => entry.sql.includes("delete from module_finances.rules"))).toBe(false);
  });

  it("creates a manual rule with normalised pattern, defaults and classification coherence", async () => {
    const seen: IdempotencyScope[] = [];
    const store: IdempotencyStore = {
      async claim(scope) {
        seen.push(scope);
        return { status: "claimed" };
      },
      async complete() {},
      async release() {},
    };
    const { db, statements } = fakeDb({ envelope: true });
    const rule = await createRule(
      { db, now: () => NOW, idempotencyStore: store },
      USER,
      {
        account_id: ACCOUNT,
        pattern: "  COMPRA MERCADONA  ",
        category_key: "food.groceries",
        nature: "subscription",
        recurring: "no",
        cost_type: "variable",
        envelope_id: ENVELOPE,
      },
      { idempotencyKey: "k-rule" },
    );
    expect(rule).toMatchObject({
      account_id: ACCOUNT,
      origin: "manual",
      pattern: "mercadona",
      match: "exact",
      category_key: "food.groceries",
      nature: "subscription",
      recurring: "yes",
      cost_type: "fixed",
      beneficiary: "household",
      reimbursable: "no",
      envelope_id: ENVELOPE,
      active: true,
      hits: 0,
      created_by: USER,
    });
    expect(seen[0]).toMatchObject({
      callerKind: "delegated",
      callerId: USER,
      endpoint: "finances/rules",
      key: "k-rule",
    });
    const insert = statements.find((entry) => entry.sql.includes("insert into module_finances.rules"))!;
    expect(insert.params.slice(1, 14)).toEqual([
      ACCOUNT,
      null,
      "manual",
      "mercadona",
      "exact",
      null,
      "food.groceries",
      "subscription",
      "yes",
      "fixed",
      "household",
      "no",
      ENVELOPE,
    ]);
    expect(insert.params.slice(14)).toEqual([true, 0, 1, 0, null, null, USER, NOW.toISOString(), NOW.toISOString()]);
  });

  it("accepts an explicit match and rejects invalid categories, envelopes, viewers and duplicates", async () => {
    const prefixed = fakeDb();
    const created = await createRule({ db: prefixed.db }, USER, {
      account_id: ACCOUNT,
      pattern: "mercadona",
      category_key: "food.groceries",
      match: "prefix",
    });
    expect(created.match).toBe("prefix");

    const badInputs = [
      { account_id: ACCOUNT, pattern: "   ", category_key: "food.groceries" },
      { account_id: ACCOUNT, pattern: "mercadona", category_key: "" },
      { account_id: ACCOUNT, pattern: "mercadona", category_key: "food.groceries", match: "regex" },
      { account_id: ACCOUNT, pattern: "mercadona", category_key: "food.groceries", nature: "nope" },
      { account_id: ACCOUNT, pattern: "mercadona", category_key: "food.groceries", envelope_id: "nope" },
      { account_id: "nope", pattern: "mercadona", category_key: "food.groceries" },
    ];
    for (const input of badInputs) {
      const error = await domainError(() =>
        createRule({ db: fakeDb().db }, USER, input as Parameters<typeof createRule>[2]),
      );
      expect(error.code).toBe("validation_failed");
    }

    const unknownCategory = fakeDb({ category: false });
    const categoryError = await domainError(() =>
      createRule({ db: unknownCategory.db }, USER, {
        account_id: ACCOUNT,
        pattern: "mercadona",
        category_key: "nope.nope",
      }),
    );
    expect(categoryError.code).toBe("validation_failed");
    expect(categoryError.details).toMatchObject({ reason: "invalid_category" });

    const foreignEnvelope = fakeDb({ envelope: false });
    const envelopeError = await domainError(() =>
      createRule({ db: foreignEnvelope.db }, USER, {
        account_id: ACCOUNT,
        pattern: "mercadona",
        category_key: "food.groceries",
        envelope_id: ENVELOPE,
      }),
    );
    expect(envelopeError.code).toBe("validation_failed");
    expect(envelopeError.details).toMatchObject({ reason: "invalid_envelope" });

    const archivedEnvelope = fakeDb({ envelopeArchived: true });
    const archivedEnvelopeError = await domainError(() =>
      createRule({ db: archivedEnvelope.db }, USER, {
        account_id: ACCOUNT,
        pattern: "mercadona",
        category_key: "food.groceries",
        envelope_id: ENVELOPE,
      }),
    );
    expect(archivedEnvelopeError.code).toBe("validation_failed");
    expect(archivedEnvelopeError.details).toMatchObject({ reason: "invalid_envelope" });
    const envelopeQuery = archivedEnvelope.statements.find((entry) =>
      entry.sql.includes("from module_finances.envelopes"),
    );
    expect(envelopeQuery?.sql).toContain("archived_at is null");

    const reimbursement = fakeDb();
    const reimbursableError = await domainError(() =>
      createRule({ db: reimbursement.db }, USER, {
        account_id: ACCOUNT,
        pattern: "mercadona",
        category_key: "food.groceries",
        reimbursable: "yes",
      }),
    );
    expect(reimbursableError.code).toBe("validation_failed");
    expect(reimbursableError.details).toMatchObject({ reason: "reimbursable_requires_work_category" });

    const transferNormalized = fakeDb();
    const transfer = await createRule({ db: transferNormalized.db }, USER, {
      account_id: ACCOUNT,
      pattern: "traspaso",
      category_key: "internal.transfer",
      nature: "one_off",
    });
    expect(transfer.nature).toBe("transfer");

    const viewer = fakeDb({ role: "viewer" });
    expect(
      (
        await domainError(() =>
          createRule({ db: viewer.db }, USER, {
            account_id: ACCOUNT,
            pattern: "mercadona",
            category_key: "food.groceries",
          }),
        )
      ).code,
    ).toBe("forbidden");
    const outsider = fakeDb({ member: false });
    expect(
      (
        await domainError(() =>
          createRule({ db: outsider.db }, USER, {
            account_id: ACCOUNT,
            pattern: "mercadona",
            category_key: "food.groceries",
          }),
        )
      ).code,
    ).toBe("not_found");
    const archived = fakeDb({ accountArchived: true });
    const archivedError = await domainError(() =>
      createRule({ db: archived.db }, USER, {
        account_id: ACCOUNT,
        pattern: "mercadona",
        category_key: "food.groceries",
      }),
    );
    expect(archivedError.code).toBe("conflict");
    expect(archivedError.details).toMatchObject({ reason: "account_archived" });
    const duplicate = fakeDb({ duplicate: true });
    const duplicateError = await domainError(() =>
      createRule({ db: duplicate.db }, USER, {
        account_id: ACCOUNT,
        pattern: "mercadona",
        category_key: "food.groceries",
      }),
    );
    expect(duplicateError.code).toBe("conflict");
    expect(duplicateError.details).toMatchObject({ reason: "duplicate_rule" });
  });
});
