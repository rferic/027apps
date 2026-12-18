import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePanelMock = vi.fn();
const loadModuleDetailMock = vi.fn();
const loadModuleManifestMock = vi.fn();
const redirectMock = vi.fn((href: string) => {
  throw new Error(`NEXT_REDIRECT:${href}`);
});
const listImportOptionsMock = vi.fn();
const listAccountsForPanelMock = vi.fn();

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
    "Bank accounts": "Bank accounts",
    Members: "Members",
    Report: "Report",
    Movements: "Movements",
    "Import statement": "Import statement",
    Owner: "Owner",
    Viewer: "Viewer",
    "Not a member": "Not a member",
  }),
}));
vi.mock("@/components/panel-forbidden", () => ({ PanelForbidden: () => <p>forbidden</p> }));
vi.mock("@027apps/finances/movements.js", () => ({
  listImportOptions: (...args: unknown[]) => listImportOptionsMock(...args),
}));
vi.mock("@027apps/finances/accounts.js", () => ({
  listAccountsForPanel: (...args: unknown[]) => listAccountsForPanelMock(...args),
}));
vi.mock("@/lib/module-pages", () => ({
  MODULE_PAGES: {
    "finances/overview": ({ context }: { context: { searchParams: Record<string, unknown> } }) => (
      <p>page:overview:{String(context.searchParams.account ?? "none")}</p>
    ),
    "finances/report": () => <p>page:report</p>,
    "finances/bank-accounts": () => <p>page:bank-accounts</p>,
    "finances/members": () => <p>page:members</p>,
    "finances/movements": () => <p>page:movements</p>,
    "finances/recurring": () => <p>page:recurring</p>,
    "finances/budgets": () => <p>page:budgets</p>,
    "finances/import": () => <p>page:import</p>,
  },
}));

import { ModulePageHost } from "./module-page-host";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK_A = "22222222-2222-4222-8222-222222222222";
const BANK_B = "22222222-2222-4222-8222-333333333333";

const manifest = {
  key: "finances",
  admin_pages: [
    { route: "overview", label: "Groups", icon: "wallet", group: "module", role: "admin" },
    { route: "movements", label: "Movements", icon: "box", group: "module", role: "admin" },
    { route: "report", label: "Report", icon: "chart", group: "module", role: "admin" },
    { route: "budgets", label: "Budgets", icon: "wallet", group: "module", role: "admin" },
    { route: "recurring", label: "Recurring expenses", icon: "repeat", group: "module", role: "admin" },
    { route: "import", label: "Import statement", icon: "add", group: "module", role: "admin" },
    { route: "bank-accounts", label: "Bank accounts", icon: "wallet", group: "module", role: "admin" },
    { route: "members", label: "Members", icon: "users", group: "module", role: "admin" },
  ],
};

function panelAccounts(
  bankCount: 1 | 2,
  overrides: Record<string, unknown> = {},
): Record<string, unknown>[] {
  return [
    {
      id: ACCOUNT,
      name: "Familia",
      base_currency: "EUR",
      role: "owner",
      is_member: true,
      orphaned: false,
      archived_at: null,
      bank_accounts:
        bankCount === 2
          ? [
              { id: BANK_A, name: "Cuenta nómina", archived_at: null },
              { id: BANK_B, name: "Ahorro", archived_at: null },
            ]
          : [{ id: BANK_A, name: "Cuenta nómina", archived_at: null }],
      ...overrides,
    },
  ];
}


beforeEach(() => {
  vi.clearAllMocks();
  requirePanelMock.mockResolvedValue({ user: { role: "admin", id: "u1" } });
  loadModuleManifestMock.mockResolvedValue(manifest);
  loadModuleDetailMock.mockResolvedValue({
    ok: true,
    module: { key: "finances", name: "Finances", state: "active" },
  });
  listAccountsForPanelMock.mockResolvedValue(panelAccounts(2));
  listAccountsForPanelMock.mockResolvedValue(panelAccounts(2));
});

