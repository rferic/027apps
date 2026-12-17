import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  createAccount,
  createBankAccount,
  listAccountsDetailed,
  listCurrencyOptions,
} from "./accounts";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER_ACCOUNT = "11111111-1111-4111-8111-222222222222";
const BANK = "22222222-2222-4222-8222-222222222222";
const MEMBER = "44444444-4444-4444-8444-444444444444";
const NOW = "2026-12-15T10:00:00.000Z";

interface Statement {
  sql: string;
  params: unknown[];
}

function fakeDb(options: {
  accounts?: Record<string, unknown>[];
  banks?: Record<string, unknown>[];
  currencies?: Record<string, unknown>[];
  settings?: Record<string, unknown>[];
  membership?: Record<string, unknown> | null;
  existingBank?: boolean;
  createdAccountId?: string;
} = {}): { db: QueryClient; statements: Statement[] } {
  const statements: Statement[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("from public.currencies where enabled = true")) {
        return { rows: options.currencies ?? [{ code: "EUR" }, { code: "USD" }] };
      }
      if (sql.includes("from public.settings")) {
        return { rows: options.settings ?? [{ value: "EUR" }] };
      }
      if (sql.includes("select enabled from public.currencies where code")) {
        return { rows: options.currencies ?? [{ enabled: true }] };
      }
      if (sql.includes("insert into module_finances.accounts")) {
        return {
          rows: [
            {
              id: options.createdAccountId ?? ACCOUNT,
              name: "Familia",
              base_currency: "EUR",
              created_by: USER,
              archived_at: null,
              created_at: NOW,
              updated_at: NOW,
            },
          ],
        };
      }
      if (sql.includes("insert into module_finances.members")) {
        return { rows: [{ id: MEMBER }] };
      }
      if (sql.includes("insert into module_finances.member_events")) {
        return { rows: [] };
      }
      if (sql.includes("insert into module_finances.bank_accounts")) {
        return { rows: options.banks ?? [bankRow()] };
      }
      if (sql.includes("from module_finances.accounts a") && sql.includes("join module_finances.members m")) {
        return { rows: options.accounts ?? [] };
      }
      if (sql.includes("from module_finances.bank_accounts")) {
        if (sql.includes("where account_id = $1 and name = $2")) {
          return { rows: options.existingBank ? [{ "?column?": 1 }] : [] };
        }
        return { rows: options.banks ?? [] };
      }
      if (sql.includes("select m.role, a.base_currency")) {
        return {
          rows: options.membership === undefined
            ? [{ role: "owner", base_currency: "EUR", has_owner: true }]
            : options.membership === null
              ? []
              : [options.membership],
        };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { db, statements };
}

function bankRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: BANK,
    account_id: ACCOUNT,
    name: "Cuenta nómina",
    institution: "CaixaBank",
    kind: "checking",
    currency: "EUR",
    iban_last4: "4821",
    opening_balance_minor: "0",
    ...overrides,
  };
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

