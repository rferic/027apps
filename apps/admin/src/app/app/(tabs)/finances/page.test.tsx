import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadFinancesHome: vi.fn(),
  loadAppModules: vi.fn(),
  loadModuleIcon: vi.fn(),
  createAccountAction: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/finances", () => ({
  loadFinancesHome: mocks.loadFinancesHome,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  redirect: (href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  },
}));
vi.mock("@/app/app/finances/actions", () => ({
  createAccountAction: mocks.createAccountAction,
}));

import FinancesGroupsPage from "./page";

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
    currencies: { default_currency: "EUR", enabled: ["EUR", "USD"] },
    ...overrides,
  };
}

async function render(query: Record<string, string> = {}): Promise<string> {
  return renderToStaticMarkup(
    await FinancesGroupsPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadModuleIcon.mockResolvedValue({ color: "graphite", svg: "<svg/>" });
  mocks.loadFinancesHome.mockResolvedValue(home());
});

describe("/app/finances", () => {
  it("renders the group chooser with entries on the Movements tab and no module tabs", async () => {
    const html = await render();
    expect(html).toContain("Finanzas");
    expect(html).toContain('data-testid="finances-groups-chooser"');
    expect(html).toContain("Groups");
    expect(html).toContain(`href="/app/finances/movements?account=${ACCOUNT}"`);
    expect(html).toContain("Familia");
    expect(html).toContain("Enter group");
    expect(html).toContain("New group");
    expect(html).toContain("Bank accounts: 1");
    expect(html).not.toContain("app-fin-tabs");
    expect(html).not.toContain("Overview");
    expect(html).not.toContain("Recent imports");
    expect(mocks.loadFinancesHome).toHaveBeenCalledWith(USER.id);
  });

  it("redirects a legacy group link to the group's Movements tab and keeps a valid bank filter", async () => {
    await expect(render({ account: ACCOUNT })).rejects.toThrow(
      `NEXT_REDIRECT:/app/finances/movements?account=${ACCOUNT}`,
    );
    await expect(render({ account: ACCOUNT, bank_account: BANK })).rejects.toThrow(
      `NEXT_REDIRECT:/app/finances/movements?account=${ACCOUNT}&bank_account=${BANK}`,
    );
  });

  it("keeps an unknown group on the chooser instead of failing", async () => {
    const html = await render({ account: "11111111-1111-4111-8111-999999999999" });
    expect(html).toContain('data-testid="finances-groups-chooser"');
    expect(html).toContain("Familia");
  });

  it("offers an empty state and a new-group form when the caller has no accounts", async () => {
    mocks.loadFinancesHome.mockResolvedValue(
      home({ accounts: [] }),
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
});
