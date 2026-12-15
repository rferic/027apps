import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadFinancesImportOptions: vi.fn(),
  loadAppModules: vi.fn(),
  loadModuleIcon: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/finances", () => ({
  loadFinancesImportOptions: mocks.loadFinancesImportOptions,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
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
});

describe("/app/finances/import", () => {
  it("renders the upload step with account, bank account, file picker and the 4 MB / 60 page limits", async () => {
    const html = await render({ account: ACCOUNT });
    expect(html).toContain("Import a statement");
    expect(html).toContain("app-fin-tab");
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain('type="file"');
    expect(html).toContain("accept=\".pdf,.csv,.xlsx");
    expect(html).toContain("Up to 4 MB and 60 pages.");
    expect(html).toContain("Extract statement");
  });

  it("links to accounts when the caller has none", async () => {
    mocks.loadFinancesImportOptions.mockResolvedValue({ accounts: [], envelopes: [] });
    const html = await render();
    expect(html).toContain("There are no accounts yet.");
    expect(html).toContain('href="/app/finances"');
  });

  it("resolves the same writable account for the tabs and the form when ?account= is missing or unknown", async () => {
    const VIEWER = "33333333-3333-4333-8333-333333333333";
    const viewer = { ...OPTIONS.accounts[0], id: VIEWER, name: "Solo lectura", role: "viewer" };
    const owner = { ...OPTIONS.accounts[0], id: ACCOUNT, name: "Familia", role: "owner" };
    mocks.loadFinancesImportOptions.mockResolvedValue({ accounts: [viewer, owner], envelopes: [] });
    const html = await render({});
    expect(html).toContain(`/app/finances/movements?account=${ACCOUNT}`);
    expect(html).not.toContain(`/app/finances/movements?account=${VIEWER}`);
    const requested = await render({ account: VIEWER });
    expect(requested).toContain(`/app/finances/movements?account=${VIEWER}`);
    expect(requested).toContain("A viewer can read this account but cannot import statements.");
  });

  it("tells a viewer that the account cannot import statements", async () => {
    mocks.loadFinancesImportOptions.mockResolvedValue({
      accounts: [{ ...OPTIONS.accounts[0], role: "viewer" }],
      envelopes: [],
    });
    const html = await render();
    expect(html).toContain("A viewer can read this account but cannot import statements.");
  });
});
