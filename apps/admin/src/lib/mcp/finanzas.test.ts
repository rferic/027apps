import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { Caller } from "@027apps/core/api/types.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { validateManifest } from "@027apps/core/modules/manifest.js";
import { finanzasToolRegistry } from "./finanzas";

/**
 * Finances' MCP registry must cover the manifest exactly, stay read-only with
 * `finanzas:read`, and route every call through the module use cases with the
 * caller's active membership. The fake database mirrors the membership join
 * the real use cases run so cross-account isolation is exercised end to end.
 */

const USER = "33333333-3333-4333-8333-333333333333";
const OTHER_USER = "33333333-3333-4333-8333-444444444444";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER_ACCOUNT = "11111111-1111-4111-8111-222222222222";
const BANK = "22222222-2222-4222-8222-222222222222";
const OTHER_BANK = "22222222-2222-4222-8222-333333333333";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const MOVEMENT = "44444444-4444-4444-8444-444444444444";
const OTHER_MOVEMENT = "44444444-4444-4444-8444-555555555555";

const membership = new Map<string, string>([
  [USER, ACCOUNT],
  [OTHER_USER, OTHER_ACCOUNT],
]);

const accounts = [
  { id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner" },
  { id: OTHER_ACCOUNT, name: "Casa", base_currency: "EUR", role: "member" },
];

const banks = [
  {
    id: BANK,
    account_id: ACCOUNT,
    name: "Cuenta nómina",
    institution: "Banco",
    kind: "checking",
    currency: "EUR",
    iban_last4: "1234",
  },
  {
    id: OTHER_BANK,
    account_id: OTHER_ACCOUNT,
    name: "Ahorro",
    institution: null,
    kind: "savings",
    currency: "EUR",
    iban_last4: "9876",
  },
];

const movements = [
  {
    id: MOVEMENT,
    import_id: null,
    account_id: ACCOUNT,
    bank_account_id: BANK,
    occurred_on: "2026-11-03",
    amount_minor: -10000,
    currency: "EUR",
    concept: "COMPRA MERCADONA",
    normalized_concept: "mercadona",
    category_key: "food.groceries",
    category_label: "Groceries",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: ENVELOPE,
    envelope_name: "Coche",
    matched_rule_id: null,
    occurrence: 1,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
  },
  {
    id: "44444444-4444-4444-8444-666666666666",
    import_id: null,
    account_id: ACCOUNT,
    bank_account_id: BANK,
    occurred_on: "2026-11-04",
    amount_minor: -3000,
    currency: "EUR",
    concept: "TREN",
    normalized_concept: "tren",
    category_key: "trabajo.travel",
    category_label: "Travel",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "me",
    reimbursable: "yes",
    envelope_id: null,
    envelope_name: null,
    matched_rule_id: null,
    occurrence: 1,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
  },
  {
    id: OTHER_MOVEMENT,
    import_id: null,
    account_id: OTHER_ACCOUNT,
    bank_account_id: OTHER_BANK,
    occurred_on: "2026-11-05",
    amount_minor: -99999,
    currency: "EUR",
    concept: "OTHER HOUSEHOLD",
    normalized_concept: "other",
    category_key: "food.restaurants",
    category_label: "Restaurants and bars",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: null,
    envelope_name: null,
    matched_rule_id: null,
    occurrence: 1,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
  },
];

const state = vi.hoisted(() => ({
  statements: [] as { sql: string; params: unknown[] }[],
  db: null as unknown as QueryClient,
}));

function matchesFilter(value: unknown, expected: unknown): boolean {
  if (expected === null || expected === undefined) return true;
  if (Array.isArray(expected)) return expected.includes(value);
  return value === expected;
}

function filterMovements(
  visible: typeof movements,
  params: unknown[],
): typeof movements {
  const [from, to, accountId, categories, nature, recurring, costType, beneficiary, reimbursable, envelope] =
    params.slice(1, 11);
  return visible.filter(
    (movement) =>
      movement.occurred_on >= String(from) &&
      movement.occurred_on <= String(to) &&
      matchesFilter(movement.account_id, accountId) &&
      matchesFilter(movement.category_key, categories) &&
      matchesFilter(movement.nature, nature) &&
      matchesFilter(movement.recurring, recurring) &&
      matchesFilter(movement.cost_type, costType) &&
      matchesFilter(movement.beneficiary, beneficiary) &&
      matchesFilter(movement.reimbursable, reimbursable) &&
      matchesFilter(movement.envelope_id, envelope),
  );
}

function installFakeDb(): void {
  state.statements = [];
  state.db = {
    async query(sql, params = []) {
      state.statements.push({ sql, params });
      if (sql.includes("from module_finanzas.accounts")) {
        const allowed = membership.get(String(params[0]));
        return { rows: accounts.filter((account) => account.id === allowed) };
      }
      if (sql.includes("from module_finanzas.bank_accounts")) {
        const ids = new Set((params[0] as string[]) ?? []);
        return { rows: banks.filter((bank) => ids.has(bank.account_id)) };
      }
      if (sql.includes("from module_finanzas.movements")) {
        const own = membership.get(String(params[0]));
        const visible = movements.filter((movement) => movement.account_id === own);
        if (sql.includes("c.label as category_label")) return { rows: visible };
        return { rows: filterMovements(visible, params) };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
}

vi.mock("@/lib/finanzas", async () => {
  const { DomainError } = await import("@027apps/core/errors.js");
  return {
    finanzasDeps: async () => ({
      finanzas: { db: state.db },
      callerId(caller: { kind: string; userId?: string }) {
        if (caller.kind === "session" || caller.kind === "delegated" || caller.kind === "oauth") {
          return caller.userId;
        }
        throw new DomainError("insufficient_scope");
      },
    }),
  };
});

const MANIFEST = validateManifest(
  JSON.parse(
    readFileSync(new URL("../../../../../packages/finanzas/manifest.json", import.meta.url), "utf8"),
  ),
);

const delegated: Extract<Caller, { kind: "delegated" }> = {
  kind: "delegated",
  keyId: "key-1",
  scopes: ["finanzas:read"],
  roleCap: "user",
  userId: USER,
};

const otherDelegated: Extract<Caller, { kind: "delegated" }> = {
  ...delegated,
  keyId: "key-2",
  userId: OTHER_USER,
};

const service: Extract<Caller, { kind: "service" }> = {
  kind: "service",
  keyId: "key-3",
  scopes: [],
  roleCap: "admin",
};

function context(candidate: Caller) {
  return { caller: candidate, requestId: "req-1", moduleKey: "finanzas" };
}

beforeEach(() => {
  installFakeDb();
});

describe("Finances MCP registry", () => {
  it("covers the manifest's mcp_tools exactly and every tool is read-only with finanzas:read", () => {
    expect(Object.keys(finanzasToolRegistry).sort()).toEqual(
      MANIFEST.mcp_tools.map((tool) => tool.name).sort(),
    );
    expect(MANIFEST.mcp_tools.map((tool) => tool.name)).toEqual([
      "finances_list_accounts",
      "finances_list_movements",
      "finances_report",
    ]);
    for (const tool of MANIFEST.mcp_tools) {
      expect(tool.name.startsWith("finances_"), tool.name).toBe(true);
      expect(tool.kind, tool.name).toBe("read");
      expect(tool.scopes, tool.name).toEqual(["finanzas:read"]);
      expect(tool.audience, tool.name).toBe("user");
      expect(tool.exposure, tool.name).toBe("default");
    }
  });

  it("advertises every schema as a strict JSON object and requires the dates on the reads", () => {
    for (const [name, entry] of Object.entries(finanzasToolRegistry)) {
      const schema = z.toJSONSchema(entry.schema, { io: "input", unrepresentable: "any" });
      expect(schema, name).toMatchObject({ type: "object" });
      expect(entry.schema.safeParse(undefined).success, name).toBe(
        name === "finances_list_accounts",
      );
    }
  });

  it("lists only the caller's accounts and bank accounts, without IBAN or extraction data", async () => {
    const own = await finanzasToolRegistry.finances_list_accounts!.run({}, context(delegated));
    expect(own).toEqual({
      accounts: [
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
            },
          ],
        },
      ],
    });
    expect(JSON.stringify(own)).not.toMatch(/iban|connector|extract/i);
    expect(state.statements[0]!.params).toEqual([USER]);

    const other = await finanzasToolRegistry.finances_list_accounts!.run(
      {},
      context(otherDelegated),
    );
    expect(other).toEqual({
      accounts: [
        {
          id: OTHER_ACCOUNT,
          name: "Casa",
          base_currency: "EUR",
          role: "member",
          bank_accounts: [
            {
              id: OTHER_BANK,
              name: "Ahorro",
              institution: null,
              kind: "savings",
              currency: "EUR",
            },
          ],
        },
      ],
    });
  });

  it("filters movements by membership, date, attributes and envelope, and never leaks another account", async () => {
    const result = await finanzasToolRegistry.finances_list_movements!.run(
      {
        from: "2026-11-01",
        to: "2026-11-30",
        category_key: "food.groceries",
        nature: "one_off",
        recurring: "no",
        cost_type: "variable",
        beneficiary: "household",
        reimbursable: "no",
        envelope_id: ENVELOPE,
      },
      context(delegated),
    );
    expect(result).toMatchObject({
      next_cursor: null,
      movements: [
        {
          id: MOVEMENT,
          account_id: ACCOUNT,
          amount_minor: -10000,
          category_key: "food.groceries",
          envelope_id: ENVELOPE,
        },
      ],
    });
    const params = state.statements.at(-1)!.params;
    expect(params.slice(0, 11)).toEqual([
      USER,
      "2026-11-01",
      "2026-11-30",
      null,
      ["food.groceries"],
      "one_off",
      "no",
      "variable",
      "household",
      "no",
      ENVELOPE,
    ]);
    expect(JSON.stringify(result)).not.toMatch(/iban|connector|extract/i);

    const foreign = await finanzasToolRegistry.finances_list_movements!.run(
      {
        account_id: OTHER_ACCOUNT,
        from: "2026-11-01",
        to: "2026-11-30",
      },
      context(delegated),
    );
    expect(foreign).toEqual({ movements: [], next_cursor: null });
  });

  it("returns report totals matching the caller's confirmed movements and excludes work from personal", async () => {
    const report = await finanzasToolRegistry.finances_report!.run(
      { from: "2026-11-01", to: "2026-11-30", group_by: "category" },
      context(delegated),
    );
    expect(report).toMatchObject({
      from: "2026-11-01",
      to: "2026-11-30",
      group_by: "category",
      personal_total_minor: 10000,
      groups: [
        { key: "food.groceries", label: "Groceries", amount_minor: 10000, movement_count: 1 },
      ],
      work: {
        total_minor: 3000,
        by_category: [{ category_key: "trabajo.travel", amount_minor: 3000, movement_count: 1 }],
      },
      banca: { total_minor: 0, by_category: [] },
      income: { total_minor: 0, by_category: [] },
      internal: { total_minor: 0, by_category: [] },
      currencies: ["EUR"],
    });
    const periodQuery = state.statements.find(
      (statement) => statement.params[1] === "2026-11-01",
    );
    expect(periodQuery?.params).toEqual([USER, "2026-11-01", "2026-11-30"]);

    const other = await finanzasToolRegistry.finances_report!.run(
      { from: "2026-11-01", to: "2026-11-30", group_by: "category" },
      context(otherDelegated),
    );
    expect(other).toMatchObject({
      personal_total_minor: 99999,
      groups: [{ key: "food.restaurants", amount_minor: 99999, movement_count: 1 }],
    });
  });

  it("refuses a service key with insufficient_scope and validates arguments before querying", async () => {
    await expect(
      finanzasToolRegistry.finances_list_accounts!.run({}, context(service)),
    ).rejects.toMatchObject({ code: "insufficient_scope" });

    await expect(
      finanzasToolRegistry.finances_list_movements!.run(
        { from: "2026-11-30", to: "2026-11-01" },
        context(delegated),
      ),
    ).rejects.toMatchObject({ code: "validation_failed" });
    await expect(
      finanzasToolRegistry.finances_report!.run(
        { from: "2026-11-01", to: "2026-11-30", group_by: "nope" },
        context(delegated),
      ),
    ).rejects.toMatchObject({ code: "validation_failed" });
    expect(state.statements).toHaveLength(0);
  });
});
