import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadTodoGroupSettings: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/todo", () => ({
  loadTodoGroupSettings: mocks.loadTodoGroupSettings,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/components/app/todo/group-settings", () => ({
  GroupSettingsForm: (props: { name: string; powerEnabled: boolean; powerPeriod: string }) =>
    `FORM|${props.name}|power=${props.powerEnabled}|period=${props.powerPeriod}`,
  MemberSearch: (props: { groupId: string }) => `SEARCH|${props.groupId}`,
  RemoveMemberForm: (props: { userId: string }) => `REMOVE|${props.userId}`,
  GroupDanger: (props: { isOwner: boolean }) => `DANGER|owner=${props.isOwner}`,
}));

import TodoGroupSettingsPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const GROUP = "11111111-1111-4111-8111-111111111111";

function settings(overrides: Record<string, unknown> = {}) {
  return {
    group: {
      id: GROUP,
      name: "Casa",
      kind: "group" as const,
      ownerId: "u-1",
      timezone: "Europe/Madrid",
      powerEnabled: true,
      powerPeriod: "monthly" as const,
      seasonNumber: 2,
      seasonStartedOn: "2026-12-01",
    },
    members: [
      { userId: "u-1", displayName: "Ana", role: "owner" as const, joinedAt: "" },
      { userId: "u-2", displayName: "Javier", role: "member" as const, joinedAt: "" },
    ],
    isOwner: true,
    ...overrides,
  };
}

async function render(id = GROUP): Promise<string> {
  return renderToStaticMarkup(await TodoGroupSettingsPage({ params: Promise.resolve({ id }) }));
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadTodoGroupSettings.mockResolvedValue(settings());
});

describe("/app/todo/groups/[id]/settings", () => {
  it("gives the owner the name, the power and its season, and the people search", async () => {
    const html = await render();

    expect(html).toContain("List settings");
    expect(html).toContain("Casa");
    expect(html).toContain("FORM|Casa|power=true|period=monthly");
    expect(html).toContain(`SEARCH|${GROUP}`);
    expect(html).toContain("REMOVE|u-2");
    expect(html).not.toContain("REMOVE|u-1");
    expect(html).toContain("Owner");
    expect(html).toContain("DANGER|owner=true");
    expect(html).toContain(`href="/app/todo/groups/${GROUP}"`);
  });

  it("offers a member the list and the way out, but not the owner's controls", async () => {
    mocks.loadTodoGroupSettings.mockResolvedValue(
      settings({
        group: { ...settings().group, ownerId: "u-2" },
        isOwner: false,
      }),
    );

    const html = await render();

    expect(html).not.toContain("FORM|");
    expect(html).not.toContain("SEARCH|");
    expect(html).not.toContain("REMOVE|");
    expect(html).toContain("DANGER|owner=false");
  });

  it("answers a readable 404 for a list the caller does not belong to", async () => {
    mocks.loadTodoGroupSettings.mockResolvedValue(null);

    await expect(
      TodoGroupSettingsPage({ params: Promise.resolve({ id: GROUP }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("refuses a malformed id before reading anything", async () => {
    await expect(render("not-a-uuid")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadTodoGroupSettings).not.toHaveBeenCalled();
  });
});
