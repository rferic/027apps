import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { listMovements, bulkUpdateMovements, MOVEMENT_BULK_MAX_ROWS } from "./movements";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER_ACCOUNT = "11111111-1111-4111-8111-222222222222";
const BANK = "22222222-2222-4222-8222-222222222222";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const RULE = "66666666-6666-4666-8666-666666666666";
const NOW = "2026-12-17T10:00:00.000Z";

interface Statement {
  sql: string;
  params: unknown[];
}

interface FakeOptions {
  rows?: Record<string, unknown>[];
  role?: "owner" | "member" | "viewer" | null;
  categories?: string[];
  envelopeOwners?: Record<string, string>;
  rules?: Record<string, unknown>[];
  countOverride?: number;
}

function movementRow(index: number, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: `44444444-4444-4444-8444-${String(index + 1).padStart(12, "0")}`,
    import_id: null,
    account_id: ACCOUNT,
    bank_account_id: BANK,
    occurred_on: `2026-11-${String((index % 28) + 1).padStart(2, "0")}`,
    amount_minor: -4250 - index,
    currency: "EUR",
    concept: "COMPRA MERCADONA",
    normalized_concept: "mercadona",
    category_key: "food.groceries",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: null,
    matched_rule_id: RULE,
    occurrence: 1,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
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
    hits: 3,
    last_hit_at: null,
    learned_from: null,
    created_by: USER,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

function parseCondition(condition: string, params: unknown[]): (row: Record<string, unknown>) => boolean {
  const placeholder = (name: string): unknown => params[Number(name) - 1];
  const text = condition.trim();
  if (text === "mv.envelope_id is null") return (row) => row.envelope_id === null;
  const matchers: Array<[RegExp, (row: Record<string, unknown>, value: unknown) => boolean]> = [
    [/^mv\.account_id = \$(\d+)::uuid$/, (row, value) => String(row.account_id) === String(value)],
    [/^mv\.bank_account_id = \$(\d+)::uuid$/, (row, value) => String(row.bank_account_id) === String(value)],
    [/^mv\.import_id = \$(\d+)::uuid$/, (row, value) => row.import_id !== null && String(row.import_id) === String(value)],
    [/^mv\.occurred_on >= \$(\d+)::date$/, (row, value) => String(row.occurred_on) >= String(value)],
    [/^mv\.occurred_on <= \$(\d+)::date$/, (row, value) => String(row.occurred_on) <= String(value)],
    [/^mv\.category_key = any\(\$(\d+)::text\[\]\)$/, (row, value) => (value as string[]).includes(String(row.category_key))],
    [/^mv\.nature = \$(\d+)$/, (row, value) => String(row.nature) === String(value)],
    [/^mv\.recurring = \$(\d+)$/, (row, value) => String(row.recurring) === String(value)],
    [/^mv\.cost_type = \$(\d+)$/, (row, value) => String(row.cost_type) === String(value)],
    [/^mv\.beneficiary = \$(\d+)$/, (row, value) => String(row.beneficiary) === String(value)],
    [/^mv\.reimbursable = \$(\d+)$/, (row, value) => String(row.reimbursable) === String(value)],
    [/^mv\.envelope_id = \$(\d+)::uuid$/, (row, value) => String(row.envelope_id) === String(value)],
    [
      /^position\(\$(\d+) in translate\(lower\(mv\.concept\)/,
      (row, value) =>
        String(row.concept ?? "")
          .normalize("NFD")
          .replace(/\p{Diacritic}/gu, "")
          .toLowerCase()
          .includes(String(value)),
    ],
  ];
  for (const [pattern, check] of matchers) {
    const match = pattern.exec(text);
    if (match) return (row) => check(row, placeholder(match[1]!));
  }
  throw new Error(`unsupported condition: ${condition}`);
}

function whereMatcher(sql: string, params: unknown[]): (row: Record<string, unknown>) => boolean {
  const match = /where ([\s\S]*?)(?:\s+group by|\s+order by|\s+limit|$)/.exec(sql);
  if (!match) return () => true;
  const conditions = match[1]!.split(/\s+and\s+/).map((condition) => parseCondition(condition, params));
  return (row) => conditions.every((condition) => condition(row));
}

function fakeDb(options: FakeOptions = {}) {
  const state = {
    rows: (options.rows ?? [movementRow(0)]).map((row) => ({ ...row })),
    rules: (options.rules ?? []).map((row) => ({ ...row })),
    statements: [] as Statement[],
    decisions: [] as Array<{
      movement_id: string;
      account_id: string;
      actor_id: string;
      overrode_rule_id: string | null;
      before: Record<string, unknown>;
      after: Record<string, unknown>;
      created_at: string;
    }>,
    writes: 0,
  };
  const categories = new Set(options.categories ?? ["food.groceries", "home.goods", "trabajo.meals", "internal.transfer"]);

  const query: QueryClient["query"] = async (sql, params = []) => {
    state.statements.push({ sql, params });
    const compact = sql.replace(/\s+/g, " ").trim();
    if (compact.startsWith("select role from module_finances.members")) {
      if (options.role === null) return { rows: [] };
      return { rows: [{ role: options.role ?? "member" }] };
    }
    if (compact.includes("from module_finances.categories")) {
      return { rows: categories.has(String(params[0])) ? [{ key: params[0] }] : [] };
    }
    if (compact.includes("from module_finances.envelopes")) {
      const owner = options.envelopeOwners
        ? options.envelopeOwners[String(params[1])] ?? null
        : String(params[1]) === ENVELOPE
          ? ACCOUNT
          : null;
      return { rows: owner === String(params[0]) ? [{ id: params[1] }] : [] };
    }
    if (compact.includes("from module_finances.rules")) {
      return {
        rows: state.rules.filter(
          (rule) =>
            String(rule.account_id) === String(params[0]) &&
            String(rule.pattern) === String(params[1]) &&
            rule.bank_account_id === null &&
            rule.match === "exact" &&
            rule.amount_minor === null,
        ),
      };
    }
    if (compact.includes("from module_finances.movements mv")) {
      if (compact.includes("group by mv.currency")) {
        return { rows: [{ currency: "EUR", amount_minor: "-4250" }] };
      }
      if (compact.includes("count(*)::int as total")) {
        const match = whereMatcher(compact, params);
        const total = options.countOverride ?? state.rows.filter(match).length;
        return { rows: [{ total }] };
      }
      const match = whereMatcher(compact, params);
      const limit = Number(params[params.length - 1] ?? 100000);
      const rows = state.rows
        .filter(match)
        .sort((left, right) => {
          const byDate = String(right.occurred_on).localeCompare(String(left.occurred_on));
          if (byDate !== 0) return byDate;
          const byCreated = String(right.created_at).localeCompare(String(left.created_at));
          if (byCreated !== 0) return byCreated;
          return String(right.id).localeCompare(String(left.id));
        })
        .slice(0, limit)
        .map((row) => ({ ...row }));
      return { rows };
    }
    if (compact.startsWith("update module_finances.movements") && compact.includes("from unnest")) {
      state.writes += 1;
      const [now, ids, category, nature, recurring, costType, beneficiary, reimbursable, envelope, accountId] =
        params as [string, string[], string[], string[], string[], string[], string[], string[], Array<string | null>, string];
      ids.forEach((id, index) => {
        const row = state.rows.find((entry) => entry.id === id && entry.account_id === accountId);
        if (!row) return;
        Object.assign(row, {
          category_key: category[index],
          nature: nature[index],
          recurring: recurring[index],
          cost_type: costType[index],
          beneficiary: beneficiary[index],
          reimbursable: reimbursable[index],
          envelope_id: envelope[index],
          updated_at: now,
        });
      });
      return { rows: [] };
    }
    if (compact.startsWith("update module_finances.movements")) {
      state.writes += 1;
      const [id, category, nature, recurring, costType, beneficiary, reimbursable, envelope, now, accountId] =
        params as [string, string, string, string, string, string, string, string | null, string, string];
      const row = state.rows.find((entry) => entry.id === id && entry.account_id === accountId);
      if (row) {
        Object.assign(row, {
          category_key: category,
          nature,
          recurring,
          cost_type: costType,
          beneficiary,
          reimbursable,
          envelope_id: envelope,
          updated_at: now,
        });
      }
      return { rows: [] };
    }
    if (compact.startsWith("insert into module_finances.movement_decisions")) {
      state.writes += 1;
      if (compact.includes("from unnest")) {
        const [accountId, actorId, now, ids, ruleIds, beforeEach, afterEach] = params as [
          string,
          string,
          string,
          string[],
          Array<string | null>,
          string[],
          string[],
        ];
        ids.forEach((id, index) => {
          state.decisions.push({
            movement_id: id,
            account_id: accountId,
            actor_id: actorId,
            overrode_rule_id: ruleIds[index] ?? null,
            before: JSON.parse(beforeEach[index]!) as Record<string, unknown>,
            after: JSON.parse(afterEach[index]!) as Record<string, unknown>,
            created_at: now,
          });
        });
      } else {
        const [id, accountId, actorId, ruleId, before, after, now] = params as [
          string,
          string,
          string,
          string | null,
          string,
          string,
          string,
        ];
        state.decisions.push({
          movement_id: id,
          account_id: accountId,
          actor_id: actorId,
          overrode_rule_id: ruleId,
          before: JSON.parse(before) as Record<string, unknown>,
          after: JSON.parse(after) as Record<string, unknown>,
          created_at: now,
        });
      }
      return { rows: [] };
    }
    if (compact.startsWith("insert into module_finances.rules")) {
      state.writes += 1;
      const [
        id, accountId, bankAccountId, origin, pattern, match, amountMinor, category, nature,
        recurring, costType, beneficiary, reimbursable, envelope, active, precedence,
        normalizationVersion, hits, lastHitAt, learnedFrom, createdBy, createdAt, updatedAt,
      ] = params as unknown[];
      state.rules.push({
        id,
        account_id: accountId,
        bank_account_id: bankAccountId,
        origin,
        pattern,
        match,
        amount_minor: amountMinor,
        category_key: category,
        nature,
        recurring,
        cost_type: costType,
        beneficiary,
        reimbursable,
        envelope_id: envelope,
        active,
        precedence,
        normalization_version: normalizationVersion,
        hits,
        last_hit_at: lastHitAt,
        learned_from: learnedFrom ? JSON.parse(String(learnedFrom)) : null,
        created_by: createdBy,
        created_at: createdAt,
        updated_at: updatedAt,
      });
      return { rows: [] };
    }
    if (compact.startsWith("update module_finances.rules")) {
      state.writes += 1;
      const [
        id, category, nature, recurring, costType, beneficiary, reimbursable, envelope,
        learnedFrom, hits, lastHitAt, updatedAt, accountId, active,
      ] = params as unknown[];
      const rule = state.rules.find((entry) => entry.id === id && entry.account_id === accountId);
      if (rule) {
        Object.assign(rule, {
          category_key: category,
          nature,
          recurring,
          cost_type: costType,
          beneficiary,
          reimbursable,
          envelope_id: envelope,
          learned_from: learnedFrom ? JSON.parse(String(learnedFrom)) : null,
          hits,
          last_hit_at: lastHitAt,
          updated_at: updatedAt,
          active,
        });
      }
      return { rows: [] };
    }
    throw new Error(`unexpected query: ${sql}`);
  };

  const db: QueryClient = { query };
  const withTransaction = async <T>(fn: (client: QueryClient) => Promise<T>): Promise<T> => {
    const rowsSnapshot = structuredClone(state.rows);
    const rulesSnapshot = structuredClone(state.rules);
    const decisionsLength = state.decisions.length;
    const writesSnapshot = state.writes;
    try {
      return await fn(db);
    } catch (error) {
      state.rows.splice(0, state.rows.length, ...rowsSnapshot);
      state.rules.splice(0, state.rules.length, ...rulesSnapshot);
      state.decisions.length = decisionsLength;
      state.writes = writesSnapshot;
      throw error;
    }
  };
  return { db, state, deps: { db, withTransaction, now: () => new Date(NOW) } };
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

describe("bulk movement reclassification", () => {
  it("previews a bounded sample and distinct concepts without writing anything", async () => {
    const rows = Array.from({ length: 25 }, (_, index) => movementRow(index));
    const { state, deps } = fakeDb({ rows, role: "owner" });
    const result = await bulkUpdateMovements(deps, USER, {
      account_id: ACCOUNT,
      filters: { from: "2026-11-01", to: "2026-11-30" },
      changes: { category_key: "home.goods" },
      dry_run: true,
    });

    expect(result).toMatchObject({
      dry_run: true,
      matched_count: 25,
      updated_count: 0,
      rule_updated: false,
      distinct_concepts: 1,
      learn_rule_possible: true,
      truncated: true,
    });
    expect(result.sample).toHaveLength(20);
    expect(result.sample[0]).toMatchObject({
      id: movementRow(24).id,
      occurred_on: movementRow(24).occurred_on,
      concept: "COMPRA MERCADONA",
      amount_minor: -4250 - 24,
      currency: "EUR",
      category_key: "food.groceries",
    });
    expect(state.writes).toBe(0);
    expect(state.rows).toEqual(rows);
    expect(state.decisions).toHaveLength(0);
  });

  it("matches exactly the same filters as the movements list", async () => {
    const filters = {
      from: "2026-11-01",
      to: "2026-11-30",
      categories: ["food.groceries", "home.goods"],
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
      beneficiary: "household",
      reimbursable: "no",
      envelope_id: ENVELOPE,
    };
    const list = fakeDb({ rows: [movementRow(0, { envelope_id: ENVELOPE })] });
    await listMovements(list.deps, USER, {
      accountId: ACCOUNT,
      from: filters.from,
      to: filters.to,
      categories: filters.categories,
      nature: "one_off",
      recurring: "no",
      costType: "variable",
      beneficiary: "household",
      reimbursable: "no",
      envelopeId: ENVELOPE,
      limit: 25,
      offset: 0,
    });
    const bulk = fakeDb({ rows: [movementRow(0, { envelope_id: ENVELOPE })] });
    const preview = await bulkUpdateMovements(bulk.deps, USER, {
      account_id: ACCOUNT,
      filters,
      changes: { category_key: "home.goods" },
      dry_run: true,
    });
    expect(preview.matched_count).toBe(1);

    const listCount = list.state.statements.find((entry) => entry.sql.includes("count(*)::int as total"))!;
    const bulkCount = bulk.state.statements.find((entry) => entry.sql.includes("count(*)::int as total"))!;
    expect(listCount.params.slice(1)).toEqual(bulkCount.params);
    const listWhere = /where ([\s\S]*?)$/.exec(listCount.sql.replace(/\s+/g, " "))![1]!.trim();
    const bulkWhere = /where ([\s\S]*?)$/.exec(bulkCount.sql.replace(/\s+/g, " "))![1]!.trim();
    // Same conditions and parameter order: the list starts at $2 (after user id), bulk at $1.
    expect(bulkWhere.replace(/\$(\d+)/g, (_, n) => `$${Number(n) + 1}`)).toBe(listWhere);
    expect(bulkCount.sql).toContain("mv.account_id = $1::uuid");
  });

  it("applies to every matched movement and only those, auditing one decision per change", async () => {
    const rows = [
      movementRow(0, { occurred_on: "2026-11-03" }),
      movementRow(1, { occurred_on: "2026-11-04" }),
      movementRow(2, { occurred_on: "2026-11-05", category_key: "home.goods" }),
      movementRow(3, { occurred_on: "2026-11-06", account_id: OTHER_ACCOUNT }),
    ];
    const { state, deps } = fakeDb({ rows, role: "member" });
    const result = await bulkUpdateMovements(deps, USER, {
      account_id: ACCOUNT,
      filters: { categories: ["food.groceries"], from: "2026-11-01", to: "2026-11-30" },
      changes: { category_key: "home.goods", nature: "one_off" },
    });

    expect(result).toMatchObject({
      dry_run: false,
      matched_count: 2,
      updated_count: 2,
      rule_updated: false,
      distinct_concepts: 1,
      learn_rule_possible: true,
      truncated: false,
    });
    const byId = new Map(state.rows.map((row) => [String(row.id), row]));
    expect(byId.get(String(movementRow(0).id))?.category_key).toBe("home.goods");
    expect(byId.get(String(movementRow(1).id))?.category_key).toBe("home.goods");
    expect(byId.get(String(movementRow(2).id))?.category_key).toBe("home.goods");
    expect(byId.get(String(movementRow(3).id))?.account_id).toBe(OTHER_ACCOUNT);
    expect(state.decisions).toHaveLength(2);
    expect(state.decisions.map((decision) => decision.movement_id).sort()).toEqual(
      [movementRow(0).id, movementRow(1).id].sort(),
    );
    expect(state.decisions[0]).toMatchObject({
      account_id: ACCOUNT,
      actor_id: USER,
      overrode_rule_id: RULE,
      created_at: NOW,
      before: {
        category_key: "food.groceries",
        nature: "one_off",
        recurring: "no",
        cost_type: "variable",
        beneficiary: "household",
        reimbursable: "no",
        envelope_id: null,
      },
      after: {
        category_key: "home.goods",
        nature: "one_off",
        recurring: "no",
        cost_type: "variable",
        beneficiary: "household",
        reimbursable: "no",
        envelope_id: null,
      },
    });
  });

  it("updates and audits only the rows whose classification actually changes", async () => {
    const rows = [
      movementRow(0, { category_key: "home.goods" }),
      movementRow(1, { category_key: "food.groceries" }),
    ];
    const { state, deps } = fakeDb({ rows, role: "owner" });
    const result = await bulkUpdateMovements(deps, USER, {
      account_id: ACCOUNT,
      filters: { from: "2026-11-01", to: "2026-11-30" },
      changes: { category_key: "home.goods" },
    });
    expect(result).toMatchObject({ matched_count: 2, updated_count: 2 });
    expect(state.decisions).toHaveLength(1);
    expect(state.decisions[0]?.movement_id).toBe(movementRow(1).id);
    expect(state.decisions[0]?.before).toMatchObject({ category_key: "food.groceries" });
    expect(state.decisions[0]?.after).toMatchObject({ category_key: "home.goods" });
    expect(state.rows.every((row) => row.category_key === "home.goods")).toBe(true);
  });

  it("is idempotent-ish when the same changes are applied twice", async () => {
    const { state, deps } = fakeDb({ rows: [movementRow(0), movementRow(1)], role: "owner" });
    const payload = {
      account_id: ACCOUNT,
      filters: { from: "2026-11-01", to: "2026-11-30" },
      changes: { category_key: "home.goods" },
    };
    const first = await bulkUpdateMovements(deps, USER, payload);
    const second = await bulkUpdateMovements(deps, USER, payload);
    expect(first.updated_count).toBe(2);
    expect(second.updated_count).toBe(2);
    expect(second.matched_count).toBe(2);
    expect(state.decisions).toHaveLength(2);
    expect(state.rows.every((row) => row.category_key === "home.goods")).toBe(true);
  });

  it("rejects viewer, non-member and invalid domain values without writing", async () => {
    const viewer = fakeDb({ role: "viewer" });
    expect(
      (
        await domainError(() =>
          bulkUpdateMovements(viewer.deps, USER, {
            account_id: ACCOUNT,
            filters: {},
            changes: { category_key: "home.goods" },
          }),
        )
      ).code,
    ).toBe("forbidden");
    expect(viewer.state.writes).toBe(0);

    const outsider = fakeDb({ role: null });
    expect(
      (
        await domainError(() =>
          bulkUpdateMovements(outsider.deps, USER, {
            account_id: ACCOUNT,
            filters: {},
            changes: { category_key: "home.goods" },
          }),
        )
      ).code,
    ).toBe("not_found");
    expect(outsider.state.writes).toBe(0);

    const invalidCategory = fakeDb({ role: "owner" });
    const categoryError = await domainError(() =>
      bulkUpdateMovements(invalidCategory.deps, USER, {
        account_id: ACCOUNT,
        filters: {},
        changes: { category_key: "nope.nope" },
      }),
    );
    expect(categoryError.code).toBe("validation_failed");
    expect(categoryError.details).toMatchObject({ reason: "invalid_category" });

    const badReimbursable = fakeDb({ role: "owner" });
    const reimbursableError = await domainError(() =>
      bulkUpdateMovements(badReimbursable.deps, USER, {
        account_id: ACCOUNT,
        filters: {},
        changes: { reimbursable: "yes" },
      }),
    );
    expect(reimbursableError.details).toMatchObject({
      reason: "reimbursable_requires_work_category",
    });

    const badEnvelope = fakeDb({ role: "owner", envelopeOwners: {} });
    const envelopeError = await domainError(() =>
      bulkUpdateMovements(badEnvelope.deps, USER, {
        account_id: ACCOUNT,
        filters: {},
        changes: { envelope_id: ENVELOPE },
      }),
    );
    expect(envelopeError.details).toMatchObject({ reason: "invalid_envelope" });

    for (const fake of [invalidCategory, badReimbursable, badEnvelope]) {
      expect(fake.state.writes).toBe(0);
      expect(fake.state.decisions).toHaveLength(0);
    }
  });

  it("normalises an internal transfer to the transfer nature", async () => {
    const { state, deps } = fakeDb({ role: "owner" });
    const result = await bulkUpdateMovements(deps, USER, {
      account_id: ACCOUNT,
      filters: {},
      changes: { category_key: "internal.transfer", nature: "one_off" },
    });
    expect(result).toMatchObject({ matched_count: 1, updated_count: 1 });
    expect(state.rows[0]).toMatchObject({
      category_key: "internal.transfer",
      nature: "transfer",
    });
  });

  it("updates the active exact account rule once all affected movements share one concept", async () => {
    const rows = [movementRow(0), movementRow(1)];
    const created = fakeDb({ rows, role: "owner" });
    const result = await bulkUpdateMovements(created.deps, USER, {
      account_id: ACCOUNT,
      filters: { categories: ["food.groceries"] },
      changes: { category_key: "home.goods" },
      learn_rule: true,
    });
    expect(result.rule_updated).toBe(true);
    expect(created.state.rules).toHaveLength(1);
    expect(created.state.rules[0]).toMatchObject({
      account_id: ACCOUNT,
      bank_account_id: null,
      origin: "confirmation",
      pattern: "mercadona",
      match: "exact",
      amount_minor: null,
      category_key: "home.goods",
      active: true,
      hits: 0,
      last_hit_at: null,
      created_by: USER,
      created_at: NOW,
      updated_at: NOW,
      learned_from: {
        movement_id: movementRow(1).id,
        occurred_on: "2026-11-02",
        concept: "COMPRA MERCADONA",
        matched_rule_id: null,
        changed_destination: false,
      },
    });

    const existing = fakeDb({
      rows,
      role: "owner",
      rules: [ruleRow({ active: false })],
    });
    const updated = await bulkUpdateMovements(existing.deps, USER, {
      account_id: ACCOUNT,
      filters: { categories: ["food.groceries"] },
      changes: { category_key: "home.goods" },
      learn_rule: true,
    });
    expect(updated.rule_updated).toBe(true);
    expect(existing.state.rules).toHaveLength(1);
    expect(existing.state.rules[0]).toMatchObject({
      id: RULE,
      account_id: ACCOUNT,
      bank_account_id: null,
      pattern: "mercadona",
      category_key: "home.goods",
      active: true,
      hits: 4,
      last_hit_at: NOW,
      updated_at: NOW,
    });
  });

  it("rejects learn_rule with several concepts and leaves everything unchanged", async () => {
    const rows = [
      movementRow(0, { normalized_concept: "mercadona" }),
      movementRow(1, { normalized_concept: "iberdrola" }),
    ];
    const { state, deps } = fakeDb({ rows, role: "owner" });
    const before = structuredClone(state.rows);
    const error = await domainError(() =>
      bulkUpdateMovements(deps, USER, {
        account_id: ACCOUNT,
        filters: {},
        changes: { category_key: "home.goods" },
        learn_rule: true,
      }),
    );
    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({ reason: "multiple_concepts", count: 2 });
    expect(state.writes).toBe(0);
    expect(state.rows).toEqual(before);
    expect(state.rules).toHaveLength(0);
    expect(state.decisions).toHaveLength(0);

    const preview = await bulkUpdateMovements(deps, USER, {
      account_id: ACCOUNT,
      filters: {},
      changes: { category_key: "home.goods" },
      dry_run: true,
    });
    expect(preview).toMatchObject({
      matched_count: 2,
      distinct_concepts: 2,
      learn_rule_possible: false,
    });
  });

  it("handles zero matches as a successful no-op without creating a rule", async () => {
    const { state, deps } = fakeDb({ rows: [], role: "owner" });
    const dry = await bulkUpdateMovements(deps, USER, {
      account_id: ACCOUNT,
      filters: {},
      changes: { category_key: "home.goods" },
      dry_run: true,
      learn_rule: true,
    });
    expect(dry).toMatchObject({
      dry_run: true,
      matched_count: 0,
      updated_count: 0,
      distinct_concepts: 0,
      learn_rule_possible: false,
      rule_updated: false,
      truncated: false,
      sample: [],
    });
    const applied = await bulkUpdateMovements(deps, USER, {
      account_id: ACCOUNT,
      filters: {},
      changes: { category_key: "home.goods" },
      learn_rule: true,
    });
    expect(applied).toMatchObject({
      dry_run: false,
      matched_count: 0,
      updated_count: 0,
      rule_updated: false,
    });
    expect(state.writes).toBe(0);
    expect(state.rules).toHaveLength(0);
  });

  it("rejects sets over the row cap before selecting or writing", async () => {
    const { state, deps } = fakeDb({
      rows: [],
      role: "owner",
      countOverride: MOVEMENT_BULK_MAX_ROWS + 1,
    });
    const error = await domainError(() =>
      bulkUpdateMovements(deps, USER, {
        account_id: ACCOUNT,
        filters: {},
        changes: { category_key: "home.goods" },
        dry_run: true,
      }),
    );
    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({
      reason: "too_many_movements",
      count: MOVEMENT_BULK_MAX_ROWS + 1,
      max: MOVEMENT_BULK_MAX_ROWS,
    });
    expect(state.writes).toBe(0);
  });
});
