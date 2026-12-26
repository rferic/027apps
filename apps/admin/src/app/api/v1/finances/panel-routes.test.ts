import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { GET as listAccountsRoute, POST as createAccountRoute } from "./accounts/route";
import { POST as archiveAccountRoute } from "./accounts/[id]/archive/route";
import { POST as resetAccountRoute } from "./accounts/[id]/reset/route";
import { POST as assignOwnerRoute } from "./accounts/[id]/owner/route";
import {
  GET as listBankAccountsRoute,
  POST as addBankAccountRoute,
} from "./accounts/[id]/bank-accounts/route";
import { PATCH as patchBankAccountRoute } from "./accounts/[id]/bank-accounts/[bankId]/route";
import { GET as listRulesRoute, POST as createRuleRoute } from "./rules/route";
import { DELETE as deleteRuleRoute, PATCH as updateRuleRoute } from "./rules/[id]/route";
import { GET as listMembersRoute } from "./accounts/[id]/members/route";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const RULE = "66666666-6666-4666-8666-666666666666";
const USER = "33333333-3333-4333-8333-333333333333";

const session: Caller = { kind: "session", userId: USER, role: "user" };
const admin: Caller = { kind: "session", userId: USER, role: "admin" };
const superAdmin: Caller = { kind: "session", userId: USER, role: "super_admin" };

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const accounts = vi.hoisted(() => ({
  listAccounts: vi.fn(),
  listAccountsForPanel: vi.fn(),
  createAccount: vi.fn(),
  listBankAccounts: vi.fn(),
  addBankAccount: vi.fn(),
  setBankAccountReminder: vi.fn(),
  archiveAccount: vi.fn(),
  resetAccountData: vi.fn(),
  assignOwner: vi.fn(),
}));
const rules = vi.hoisted(() => ({
  listRules: vi.fn(),
  createRule: vi.fn(),
  updateRule: vi.fn(),
  deleteRule: vi.fn(),
}));
const members = vi.hoisted(() => ({
  listMembers: vi.fn(),
  inviteMember: vi.fn(),
  changeMemberRole: vi.fn(),
  removeMember: vi.fn(),
  leaveAccount: vi.fn(),
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: { query: async () => ({ rows: [] }) } },
  }),
  runInTransaction: vi.fn(),
}));
vi.mock("@027apps/finances/accounts.js", () => accounts);
vi.mock("@027apps/finances/rules-admin.js", () => rules);
vi.mock("@027apps/finances/service.js", () => members);

function request(path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost/api/v1/finances${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function params<T extends Record<string, string>>(value: T): { params: Promise<T> } {
  return { params: Promise.resolve(value) };
}

const account = { id: ACCOUNT, name: "Familia", bank_accounts: [] };
const bank = { id: BANK, account_id: ACCOUNT, name: "Cuenta nómina" };
const rule = { id: RULE, pattern: "mercadona", category_key: "food.groceries", active: true };

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["finances:read", "finances:read_write"];
  accounts.listAccounts.mockResolvedValue([account]);
  accounts.listAccountsForPanel.mockResolvedValue([account]);
  accounts.createAccount.mockResolvedValue(account);
  accounts.listBankAccounts.mockResolvedValue([bank]);
  accounts.addBankAccount.mockResolvedValue(bank);
  accounts.setBankAccountReminder.mockResolvedValue({ ...bank, statement_reminder_enabled: false });
  accounts.archiveAccount.mockResolvedValue({ ...account, archived_at: "2026-12-15T10:00:00.000Z" });
  accounts.resetAccountData.mockResolvedValue({
    account_id: ACCOUNT,
    deleted: { movements: 4, imports: 2 },
  });
  accounts.assignOwner.mockResolvedValue({ message: "The account now has an owner." });
  rules.listRules.mockResolvedValue([rule]);
  rules.createRule.mockResolvedValue(rule);
  rules.updateRule.mockResolvedValue(rule);
  rules.deleteRule.mockResolvedValue(undefined);
  members.listMembers.mockResolvedValue([]);
});

