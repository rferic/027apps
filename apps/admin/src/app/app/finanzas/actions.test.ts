import { beforeEach, describe, expect, it, vi } from "vitest";
import { DomainError } from "@027apps/core/errors.js";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  requireAppSession: vi.fn(),
  appWriteBlock: vi.fn(),
  loadFinanzasAccounts: vi.fn(),
  createFinanzasAccount: vi.fn(),
  createFinanzasBankAccount: vi.fn(),
  inviteFinanzasMember: vi.fn(),
  changeFinanzasMemberRole: vi.fn(),
  removeFinanzasMember: vi.fn(),
  leaveFinanzasAccount: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/app/finanzas", () => ({
  loadFinanzasAccounts: mocks.loadFinanzasAccounts,
  createFinanzasAccount: mocks.createFinanzasAccount,
  createFinanzasBankAccount: mocks.createFinanzasBankAccount,
  inviteFinanzasMember: mocks.inviteFinanzasMember,
  changeFinanzasMemberRole: mocks.changeFinanzasMemberRole,
  removeFinanzasMember: mocks.removeFinanzasMember,
  leaveFinanzasAccount: mocks.leaveFinanzasAccount,
}));

import {
  changeMemberRoleAction,
  createAccountAction,
  createBankAccountAction,
  inviteMemberAction,
  leaveAccountAction,
  removeMemberAction,
} from "./actions";

