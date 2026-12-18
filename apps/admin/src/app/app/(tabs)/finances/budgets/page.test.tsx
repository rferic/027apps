import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadFinancesImportOptions: vi.fn(),
  loadFinancesBudgets: vi.fn(),
  loadFinancesTimeZone: vi.fn(),
  loadAppModules: vi.fn(),
  loadModuleIcon: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/finances", () => ({
  loadFinancesImportOptions: mocks.loadFinancesImportOptions,
  loadFinancesBudgets: mocks.loadFinancesBudgets,
  loadFinancesTimeZone: mocks.loadFinancesTimeZone,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  redirect: (href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  },
}));

import FinancesBudgetsPage, { pwaBudgetsScopeKey } from "./page";

const USER = { id: "u-1" };
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const SECOND_BANK = "22222222-2222-4222-8222-333333333333";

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

const BUDGETS = {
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
};

async function render(query: Record<string, string> = {}): Promise<string> {
  return renderToStaticMarkup(
    await FinancesBudgetsPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadModuleIcon.mockResolvedValue({ color: "graphite", svg: "<svg/>" });
  mocks.loadFinancesImportOptions.mockResolvedValue(OPTIONS);
  mocks.loadFinancesBudgets.mockResolvedValue(BUDGETS);
  mocks.loadFinancesTimeZone.mockResolvedValue("Europe/Madrid");
});

describe("/app/finances/budgets", () => {
  it("builds a distinct remount key for each group, bank scope and month", () => {
    expect(pwaBudgetsScopeKey(ACCOUNT, null, "2026-12")).toBe(`${ACCOUNT}:all:2026-12`);
    expect(pwaBudgetsScopeKey(ACCOUNT, BANK, "2026-12")).toBe(`${ACCOUNT}:${BANK}:2026-12`);
    expect(pwaBudgetsScopeKey(ACCOUNT, SECOND_BANK, "2026-12")).not.toBe(
      pwaBudgetsScopeKey(ACCOUNT, BANK, "2026-12"),
    );
    expect(pwaBudgetsScopeKey(ACCOUNT, BANK, "2026-11")).not.toBe(
      pwaBudgetsScopeKey(ACCOUNT, BANK, "2026-12"),
    );
  });

  it("renders the full budgets tab with the Finances tab navigation and management controls", async () => {
    const html = await render({ account: ACCOUNT });
    expect(html).toContain("Monthly budgets");
    expect(html).toContain('data-testid="finances-pwa-budgets"');
    expect(html).toContain('data-testid="finances-pwa-budget-row-food"');
    expect(html).toContain('data-testid="finances-pwa-budget-add"');
    expect(html).toContain('data-testid="finances-pwa-budget-edit-food"');
    expect(html).toContain('data-testid="finances-pwa-budget-remove-food"');
    expect(html).toContain(`href="/app/finances/budgets?account=${ACCOUNT}"`);
    expect(html).toContain('data-testid="finances-open-import"');
    expect(html).toContain(`href="/app/finances/import?account=${ACCOUNT}"`);
    expect(html).toContain("Import statement");
    expect(mocks.loadFinancesBudgets).toHaveBeenCalledWith(USER.id, ACCOUNT, null, null);
  });

  it("selects the requested account and month from the query string", async () => {
    const other = "11111111-1111-4111-8111-222222222222";
    mocks.loadFinancesImportOptions.mockResolvedValue({
      ...OPTIONS,
      accounts: [{ ...OPTIONS.accounts[0]!, id: other, name: "Casa" }],
    });
    await render({ account: other, budget_month: "2026-03" });
    expect(mocks.loadFinancesBudgets).toHaveBeenCalledWith(USER.id, other, "2026-03", null);
  });

  it("shows the bank filter only with more than one bank and scopes budgets", async () => {
    mocks.loadFinancesImportOptions.mockResolvedValue({
      ...OPTIONS,
      accounts: [
        {
          ...OPTIONS.accounts[0]!,
          bank_accounts: [
            ...OPTIONS.accounts[0]!.bank_accounts,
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
    expect(html).toContain(
      `href="/app/finances/import?account=${ACCOUNT}&amp;bank_account=${SECOND_BANK}"`,
    );
    expect(html).toContain("Ahorro");
    expect(html).toContain("All bank accounts");
    expect(mocks.loadFinancesBudgets).toHaveBeenCalledWith(
      USER.id,
      ACCOUNT,
      null,
      SECOND_BANK,
    );

    mocks.loadFinancesImportOptions.mockResolvedValue(OPTIONS);
    const oneBank = await render({ account: ACCOUNT });
    expect(oneBank).not.toContain('data-testid="finances-bank-filter"');
  });

  it("shows the viewer read-only note and hides management controls for viewers", async () => {
    mocks.loadFinancesImportOptions.mockResolvedValue({
      ...OPTIONS,
      accounts: [{ ...OPTIONS.accounts[0]!, role: "viewer" }],
    });
    const html = await render({ account: ACCOUNT });
    expect(html).toContain("A viewer can read budgets but cannot change them.");
    expect(html).not.toContain('data-testid="finances-pwa-budget-add"');
    expect(html).not.toContain('data-testid="finances-pwa-budget-edit-food"');
    expect(html).not.toContain('data-testid="finances-pwa-budget-remove-food"');
  });

  it("redirects to the group chooser without a valid account", async () => {
    mocks.loadFinancesImportOptions.mockResolvedValue({ accounts: [], envelopes: [] });
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/app/finances");
    mocks.loadFinancesImportOptions.mockResolvedValue(OPTIONS);
    await expect(render({ account: "not-an-account" })).rejects.toThrow(
      "NEXT_REDIRECT:/app/finances",
    );
    expect(mocks.loadFinancesBudgets).not.toHaveBeenCalled();
  });
});
