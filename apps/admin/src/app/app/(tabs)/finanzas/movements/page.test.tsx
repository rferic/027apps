import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadFinanzasImportOptions: vi.fn(),
  loadFinanzasMovements: vi.fn(),
  loadAppModules: vi.fn(),
  loadModuleIcon: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/finanzas", () => ({
  loadFinanzasImportOptions: mocks.loadFinanzasImportOptions,
  loadFinanzasMovements: mocks.loadFinanzasMovements,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import FinanzasMovementsPage from "./page";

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
    await FinanzasMovementsPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadModuleIcon.mockResolvedValue({ color: "graphite", svg: "<svg/>" });
  mocks.loadFinanzasImportOptions.mockResolvedValue(OPTIONS);
  mocks.loadFinanzasMovements.mockResolvedValue({ movements: [MOVEMENT_ROW], total: 1 });
});

describe("/app/finanzas/movements", () => {
  it("lists confirmed movements with category, attributes, envelope and edit action", async () => {
    const html = await render();
    expect(html).toContain("Movements");
    expect(html).toContain("COMPRA MERCADONA");
    expect(html).toContain("Groceries · Coche");
    expect(html).toContain("Coche");
    expect(html).toContain("Filters");
    expect(html).toContain(`movement-edit-${MOVEMENT}`);
    expect(mocks.loadFinanzasMovements).toHaveBeenCalledWith(
      USER.id,
      expect.objectContaining({ accountId: ACCOUNT, limit: 25, offset: 0 }),
    );
  });

  it("passes parsed filters to the module and paints the applied chips", async () => {
    const html = await render({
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
    expect(mocks.loadFinanzasMovements).toHaveBeenCalledWith(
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

  it("hides the edit action from a viewer", async () => {
    mocks.loadFinanzasImportOptions.mockResolvedValue({
      ...OPTIONS,
      accounts: [{ ...OPTIONS.accounts[0], role: "viewer" }],
    });
    const html = await render();
    expect(html).not.toContain(`movement-edit-${MOVEMENT}`);
    expect(html).toContain("A viewer can read this account but cannot correct movements.");
  });

  it("renders pagination links that keep the filters and account", async () => {
    mocks.loadFinanzasMovements.mockResolvedValue({
      movements: [MOVEMENT_ROW],
      total: 60,
    });
    const html = await render({ categories: "food.groceries" });
    expect(html).toContain("Pagination");
    expect(html).toContain("1 / 3");
    expect(html).toContain("page=2");
    expect(html).toContain("categories=food.groceries");
  });
});
