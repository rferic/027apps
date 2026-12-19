import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadFinancesImportOptions: vi.fn(),
  loadFinancesReport: vi.fn(),
  loadFinancesBudgets: vi.fn(),
  loadAppModules: vi.fn(),
  loadModuleIcon: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/finances", () => ({
  loadFinancesImportOptions: mocks.loadFinancesImportOptions,
  loadFinancesReport: mocks.loadFinancesReport,
  loadFinancesBudgets: mocks.loadFinancesBudgets,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  redirect: (href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  },
}));

import FinancesReportPage from "./page";

const USER = { id: "u-1" };
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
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

const REPORT = {
  account_id: ACCOUNT,
  currency: "EUR",
  from: "2026-01-01",
  to: "2026-12-31",
  year: 2026,
  personal_total_minor: 137232,
  income_minor: 248000,
  transfers_minor: 30000,
  by_envelope: [{ key: ENVELOPE, amount_minor: 18270, count: 2 }],
  by_category: [{ key: "vehicle.fuel", amount_minor: 12000, count: 1 }],
  by_beneficiary: [{ key: "household", amount_minor: 137232, count: 3 }],
  by_cost_type: [
    { key: "fixed", amount_minor: 80000, count: 2 },
    { key: "variable", amount_minor: 57232, count: 4 },
  ],
  by_nature: [{ key: "subscription", amount_minor: 80000, count: 1 }],
  by_recurring: [{ key: "yes", amount_minor: 80000, count: 1 }],
  by_reimbursable: [{ key: "no", amount_minor: 137232, count: 6 }],
  yearly_envelopes: [
    { envelope_id: ENVELOPE, total_minor: 18270, months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 18270, 0] },
  ],
  monthly_categories: [
    {
      month: "2026-01",
      total_minor: 137232,
      by_group: [{ key: "vehicle", amount_minor: 12000, count: 1 }],
    },
  ],
  work: {
    total_minor: 1500,
    by_category: [{ key: "trabajo.meals", amount_minor: 1500, count: 1 }],
    reimbursable: { yes: 0, pending: 1500, no: 0 },
    refunds_minor: 1500,
  },
  savings: {
    total_minor: 30000,
    by_category: [{ key: "banca.savings", amount_minor: 30000, count: 1 }],
  },
};

