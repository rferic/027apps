import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { listAccounts } from "./accounts";

const USER = "33333333-3333-4333-8333-333333333333";
const OTHER_USER = "33333333-3333-4333-8333-444444444444";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER_ACCOUNT = "11111111-1111-4111-8111-222222222222";
const BANK = "22222222-2222-4222-8222-222222222222";
const OTHER_BANK = "22222222-2222-4222-8222-333333333333";

const memberships = new Map<string, string[]>([
  [USER, [ACCOUNT]],
  [OTHER_USER, [OTHER_ACCOUNT]],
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
    import_profile: { columns: ["date", "amount"] },
  },
  {
    id: OTHER_BANK,
    account_id: OTHER_ACCOUNT,
    name: "Ahorro",
    institution: null,
    kind: "savings",
    currency: "EUR",
    iban_last4: "9876",
    import_profile: null,
  },
];

function membershipDb(): { db: QueryClient; statements: { sql: string; params: unknown[] }[] } {
  const statements: { sql: string; params: unknown[] }[] = [];
  const db: QueryClient = {
    async query(sql, params = []) {
      statements.push({ sql, params });
      if (sql.includes("from module_finanzas.accounts")) {
        const allowed = new Set(memberships.get(String(params[0])) ?? []);
        return { rows: accounts.filter((account) => allowed.has(account.id)) };
      }
      if (sql.includes("from module_finanzas.bank_accounts")) {
        const ids = new Set((params[0] as string[]) ?? []);
        return { rows: banks.filter((bank) => ids.has(bank.account_id)) };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { db, statements };
}

describe("listAccounts", () => {
  it("returns only the caller's accounts and bank accounts through active membership", async () => {
    const { db, statements } = membershipDb();
    const result = await listAccounts({ db }, USER);

    expect(result).toEqual([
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
    ]);
    expect(statements[0]!.sql).toContain("m.user_id = $1");
    expect(statements[0]!.sql).toContain("m.state = 'active'");
    expect(statements[0]!.sql).toContain("a.archived_at is null");
    expect(statements[0]!.params).toEqual([USER]);
    expect(statements[1]!.sql).toContain("archived_at is null");
    expect(statements[1]!.params).toEqual([[ACCOUNT]]);
  });

  it("isolates accounts between callers", async () => {
    const { db } = membershipDb();
    const other = await listAccounts({ db }, OTHER_USER);

    expect(other.map((account) => account.id)).toEqual([OTHER_ACCOUNT]);
    expect(other[0]!.bank_accounts.map((bank) => bank.id)).toEqual([OTHER_BANK]);
  });

  it("never selects or returns IBAN, bank profile or extraction data", async () => {
    const { db, statements } = membershipDb();
    const result = await listAccounts({ db }, USER);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toMatch(/iban|import_profile|opening_balance|connector|extract/i);
    expect(statements.map((entry) => entry.sql).join("\n")).not.toMatch(
      /iban|import_profile|opening_balance|ai_connector|extraction/i,
    );
  });

  it("returns no bank query when the caller has no accounts", async () => {
    const { db, statements } = membershipDb();
    await expect(listAccounts({ db }, "33333333-3333-4333-8333-555555555555")).resolves.toEqual([]);
    expect(statements).toHaveLength(1);
  });

  it("rejects a malformed user id before touching the database", async () => {
    const { db, statements } = membershipDb();
    await expect(listAccounts({ db }, "not-a-uuid")).rejects.toBeInstanceOf(DomainError);
    expect(statements).toHaveLength(0);
  });
});
