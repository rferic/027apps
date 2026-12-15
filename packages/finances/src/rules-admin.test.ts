import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { deleteRule, listRules, updateRule } from "./rules-admin";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const RULE = "66666666-6666-4666-8666-666666666666";
const NOW = new Date("2026-12-15T10:00:00.000Z");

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
} = {}): { db: QueryClient; statements: { sql: string; params: unknown[] }[] } {
  const statements: { sql: string; params: unknown[] }[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("select 1 from module_finances.members")) {
        return { rows: options.member === false ? [] : [{ "?column?": 1 }] };
      }
      if (sql.includes("from module_finances.categories")) {
        return { rows: options.category === false ? [] : [{ key: params[0] }] };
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
});
