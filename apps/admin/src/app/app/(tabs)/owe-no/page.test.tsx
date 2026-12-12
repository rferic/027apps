import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadOweGroups: vi.fn(),
  loadAppModules: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/owe-no", () => ({ loadOweGroups: mocks.loadOweGroups }));
vi.mock("@/components/app/owe-no/focus-refresh", () => ({ FocusRefresh: () => null }));
vi.mock("@/app/app/owe-no/actions", () => ({
  acceptInvitationAction: vi.fn(),
  createGroupAction: vi.fn(),
  declineInvitationAction: vi.fn(),
  reorderGroupsAction: vi.fn(),
}));

import OweNoPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

function group(overrides: Record<string, unknown> = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Casa",
    currency: "EUR",
    archived: false,
    created_by: "u-1",
    members: 4,
    role: "active" as const,
    balanceMinor: 1200,
    ...overrides,
  };
}

async function render(query: Record<string, string> = {}): Promise<string> {
  return renderToStaticMarkup(await OweNoPage({ searchParams: Promise.resolve(query) }));
}

beforeEach(() => {
  mocks.requireAppSession.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadOweGroups.mockReset();
  mocks.loadOweGroups.mockResolvedValue([]);
  mocks.loadAppModules.mockReset();
  mocks.loadAppModules.mockResolvedValue([]);
});

describe("/app/owe-no", () => {
  it("offers the create button instead of an empty list the app had to fill", async () => {
    const html = await render();

    expect(html).toContain("OweNo");
    expect(html).toContain("No groups yet.");
    expect(html).toContain("New group");
    expect(html).not.toContain("app-group-list");
    expect(html).not.toContain("The first one is created from the app.");
  });

  it("paints the name the instance gave the module, not the factory one", async () => {
    mocks.loadAppModules.mockResolvedValue([
      { key: "owe-no", name: "Los gastos", version: "1.4.0", state: "active", actions: [] },
    ]);

    const html = await render();

    expect(html).toContain('class="app-page-title">Los gastos<');
    expect(html).not.toContain(">OweNo<");
  });

  it("lists an invitation with Accept and Decline, not as a group", async () => {
    mocks.loadOweGroups.mockResolvedValue([
      group({ id: "g-inv", name: "Viaje", role: "invited" }),
    ]);

    const html = await render();

    expect(html).toContain("Invitations");
    expect(html).toContain("Viaje");
    expect(html).toContain(">Accept</button>");
    expect(html).toContain(">Decline</button>");
    // An invitation cannot be opened until it is accepted.
    expect(html).not.toContain('href="/app/owe-no/g-inv"');
    expect(html).not.toContain("app-group-list app-reorder-list");
  });

  it("keeps invitations out of the drag order but hands their ids to the domain", async () => {
    mocks.loadOweGroups.mockResolvedValue([group(), group({ id: "g-inv", role: "invited" })]);

    const html = await render();

    expect(html).toContain("Casa");
    expect(html).toContain("Invitations");
    expect(html).toContain("app-group-list app-reorder-list");
  });

  it("renders a row per group with its member count, currency and own balance", async () => {
    mocks.loadOweGroups.mockResolvedValue([
      group(),
      group({ id: "g-2", name: "Viaje a Cádiz", members: 5, balanceMinor: -840 }),
      group({ id: "g-3", name: "Taller", members: 3, balanceMinor: 0 }),
    ]);

    const html = await render();

    expect(html).toContain('href="/app/owe-no/11111111-1111-4111-8111-111111111111"');
    expect(html).toContain("Casa");
    expect(html).toContain("4 members");
    expect(html).toContain("EUR");
    expect(html).toContain("You are owed €12.00");
    expect(html).toContain("app-balance--positive");

    expect(html).toContain("Viaje a Cádiz");
    expect(html).toContain("5 members");
    expect(html).toContain("You owe €8.40");
    expect(html).toContain("app-balance--negative");
  });

  it("says all settled for a zero balance and never renders a formatted zero", async () => {
    mocks.loadOweGroups.mockResolvedValue([group({ balanceMinor: 0 })]);

    const html = await render();

    expect(html).toContain("All settled");
    expect(html).toContain("app-balance--zero");
    expect(html).not.toContain("€0.00");
  });

  it("shows the emoji saved as part of the title", async () => {
    mocks.loadOweGroups.mockResolvedValue([group({ name: "🏠 Casa" })]);

    const html = await render();

    expect(html).toContain("🏠 Casa");
    expect(html).toContain('href="/app/owe-no/11111111-1111-4111-8111-111111111111"');
  });

  it("keeps Módulos highlighted: the module is opened from that tab", async () => {
    mocks.loadOweGroups.mockResolvedValue([group()]);

    const html = await render();

    expect(html).toContain('aria-label="Back"');
    expect(html).toContain("app-owe-head");
  });

  it("asks for the group before an expense when Inicio's action opens it", async () => {
    mocks.loadOweGroups.mockResolvedValue([
      group(),
      group({ id: "g-2", name: "Viaje a Cádiz" }),
      group({ id: "g-inv", name: "Taller", role: "invited" }),
    ]);

    const html = await render({ new: "expense" });

    expect(html).toContain('role="dialog"');
    expect(html).toContain("Add expense");
    expect(html).toContain("Groups");
    // Only a group the caller belongs to can take an expense, and picking one
    // opens its activity with the form already up.
    expect(html).toContain('href="/app/owe-no/11111111-1111-4111-8111-111111111111?new=expense"');
    expect(html).toContain('href="/app/owe-no/g-2?new=expense"');
    expect(html).not.toContain('href="/app/owe-no/g-inv?new=expense"');
  });

  it("says there is no group to put an expense in", async () => {
    const html = await render({ new: "expense" });

    expect(html).toContain('role="dialog"');
    expect(html).toContain("No groups yet.");
  });

  it("does not open the picker without the action", async () => {
    mocks.loadOweGroups.mockResolvedValue([group()]);

    expect(await render()).not.toContain('role="dialog"');
  });

  it("does not render a group when there is no session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));
    mocks.loadOweGroups.mockResolvedValue([group()]);

    await expect(render()).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.loadOweGroups).not.toHaveBeenCalled();
  });
});
