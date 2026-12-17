import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadFinancesHome: vi.fn(),
  loadFinancesBudgets: vi.fn(),
  loadAppModules: vi.fn(),
  loadModuleIcon: vi.fn(),
  createAccountAction: vi.fn(),
  createBankAccountAction: vi.fn(),
  inviteMemberAction: vi.fn(),
  changeMemberRoleAction: vi.fn(),
  removeMemberAction: vi.fn(),
  leaveAccountAction: vi.fn(),
  resetAccountDataAction: vi.fn(),
  setBankAccountReminderAction: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/finances", () => ({
  loadFinancesHome: mocks.loadFinancesHome,
  loadFinancesBudgets: mocks.loadFinancesBudgets,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/app/app/finances/actions", () => ({
  createAccountAction: mocks.createAccountAction,
  createBankAccountAction: mocks.createBankAccountAction,
  inviteMemberAction: mocks.inviteMemberAction,
  changeMemberRoleAction: mocks.changeMemberRoleAction,
  removeMemberAction: mocks.removeMemberAction,
  leaveAccountAction: mocks.leaveAccountAction,
  resetAccountDataAction: mocks.resetAccountDataAction,
  setBankAccountReminderAction: mocks.setBankAccountReminderAction,
}));

import FinancesOverviewPage from "./page";

const USER = { id: "u-1" };
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";

function account(overrides: Record<string, unknown> = {}) {
  return {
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
    ...overrides,
  };
}