describe("Finances account and rule routes", () => {
  it("requires scopes and validates the account create envelope and Idempotency-Key", async () => {
    infra.caller = { kind: "anon" };
    expect((await listAccountsRoute(request("/accounts"))).status).toBe(401);
    infra.caller = session;
    infra.scopes = ["finances:read"];
    expect(
      (
        await createAccountRoute(
          request("/accounts", "POST", { name: "Familia", base_currency: "EUR" }, { "idempotency-key": "k1" }),
        )
      ).status,
    ).toBe(403);
    expect(accounts.createAccount).not.toHaveBeenCalled();

    infra.scopes = ["finances:read", "finances:read_write"];
    const missingKey = await createAccountRoute(
      request("/accounts", "POST", { name: "Familia", base_currency: "EUR" }),
    );
    expect(missingKey.status).toBe(400);
    const invalid = await createAccountRoute(
      request("/accounts", "POST", { name: "", base_currency: "€" }, { "idempotency-key": "k1" }),
    );
    expect(invalid.status).toBe(400);
    expect(accounts.createAccount).not.toHaveBeenCalled();

    const created = await createAccountRoute(
      request("/accounts", "POST", { name: "Familia", base_currency: "EUR" }, { "idempotency-key": "k1" }),
    );
    expect(created.status).toBe(201);
    await expect(created.json()).resolves.toEqual({ account });
    expect(accounts.createAccount).toHaveBeenCalledWith(
      expect.anything(),
      { userId: USER, role: "user" },
      { name: "Familia", base_currency: "EUR" },
      { idempotencyKey: "k1" },
    );
  });

  it("creates a manual rule with read_write, validation and Idempotency-Key", async () => {
    infra.scopes = ["finances:read"];
    expect(
      (
        await createRuleRoute(
          request(
            "/rules",
            "POST",
            { account_id: ACCOUNT, pattern: "mercadona", category_key: "food.groceries" },
            { "idempotency-key": "k-rule" },
          ),
        )
      ).status,
    ).toBe(403);
    expect(rules.createRule).not.toHaveBeenCalled();

    infra.scopes = ["finances:read", "finances:read_write"];
    const missingKey = await createRuleRoute(
      request("/rules", "POST", { account_id: ACCOUNT, pattern: "mercadona", category_key: "food.groceries" }),
    );
    expect(missingKey.status).toBe(400);
    const invalid = await createRuleRoute(
      request(
        "/rules",
        "POST",
        { account_id: ACCOUNT, pattern: "", category_key: "food.groceries", match: "regex" },
        { "idempotency-key": "k-rule" },
      ),
    );
    expect(invalid.status).toBe(400);
    await expect(invalid.json()).resolves.toMatchObject({
      error: {
        code: "validation_failed",
        details: { fieldErrors: { pattern: expect.any(Array), match: expect.any(Array) } },
      },
    });
    expect(rules.createRule).not.toHaveBeenCalled();

    const created = await createRuleRoute(
      request(
        "/rules",
        "POST",
        {
          account_id: ACCOUNT,
          pattern: "mercadona",
          category_key: "food.groceries",
          match: "prefix",
          nature: "one_off",
          recurring: "no",
          cost_type: "variable",
          beneficiary: "household",
          reimbursable: "no",
          envelope_id: null,
        },
        { "idempotency-key": "k-rule" },
      ),
    );
    expect(created.status).toBe(201);
    await expect(created.json()).resolves.toEqual({ rule });
    expect(rules.createRule).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      {
        account_id: ACCOUNT,
        pattern: "mercadona",
        category_key: "food.groceries",
        match: "prefix",
        nature: "one_off",
        recurring: "no",
        cost_type: "variable",
        beneficiary: "household",
        reimbursable: "no",
        envelope_id: null,
      },
      { idempotencyKey: "k-rule" },
    );
  });

  it("passes the panel admin role and owner_email on account creation", async () => {
    for (const [caller, role] of [
      [admin, "admin"],
      [superAdmin, "super_admin"],
      [session, "user"],
    ] as const) {
      infra.caller = caller;
      const response = await createAccountRoute(
        request(
          "/accounts",
          "POST",
          { name: "Familia", base_currency: "EUR", owner_email: "  ana@example.com " },
          { "idempotency-key": "k-owner" },
        ),
      );
      expect(response.status).toBe(201);
      expect(accounts.createAccount).toHaveBeenLastCalledWith(
        expect.anything(),
        { userId: USER, role },
        { name: "Familia", base_currency: "EUR", owner_email: "ana@example.com" },
        { idempotencyKey: "k-owner" },
      );
    }

    infra.caller = {
      kind: "delegated",
      keyId: "key-1",
      scopes: ["finances:read_write"],
      roleCap: "admin",
      userId: USER,
    };
    const delegated = await createAccountRoute(
      request(
        "/accounts",
        "POST",
        { name: "Familia", base_currency: "EUR", owner_email: "ana@example.com" },
        { "idempotency-key": "k-owner" },
      ),
    );
    expect(delegated.status).toBe(201);
    expect(accounts.createAccount).toHaveBeenLastCalledWith(
      expect.anything(),
      { userId: USER, role: "user" },
      { name: "Familia", base_currency: "EUR", owner_email: "ana@example.com" },
      { idempotencyKey: "k-owner" },
    );

    infra.caller = admin;
    const invalid = await createAccountRoute(
      request(
        "/accounts",
        "POST",
        { name: "Familia", base_currency: "EUR", owner_email: "not-an-email" },
        { "idempotency-key": "k-owner" },
      ),
    );
    expect(invalid.status).toBe(400);
  });

  it("lists only the caller's accounts for every caller, without includeAll on the route", async () => {
    const response = await listAccountsRoute(request("/accounts"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ accounts: [account] });
    expect(accounts.listAccountsForPanel).toHaveBeenLastCalledWith(expect.anything(), USER);
    infra.caller = admin;
    await listAccountsRoute(request("/accounts"));
    expect(accounts.listAccountsForPanel).toHaveBeenLastCalledWith(expect.anything(), USER);
    infra.caller = superAdmin;
    await listAccountsRoute(request("/accounts"));
    expect(accounts.listAccountsForPanel).toHaveBeenLastCalledWith(expect.anything(), USER);
  });

  it("adds, lists and archives bank accounts under the right scopes", async () => {
    infra.scopes = ["finances:read"];
    expect((await listBankAccountsRoute(request(`/accounts/${ACCOUNT}/bank-accounts`), params({ id: ACCOUNT }))).status).toBe(200);
    expect(
      (
        await addBankAccountRoute(
          request(`/accounts/${ACCOUNT}/bank-accounts`, "POST", { name: "Nómina", kind: "checking" }),
          params({ id: ACCOUNT }),
        )
      ).status,
    ).toBe(403);
    expect(
      (await archiveAccountRoute(request(`/accounts/${ACCOUNT}/archive`, "POST"), params({ id: ACCOUNT }))).status,
    ).toBe(403);

    infra.scopes = ["finances:read", "finances:read_write"];
    const added = await addBankAccountRoute(
      request(
        `/accounts/${ACCOUNT}/bank-accounts`,
        "POST",
        { name: "Nómina", kind: "checking", iban_last4: "1234" },
        { "idempotency-key": "k2" },
      ),
      params({ id: ACCOUNT }),
    );
    expect(added.status).toBe(201);
    await expect(added.json()).resolves.toEqual({ bank_account: bank });
    expect(accounts.addBankAccount).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      ACCOUNT,
      { name: "Nómina", kind: "checking", iban_last4: "1234" },
      { idempotencyKey: "k2" },
    );

    const archived = await archiveAccountRoute(
      request(`/accounts/${ACCOUNT}/archive`, "POST", undefined, { "idempotency-key": "k3" }),
      params({ id: ACCOUNT }),
    );
    expect(archived.status).toBe(200);
    expect(accounts.archiveAccount).toHaveBeenCalledWith(expect.anything(), USER, ACCOUNT, {
      idempotencyKey: "k3",
    });

    // Turning one bank account's reminder off needs read_write and a boolean body.
    infra.scopes = ["finances:read"];
    expect(
      (
        await patchBankAccountRoute(
          request(`/accounts/${ACCOUNT}/bank-accounts/${BANK}`, "PATCH", {
            statement_reminder_enabled: false,
          }),
          params({ id: ACCOUNT, bankId: BANK }),
        )
      ).status,
    ).toBe(403);
    infra.scopes = ["finances:read", "finances:read_write"];
    const invalid = await patchBankAccountRoute(
      request(`/accounts/${ACCOUNT}/bank-accounts/${BANK}`, "PATCH", {
        statement_reminder_enabled: "no",
      }),
      params({ id: ACCOUNT, bankId: BANK }),
    );
    expect(invalid.status).toBe(400);
    expect(accounts.setBankAccountReminder).not.toHaveBeenCalled();
    const toggled = await patchBankAccountRoute(
      request(`/accounts/${ACCOUNT}/bank-accounts/${BANK}`, "PATCH", {
        statement_reminder_enabled: false,
      }),
      params({ id: ACCOUNT, bankId: BANK }),
    );
    expect(toggled.status).toBe(200);
    await expect(toggled.json()).resolves.toEqual({
      bank_account: { ...bank, statement_reminder_enabled: false },
    });
    expect(accounts.setBankAccountReminder).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      ACCOUNT,
      BANK,
      false,
    );
  });

  it("requires scope, body and Idempotency-Key to clear a group's imported data", async () => {
    infra.scopes = ["finances:read"];
    expect(
      (
        await resetAccountRoute(
          request(`/accounts/${ACCOUNT}/reset`, "POST", { confirm_name: "Familia" }, { "idempotency-key": "r0" }),
          params({ id: ACCOUNT }),
        )
      ).status,
    ).toBe(403);
    expect(accounts.resetAccountData).not.toHaveBeenCalled();

    infra.scopes = ["finances:read", "finances:read_write"];
    const missingKey = await resetAccountRoute(
      request(`/accounts/${ACCOUNT}/reset`, "POST", { confirm_name: "Familia" }),
      params({ id: ACCOUNT }),
    );
    expect(missingKey.status).toBe(400);
    const blank = await resetAccountRoute(
      request(`/accounts/${ACCOUNT}/reset`, "POST", { confirm_name: "  " }, { "idempotency-key": "r1" }),
      params({ id: ACCOUNT }),
    );
    expect(blank.status).toBe(400);
    const extra = await resetAccountRoute(
      request(
        `/accounts/${ACCOUNT}/reset`,
        "POST",
        { confirm_name: "Familia", force: true },
        { "idempotency-key": "r1" },
      ),
      params({ id: ACCOUNT }),
    );
    expect(extra.status).toBe(400);
    expect(accounts.resetAccountData).not.toHaveBeenCalled();

    const ok = await resetAccountRoute(
      request(`/accounts/${ACCOUNT}/reset`, "POST", { confirm_name: " Familia " }, { "idempotency-key": "r2" }),
      params({ id: ACCOUNT }),
    );
    expect(ok.status).toBe(200);
    await expect(ok.json()).resolves.toEqual({
      account_id: ACCOUNT,
      deleted: { movements: 4, imports: 2 },
    });
    expect(accounts.resetAccountData).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      ACCOUNT,
      { confirmName: "Familia" },
      { idempotencyKey: "r2" },
    );
  });

  it("passes the caller role to owner assignment and requires super_admin in the use case", async () => {
    infra.caller = admin;
    await assignOwnerRoute(
      request(
        `/accounts/${ACCOUNT}/owner`,
        "POST",
        { email: "ana@example.com" },
        { "idempotency-key": "k4" },
      ),
      params({ id: ACCOUNT }),
    );
    expect(accounts.assignOwner).toHaveBeenCalledWith(
      expect.anything(),
      { userId: USER, role: "admin" },
      ACCOUNT,
      { email: "ana@example.com" },
      { idempotencyKey: "k4" },
    );
    infra.caller = superAdmin;
    await assignOwnerRoute(
      request(
        `/accounts/${ACCOUNT}/owner`,
        "POST",
        { email: "ana@example.com" },
        { "idempotency-key": "k5" },
      ),
      params({ id: ACCOUNT }),
    );
    expect(accounts.assignOwner).toHaveBeenLastCalledWith(
      expect.anything(),
      { userId: USER, role: "super_admin" },
      ACCOUNT,
      { email: "ana@example.com" },
      { idempotencyKey: "k5" },
    );
  });

  it("lists, edits and deletes rules with scope, validation and Idempotency-Key checks", async () => {
    infra.scopes = ["finances:read"];
    expect((await listRulesRoute(request("/rules?account_id=not-a-uuid"))).status).toBe(400);
    const listed = await listRulesRoute(request(`/rules?account_id=${ACCOUNT}`));
    expect(listed.status).toBe(200);
    await expect(listed.json()).resolves.toEqual({ rules: [rule] });
    expect(rules.listRules).toHaveBeenCalledWith(expect.anything(), USER, { accountId: ACCOUNT });

    expect(
      (
        await updateRuleRoute(
          request(`/rules/${RULE}`, "PATCH", { active: false }, { "idempotency-key": "k6" }),
          params({ id: RULE }),
        )
      ).status,
    ).toBe(403);
    expect(
      (await deleteRuleRoute(request(`/rules/${RULE}`, "DELETE"), params({ id: RULE }))).status,
    ).toBe(403);

    infra.scopes = ["finances:read", "finances:read_write"];
    expect(
      (
        await updateRuleRoute(
          request(`/rules/${RULE}`, "PATCH", { active: false }),
          params({ id: RULE }),
        )
      ).status,
    ).toBe(400);
    const updated = await updateRuleRoute(
      request(`/rules/${RULE}`, "PATCH", { active: false }, { "idempotency-key": "k6" }),
      params({ id: RULE }),
    );
    expect(updated.status).toBe(200);
    expect(rules.updateRule).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      RULE,
      { active: false },
      { idempotencyKey: "k6" },
    );
    const deleted = await deleteRuleRoute(
      request(`/rules/${RULE}`, "DELETE", undefined, { "idempotency-key": "k7" }),
      params({ id: RULE }),
    );
    expect(deleted.status).toBe(204);
    expect(rules.deleteRule).toHaveBeenCalledWith(expect.anything(), USER, RULE, {
      idempotencyKey: "k7",
    });
  });

  it("lets a panel admin read members of an account they do not belong to", async () => {
    infra.caller = admin;
    const response = await listMembersRoute(
      request(`/accounts/${ACCOUNT}/members`),
      params({ id: ACCOUNT }),
    );
    expect(response.status).toBe(200);
    expect(members.listMembers).toHaveBeenCalledWith(expect.anything(), USER, ACCOUNT, {
      allowNonMember: true,
    });
  });
});
