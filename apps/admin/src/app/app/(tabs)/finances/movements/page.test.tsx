import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadFinancesImportOptions: vi.fn(),
  loadFinancesMovements: vi.fn(),
  loadAppModules: vi.fn(),
  loadModuleIcon: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/finances", () => ({
  loadFinancesImportOptions: mocks.loadFinancesImportOptions,
  loadFinancesMovements: mocks.loadFinancesMovements,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  redirect: (href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  },
}));

import FinancesMovementsPage from "./page";

const USER = { id: "u-1" };
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const MOVEMENT = "44444444-4444-4444-8444-444444444444";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";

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
  envelopes: [{ id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" }],
};

const MOVEMENT_ROW = {
  id: MOVEMENT,
  import_id: null,
  account_id: ACCOUNT,
  bank_account_id: BANK,
  occurred_on: "2026-11-04",
  amount_minor: -4250,
  currency: "EUR",
  concept: "COMPRA MERCADONA",
  normalized_concept: "mercadona",
  category_key: "food.groceries",
  nature: "one_off",
  recurring: "no",
  cost_type: "variable",
  beneficiary: "household",
  reimbursable: "no",
  envelope_id: ENVELOPE,
  matched_rule_id: null,
  occurrence: 1,
  created_at: "2026-11-04T10:00:00.000Z",
  updated_at: "2026-11-04T10:00:00.000Z",
};

async function render(query: Record<string, string> = {}): Promise<string> {
  return renderToStaticMarkup(
    await FinancesMovementsPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadModuleIcon.mockResolvedValue({ color: "graphite", svg: "<svg/>" });
  mocks.loadFinancesImportOptions.mockResolvedValue(OPTIONS);
  mocks.loadFinancesMovements.mockResolvedValue({ movements: [MOVEMENT_ROW], total: 1 });
});

describe("/app/finances/movements", () => {
  it("lists confirmed movements with category, attributes, envelope and edit action", async () => {
    const html = await render({ account: ACCOUNT });
    expect(html).toContain("Movements");
    expect(html).toContain("COMPRA MERCADONA");
    expect(html).toContain("Groceries · Coche");
    expect(html).toContain("Coche");
    expect(html).toContain("Filters");
    expect(html).toContain(`movement-edit-${MOVEMENT}`);
    expect(html).toContain('data-testid="finances-open-import"');
    expect(html).toContain(`href="/app/finances/import?account=${ACCOUNT}"`);
    expect(html).toContain("Import statement");
    expect(html).not.toContain("/app/finances/import?account=" + ACCOUNT + '" aria-current');
    expect(mocks.loadFinancesMovements).toHaveBeenCalledWith(
      USER.id,
      expect.objectContaining({ accountId: ACCOUNT, limit: 25, offset: 0 }),
    );
  });

  it("passes parsed filters to the module and paints the applied chips", async () => {
    const html = await render({
      account: ACCOUNT,
      from: "2026-11-01",
      to: "2026-11-30",
      categories: "food.groceries",
      beneficiary: "household",
      envelope: ENVELOPE,
    });
    expect(html).toContain("Nov 1, 2026");
    expect(html).toContain("Groceries");
    expect(html).toContain("Beneficiary: Household");
    expect(html).toContain("Coche");
    expect(mocks.loadFinancesMovements).toHaveBeenCalledWith(
      USER.id,
      expect.objectContaining({
        categories: ["food.groceries"],
        beneficiary: "household",
        envelopeId: ENVELOPE,
        from: "2026-11-01",
        to: "2026-11-30",
      }),
    );
  });

  it("shows the bank filter only with more than one bank and scopes and preserves movements", async () => {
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
    mocks.loadFinancesMovements.mockResolvedValue({
      movements: [MOVEMENT_ROW],
      total: 60,
    });
    const html = await render({ account: ACCOUNT, bank_account: SECOND_BANK });
    expect(html).toContain('data-testid="finances-bank-filter"');
    expect(mocks.loadFinancesMovements).toHaveBeenCalledWith(
      USER.id,
      expect.objectContaining({ accountId: ACCOUNT, bankAccountId: SECOND_BANK }),
    );
    expect(html).toContain(`bank_account=${SECOND_BANK}`);
    expect(html).toContain(`account=${ACCOUNT}`);

    mocks.loadFinancesImportOptions.mockResolvedValue(OPTIONS);
    const oneBankHtml = await render({ account: ACCOUNT });
    expect(oneBankHtml).not.toContain('data-testid="finances-bank-filter"');
  });

  it("hides the edit action from a viewer", async () => {
    mocks.loadFinancesImportOptions.mockResolvedValue({
      ...OPTIONS,
      accounts: [{ ...OPTIONS.accounts[0], role: "viewer" }],
    });
    const html = await render({ account: ACCOUNT });
    expect(html).not.toContain(`movement-edit-${MOVEMENT}`);
    expect(html).toContain("A viewer can read this group but cannot correct movements.");
  });

  it("redirects to the group chooser without a valid account", async () => {
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/app/finances");
    await expect(render({ account: "not-an-account" })).rejects.toThrow(
      "NEXT_REDIRECT:/app/finances",
    );
  });

  it("renders pagination links that keep the filters and account", async () => {
    mocks.loadFinancesMovements.mockResolvedValue({
      movements: [MOVEMENT_ROW],
      total: 60,
    });
    const html = await render({ account: ACCOUNT, categories: "food.groceries" });
    expect(html).toContain("Pagination");
    expect(html).toContain("1 / 3");
    expect(html).toContain("page=2");
    expect(html).toContain("categories=food.groceries");
  });
});
