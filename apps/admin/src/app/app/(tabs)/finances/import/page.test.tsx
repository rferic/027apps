import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadFinancesImportOptions: vi.fn(),
  loadFinancesCurrencies: vi.fn(),
  loadAppModules: vi.fn(),
  loadModuleIcon: vi.fn(),
  createAccountAction: vi.fn(),
  createBankAccountAction: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/finances", () => ({
  loadFinancesImportOptions: mocks.loadFinancesImportOptions,
  loadFinancesCurrencies: mocks.loadFinancesCurrencies,
}));
vi.mock("@/app/app/finances/actions", () => ({
  createAccountAction: mocks.createAccountAction,
  createBankAccountAction: mocks.createBankAccountAction,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  redirect: (href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  },
}));

import FinancesImportPage from "./page";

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

async function render(query: Record<string, string> = {}): Promise<string> {
  return renderToStaticMarkup(
    await FinancesImportPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadModuleIcon.mockResolvedValue({ color: "graphite", svg: "<svg/>" });
  mocks.loadFinancesImportOptions.mockResolvedValue(OPTIONS);
  mocks.loadFinancesCurrencies.mockResolvedValue({
    default_currency: "EUR",
    enabled: ["EUR", "USD"],
  });
});

describe("/app/finances/import", () => {
  it("renders the upload step with account, bank account, file picker and the 4 MB / 60 page limits", async () => {
    const html = await render({ account: ACCOUNT });
    expect(html).toContain("Import a statement");
    expect(html).not.toContain("app-fin-tabs");
    expect(html).not.toContain("app-fin-tab ");
    expect(html).not.toContain('data-testid="finances-open-import"');
    expect(html).toContain('data-testid="finances-import-back"');
    expect(html).toContain(`/app/finances/movements?account=${ACCOUNT}`);
    expect(html).toContain(">← Movements<");
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain('type="file"');
    expect(html).toContain("accept=\".pdf,.csv,.xlsx");
    expect(html).toContain("Up to 4 MB and 60 pages.");
    expect(html).toContain("Analyze statement");
  });

  it("keeps the bank filter on the back link and shows no Import tab pill", async () => {
    mocks.loadFinancesImportOptions.mockResolvedValue({
      accounts: [
        {
          ...OPTIONS.accounts[0],
          bank_accounts: [
            ...OPTIONS.accounts[0].bank_accounts,
            {
              id: "33333333-3333-4333-8333-333333333333",
              name: "Ahorro",
              institution: "CaixaBank",
              kind: "savings",
              currency: "EUR",
              iban_last4: "9999",
            },
          ],
        },
      ],
      envelopes: [],
    });
    const html = await render({
      account: ACCOUNT,
      bank_account: "33333333-3333-4333-8333-333333333333",
    });
    expect(html).toContain(
      `href="/app/finances/movements?account=${ACCOUNT}&amp;bank_account=33333333-3333-4333-8333-333333333333"`,
    );
    expect(html).not.toContain("app-fin-tabs");
    expect(html).not.toContain('aria-current="page"');
  });

  it("redirects to the group chooser when there is no group or no valid account", async () => {
    mocks.loadFinancesImportOptions.mockResolvedValue({ accounts: [], envelopes: [] });
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/app/finances");
    mocks.loadFinancesImportOptions.mockResolvedValue(OPTIONS);
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/app/finances");
    await expect(render({ account: "not-an-account" })).rejects.toThrow(
      "NEXT_REDIRECT:/app/finances",
    );
  });

  it("offers adding a bank account inline when the selected shared account has none", async () => {
    mocks.loadFinancesImportOptions.mockResolvedValue({
      accounts: [{ ...OPTIONS.accounts[0], bank_accounts: [] }],
      envelopes: [],
    });
    const html = await render({ account: ACCOUNT });
    expect(html).toContain('data-testid="finances-import-add-bank"');
    expect(html).toContain("Add bank account");
    expect(html).toContain("+ New bank account");
  });

  it("hides bank-account creation from a viewer and keeps the existing notice", async () => {
    mocks.loadFinancesImportOptions.mockResolvedValue({
      accounts: [{ ...OPTIONS.accounts[0], role: "viewer", bank_accounts: [] }],
      envelopes: [],
    });
    const html = await render({ account: ACCOUNT });
    expect(html).toContain("A viewer can read this group but cannot import statements.");
    expect(html).not.toContain('data-testid="finances-import-add-bank"');
    expect(html).not.toContain("+ New bank account");
  });

  it("selects a newly created account from ?account= once options include it", async () => {
    const NEW_ACCOUNT = "44444444-4444-4444-8444-444444444444";
    mocks.loadFinancesImportOptions.mockResolvedValue({
      accounts: [
        ...OPTIONS.accounts,
        {
          ...OPTIONS.accounts[0],
          id: NEW_ACCOUNT,
          name: "Nueva",
          bank_accounts: [],
        },
      ],
      envelopes: [],
    });
    const html = await render({ account: NEW_ACCOUNT });
    expect(html).toMatch(/<option value="44444444-4444-4444-8444-444444444444" selected="">Nueva<\/option>/);
    expect(html).toContain('data-testid="finances-import-add-bank"');
  });

  it("keeps an explicit viewer account and requires an explicit account in the query", async () => {
    const VIEWER = "33333333-3333-4333-8333-333333333333";
    const viewer = { ...OPTIONS.accounts[0], id: VIEWER, name: "Solo lectura", role: "viewer" };
    const owner = { ...OPTIONS.accounts[0], id: ACCOUNT, name: "Familia", role: "owner" };
    mocks.loadFinancesImportOptions.mockResolvedValue({ accounts: [viewer, owner], envelopes: [] });
    await expect(render({})).rejects.toThrow("NEXT_REDIRECT:/app/finances");
    const requested = await render({ account: VIEWER });
    expect(requested).toContain(`/app/finances/movements?account=${VIEWER}`);
    expect(requested).toContain("A viewer can read this group but cannot import statements.");
  });

  it("tells a viewer that the account cannot import statements", async () => {
    mocks.loadFinancesImportOptions.mockResolvedValue({
      accounts: [{ ...OPTIONS.accounts[0], role: "viewer" }],
      envelopes: [],
    });
    const html = await render({ account: ACCOUNT });
    expect(html).toContain("A viewer can read this group but cannot import statements.");
  });
});