function home(overrides: Record<string, unknown> = {}) {
  return {
    accounts: [account()],
    selectedAccountId: ACCOUNT,
    currencies: { default_currency: "EUR", enabled: ["EUR", "USD"] },
    imports: [
      {
        id: "imp-1",
        account_id: ACCOUNT,
        bank_account_id: BANK,
        period_start: "2026-10-01",
        period_end: "2026-10-31",
        currency: "EUR",
        movements_created: 38,
        movements_skipped: 2,
        movements_count: 38,
        ai_connector_id: null,
        ai_model: null,
        ai_prompt_version: null,
        checksum_ok: true,
        checksum_ack_reason: null,
        created_by: USER.id,
        created_at: "2026-10-31T10:00:00.000Z",
      },
    ],
    members: [
      {
        id: "m-1",
        account_id: ACCOUNT,
        user_id: USER.id,
        role: "owner",
        state: "active",
        display_name: "Ana",
        email: "ana@example.com",
        joined_at: null,
        left_at: null,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "m-2",
        account_id: ACCOUNT,
        user_id: "u-2",
        role: "member",
        state: "active",
        display_name: "Luis",
        email: "luis@example.com",
        joined_at: null,
        left_at: null,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

async function render(query: Record<string, string> = {}): Promise<string> {
  return renderToStaticMarkup(
    await FinancesOverviewPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadModuleIcon.mockResolvedValue({ color: "graphite", svg: "<svg/>" });
  mocks.loadFinancesHome.mockResolvedValue(home());
  mocks.loadFinancesBudgets.mockResolvedValue({
    account_id: ACCOUNT,
    currency: "EUR",
    month: "2026-12",
    budgets: [
      {
        group_key: "food",
        month: "2026-12",
        amount_minor: 50000,
        spent_minor: 42500,
        remaining_minor: 7500,
        percent: 85,
        status: "warning",
      },
    ],
  });
});

describe("/app/finances", () => {
  it("renders the module header, the Finances pills and the account with its bank accounts", async () => {
    const html = await render();
    expect(html).toContain("Finanzas");
    expect(html).toContain("app-fin-tabs");
    expect(html).toContain('href="/app/finances/import?account=' + ACCOUNT + '"');
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("····4821");
    expect(html).toContain("Add bank account");
    expect(html).toContain("Missing statement reminder");
    expect(html).toContain("Recent imports");
    expect(html).toContain("Checksum OK");
    expect(html).toContain("38");
    expect(html).toContain("2");
    const card = /<li class="app-fin-import-card">[\s\S]*?<\/li>/.exec(html)?.[0] ?? "";
    expect(card).toContain("Familia");
    expect(card).toContain("Cuenta nómina");
    expect(card).toContain("Group");
    expect(card).toContain("Bank account");
  });

  it("shows the group chooser at the module root without a group selected", async () => {
    const OTHER = "11111111-1111-4111-8111-222222222222";
    mocks.loadFinancesHome.mockResolvedValue(
      home({
        selectedAccountId: null,
        accounts: [
          account({ bank_accounts: [] }),
          account({ id: OTHER, name: "Casa", role: "viewer", bank_accounts: [] }),
        ],
        imports: [],
        members: [],
      }),
    );
    const html = await render();
    expect(html).toContain('data-testid="finances-groups-chooser"');
    expect(html).toContain(`href="/app/finances?account=${ACCOUNT}"`);
    expect(html).toContain(`href="/app/finances?account=${OTHER}"`);
    expect(html).toContain("Familia");
    expect(html).toContain("Casa");
    expect(html).toContain("Enter group");
    expect(html).toContain("New group");
    expect(html).not.toContain("app-fin-tabs");
    expect(html).not.toContain("Recent imports");
  });

  it("shows the bank filter on the overview only with more than one bank and filters budgets", async () => {
    const SECOND_BANK = "22222222-2222-4222-8222-333333333333";
    const twoBanks = account({
      bank_accounts: [
        ...account().bank_accounts,
        {
          ...account().bank_accounts[0],
          id: SECOND_BANK,
          name: "Ahorro",
        },
      ],
    });
    mocks.loadFinancesHome.mockResolvedValue(home({ accounts: [twoBanks] }));
    const html = await render({ account: ACCOUNT, bank_account: SECOND_BANK });
    expect(html).toContain('data-testid="finances-bank-filter"');
    expect(html).toContain("Ahorro");
    expect(mocks.loadFinancesBudgets).toHaveBeenCalledWith(
      USER.id,
      ACCOUNT,
      null,
      SECOND_BANK,
    );
    expect(html).toContain(
      `href="/app/finances/budgets?account=${ACCOUNT}&amp;bank_account=${SECOND_BANK}"`,
    );
    mocks.loadFinancesHome.mockResolvedValue(home());
    const oneBank = await render({ account: ACCOUNT });
    expect(oneBank).not.toContain('data-testid="finances-bank-filter"');
  });

  it("shows the owner's member management with email invite and role controls", async () => {
    const html = await render();
    expect(html).toContain("Members");
    expect(html).toContain("Ana");
    expect(html).toContain("Luis");
    expect(html).toContain("Add member");
    expect(html).toContain("Save role");
    expect(html).toContain("Remove");
    expect(html).toContain("Leave group");
  });

  it("offers an empty state and a new-account form when the caller has no accounts", async () => {
    mocks.loadFinancesHome.mockResolvedValue(
      home({ accounts: [], selectedAccountId: null, imports: [], members: [] }),
    );
    const html = await render();
    expect(html).toContain("No groups yet.");
    expect(html).toContain("New group");
    expect(html).not.toContain("Recent imports");
  });

  it("paints the instance's resolved module name", async () => {
    mocks.loadAppModules.mockResolvedValue([
      { key: "finances", name: "Cuentas de casa", version: "1.2.0", state: "active", actions: [] },
    ]);
    const html = await render();
    expect(html).toContain("Cuentas de casa");
  });

  it("passes the selected account from the query and shows the orphaned notice", async () => {
    const other = account({
      id: "11111111-1111-4111-8111-222222222222",
      name: "Casa",
      role: "member",
      orphaned: true,
      bank_accounts: [],
    });
    mocks.loadFinancesHome.mockResolvedValue(
      home({ accounts: [account(), other], selectedAccountId: other.id }),
    );
    const html = await render({ account: other.id });
    expect(mocks.loadFinancesHome).toHaveBeenCalledWith(USER.id, other.id);
    expect(html).toContain("This group has no active owner.");
    expect(html).not.toContain("Add bank account");
    expect(html).not.toContain("Add member");
  });

  it("shows the selected group's monthly budget progress with a link to the Presupuestos tab", async () => {
    const html = await render();
    expect(mocks.loadFinancesBudgets).toHaveBeenCalledWith(USER.id, ACCOUNT, null, null);
    expect(html).toContain('data-testid="finances-overview-budgets"');
    expect(html).toContain('data-testid="finances-overview-budget-food"');
    expect(html).toContain("Monthly budgets");
    expect(html).toContain("View monthly budgets");
    expect(html).toContain(`href="/app/finances/budgets?account=${ACCOUNT}"`);
  });
});
