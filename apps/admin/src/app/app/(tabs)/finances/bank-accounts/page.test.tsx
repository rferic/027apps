import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadFinancesAccounts: vi.fn(),
  loadAppModules: vi.fn(),
  loadModuleIcon: vi.fn(),
  createBankAccountAction: vi.fn(),
  setBankAccountReminderAction: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/finances", () => ({
  loadFinancesAccounts: mocks.loadFinancesAccounts,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  redirect: (href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  },
}));
vi.mock("@/app/app/finances/actions", () => ({
  createBankAccountAction: mocks.createBankAccountAction,
  setBankAccountReminderAction: mocks.setBankAccountReminderAction,
}));

import FinancesBankAccountsPage from "./page";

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

async function render(query: Record<string, string> = {}): Promise<string> {
  return renderToStaticMarkup(
    await FinancesBankAccountsPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadModuleIcon.mockResolvedValue({ color: "graphite", svg: "<svg/>" });
  mocks.loadFinancesAccounts.mockResolvedValue([account()]);
});

describe("/app/finances/bank-accounts", () => {
  it("renders the bank accounts tab with the group's banks, reminder switch, add action and back links", async () => {
    const html = await render({ account: ACCOUNT });
    expect(html).toContain("Finanzas");
    expect(html).toContain("Bank accounts");
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("CaixaBank");
    expect(html).toContain("Checking");
    expect(html).toContain("····4821");
    expect(html).toContain("Missing statement reminder");
    expect(html).toContain(`data-testid="finances-bank-reminder-${BANK}"`);
    expect(html).not.toMatch(
      new RegExp(`data-testid="finances-bank-reminder-${BANK}"[^>]*disabled`),
    );
    expect(html).toContain("Add bank account");
    expect(html).toContain('data-testid="finances-bank-accounts"');
    expect(html).toContain(
      `href="/app/finances/movements?account=${ACCOUNT}"`,
    );
    expect(html).toContain(`href="/app/finances/report?account=${ACCOUNT}"`);
    expect(html).toContain('data-testid="finances-open-import"');
    expect(html).toContain(`href="/app/finances/import?account=${ACCOUNT}"`);
    expect(html).toContain("Import statement");
    expect(html).not.toContain("Overview");
  });

  it("shows a clear empty state with the add action when the group has no bank accounts", async () => {
    mocks.loadFinancesAccounts.mockResolvedValue([account({ bank_accounts: [] })]);
    const html = await render({ account: ACCOUNT });
    expect(html).toContain('data-testid="finances-no-bank-accounts"');
    expect(html).toContain("No bank accounts yet.");
    expect(html).toContain("Add bank account");
  });

  it("keeps a viewer read-only: no add action and the reminder switch disabled", async () => {
    mocks.loadFinancesAccounts.mockResolvedValue([account({ role: "viewer" })]);
    const html = await render({ account: ACCOUNT });
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("Missing statement reminder");
    expect(html).toContain(`data-testid="finances-bank-reminder-${BANK}"`);
    expect(html).toMatch(
      new RegExp(`data-testid="finances-bank-reminder-${BANK}"[^>]*disabled`),
    );
    expect(html).not.toContain("Add bank account");
  });

  it("keeps an orphaned group read-only even for its owner", async () => {
    mocks.loadFinancesAccounts.mockResolvedValue([account({ orphaned: true })]);
    const html = await render({ account: ACCOUNT });
    expect(html).toContain("This group has no active owner.");
    expect(html).not.toContain("Add bank account");
  });

  it("redirects to the group chooser without a valid selected group", async () => {
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/app/finances");
    await expect(render({ account: "11111111-1111-4111-8111-999999999999" })).rejects.toThrow(
      "NEXT_REDIRECT:/app/finances",
    );
  });
});