describe("Finances group-first module host", () => {
  it("keeps the module root as the group chooser without tabs or group chrome", async () => {
    const html = renderToStaticMarkup(
      await ModulePageHost({ moduleKey: "finances", route: "overview" }),
    );
    expect(html).toContain("page:overview:none");
    expect(html).not.toContain("Module pages");
    expect(html).not.toContain('data-testid="finances-group-bar"');
    expect(html).not.toContain('data-testid="finances-open-import"');
    expect(listImportOptionsMock).not.toHaveBeenCalled();
    expect(listAccountsForPanelMock).not.toHaveBeenCalled();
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

  it("renders the budgets tab inside the group workspace with tabs and the shared bank filter", async () => {
    const html = renderToStaticMarkup(
      await ModulePageHost({
        moduleKey: "finances",
        route: "budgets",
        searchParams: { account: ACCOUNT, bank_account: BANK_B },
      }),
    );
    expect(html).toContain("page:budgets");
    expect(html).toContain('data-testid="finances-group-bar"');
    expect(html).toContain('data-testid="finances-bank-account-filter"');
    expect(html).toContain(
      `href="/panel/finances/budgets?account=${ACCOUNT}&amp;bank_account=${BANK_B}"`,
    );
    expect(html).toContain(
      `href="/panel/finances/report?account=${ACCOUNT}&amp;bank_account=${BANK_B}"`,
    );

    listAccountsForPanelMock.mockResolvedValue(panelAccounts(1));
    const oneBank = renderToStaticMarkup(
      await ModulePageHost({
        moduleKey: "finances",
        route: "budgets",
        searchParams: { account: ACCOUNT },
      }),
    );
    expect(oneBank).toContain("page:budgets");
    expect(oneBank).not.toContain('data-testid="finances-bank-account-filter"');
  });

  it("keeps panel admin routes closed for non-member admins on budgets", async () => {
    listAccountsForPanelMock.mockResolvedValue(
      panelAccounts(2, { role: null, is_member: false }),
    );
    await expect(
      ModulePageHost({
        moduleKey: "finances",
        route: "budgets",
        searchParams: { account: ACCOUNT },
      }),
    ).rejects.toThrow(`NEXT_REDIRECT:/panel/finances/members?account=${ACCOUNT}`);
  });

  it("hides the bank filter with one bank account and on non-data routes", async () => {
    listAccountsForPanelMock.mockResolvedValue(panelAccounts(1));
    const report = renderToStaticMarkup(
      await ModulePageHost({
        moduleKey: "finances",
        route: "report",
        searchParams: { account: ACCOUNT },
      }),
    );
    expect(report).not.toContain('data-testid="finances-bank-account-filter"');

    listAccountsForPanelMock.mockResolvedValue(panelAccounts(2));
    const banks = renderToStaticMarkup(
      await ModulePageHost({
        moduleKey: "finances",
        route: "bank-accounts",
        searchParams: { account: ACCOUNT },
      }),
    );
    expect(banks).not.toContain('data-testid="finances-bank-account-filter"');
    expect(banks).toContain("page:bank-accounts");

    const chooser = renderToStaticMarkup(
      await ModulePageHost({ moduleKey: "finances", route: "overview" }),
    );
    expect(chooser).not.toContain('data-testid="finances-bank-account-filter"');
    expect(chooser).toContain("page:overview:none");
  });

  it("redirects the legacy group overview link to the group's movements tab", async () => {
    await expect(
      ModulePageHost({
        moduleKey: "finances",
        route: "overview",
        searchParams: { account: ACCOUNT },
      }),
    ).rejects.toThrow(`NEXT_REDIRECT:/panel/finances/movements?account=${ACCOUNT}`);
    await expect(
      ModulePageHost({
        moduleKey: "finances",
        route: "overview",
        searchParams: { account: ACCOUNT, bank_account: BANK_B },
      }),
    ).rejects.toThrow(
      `NEXT_REDIRECT:/panel/finances/movements?account=${ACCOUNT}&bank_account=${BANK_B}`,
    );
  });

  it("opens the group workspace on movements by default with the bank accounts tab and no overview tab", async () => {
    const html = renderToStaticMarkup(
      await ModulePageHost({
        moduleKey: "finances",
        route: "movements",
        searchParams: { account: ACCOUNT },
      }),
    );
    expect(html).toContain("page:movements");
    expect(html).toContain("flex flex-wrap");
    for (const label of ["Movements", "Report", "Bank accounts", "Members"]) {
      expect(html).toContain(`>${label}<`);
    }
    const movementsIndex = html.indexOf(">Movements<");
    const bankIndex = html.indexOf(">Bank accounts<");
    const membersIndex = html.indexOf(">Members<");
    expect(movementsIndex).toBeGreaterThan(-1);
    expect(movementsIndex).toBeLessThan(bankIndex);
    expect(bankIndex).toBeLessThan(membersIndex);
    expect(html).not.toContain(`href="/panel/finances?account=${ACCOUNT}"`);
    expect(html).not.toContain(">Finances overview<");
    // Import is a general action, never a tab; the manifest route still exists.
    expect(html).toContain('data-testid="finances-open-import"');
    expect(html).toContain(`href="/panel/finances/import?account=${ACCOUNT}"`);
    expect(html).not.toMatch(/<a aria-current="page"[^>]*href="[^"]*\/finances\/import/);
    expect(html).not.toMatch(/<a[^>]*href="[^"]*\/finances\/import[^"]*"[^>]*aria-current="page"/);
  });

  it("keeps the import route reachable while hiding its button on the import page", async () => {
    const html = renderToStaticMarkup(
      await ModulePageHost({
        moduleKey: "finances",
        route: "import",
        searchParams: { account: ACCOUNT, bank_account: BANK_B },
      }),
    );
    expect(html).toContain("page:import");
    expect(html).not.toContain('data-testid="finances-open-import"');
    expect(html).toContain('data-testid="finances-group-bar"');
  });

  it("keeps the selected bank filter on the import action link", async () => {
    const html = renderToStaticMarkup(
      await ModulePageHost({
        moduleKey: "finances",
        route: "report",
        searchParams: { account: ACCOUNT, bank_account: BANK_B },
      }),
    );
    expect(html).toContain('data-testid="finances-open-import"');
    expect(html).toContain(
      `href="/panel/finances/import?account=${ACCOUNT}&amp;bank_account=${BANK_B}"`,
    );
  });

  it("lets panel admins open read-only bank accounts and members of groups they do not belong to", async () => {
    listAccountsForPanelMock.mockResolvedValue(
      panelAccounts(1, { role: null, is_member: false, orphaned: true }),
    );
    await expect(
      ModulePageHost({
        moduleKey: "finances",
        route: "overview",
        searchParams: { account: ACCOUNT },
      }),
    ).rejects.toThrow(`NEXT_REDIRECT:/panel/finances/members?account=${ACCOUNT}`);

    const banks = renderToStaticMarkup(
      await ModulePageHost({
        moduleKey: "finances",
        route: "bank-accounts",
        searchParams: { account: ACCOUNT },
      }),
    );
    expect(banks).toContain("page:bank-accounts");
    expect(banks).toContain("Not a member");
    expect(banks).toContain(">Bank accounts<");
    expect(banks).not.toContain(">Report<");
    expect(banks).not.toContain(">Movements<");
    expect(banks).not.toContain('data-testid="finances-open-import"');

    const members = renderToStaticMarkup(
      await ModulePageHost({
        moduleKey: "finances",
        route: "members",
        searchParams: { account: ACCOUNT },
      }),
    );
    expect(members).toContain("page:members");
    expect(members).toContain("Members");
  });

  it("keeps group data routes closed for a panel admin who is not a member", async () => {
    listAccountsForPanelMock.mockResolvedValue(
      panelAccounts(2, { role: null, is_member: false }),
    );
    await expect(
      ModulePageHost({
        moduleKey: "finances",
        route: "report",
        searchParams: { account: ACCOUNT, bank_account: BANK_B },
      }),
    ).rejects.toThrow(`NEXT_REDIRECT:/panel/finances/members?account=${ACCOUNT}`);
  });

  it("denies a normal user before loading any Finances groups", async () => {
    requirePanelMock.mockResolvedValue({
      denied: true,
      user: { role: "user", id: "u1" },
    });
    const html = renderToStaticMarkup(
      await ModulePageHost({ moduleKey: "finances", route: "overview" }),
    );
    expect(html).toContain("forbidden");
    expect(listAccountsForPanelMock).not.toHaveBeenCalled();
    expect(listImportOptionsMock).not.toHaveBeenCalled();
  });

  it("keeps a member viewer on the normal workspace with all tabs and viewer role", async () => {
    listAccountsForPanelMock.mockResolvedValue(panelAccounts(2, { role: "viewer" }));
    const html = renderToStaticMarkup(
      await ModulePageHost({
        moduleKey: "finances",
        route: "report",
        searchParams: { account: ACCOUNT },
      }),
    );
    expect(html).toContain("page:report");
    expect(html).toContain("Viewer");
    expect(html).toContain("Report");
  });
});
