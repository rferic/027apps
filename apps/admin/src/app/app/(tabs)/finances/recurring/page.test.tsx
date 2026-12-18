import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadFinancesImportOptions: vi.fn(),
  loadFinancesRecurring: vi.fn(),
  loadAppModules: vi.fn(),
  loadModuleIcon: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/finances", () => ({
  loadFinancesImportOptions: mocks.loadFinancesImportOptions,
  loadFinancesRecurring: mocks.loadFinancesRecurring,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  redirect: (href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  },
}));

import FinancesRecurringPage from "./page";

const USER = { id: "u-1" };
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";

const OPTIONS = {
  accounts: [
    {
      id: ACCOUNT,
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

const RECURRING = {
  account_id: ACCOUNT,
  currency: "EUR",
  monthly_total_minor: 1299,
  annual_total_minor: 15588,
  series: [
    {
      series_key: "netflix",
      label: "NETFLIX.COM",
      category_key: "leisure.subscriptions",
      group_key: "leisure",
      source: "detected",
      status: "detected",
      confirmed: false,
      muted: false,
      frequency: "monthly",
      typical_interval_days: 30,
      occurrence_count: 3,
      first_seen_on: "2026-09-15",
      last_seen_on: "2026-11-15",
      next_estimated_on: "2026-12-15",
      last_amount_minor: 1299,
      average_amount_minor: 1299,
      monthly_cost_minor: 1299,
      annual_cost_minor: 15588,
      price_changed: false,
      price_trend: "stable",
    },
  ],
};

async function render(query: Record<string, string> = {}): Promise<string> {
  return renderToStaticMarkup(
    await FinancesRecurringPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadModuleIcon.mockResolvedValue({ color: "graphite", svg: "<svg/>" });
  mocks.loadFinancesImportOptions.mockResolvedValue(OPTIONS);
  mocks.loadFinancesRecurring.mockResolvedValue(RECURRING);
});

describe("/app/finances/recurring", () => {
  it("renders the recurring view with the Finances tab navigation and summary", async () => {
    const html = await render({ account: ACCOUNT });
    expect(html).toContain("Recurring expenses");
    expect(html).toContain("NETFLIX.COM");
    expect(html).toContain("€12.99");
    expect(html).toContain('data-testid="finances-pwa-recurring-row-netflix"');
    expect(html).toContain('href="/app/finances/recurring?account=' + ACCOUNT + '"');
    expect(html).toContain('data-testid="finances-open-import"');
    expect(html).toContain(`href="/app/finances/import?account=${ACCOUNT}"`);
    expect(html).toContain("Import statement");
    expect(mocks.loadFinancesRecurring).toHaveBeenCalledWith(USER.id, ACCOUNT, false, null);
  });

  it("selects the requested account from the query string", async () => {
    const other = "11111111-1111-4111-8111-222222222222";
    mocks.loadFinancesImportOptions.mockResolvedValue({
      ...OPTIONS,
      accounts: [
        ...OPTIONS.accounts,
        { ...OPTIONS.accounts[0]!, id: other, name: "Casa" },
      ],
    });
    await render({ account: other });
    expect(mocks.loadFinancesRecurring).toHaveBeenCalledWith(USER.id, other, false, null);
  });

  it("shows the bank filter only with more than one bank and scopes recurring", async () => {
    const SECOND_BANK = "22222222-2222-4222-8222-333333333333";
    mocks.loadFinancesImportOptions.mockResolvedValue({
      ...OPTIONS,
      accounts: [
        {
          ...OPTIONS.accounts[0],
          bank_accounts: [
            ...OPTIONS.accounts[0].bank_accounts,
            {
              id: SECOND_BANK,
              name: "Ahorro",
              institution: "Banco",
              kind: "savings",
              currency: "EUR",
              iban_last4: null,
            },
          ],
        },
      ],
    });
    const html = await render({ account: ACCOUNT, bank_account: SECOND_BANK });
    expect(html).toContain('data-testid="finances-bank-filter"');
    expect(html).toContain("Ahorro");
    expect(mocks.loadFinancesRecurring).toHaveBeenCalledWith(
      USER.id,
      ACCOUNT,
      false,
      SECOND_BANK,
    );

    mocks.loadFinancesImportOptions.mockResolvedValue(OPTIONS);
    const oneBank = await render({ account: ACCOUNT });
    expect(oneBank).not.toContain('data-testid="finances-bank-filter"');
  });

  it("redirects to the group chooser without a valid account", async () => {
    mocks.loadFinancesImportOptions.mockResolvedValue({ accounts: [], envelopes: [] });
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/app/finances");
    mocks.loadFinancesImportOptions.mockResolvedValue(OPTIONS);
    await expect(render({ account: "not-an-account" })).rejects.toThrow(
      "NEXT_REDIRECT:/app/finances",
    );
    expect(mocks.loadFinancesRecurring).not.toHaveBeenCalled();
  });
});
