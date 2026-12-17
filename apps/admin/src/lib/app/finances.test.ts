import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getInfra: vi.fn(),
  runInTransaction: vi.fn(),
  listAccountsDetailed: vi.fn(),
  listCurrencyOptions: vi.fn(),
  createAccount: vi.fn(),
  createBankAccount: vi.fn(),
  listMembers: vi.fn(),
  inviteMember: vi.fn(),
  changeMemberRole: vi.fn(),
  removeMember: vi.fn(),
  leaveAccount: vi.fn(),
  listImports: vi.fn(),
  listImportOptions: vi.fn(),
  listMovements: vi.fn(),
  getReport: vi.fn(),
  listBudgets: vi.fn(),
}));

const DB = { query: vi.fn() };

vi.mock("@/lib/api/door", () => ({
  getInfra: mocks.getInfra,
  runInTransaction: mocks.runInTransaction,
}));
vi.mock("@027apps/finances/accounts.js", () => ({
  listAccountsDetailed: mocks.listAccountsDetailed,
  listCurrencyOptions: mocks.listCurrencyOptions,
  createAccount: mocks.createAccount,
  createBankAccount: mocks.createBankAccount,
}));
vi.mock("@027apps/finances/service.js", () => ({
  listMembers: mocks.listMembers,
  inviteMember: mocks.inviteMember,
  changeMemberRole: mocks.changeMemberRole,
  removeMember: mocks.removeMember,
  leaveAccount: mocks.leaveAccount,
}));
vi.mock("@027apps/finances/imports.js", () => ({ listImports: mocks.listImports }));
vi.mock("@027apps/finances/movements.js", () => ({
  listImportOptions: mocks.listImportOptions,
  listMovements: mocks.listMovements,
}));
vi.mock("@027apps/finances/report.js", () => ({ getReport: mocks.getReport }));
vi.mock("@027apps/finances/budgets.js", () => ({ listBudgets: mocks.listBudgets }));

import {
  changeFinancesMemberRole,
  createFinancesAccount,
  inviteFinancesMember,
  loadFinancesBudgets,
  loadFinancesHome,
  loadFinancesHomeBudgets,
  loadFinancesMovements,
  loadFinancesReport,
} from "./finances";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER = "11111111-1111-4111-8111-222222222222";
const DEPS = { db: DB, withTransaction: mocks.runInTransaction };

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.getInfra.mockResolvedValue({ settingsDeps: { db: DB } });
  mocks.listAccountsDetailed.mockResolvedValue([
    { id: ACCOUNT, name: "Familia" },
    { id: OTHER, name: "Casa" },
  ]);
  mocks.listCurrencyOptions.mockResolvedValue({ default_currency: "EUR", enabled: ["EUR"] });
  mocks.listImports.mockResolvedValue([]);
  mocks.listMembers.mockResolvedValue([]);
});

describe("Finances PWA data loaders", () => {
  it("loads accounts, currencies, the selected account's imports and members", async () => {
    const data = await loadFinancesHome(USER, OTHER);
    expect(data.selectedAccountId).toBe(OTHER);
    expect(mocks.listAccountsDetailed).toHaveBeenCalledWith(DEPS, USER);
    expect(mocks.listCurrencyOptions).toHaveBeenCalledWith(DEPS);
    expect(mocks.listImports).toHaveBeenCalledWith(DEPS, USER, { accountId: OTHER });
    expect(mocks.listMembers).toHaveBeenCalledWith(DEPS, USER, OTHER);
  });

  it("stays on the group chooser without selecting a group and skips imports/members", async () => {
    const unknown = await loadFinancesHome(USER, "unknown");
    expect(unknown.selectedAccountId).toBeNull();
    expect(mocks.listImports).not.toHaveBeenCalled();
    expect(mocks.listMembers).not.toHaveBeenCalled();

    mocks.listAccountsDetailed.mockResolvedValue([]);
    mocks.listImports.mockClear();
    mocks.listMembers.mockClear();
    const empty = await loadFinancesHome(USER, null);
    expect(empty).toEqual({
      accounts: [],
      selectedAccountId: null,
      imports: [],
      members: [],
      currencies: { default_currency: "EUR", enabled: ["EUR"] },
    });
    expect(mocks.listImports).not.toHaveBeenCalled();
    expect(mocks.listMembers).not.toHaveBeenCalled();
  });

  it("forwards writes and queries to the module use cases", async () => {
    mocks.createAccount.mockResolvedValue({ id: ACCOUNT });
    await createFinancesAccount(USER, { name: "Familia", base_currency: "EUR" });
    expect(mocks.createAccount).toHaveBeenCalledWith(DEPS, { userId: USER, role: "user" }, {
      name: "Familia",
      base_currency: "EUR",
    });

    mocks.inviteMember.mockResolvedValue({ message: "ok" });
    await inviteFinancesMember(USER, ACCOUNT, { email: "a@b.c", role: "viewer" });
    expect(mocks.inviteMember).toHaveBeenCalledWith(DEPS, USER, ACCOUNT, {
      email: "a@b.c",
      role: "viewer",
    });

    mocks.changeMemberRole.mockResolvedValue({});
    await changeFinancesMemberRole(USER, ACCOUNT, "m-1", "owner");
    expect(mocks.changeMemberRole).toHaveBeenCalledWith(DEPS, USER, ACCOUNT, "m-1", "owner");

    mocks.listMovements.mockResolvedValue({ movements: [], total: 0 });
    await loadFinancesMovements(USER, { accountId: ACCOUNT, limit: 25, offset: 0 });
    expect(mocks.listMovements).toHaveBeenCalledWith(DEPS, USER, {
      accountId: ACCOUNT,
      limit: 25,
      offset: 0,
    });

    mocks.getReport.mockResolvedValue({});
    await loadFinancesReport(USER, {
      accountId: ACCOUNT,
      from: "2026-01-01",
      to: "2026-12-31",
    });
    expect(mocks.getReport).toHaveBeenCalledWith(DEPS, USER, {
      accountId: ACCOUNT,
      from: "2026-01-01",
      to: "2026-12-31",
    });
  });

  it("forwards monthly budget reads and picks the first active group for the home card", async () => {
    const budgetView = {
      account_id: ACCOUNT,
      currency: "EUR",
      month: "2026-12",
      budgets: [],
    };
    mocks.listBudgets.mockResolvedValue(budgetView);
    await loadFinancesBudgets(USER, ACCOUNT, "2026-12");
    expect(mocks.listBudgets).toHaveBeenCalledWith(DEPS, USER, {
      accountId: ACCOUNT,
      month: "2026-12",
      timeZone: null,
    });

    mocks.listImportOptions.mockResolvedValue({
      accounts: [{ id: OTHER, name: "Casa", base_currency: "EUR", role: "owner", bank_accounts: [] }],
      envelopes: [],
    });
    DB.query.mockResolvedValue({ rows: [{ value: "Europe/Madrid" }] });
    await loadFinancesHomeBudgets(USER);
    expect(mocks.listBudgets).toHaveBeenLastCalledWith(DEPS, USER, {
      accountId: OTHER,
      timeZone: "Europe/Madrid",
    });

    mocks.listBudgets.mockRejectedValue(new Error("down"));
    await expect(loadFinancesHomeBudgets(USER)).resolves.toBeNull();
    mocks.listImportOptions.mockResolvedValue({ accounts: [], envelopes: [] });
    await expect(loadFinancesHomeBudgets(USER)).resolves.toBeNull();
  });
});
