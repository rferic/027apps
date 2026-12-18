import { beforeEach, describe, expect, it, vi } from "vitest";
import { DomainError } from "@027apps/core/errors.js";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  requireAppSession: vi.fn(),
  appWriteBlock: vi.fn(),
  loadFinancesAccounts: vi.fn(),
  createFinancesAccount: vi.fn(),
  createFinancesBankAccount: vi.fn(),
  inviteFinancesMember: vi.fn(),
  changeFinancesMemberRole: vi.fn(),
  removeFinancesMember: vi.fn(),
  leaveFinancesAccount: vi.fn(),
  resetFinancesAccountData: vi.fn(),
  setFinancesBankAccountReminder: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/app/finances", () => ({
  loadFinancesAccounts: mocks.loadFinancesAccounts,
  createFinancesAccount: mocks.createFinancesAccount,
  createFinancesBankAccount: mocks.createFinancesBankAccount,
  inviteFinancesMember: mocks.inviteFinancesMember,
  changeFinancesMemberRole: mocks.changeFinancesMemberRole,
  removeFinancesMember: mocks.removeFinancesMember,
  leaveFinancesAccount: mocks.leaveFinancesAccount,
  resetFinancesAccountData: mocks.resetFinancesAccountData,
  setFinancesBankAccountReminder: mocks.setFinancesBankAccountReminder,
}));

import {
  changeMemberRoleAction,
  createAccountAction,
  createBankAccountAction,
  inviteMemberAction,
  leaveAccountAction,
  removeMemberAction,
  resetAccountDataAction,
  setBankAccountReminderAction,
} from "./actions";

