import { describe, expect, it } from "vitest";
import type { ImportOptions } from "@027apps/finances/movements.js";
import {
  addImportAccount,
  addImportBankAccount,
  importDestination,
  resolveImportAccount,
} from "./finances-import";

const VIEWER = "11111111-1111-4111-8111-111111111111";
const OWNER = "22222222-2222-4222-8222-222222222222";
const BANK = "33333333-3333-4333-8333-333333333333";

const OPTIONS: ImportOptions = {
  accounts: [
    {
      id: VIEWER,
      name: "Solo lectura",
      base_currency: "EUR",
      role: "viewer",
      bank_accounts: [],
    },
    {
      id: OWNER,
      name: "Familia",
      base_currency: "EUR",
      role: "owner",
      bank_accounts: [
        {
          id: BANK,
          name: "Cuenta nómina",
          institution: "CaixaBank",
          kind: "checking",
          currency: "EUR",
          iban_last4: "4821",
        },
      ],
    },
  ],
  envelopes: [],
};

describe("finances import account resolution", () => {
  it("honours an explicit ?account= selection even when it is a viewer", () => {
    expect(resolveImportAccount(OPTIONS, VIEWER)?.id).toBe(VIEWER);
  });

  it("falls back to the first writable account instead of the first account", () => {
    expect(resolveImportAccount(OPTIONS, null)?.id).toBe(OWNER);
    expect(resolveImportAccount(OPTIONS, "unknown")?.id).toBe(OWNER);
  });

  it("returns no account when the caller has none", () => {
    expect(resolveImportAccount({ accounts: [], envelopes: [] }, null)).toBeNull();
  });

  it("resolves the account and bank account names, never bare ids", () => {
    expect(importDestination(OPTIONS, OWNER, BANK)).toEqual({
      accountName: "Familia",
      bankName: "Cuenta nómina",
    });
    expect(importDestination(OPTIONS, "missing", "missing")).toEqual({
      accountName: "—",
      bankName: "—",
    });
  });

  it("adds a newly created account to empty options and resolves it as the selection", () => {
    const created = {
      id: OWNER,
      name: "Familia",
      base_currency: "EUR",
      role: "owner" as const,
    };
    const empty: ImportOptions = { accounts: [], envelopes: [] };
    const next = addImportAccount(empty, created);
    expect(next.accounts).toEqual([{ ...created, bank_accounts: [] }]);
    expect(resolveImportAccount(next, created.id)?.id).toBe(OWNER);
    expect(addImportAccount(next, created)).toBe(next);
  });

  it("adds a newly created bank account to its account and keeps the destination names", () => {
    const created = {
      id: "44444444-4444-4444-8444-444444444444",
      name: "Cuenta ahorro",
      institution: "CaixaBank",
      kind: "savings",
      currency: "EUR",
      iban_last4: "4821",
    };
    const next = addImportBankAccount(OPTIONS, OWNER, created);
    expect(next.accounts.find((entry) => entry.id === OWNER)?.bank_accounts).toContainEqual(created);
    expect(importDestination(next, OWNER, created.id).bankName).toBe("Cuenta ahorro");
    expect(addImportBankAccount(next, OWNER, created)).toBe(next);
  });
});
