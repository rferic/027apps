import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadOweGroupMembers: vi.fn(),
  loadOweIdentities: vi.fn(),
  addMemberAction: vi.fn(),
  revokeMemberAction: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/owe-no", () => ({
  loadOweGroupMembers: mocks.loadOweGroupMembers,
  loadOweIdentities: mocks.loadOweIdentities,
}));
vi.mock("@/app/app/owe-no/actions", () => ({
  addMemberAction: mocks.addMemberAction,
  revokeMemberAction: mocks.revokeMemberAction,
}));
vi.mock("@/components/app/owe-no/focus-refresh", () => ({ FocusRefresh: () => null }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import OweNoMembersPage from "./page";

const GROUP_ID = "11111111-1111-4111-8111-111111111111";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

const GROUP = {
  id: GROUP_ID,
  name: "🏠 Casa",
  currency: "EUR",
  archived: false,
  created_by: "u-1",
  members: 3,
  role: "active" as const,
  balanceMinor: 1200,
};

const MEMBERS = [
  {
    id: "m-ana",
    display_name: "Ana",
    state: "active" as const,
    user_id: "u-1",
    kind: "user" as const,
    blocked: false,
    email: "ana@example.com",
  },
  {
    id: "m-luis",
    display_name: "Luis",
    state: "active" as const,
    user_id: "u-2",
    kind: "user" as const,
    blocked: false,
    email: null,
  },
  {
    id: "m-marta",
    display_name: "Marta",
    state: "active" as const,
    user_id: null,
    kind: "fictitious" as const,
    blocked: false,
    email: null,
  },
  {
    id: "m-nora",
    display_name: "Nora",
    state: "invited" as const,
    user_id: "u-3",
    kind: "user" as const,
    blocked: false,
    email: "nora@example.com",
  },
];

function loaded(overrides: Record<string, unknown> = {}) {
  return {
    group: GROUP,
    members: MEMBERS,
    balances: new Map([
      ["m-ana", 1200],
      ["m-luis", -1200],
      ["m-marta", 0],
    ]),
    ...overrides,
  };
}

async function render(id = GROUP_ID): Promise<string> {
  return renderToStaticMarkup(await OweNoMembersPage({ params: Promise.resolve({ id }) }));
}

beforeEach(() => {
  mocks.requireAppSession.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadOweGroupMembers.mockReset();
  mocks.loadOweGroupMembers.mockResolvedValue(loaded());
  mocks.loadOweIdentities.mockReset();
  mocks.loadOweIdentities.mockResolvedValue([
    { id: "u-9", display_name: "Nora", email: "nora@example.com" },
  ]);
});

describe("/app/owe-no/[id]/members", () => {
  it("renders the group head, the members tab and each member with its balance", async () => {
    const html = await render();

    expect(html).toContain("🏠 Casa");
    expect(html).toContain('aria-current="page"');
    expect(html).toMatch(/aria-current="page"[^>]*href="[^"]*\/members"/);
    expect(html).toContain("Ana · You");
    expect(html).toContain("Luis");
    expect(html).toContain("You are owed €12.00");
    expect(html).toContain("Luis owes €12.00");
    expect(html).toContain("All settled");
  });

  it("shows the account email under the name", async () => {
    const html = await render();

    expect(html).toContain("ana@example.com");
  });

  it("keeps a member without an email readable, showing its state instead", async () => {
    const html = await render();

    // Luis has no email and keeps his row with the state as the second line;
    // Marta has no account at all and still renders.
    expect(html).toContain("Luis");
    expect(html).toContain("Invite pending");
    expect(html).toContain("No account");
    expect(html).toContain("app-member-row");
  });

  it("lets the creator invite and revoke", async () => {
    const html = await render();

    expect(html).toContain("Add person");
    expect(html).toContain("Revoke access: Luis");
    expect(html).not.toContain("Revoke access: Ana · You");
    expect(mocks.loadOweIdentities).toHaveBeenCalledWith(USER.id, GROUP_ID);
  });

  it("hides the creator actions from another member", async () => {
    mocks.loadOweGroupMembers.mockResolvedValue(
      loaded({ group: { ...GROUP, created_by: "u-2" } }),
    );

    const html = await render();

    expect(html).not.toContain("Add person");
    expect(html).not.toContain("Revoke access:");
    expect(mocks.loadOweIdentities).not.toHaveBeenCalled();
  });

  it("answers a readable 404 for a malformed or unreadable group", async () => {
    await expect(render("not-a-uuid")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadOweGroupMembers).not.toHaveBeenCalled();

    mocks.loadOweGroupMembers.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("does not render the members when there is no session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(render()).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.loadOweGroupMembers).not.toHaveBeenCalled();
  });
});
