import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePanelMock = vi.fn();
const loadModuleDetailMock = vi.fn();
const loadModuleManifestMock = vi.fn();
const redirectMock = vi.fn((href: string) => {
  throw new Error(`NEXT_REDIRECT:${href}`);
});
const listImportOptionsMock = vi.fn();

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (href: string) => redirectMock(href),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/panel-guard", () => ({ requirePanel: () => requirePanelMock() }));
vi.mock("@/lib/panel-modules", () => ({ loadModuleDetail: (key: string) => loadModuleDetailMock(key) }));
vi.mock("@/lib/module-manifests", () => ({
  loadModuleManifest: (key: string) => loadModuleManifestMock(key),
}));
vi.mock("@/lib/panel-locale", () => ({ panelLocale: () => "en" }));
vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    settingsDeps: { db: { query: async () => ({ rows: [] }) } },
  }),
}));
vi.mock("@/lib/panel-i18n", () => ({ loadPanelMessages: async () => ({}) }));
vi.mock("@/lib/module-messages", () => ({
  loadModuleMessages: async () => ({
    Groups: "Groups",
    "Finances overview": "Finances overview",
    Report: "Report",
    Movements: "Movements",
  }),
}));
vi.mock("@/components/panel-forbidden", () => ({ PanelForbidden: () => <p>forbidden</p> }));
vi.mock("@027apps/finances/movements.js", () => ({
  listImportOptions: (...args: unknown[]) => listImportOptionsMock(...args),
}));
vi.mock("@/lib/module-pages", () => ({
  MODULE_PAGES: {
    "finances/overview": ({ context }: { context: { searchParams: Record<string, unknown> } }) => (
      <p>page:overview:{String(context.searchParams.account ?? "none")}</p>
    ),
    "finances/report": () => <p>page:report</p>,
    "finances/movements": () => <p>page:movements</p>,
    "finances/recurring": () => <p>page:recurring</p>,
  },
}));

import { ModulePageHost } from "./module-page-host";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK_A = "22222222-2222-4222-8222-222222222222";
const BANK_B = "22222222-2222-4222-8222-333333333333";

const manifest = {
  key: "finances",
  admin_pages: [
    { route: "overview", label: "Finances overview", icon: "wallet", group: "module", role: "admin" },
    { route: "report", label: "Report", icon: "chart", group: "module", role: "admin" },
    { route: "movements", label: "Movements", icon: "box", group: "module", role: "admin" },
    { route: "recurring", label: "Recurring expenses", icon: "repeat", group: "module", role: "admin" },
  ],
};

function options(bankCount: 1 | 2) {
  return {
    accounts: [
      {
        id: ACCOUNT,
        name: "Familia",
        base_currency: "EUR",
        role: "owner",
        bank_accounts:
          bankCount === 2
            ? [
                { id: BANK_A, name: "Cuenta nómina" },
                { id: BANK_B, name: "Ahorro" },
              ]
            : [{ id: BANK_A, name: "Cuenta nómina" }],
      },
    ],
    envelopes: [],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  requirePanelMock.mockResolvedValue({ user: { role: "admin", id: "u1" } });
  loadModuleManifestMock.mockResolvedValue(manifest);
  loadModuleDetailMock.mockResolvedValue({
    ok: true,
    module: { key: "finances", name: "Finances", state: "active" },
  });
  listImportOptionsMock.mockResolvedValue(options(2));
});

describe("Finances group-first module host", () => {
  it("keeps the module root as the group chooser without tabs or group chrome", async () => {
    const html = renderToStaticMarkup(
      await ModulePageHost({ moduleKey: "finances", route: "overview" }),
    );
    expect(html).toContain("page:overview:none");
    expect(html).not.toContain("Module pages");
    expect(html).not.toContain('data-testid="finances-group-bar"');
    expect(listImportOptionsMock).not.toHaveBeenCalled();
  });

  it("redirects a workspace route without an account to the group list", async () => {
    await expect(
      ModulePageHost({ moduleKey: "finances", route: "report" }),
    ).rejects.toThrow("NEXT_REDIRECT:/panel/finances");
  });

  it("redirects an unknown or foreign account to the group list", async () => {
    await expect(
      ModulePageHost({
        moduleKey: "finances",
        route: "report",
        searchParams: { account: "11111111-1111-4111-8111-999999999999" },
      }),
    ).rejects.toThrow("NEXT_REDIRECT:/panel/finances");
  });

  it("shows the group bar, account-preserving tabs and the bank filter only with two banks", async () => {
    const html = renderToStaticMarkup(
      await ModulePageHost({
        moduleKey: "finances",
        route: "report",
        searchParams: { account: ACCOUNT, bank_account: BANK_B },
      }),
    );
    expect(html).toContain("page:report");
    expect(html).toContain('data-testid="finances-group-bar"');
    expect(html).toContain("Familia");
    expect(html).toContain('data-testid="finances-back-to-groups"');
    expect(html).toContain(
      `href="/panel/finances/report?account=${ACCOUNT}&amp;bank_account=${BANK_B}"`,
    );
    expect(html).toContain(
      `href="/panel/finances/movements?account=${ACCOUNT}&amp;bank_account=${BANK_B}"`,
    );
    expect(html).toContain('data-testid="finances-bank-account-filter"');
    expect(html).toContain("All bank accounts");
    expect(html).toContain("Ahorro");
    expect(html).toContain("Cuenta nómina");
  });

  it("hides the bank filter with one bank account and on non-data routes", async () => {
    listImportOptionsMock.mockResolvedValue(options(1));
    const report = renderToStaticMarkup(
      await ModulePageHost({
        moduleKey: "finances",
        route: "report",
        searchParams: { account: ACCOUNT },
      }),
    );
    expect(report).not.toContain('data-testid="finances-bank-account-filter"');

    listImportOptionsMock.mockResolvedValue(options(2));
    const overview = renderToStaticMarkup(
      await ModulePageHost({
        moduleKey: "finances",
        route: "overview",
        searchParams: { account: ACCOUNT },
      }),
    );
    expect(overview).not.toContain('data-testid="finances-bank-account-filter"');
    expect(overview).toContain("page:overview:" + ACCOUNT);
  });
});