const USER = { id: "33333333-3333-4333-8333-333333333333" };
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const MEMBER = "44444444-4444-4444-8444-444444444444";
const INITIAL = { status: "idle" as const };

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.appWriteBlock.mockResolvedValue(null);
  mocks.loadFinanzasAccounts.mockResolvedValue([
    { id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner", orphaned: false, bank_accounts: [] },
  ]);
  mocks.createFinanzasAccount.mockResolvedValue({ id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner" });
  mocks.createFinanzasBankAccount.mockResolvedValue({});
  mocks.inviteFinanzasMember.mockResolvedValue({
    message: "If that person has an account, they are now a member.",
  });
  mocks.changeFinanzasMemberRole.mockResolvedValue({});
  mocks.removeFinanzasMember.mockResolvedValue(undefined);
  mocks.leaveFinanzasAccount.mockResolvedValue(undefined);
});

describe("Finanzas PWA server actions", () => {
  it("creates an account with validated fields and refreshes the route", async () => {
    const state = await createAccountAction(
      INITIAL,
      form({ name: "  Familia ", currency: "eur" }),
    );
    expect(state).toEqual({ status: "success" });
    expect(mocks.createFinanzasAccount).toHaveBeenCalledWith(USER.id, {
      name: "Familia",
      base_currency: "EUR",
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("maps the write guard and invalid input without calling the module", async () => {
    mocks.appWriteBlock.mockResolvedValue("maintenance");
    expect(await createAccountAction(INITIAL, form({ name: "Familia", currency: "EUR" }))).toEqual({
      status: "error",
      failure: "maintenance",
    });
    expect(mocks.createFinanzasAccount).not.toHaveBeenCalled();

    mocks.appWriteBlock.mockResolvedValue(null);
    expect(await createAccountAction(INITIAL, form({ name: "", currency: "EUR" }))).toEqual({
      status: "error",
      failure: "failed",
    });
    expect(mocks.createFinanzasAccount).not.toHaveBeenCalled();
  });

  it("adds a bank account and refuses an orphaned account", async () => {
    const state = await createBankAccountAction(
      INITIAL,
      form({
        account: ACCOUNT,
        name: "Cuenta nómina",
        institution: "CaixaBank",
        kind: "checking",
        currency: "EUR",
        iban_last4: "4821",
      }),
    );
    expect(state).toEqual({ status: "success" });
    expect(mocks.createFinanzasBankAccount).toHaveBeenCalledWith(USER.id, ACCOUNT, {
      name: "Cuenta nómina",
      institution: "CaixaBank",
      kind: "checking",
      currency: "EUR",
      iban_last4: "4821",
    });

    mocks.loadFinanzasAccounts.mockResolvedValue([
      { id: ACCOUNT, orphaned: true, role: "member" },
    ]);
    expect(
      await createBankAccountAction(
        INITIAL,
        form({ account: ACCOUNT, name: "Visa", kind: "card", currency: "EUR" }),
      ),
    ).toEqual({ status: "error", failure: "orphaned" });
    expect(mocks.createFinanzasBankAccount).toHaveBeenCalledTimes(1);
  });

  it("maps module refusals: duplicate bank account, currency mismatch and last owner", async () => {
    mocks.createFinanzasBankAccount.mockRejectedValueOnce(
      new DomainError("conflict", "duplicate", { reason: "bank_account_exists" }),
    );
    expect(
      await createBankAccountAction(
        INITIAL,
        form({ account: ACCOUNT, name: "Visa", kind: "card", currency: "EUR" }),
      ),
    ).toEqual({ status: "error", failure: "bank_account_exists" });

    mocks.createFinanzasBankAccount.mockRejectedValueOnce(
      new DomainError("validation_failed", "mismatch", { reason: "currency_mismatch" }),
    );
    expect(
      await createBankAccountAction(
        INITIAL,
        form({ account: ACCOUNT, name: "Visa", kind: "card", currency: "USD" }),
      ),
    ).toEqual({ status: "error", failure: "currency_mismatch" });

    mocks.changeFinanzasMemberRole.mockRejectedValueOnce(
      new DomainError("conflict", "last owner", { reason: "last_owner" }),
    );
    expect(
      await changeMemberRoleAction(
        INITIAL,
        form({ account: ACCOUNT, member: MEMBER, role: "viewer" }),
      ),
    ).toEqual({ status: "error", failure: "last_owner" });
  });

  it("invites by email, changes roles, removes members and leaves the account", async () => {
    expect(
      await inviteMemberAction(
        INITIAL,
        form({ account: ACCOUNT, email: "ana@example.com", role: "viewer" }),
      ),
    ).toEqual({
      status: "success",
      message: "If that person has an account, they are now a member.",
    });
    expect(mocks.inviteFinanzasMember).toHaveBeenCalledWith(USER.id, ACCOUNT, {
      email: "ana@example.com",
      role: "viewer",
    });

    expect(
      await changeMemberRoleAction(
        INITIAL,
        form({ account: ACCOUNT, member: MEMBER, role: "owner" }),
      ),
    ).toEqual({ status: "success" });
    expect(mocks.changeFinanzasMemberRole).toHaveBeenCalledWith(
      USER.id,
      ACCOUNT,
      MEMBER,
      "owner",
    );

    expect(await removeMemberAction(INITIAL, form({ account: ACCOUNT, member: MEMBER }))).toEqual({
      status: "success",
    });
    expect(mocks.removeFinanzasMember).toHaveBeenCalledWith(USER.id, ACCOUNT, MEMBER);

    expect(await leaveAccountAction(INITIAL, form({ account: ACCOUNT }))).toEqual({
      status: "success",
    });
    expect(mocks.leaveFinanzasAccount).toHaveBeenCalledWith(USER.id, ACCOUNT);
    expect(mocks.refresh).toHaveBeenCalledTimes(4);
  });

  it("rejects malformed ids, emails and roles before the module", async () => {
    expect(
      await inviteMemberAction(INITIAL, form({ account: ACCOUNT, email: "not-an-email" })),
    ).toEqual({ status: "error", failure: "failed" });
    expect(
      await changeMemberRoleAction(
        INITIAL,
        form({ account: ACCOUNT, member: MEMBER, role: "admin" }),
      ),
    ).toEqual({ status: "error", failure: "failed" });
    expect(
      await removeMemberAction(INITIAL, form({ account: ACCOUNT, member: "not-a-uuid" })),
    ).toEqual({ status: "error", failure: "failed" });
    expect(
      await leaveAccountAction(INITIAL, form({ account: "nope" })),
    ).toEqual({ status: "error", failure: "failed" });
    expect(mocks.inviteFinanzasMember).not.toHaveBeenCalled();
    expect(mocks.changeFinanzasMemberRole).not.toHaveBeenCalled();
    expect(mocks.removeFinanzasMember).not.toHaveBeenCalled();
    expect(mocks.leaveFinanzasAccount).not.toHaveBeenCalled();
  });
});
