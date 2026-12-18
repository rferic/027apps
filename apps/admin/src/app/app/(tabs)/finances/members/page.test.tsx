import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadFinancesAccounts: vi.fn(),
  loadFinancesMembers: vi.fn(),
  loadAppModules: vi.fn(),
  loadModuleIcon: vi.fn(),
  inviteMemberAction: vi.fn(),
  changeMemberRoleAction: vi.fn(),
  removeMemberAction: vi.fn(),
  leaveAccountAction: vi.fn(),
  resetAccountDataAction: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/finances", () => ({
  loadFinancesAccounts: mocks.loadFinancesAccounts,
  loadFinancesMembers: mocks.loadFinancesMembers,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  redirect: (href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  },
}));
vi.mock("@/app/app/finances/actions", () => ({
  inviteMemberAction: mocks.inviteMemberAction,
  changeMemberRoleAction: mocks.changeMemberRoleAction,
  removeMemberAction: mocks.removeMemberAction,
  leaveAccountAction: mocks.leaveAccountAction,
  resetAccountDataAction: mocks.resetAccountDataAction,
}));

import FinancesMembersPage from "./page";

const USER = { id: "u-1" };
const ACCOUNT = "11111111-1111-4111-8111-111111111111";

function account(overrides: Record<string, unknown> = {}) {
  return {
    id: ACCOUNT,
    name: "Familia",
    base_currency: "EUR",
    role: "owner",
    orphaned: false,
    bank_accounts: [],
    ...overrides,
  };
}

const MEMBERS = [
  {
    id: "m-1",
    account_id: ACCOUNT,
    user_id: USER.id,
    role: "owner",
    state: "active",
    display_name: "Ana",
    email: "ana@example.com",
    joined_at: null,
    left_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "m-2",
    account_id: ACCOUNT,
    user_id: "u-2",
    role: "member",
    state: "active",
    display_name: "Luis",
    email: "luis@example.com",
    joined_at: null,
    left_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
];

async function render(query: Record<string, string> = {}): Promise<string> {
  return renderToStaticMarkup(
    await FinancesMembersPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadModuleIcon.mockResolvedValue({ color: "graphite", svg: "<svg/>" });
  mocks.loadFinancesAccounts.mockResolvedValue([account()]);
  mocks.loadFinancesMembers.mockResolvedValue(MEMBERS);
});

describe("/app/finances/members", () => {
  it("renders the members tab with invite, role, remove, leave and reset controls", async () => {
    const html = await render({ account: ACCOUNT });
    expect(html).toContain("Finanzas");
    expect(html).toContain("Members");
    expect(html).toContain("Ana");
    expect(html).toContain("Luis");
    expect(html).toContain("Add member");
    expect(html).toContain("Save role");
    expect(html).toContain("Remove");
    expect(html).toContain("Leave group");
    expect(html).toContain("Clear imported data");
    expect(html).toContain(`href="/app/finances/bank-accounts?account=${ACCOUNT}"`);
    expect(html).toContain('data-testid="finances-open-import"');
    expect(html).toContain(`href="/app/finances/import?account=${ACCOUNT}"`);
    expect(html).toContain("Import statement");
    expect(html).not.toContain("Overview");
  });

  it("keeps a viewer read-only and hides invite, role and reset controls", async () => {
    mocks.loadFinancesAccounts.mockResolvedValue([account({ role: "viewer" })]);
    mocks.loadFinancesMembers.mockResolvedValue([
      { ...MEMBERS[0]!, role: "viewer" },
      { ...MEMBERS[1]!, role: "owner" },
    ]);
    const html = await render({ account: ACCOUNT });
    expect(html).toContain("Only an owner can manage members.");
    expect(html).not.toContain("Add member");
    expect(html).not.toContain("Save role");
    expect(html).not.toContain("Clear imported data");
    expect(html).not.toContain("Leave group");
  });

  it("redirects to the group chooser without a valid selected group", async () => {
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/app/finances");
    await expect(render({ account: "11111111-1111-4111-8111-999999999999" })).rejects.toThrow(
      "NEXT_REDIRECT:/app/finances",
    );
  });
});