const USER = { id: "33333333-3333-4333-8333-333333333333" };
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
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
  mocks.loadFinancesAccounts.mockResolvedValue([
    { id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner", orphaned: false, bank_accounts: [] },
  ]);
  mocks.createFinancesAccount.mockResolvedValue({ id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner" });
  mocks.createFinancesBankAccount.mockResolvedValue({
    id: BANK,
    name: "Cuenta Nómina",
    institution: "CaixaBank",
    kind: "checking",
    currency: "EUR",
    iban_last4: "4821",
  });
  mocks.inviteFinancesMember.mockResolvedValue({
    message: "If that person has an account, they are now a member.",
  });
  mocks.changeFinancesMemberRole.mockResolvedValue({});
  mocks.removeFinancesMember.mockResolvedValue(undefined);
  mocks.leaveFinancesAccount.mockResolvedValue(undefined);
  mocks.resetFinancesAccountData.mockResolvedValue({
    account_id: ACCOUNT,
    deleted: { movements: 38, imports: 3 },
  });
});

describe("Finances PWA server actions", () => {
  it("creates an account with validated fields and refreshes the route", async () => {
    const state = await createAccountAction(
      INITIAL,
      form({ name: "  Familia ", currency: "eur" }),
    );
    expect(state).toEqual({
      status: "success",
      createdAccount: {
        id: ACCOUNT,
        name: "Familia",
        base_currency: "EUR",
        role: "owner",
      },
    });
    expect(mocks.createFinancesAccount).toHaveBeenCalledWith(USER.id, {
      name: "Familia",
      base_currency: "EUR",
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("capitalizes name fields before saving and leaves acronyms as typed", async () => {
    mocks.createFinancesAccount.mockResolvedValueOnce({
      id: ACCOUNT,
      name: "Familia",
      base_currency: "EUR",
      role: "owner",
    });
    await createAccountAction(INITIAL, form({ name: "  familia  ", currency: "eur" }));
    expect(mocks.createFinancesAccount).toHaveBeenCalledWith(USER.id, {
      name: "Familia",
      base_currency: "EUR",
    });

    await createBankAccountAction(
      INITIAL,
      form({
        account: ACCOUNT,
        name: "cuenta nómina",
        institution: "iBERDROLA",
        kind: "checking",
        currency: "EUR",
      }),
    );
    expect(mocks.createFinancesBankAccount).toHaveBeenCalledWith(USER.id, ACCOUNT, {
      name: "Cuenta Nómina",
      institution: "IBERDROLA",
      kind: "checking",
      currency: "EUR",
      iban_last4: undefined,
    });

    await createBankAccountAction(
      INITIAL,
      form({
        account: ACCOUNT,
        name: "mi banco",
        institution: "  bbva  ",
        kind: "checking",
        currency: "EUR",
      }),
    );
    expect(mocks.createFinancesBankAccount).toHaveBeenLastCalledWith(USER.id, ACCOUNT, {
      name: "Mi Banco",
      institution: "Bbva",
      kind: "checking",
      currency: "EUR",
      iban_last4: undefined,
    });
  });

  it("maps the write guard and invalid input without calling the module", async () => {
    mocks.appWriteBlock.mockResolvedValue("maintenance");
    expect(await createAccountAction(INITIAL, form({ name: "Familia", currency: "EUR" }))).toEqual({
      status: "error",
      failure: "maintenance",
    });
    expect(mocks.createFinancesAccount).not.toHaveBeenCalled();

    mocks.appWriteBlock.mockResolvedValue(null);
    expect(await createAccountAction(INITIAL, form({ name: "", currency: "EUR" }))).toEqual({
      status: "error",
      failure: "failed",
    });
    expect(mocks.createFinancesAccount).not.toHaveBeenCalled();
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
    expect(state).toEqual({
      status: "success",
      createdBankAccount: {
        id: BANK,
        name: "Cuenta Nómina",
        institution: "CaixaBank",
        kind: "checking",
        currency: "EUR",
        iban_last4: "4821",
      },
    });
    expect(mocks.createFinancesBankAccount).toHaveBeenCalledWith(USER.id, ACCOUNT, {
      name: "Cuenta Nómina",
      institution: "CaixaBank",
      kind: "checking",
      currency: "EUR",
      iban_last4: "4821",
    });

    mocks.loadFinancesAccounts.mockResolvedValue([
      { id: ACCOUNT, orphaned: true, role: "member" },
    ]);
    expect(
      await createBankAccountAction(
        INITIAL,
        form({ account: ACCOUNT, name: "Visa", kind: "card", currency: "EUR" }),
      ),
    ).toEqual({ status: "error", failure: "orphaned" });
    expect(mocks.createFinancesBankAccount).toHaveBeenCalledTimes(1);
  });

  it("refuses a viewer adding a bank account with the existing failure mapping", async () => {
    mocks.createFinancesBankAccount.mockRejectedValueOnce(new DomainError("forbidden"));
    expect(
      await createBankAccountAction(
        INITIAL,
        form({ account: ACCOUNT, name: "Visa", kind: "card", currency: "EUR" }),
      ),
    ).toEqual({ status: "error", failure: "forbidden" });
  });

  it("maps module refusals: duplicate bank account, currency mismatch and last owner", async () => {
    mocks.createFinancesBankAccount.mockRejectedValueOnce(
      new DomainError("conflict", "duplicate", { reason: "bank_account_exists" }),
    );
    expect(
      await createBankAccountAction(
        INITIAL,
        form({ account: ACCOUNT, name: "Visa", kind: "card", currency: "EUR" }),
      ),
    ).toEqual({ status: "error", failure: "bank_account_exists" });

    mocks.createFinancesBankAccount.mockRejectedValueOnce(
      new DomainError("validation_failed", "mismatch", { reason: "currency_mismatch" }),
    );
    expect(
      await createBankAccountAction(
        INITIAL,
        form({ account: ACCOUNT, name: "Visa", kind: "card", currency: "USD" }),
      ),
    ).toEqual({ status: "error", failure: "currency_mismatch" });

    mocks.changeFinancesMemberRole.mockRejectedValueOnce(
      new DomainError("conflict", "last owner", { reason: "last_owner" }),
    );
    expect(
      await changeMemberRoleAction(
        INITIAL,
        form({ account: ACCOUNT, member: MEMBER, role: "viewer" }),
      ),
    ).toEqual({ status: "error", failure: "last_owner" });
  });

  it("toggles a bank account's reminder with validated ids and the server guard", async () => {
    mocks.setFinancesBankAccountReminder.mockResolvedValue({
      id: BANK,
      statement_reminder_enabled: false,
    });
    expect(
      await setBankAccountReminderAction(
        INITIAL,
        form({ account: ACCOUNT, bank: BANK, enabled: "false" }),
      ),
    ).toEqual({ status: "success" });
    expect(mocks.setFinancesBankAccountReminder).toHaveBeenCalledWith(USER.id, ACCOUNT, BANK, false);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);

    expect(
      await setBankAccountReminderAction(
        INITIAL,
        form({ account: ACCOUNT, bank: BANK, enabled: "maybe" }),
      ),
    ).toEqual({ status: "error", failure: "failed" });
    expect(
      await setBankAccountReminderAction(
        INITIAL,
        form({ account: "nope", bank: BANK, enabled: "true" }),
      ),
    ).toEqual({ status: "error", failure: "failed" });
    expect(mocks.setFinancesBankAccountReminder).toHaveBeenCalledTimes(1);

    mocks.appWriteBlock.mockResolvedValue("maintenance");
    expect(
      await setBankAccountReminderAction(
        INITIAL,
        form({ account: ACCOUNT, bank: BANK, enabled: "true" }),
      ),
    ).toEqual({ status: "error", failure: "maintenance" });
    mocks.appWriteBlock.mockResolvedValue(null);

    mocks.setFinancesBankAccountReminder.mockRejectedValueOnce(new DomainError("forbidden"));
    expect(
      await setBankAccountReminderAction(
        INITIAL,
        form({ account: ACCOUNT, bank: BANK, enabled: "true" }),
      ),
    ).toEqual({ status: "error", failure: "forbidden" });
  });

  it("resets a group only with a valid account, confirmation and membership", async () => {
    const state = await resetAccountDataAction(
      INITIAL,
      form({ account: ACCOUNT, confirm: "  Familia " }),
    );
    expect(state).toEqual({
      status: "success",
      deleted: { movements: 38, imports: 3 },
    });
    expect(mocks.resetFinancesAccountData).toHaveBeenCalledWith(USER.id, ACCOUNT, "Familia");
    expect(mocks.refresh).toHaveBeenCalledTimes(1);

    mocks.resetFinancesAccountData.mockRejectedValueOnce(
      new DomainError("validation_failed", "Type the group name to confirm", {
        reason: "confirmation_mismatch",
      }),
    );
    expect(
      await resetAccountDataAction(INITIAL, form({ account: ACCOUNT, confirm: "Casa" })),
    ).toEqual({ status: "error", failure: "confirmation_mismatch" });

    mocks.resetFinancesAccountData.mockRejectedValueOnce(new DomainError("forbidden"));
    expect(
      await resetAccountDataAction(INITIAL, form({ account: ACCOUNT, confirm: "Familia" })),
    ).toEqual({ status: "error", failure: "forbidden" });

    expect(await resetAccountDataAction(INITIAL, form({ account: "nope", confirm: "Familia" }))).toEqual({
      status: "error",
      failure: "failed",
    });
    expect(
      await resetAccountDataAction(INITIAL, form({ account: ACCOUNT, confirm: "   " })),
    ).toEqual({ status: "error", failure: "failed" });

    mocks.appWriteBlock.mockResolvedValue("maintenance");
    expect(
      await resetAccountDataAction(INITIAL, form({ account: ACCOUNT, confirm: "Familia" })),
    ).toEqual({ status: "error", failure: "maintenance" });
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
    expect(mocks.inviteFinancesMember).toHaveBeenCalledWith(USER.id, ACCOUNT, {
      email: "ana@example.com",
      role: "viewer",
    });

    expect(
      await changeMemberRoleAction(
        INITIAL,
        form({ account: ACCOUNT, member: MEMBER, role: "owner" }),
      ),
    ).toEqual({ status: "success" });
    expect(mocks.changeFinancesMemberRole).toHaveBeenCalledWith(
      USER.id,
      ACCOUNT,
      MEMBER,
      "owner",
    );

    expect(await removeMemberAction(INITIAL, form({ account: ACCOUNT, member: MEMBER }))).toEqual({
      status: "success",
    });
    expect(mocks.removeFinancesMember).toHaveBeenCalledWith(USER.id, ACCOUNT, MEMBER);

    expect(await leaveAccountAction(INITIAL, form({ account: ACCOUNT }))).toEqual({
      status: "success",
    });
    expect(mocks.leaveFinancesAccount).toHaveBeenCalledWith(USER.id, ACCOUNT);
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
    expect(mocks.inviteFinancesMember).not.toHaveBeenCalled();
    expect(mocks.changeFinancesMemberRole).not.toHaveBeenCalled();
    expect(mocks.removeFinancesMember).not.toHaveBeenCalled();
    expect(mocks.leaveFinancesAccount).not.toHaveBeenCalled();
  });
});
