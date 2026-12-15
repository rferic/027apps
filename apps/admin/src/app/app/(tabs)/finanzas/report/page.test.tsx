import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadFinanzasImportOptions: vi.fn(),
  loadFinanzasReport: vi.fn(),
  loadAppModules: vi.fn(),
  loadModuleIcon: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/finanzas", () => ({
  loadFinanzasImportOptions: mocks.loadFinanzasImportOptions,
  loadFinanzasReport: mocks.loadFinanzasReport,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import FinanzasReportPage from "./page";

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
  yearly_envelopes: [
    { envelope_id: ENVELOPE, total_minor: 18270, months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 18270, 0] },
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
    await FinanzasReportPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadModuleIcon.mockResolvedValue({ color: "graphite", svg: "<svg/>" });
  mocks.loadFinanzasImportOptions.mockResolvedValue(OPTIONS);
  mocks.loadFinanzasReport.mockResolvedValue(REPORT);
});

describe("/app/finanzas/report", () => {
  it("renders the read-only report with totals, envelopes, categories, people, year and work", async () => {
    const html = await render({ from: "2026-01-01", to: "2026-12-31" });
    expect(html).toContain("Report");
    expect(html).toContain("Personal spend");
    expect(html).toContain("€1,372.32");
    expect(html).toContain("Spend per envelope");
    expect(html).toContain("Spend per category");
    expect(html).toContain("Spend per beneficiary");
    expect(html).toContain("Yearly cost per envelope");
    expect(html).toContain("Work block");
    expect(html).toContain("Coche");
    expect(html).toContain("Fuel");
    expect(html).toContain("Household");
    expect(html).toContain("Reimbursable advance");
    expect(html).toContain("Refunds received");
    expect(html).toContain("Filters");
    expect(html).not.toContain("Edit");
  });

  it("defaults the report to the current calendar year", async () => {
    await render();
    const currentYear = new Date().getUTCFullYear();
    expect(mocks.loadFinanzasReport).toHaveBeenCalledWith(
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
      from: "2026-02-01",
      to: "2026-02-28",
      categories: "vehicle.fuel",
      nature: "one_off",
      beneficiary: "children",
      envelope: "none",
    });
    expect(mocks.loadFinanzasReport).toHaveBeenCalledWith(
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

  it("shows the empty state when there is no account", async () => {
    mocks.loadFinanzasImportOptions.mockResolvedValue({ accounts: [], envelopes: [] });
    const html = await render();
    expect(html).toContain("No accounts yet.");
    expect(mocks.loadFinanzasReport).not.toHaveBeenCalled();
  });
});