async function render(query: Record<string, string> = {}): Promise<string> {
  return renderToStaticMarkup(
    await FinancesReportPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadModuleIcon.mockResolvedValue({ color: "graphite", svg: "<svg/>" });
  mocks.loadFinancesImportOptions.mockResolvedValue(OPTIONS);
  mocks.loadFinancesReport.mockResolvedValue(REPORT);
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

describe("/app/finances/report", () => {
  it("renders the read-only report with totals, envelopes, categories, people, year and work", async () => {
    const html = await render({ account: ACCOUNT, from: "2026-01-01", to: "2026-12-31" });
    expect(html).toContain("Report");
    expect(html).toContain('data-testid="finances-open-import"');
    expect(html).toContain(`href="/app/finances/import?account=${ACCOUNT}"`);
    expect(html).toContain("Import statement");
    expect(html).toContain("Personal spend");
    expect(html).toContain("€1,372.32");
    expect(html).toContain("Spend per envelope");
    expect(html).toContain("Spend per category");
    expect(html).toContain("Spend per beneficiary");
    expect(html).toContain("Spending by cost type");
    expect(html).toContain("Spending by nature");
    expect(html).toContain("Spending by recurrence");
    expect(html).toContain("Spending by reimbursable");
    expect(html).toContain("Fixed");
    expect(html).toContain("Variable");
    expect(html).toContain('data-testid="finances-report-attribute-cost-type-fixed"');
    expect(html).toContain('data-testid="finances-report-envelope-hint"');
    expect(html).toContain("optional budget pots");
    expect(html).toContain("Yearly cost per envelope");
    expect(html).toContain("Monthly trend");
    expect(html).toContain('data-testid="finances-report-monthly-month-2026-01"');
    expect(html).toContain("Work block");
    expect(html).toContain("Coche");
    expect(html).toContain("Vehicle");
    expect(html).toContain("Household");
    expect(html).toContain("Reimbursable advance");
    expect(html).toContain("Refunds received");
    expect(html).toContain("Filters");
    expect(html).not.toContain("Correct movement");
  });

  it("defaults the report to the current calendar year", async () => {
    await render({ account: ACCOUNT });
    const currentYear = new Date().getUTCFullYear();
    expect(mocks.loadFinancesReport).toHaveBeenCalledWith(
      USER.id,
      expect.objectContaining({
        accountId: ACCOUNT,
        from: `${currentYear}-01-01`,
        to: `${currentYear}-12-31`,
      }),
    );
  });

  it("passes the filters to the report use case", async () => {
    await render({
      account: ACCOUNT,
      from: "2026-02-01",
      to: "2026-02-28",
      categories: "vehicle.fuel",
      nature: "one_off",
      beneficiary: "children",
      envelope: "none",
    });
    expect(mocks.loadFinancesReport).toHaveBeenCalledWith(
      USER.id,
      expect.objectContaining({
        from: "2026-02-01",
        to: "2026-02-28",
        categories: ["vehicle.fuel"],
        nature: "one_off",
        beneficiary: "children",
        envelopeId: null,
      }),
    );
  });

  it("shows the bank filter only with more than one bank and scopes report plus budgets", async () => {
    const SECOND_BANK = "22222222-2222-4222-8222-333333333333";
    const withTwoBanks = {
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
    };
    mocks.loadFinancesImportOptions.mockResolvedValue(withTwoBanks);
    const html = await render({ account: ACCOUNT, bank_account: SECOND_BANK });
    expect(html).toContain('data-testid="finances-bank-filter"');
    expect(html).toContain("All bank accounts");
    expect(html).toContain("Ahorro");
    expect(html).toContain("Change group");
    expect(html).toContain('href="/app/finances"');
    expect(mocks.loadFinancesReport).toHaveBeenCalledWith(
      USER.id,
      expect.objectContaining({ accountId: ACCOUNT, bankAccountId: SECOND_BANK }),
    );
    expect(mocks.loadFinancesBudgets).toHaveBeenCalledWith(USER.id, ACCOUNT, null, SECOND_BANK);

    mocks.loadFinancesImportOptions.mockResolvedValue(OPTIONS);
    mocks.loadFinancesReport.mockClear();
    const oneBank = await render({ account: ACCOUNT });
    expect(oneBank).not.toContain('data-testid="finances-bank-filter"');
    expect(mocks.loadFinancesReport.mock.calls.at(-1)?.[1].bankAccountId).toBeUndefined();
  });

  it("redirects to the group chooser without a valid account", async () => {
    mocks.loadFinancesImportOptions.mockResolvedValue({ accounts: [], envelopes: [] });
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/app/finances");
    mocks.loadFinancesImportOptions.mockResolvedValue(OPTIONS);
    await expect(render({ account: "not-an-account" })).rejects.toThrow(
      "NEXT_REDIRECT:/app/finances",
    );
    expect(mocks.loadFinancesReport).not.toHaveBeenCalled();
  });

  it("links each category group to its detail preserving date range and filters", async () => {
    const html = await render({
      account: ACCOUNT,
      from: "2026-02-01",
      to: "2026-02-28",
      nature: "one_off",
      envelope: ENVELOPE,
    });
    const expected = new URLSearchParams({
      account: ACCOUNT,
      from: "2026-02-01",
      to: "2026-02-28",
      nature: "one_off",
      envelope: ENVELOPE,
      category: "vehicle",
    });
    expect(html).toContain('data-testid="finances-report-category-vehicle"');
    expect(html).toContain(
      `href="/app/finances/report?${expected.toString().replace(/&/g, "&amp;")}"`,
    );
  });

  it("opens the category detail with subcategory shares and the report filtered to that category", async () => {
    mocks.loadFinancesReport.mockResolvedValue({
      ...REPORT,
      personal_total_minor: 12000,
      by_category: [{ key: "vehicle.fuel", amount_minor: 12000, count: 1 }],
    });
    const html = await render({
      account: ACCOUNT,
      from: "2026-02-01",
      to: "2026-02-28",
      category: "vehicle",
      nature: "one_off",
      envelope: "none",
      beneficiary: "household",
    });
    const call = mocks.loadFinancesReport.mock.calls.at(-1);
    expect(call?.[0]).toBe(USER.id);
    expect(call?.[1]).toMatchObject({
      accountId: ACCOUNT,
      from: "2026-02-01",
      to: "2026-02-28",
      nature: "one_off",
      beneficiary: "household",
      envelopeId: null,
      categories: expect.arrayContaining(["vehicle.fuel", "vehicle.maintenance"]),
    });
    expect(call?.[1].categories).not.toContain("food.groceries");
    expect(html).toContain('data-testid="finances-report-category-detail"');
    expect(html).toContain('data-testid="finances-report-leaf-vehicle.fuel"');
    expect(html).toContain("Fuel");
    expect(html).toContain("€120.00");
    expect(html).toContain("100%");
    const back = new URLSearchParams({
      account: ACCOUNT,
      from: "2026-02-01",
      to: "2026-02-28",
      nature: "one_off",
      beneficiary: "household",
      envelope: "none",
    });
    expect(html).toContain(
      `href="/app/finances/report?${back.toString().replace(/&/g, "&amp;")}"`,
    );
    expect(html).toContain("Back to report");
    expect(html).toContain("Subcategories");
  });

  it("links group detail leaves to the leaf detail preserving the active filters", async () => {
    const html = await render({
      account: ACCOUNT,
      from: "2026-02-01",
      to: "2026-02-28",
      nature: "one_off",
      envelope: "none",
      category: "vehicle",
    });
    const expected = new URLSearchParams({
      account: ACCOUNT,
      from: "2026-02-01",
      to: "2026-02-28",
      nature: "one_off",
      envelope: "none",
      categories: "vehicle.fuel",
      detail: "vehicle.fuel",
    });
    expect(html).toContain('data-testid="finances-report-leaf-link-vehicle.fuel"');
    expect(html).toContain(
      `href="/app/finances/report?${expected.toString().replace(/&/g, "&amp;")}"`,
    );
  });

  it("opens the leaf detail filtered to the leaf with parent share and back to the group", async () => {
    const leafReport = {
      ...REPORT,
      personal_total_minor: 12000,
      by_category: [{ key: "vehicle.fuel", amount_minor: 12000, count: 3 }],
    };
    const groupReport = {
      ...REPORT,
      personal_total_minor: 20000,
      by_category: [
        { key: "vehicle.fuel", amount_minor: 12000, count: 3 },
        { key: "vehicle.maintenance", amount_minor: 8000, count: 1 },
      ],
    };
    mocks.loadFinancesReport.mockImplementation(
      async (_userId: string, query: { categories?: string[] }) => {
        if (
          Array.isArray(query.categories) &&
          query.categories.length === 1 &&
          query.categories[0] === "vehicle.fuel"
        ) {
          return leafReport;
        }
        return groupReport;
      },
    );
    const html = await render({
      account: ACCOUNT,
      from: "2026-02-01",
      to: "2026-02-28",
      nature: "one_off",
      categories: "vehicle.fuel",
      detail: "vehicle.fuel",
    });
    const calls = mocks.loadFinancesReport.mock.calls;
    expect(calls).toHaveLength(2);
    const leafCall = calls.find((call) =>
      Array.isArray(call[1].categories) &&
      call[1].categories.length === 1 &&
      call[1].categories[0] === "vehicle.fuel",
    );
    expect(leafCall?.[1]).toMatchObject({
      accountId: ACCOUNT,
      from: "2026-02-01",
      to: "2026-02-28",
      nature: "one_off",
      categories: ["vehicle.fuel"],
    });
    const parentCall = calls.find((call) => call !== leafCall);
    expect(parentCall?.[1].categories).toEqual(
      expect.arrayContaining(["vehicle.fuel", "vehicle.maintenance"]),
    );
    expect(html).toContain('data-testid="finances-report-leaf-detail"');
    expect(html).toContain("Fuel");
    expect(html).toContain("Vehicle");
    expect(html).toContain("€120.00");
    expect(html).toContain("60%");
    expect(html).toContain("3 movements");
    expect(html).toContain("Back to Vehicle");
    const back = new URLSearchParams({
      account: ACCOUNT,
      from: "2026-02-01",
      to: "2026-02-28",
      nature: "one_off",
      category: "vehicle",
    });
    expect(html).toContain(
      `href="/app/finances/report?${back.toString().replace(/&/g, "&amp;")}"`,
    );
    expect(html).not.toContain('data-testid="finances-report-category-vehicle"');
    expect(html).toContain('data-testid="finances-report-monthly"');
  });

  it("narrows the detail to the active category filter when it selects part of the group", async () => {
    await render({
      account: ACCOUNT,
      from: "2026-02-01",
      to: "2026-02-28",
      categories: "vehicle.fuel",
      category: "vehicle",
    });
    const call = mocks.loadFinancesReport.mock.calls.at(-1);
    expect(call?.[1].categories).toEqual(["vehicle.fuel"]);
  });

  it("ignores an unknown category detail and renders the full report", async () => {
    const html = await render({ account: ACCOUNT, category: "not-a-group" });
    expect(mocks.loadFinancesReport.mock.calls.at(-1)?.[1].categories).toBeUndefined();
    expect(html).not.toContain('data-testid="finances-report-category-detail"');
    expect(html).toContain('data-testid="finances-report-category-vehicle"');
  });

  it("loads the selected group's budgets as a read-only summary linking to the Presupuestos tab", async () => {
    const html = await render({
      account: ACCOUNT,
      from: "2026-01-01",
      to: "2026-12-31",
      budget_month: "2026-12",
    });
    expect(mocks.loadFinancesBudgets).toHaveBeenCalledWith(USER.id, ACCOUNT, "2026-12", null);
    expect(html).toContain('data-testid="finances-pwa-budgets-summary"');
    expect(html).toContain('data-testid="finances-pwa-budget-summary-row-food"');
    expect(html).toContain("Monthly budgets");
    expect(html).toContain("View budgets");
    expect(html).toContain(
      `href="/app/finances/budgets?account=${ACCOUNT}&amp;budget_month=2026-12"`,
    );
    expect(html).not.toContain('data-testid="finances-pwa-budget-add"');
    expect(html).not.toContain('data-testid="finances-pwa-budget-edit-food"');
    expect(html).not.toContain('data-testid="finances-pwa-budget-remove-food"');
  });

  it("keeps the selected bank account in the report's budgets link", async () => {
    const SECOND_BANK = "22222222-2222-4222-8222-333333333333";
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
    expect(html).toContain(
      `href="/app/finances/budgets?account=${ACCOUNT}&amp;bank_account=${SECOND_BANK}`,
    );
    expect(html).not.toContain('data-testid="finances-pwa-budget-add"');
  });
});