describe("listAccountsDetailed", () => {
  it("returns the caller's active accounts, their role, orphaned flag and bank accounts", async () => {
    const { db, statements } = fakeDb({
      accounts: [
        { id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner", has_owner: true },
        { id: OTHER_ACCOUNT, name: "Casa", base_currency: "EUR", role: "viewer", has_owner: false },
      ],
      banks: [bankRow(), bankRow({ id: "22222222-2222-4222-8222-333333333333", name: "Ahorro", kind: "savings", account_id: OTHER_ACCOUNT })],
    });
    const accounts = await listAccountsDetailed({ db }, USER);
    expect(accounts).toEqual([
      {
        id: ACCOUNT,
        name: "Familia",
        base_currency: "EUR",
        role: "owner",
        orphaned: false,
        bank_accounts: [
          {
            id: BANK,
            account_id: ACCOUNT,
            name: "Cuenta nómina",
            institution: "CaixaBank",
            kind: "checking",
            currency: "EUR",
            iban_last4: "4821",
            opening_balance_minor: 0,
            statement_reminder_enabled: true,
          },
        ],
      },
      {
        id: OTHER_ACCOUNT,
        name: "Casa",
        base_currency: "EUR",
        role: "viewer",
        orphaned: true,
        bank_accounts: [
          {
            id: "22222222-2222-4222-8222-333333333333",
            account_id: OTHER_ACCOUNT,
            name: "Ahorro",
            institution: "CaixaBank",
            kind: "savings",
            currency: "EUR",
            iban_last4: "4821",
            opening_balance_minor: 0,
            statement_reminder_enabled: true,
          },
        ],
      },
    ]);
    expect(statements[0]!.sql).toContain("m.state = 'active'");
    expect(statements[0]!.params).toEqual([USER]);
  });

  it("returns empty without asking for bank accounts when the caller has none", async () => {
    const { db, statements } = fakeDb({ accounts: [] });
    await expect(listAccountsDetailed({ db }, USER)).resolves.toEqual([]);
    expect(statements).toHaveLength(1);
  });
});

describe("listCurrencyOptions", () => {
  it("returns enabled currencies with the configured default when it is enabled", async () => {
    const { db } = fakeDb({
      currencies: [{ code: "EUR" }, { code: "USD" }],
      settings: [{ value: "USD" }],
    });
    await expect(listCurrencyOptions({ db })).resolves.toEqual({
      default_currency: "USD",
      enabled: ["EUR", "USD"],
    });
  });

  it("falls back to EUR when the configured currency is not enabled", async () => {
    const { db } = fakeDb({
      currencies: [{ code: "GBP" }, { code: "EUR" }],
      settings: [{ value: "USD" }],
    });
    await expect(listCurrencyOptions({ db })).resolves.toEqual({
      default_currency: "EUR",
      enabled: ["GBP", "EUR"],
    });
  });
});

describe("createAccount", () => {
  it("creates the account with the caller as owner and audits the membership", async () => {
    const { db, statements } = fakeDb();
    const created = await createAccount({ db, now: () => new Date(NOW) }, { userId: USER, role: "user" }, {
      name: "  Familia  ",
      base_currency: "eur",
    });
    expect(created).toMatchObject({
      id: ACCOUNT,
      name: "Familia",
      base_currency: "EUR",
      role: "owner",
      orphaned: false,
    });
    const accountInsert = statements.find((entry) => entry.sql.includes("insert into module_finances.accounts"));
    expect(accountInsert?.params).toEqual(["Familia", "EUR", USER, NOW]);
    const memberInsert = statements.find((entry) => entry.sql.includes("insert into module_finances.members"));
    expect(memberInsert?.sql).toContain("'owner'");
    expect(memberInsert?.params).toEqual([ACCOUNT, USER, NOW]);
    const event = statements.find((entry) => entry.sql.includes("insert into module_finances.member_events"));
    expect(event?.params).toEqual([
      ACCOUNT,
      MEMBER,
      USER,
      JSON.stringify({ role_after: "owner" }),
      NOW,
    ]);
  });

  it("rejects a currency that is not enabled or malformed, and an empty name", async () => {
    const disabled = fakeDb({ currencies: [{ enabled: false }] });
    const disabledError = await domainError(() =>
      createAccount({ db: disabled.db }, { userId: USER, role: "user" }, { name: "Familia", base_currency: "USD" }),
    );
    expect(disabledError.code).toBe("validation_failed");
    expect(disabledError.details?.reason).toBe("currency_not_enabled");
    expect(disabled.statements.some((entry) => entry.sql.includes("insert into"))).toBe(false);

    const { db } = fakeDb();
    expect(
      (await domainError(() => createAccount({ db }, { userId: USER, role: "user" }, { name: "Familia", base_currency: "EURO" }))).code,
    ).toBe("validation_failed");
    expect(
      (await domainError(() => createAccount({ db }, { userId: USER, role: "user" }, { name: "   ", base_currency: "EUR" }))).code,
    ).toBe("validation_failed");
  });
});

describe("createBankAccount", () => {
  it("inserts a bank account in the account currency and normalizes the IBAN last4", async () => {
    const { db, statements } = fakeDb({
      banks: [bankRow({ name: "Cuenta nómina", iban_last4: "AB12" })],
    });
    const created = await createBankAccount(
      { db, now: () => new Date(NOW) },
      USER,
      ACCOUNT,
      {
        name: "  Cuenta nómina ",
        institution: "CaixaBank",
        kind: "checking",
        currency: "EUR",
        iban_last4: "ab12",
      },
    );
    expect(created).toMatchObject({ id: BANK, name: "Cuenta nómina", iban_last4: "AB12", kind: "checking" });
    const insert = statements.find((entry) => entry.sql.includes("insert into module_finances.bank_accounts"));
    expect(insert?.params).toEqual([ACCOUNT, "Cuenta nómina", "CaixaBank", "checking", "EUR", "AB12", null, NOW]);
  });

  it("rejects a viewer, a hidden account, an orphaned account and a currency mismatch", async () => {
    const viewer = fakeDb({ membership: { role: "viewer", base_currency: "EUR", has_owner: true } });
    expect(
      (await domainError(() => createBankAccount({ db: viewer.db }, USER, ACCOUNT, { name: "Visa" }))).code,
    ).toBe("forbidden");

    const hidden = fakeDb({ membership: null });
    expect(
      (await domainError(() => createBankAccount({ db: hidden.db }, USER, ACCOUNT, { name: "Visa" }))).code,
    ).toBe("not_found");

    const orphaned = fakeDb({ membership: { role: "owner", base_currency: "EUR", has_owner: false } });
    const orphanedError = await domainError(() =>
      createBankAccount({ db: orphaned.db }, USER, ACCOUNT, { name: "Visa" }),
    );
    expect(orphanedError.code).toBe("conflict");
    expect(orphanedError.details?.reason).toBe("orphaned");

    const mismatch = fakeDb();
    const mismatchError = await domainError(() =>
      createBankAccount({ db: mismatch.db }, USER, ACCOUNT, { name: "Visa", currency: "USD" }),
    );
    expect(mismatchError.code).toBe("validation_failed");
    expect(mismatchError.details?.reason).toBe("currency_mismatch");
  });

  it("rejects a duplicate bank account name and an invalid IBAN last4", async () => {
    const duplicate = fakeDb({ existingBank: true });
    const duplicateError = await domainError(() =>
      createBankAccount({ db: duplicate.db }, USER, ACCOUNT, { name: "Cuenta nómina" }),
    );
    expect(duplicateError.code).toBe("conflict");
    expect(duplicateError.details?.reason).toBe("bank_account_exists");

    const { db } = fakeDb();
    expect(
      (
        await domainError(() =>
          createBankAccount({ db }, USER, ACCOUNT, { name: "Visa", iban_last4: "ES1234" }),
        )
      ).code,
    ).toBe("validation_failed");
  });
});
