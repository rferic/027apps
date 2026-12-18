import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { GET as listAccountsRoute } from "./route";

/**
 * The public accounts route is the app/PWA contract: every caller, including
 * a panel admin, receives only the accounts they actively belong to. A panel
 * admin who is not a member of the demo account must never see it, otherwise
 * the app lets the admin open a household that answers `not_found`.
 */

const ADMIN_USER = "33333333-3333-4333-8333-333333333333";
const SUPER_ADMIN_USER = "33333333-3333-4333-8333-444444444444";
const MEMBER_USER = "33333333-3333-4333-8333-555555555555";
const FAMILY_ACCOUNT = "11111111-1111-4111-8111-111111111111";
const DEMO_ACCOUNT = "11111111-1111-4111-8111-222222222222";
const FAMILY_BANK = "22222222-2222-4222-8222-222222222222";
const DEMO_BANK = "22222222-2222-4222-8222-333333333333";
const CREATE_TIME = "2026-12-01T10:00:00.000Z";

interface Statement {
  sql: string;
  params: unknown[];
}

interface AccountRow {
  id: string;
  name: string;
  base_currency: string;
  created_by: string;
}

interface MembershipRow {
  account_id: string;
  user_id: string;
  role: "owner" | "member" | "viewer";
  state: "active" | "removed";
}

interface BankRow {
  id: string;
  account_id: string;
  name: string;
  institution: string | null;
  kind: string;
  currency: string;
  iban_last4: string | null;
}

const accounts: AccountRow[] = [
  {
    id: FAMILY_ACCOUNT,
    name: "Familia",
    base_currency: "EUR",
    created_by: ADMIN_USER,
  },
  {
    id: DEMO_ACCOUNT,
    name: "Familia Demo",
    base_currency: "EUR",
    created_by: MEMBER_USER,
  },
];

const memberships: MembershipRow[] = [
  { account_id: FAMILY_ACCOUNT, user_id: ADMIN_USER, role: "owner", state: "active" },
  { account_id: FAMILY_ACCOUNT, user_id: SUPER_ADMIN_USER, role: "owner", state: "active" },
  { account_id: DEMO_ACCOUNT, user_id: MEMBER_USER, role: "owner", state: "active" },
];

const banks: BankRow[] = [
  {
    id: FAMILY_BANK,
    account_id: FAMILY_ACCOUNT,
    name: "Cuenta nómina",
    institution: "Banco",
    kind: "checking",
    currency: "EUR",
    iban_last4: "1234",
  },
  {
    id: DEMO_BANK,
    account_id: DEMO_ACCOUNT,
    name: "Tarjeta demo",
    institution: null,
    kind: "card",
    currency: "EUR",
    iban_last4: "9876",
  },
];

function accountRow(account: AccountRow, role: MembershipRow["role"] | null): Record<string, unknown> {
  return {
    ...account,
    role,
    orphaned: false,
    archived_at: null,
    created_at: CREATE_TIME,
    updated_at: CREATE_TIME,
  };
}

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
  statements: [] as Statement[],
}));

function query(sql: string, params: unknown[] = []): { rows: Record<string, unknown>[] } {
  infra.statements.push({ sql, params });
  if (sql.includes("from module_finances.accounts a")) {
    const userId = String(params[0]);
    const activeMemberships = memberships.filter(
      (membership) => membership.user_id === userId && membership.state === "active",
    );
    const includeAll = /left join module_finances\.members m/i.test(sql);
    if (includeAll) {
      return {
        rows: accounts.map((account) =>
          accountRow(
            account,
            activeMemberships.find((membership) => membership.account_id === account.id)?.role ?? null,
          ),
        ),
      };
    }
    return {
      rows: activeMemberships.flatMap((membership) => {
        const account = accounts.find((entry) => entry.id === membership.account_id);
        return account ? [accountRow(account, membership.role)] : [];
      }),
    };
  }
  if (sql.includes("from module_finances.bank_accounts")) {
    const allowed = new Set((params[0] as string[]) ?? []);
    return {
      rows: banks
        .filter((bank) => allowed.has(bank.account_id))
        .map((bank) => ({
          ...bank,
          archived_at: null,
          created_at: CREATE_TIME,
          updated_at: CREATE_TIME,
        })),
    };
  }
  throw new Error(`unexpected query: ${sql}`);
}

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: { query }, encryption: null },
  }),
  runInTransaction: vi.fn(),
}));

function currentCaller(userId: string, role: "user" | "admin" | "super_admin"): Caller {
  return { kind: "session", userId, role };
}

function request(): Request {
  return new Request("http://localhost/api/v1/finances/accounts");
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = currentCaller(ADMIN_USER, "admin");
  infra.scopes = ["finances:read", "finances:read_write"];
  infra.statements.length = 0;
});

describe("GET /api/v1/finances/accounts", () => {
  it.each([
    ["admin", ADMIN_USER],
    ["super_admin", SUPER_ADMIN_USER],
  ] as const)(
    "returns only member accounts to a panel %s who is not a member of the demo account",
    async (role, userId) => {
      infra.caller = currentCaller(userId, role);
      const response = await listAccountsRoute(request());
      expect(response.status).toBe(200);
      const body = (await response.json()) as {
        accounts: { id: string; name: string; role: string; is_member: boolean; bank_accounts: { id: string }[] }[];
      };

      expect(body.accounts.map((account) => account.id)).toEqual([FAMILY_ACCOUNT]);
      expect(body.accounts.map((account) => account.name)).toEqual(["Familia"]);
      expect(body.accounts[0]).toMatchObject({ role: "owner", is_member: true });
      expect(body.accounts[0]!.bank_accounts.map((bank) => bank.id)).toEqual([FAMILY_BANK]);
      expect(body.accounts.map((account) => account.id)).not.toContain(DEMO_ACCOUNT);
      expect(infra.statements[0]!.sql).not.toMatch(/left join module_finances\.members/i);
      expect(infra.statements[0]!.sql).toContain("m.user_id = $1");
      expect(infra.statements[0]!.sql).toContain("m.state = 'active'");
    },
  );

  it("still returns a real member's own account and bank accounts", async () => {
    infra.caller = currentCaller(MEMBER_USER, "user");
    const response = await listAccountsRoute(request());
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      accounts: { id: string; name: string; role: string; is_member: boolean; bank_accounts: { id: string }[] }[];
    };

    expect(body.accounts.map((account) => account.id)).toEqual([DEMO_ACCOUNT]);
    expect(body.accounts[0]).toMatchObject({
      name: "Familia Demo",
      role: "owner",
      is_member: true,
    });
    expect(body.accounts[0]!.bank_accounts.map((bank) => bank.id)).toEqual([DEMO_BANK]);
  });

  it("returns no accounts for a caller with no active membership", async () => {
    infra.caller = currentCaller("33333333-3333-4333-8333-666666666666", "admin");
    const response = await listAccountsRoute(request());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ accounts: [] });
  });
});
