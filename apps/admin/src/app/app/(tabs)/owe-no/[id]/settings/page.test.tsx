import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadOweGroupSettings: vi.fn(),
  renameGroupAction: vi.fn(),
  createCategoryAction: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/owe-no", () => ({ loadOweGroupSettings: mocks.loadOweGroupSettings }));
vi.mock("@/app/app/owe-no/actions", () => ({
  renameGroupAction: mocks.renameGroupAction,
  createCategoryAction: mocks.createCategoryAction,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import OweNoSettingsPage from "./page";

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
  members: 4,
  role: "active" as const,
  balanceMinor: 0,
};

function loaded(overrides: Record<string, unknown> = {}) {
  return {
    group: GROUP,
    categories: [
      { id: "c-1", name: "Casa", archived: false },
      { id: "c-2", name: "Comida", archived: false },
    ],
    ...overrides,
  };
}

async function render(id = GROUP_ID): Promise<string> {
  return renderToStaticMarkup(await OweNoSettingsPage({ params: Promise.resolve({ id }) }));
}

beforeEach(() => {
  mocks.requireAppSession.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadOweGroupSettings.mockReset();
  mocks.loadOweGroupSettings.mockResolvedValue(loaded());
});

describe("/app/owe-no/[id]/settings", () => {
  it("renders the editable title with its emoji and the category list", async () => {
    const html = await render();

    expect(html).toContain("Group settings");
    expect(html).toContain("Group name");
    expect(html).toContain('value="🏠 Casa"');
    expect(html).toContain('aria-label="Insert emoji"');
    expect(html).toContain("Casa");
    expect(html).toContain("Comida");
    expect(html).toContain("New category");
    expect(html).toContain("Create category");
  });

  it("shows the currency and the member count", async () => {
    const html = await render();

    expect(html).toContain("EUR");
    expect(html).toContain("4 members");
  });

  it("offers the Splitwise import to the group's creator only", async () => {
    const html = await render();

    expect(html).toContain("Import from Splitwise");
    expect(html).toContain(`href="/app/owe-no/${GROUP_ID}/import"`);
  });

  it("keeps the title read-only for a member who is not the creator", async () => {
    mocks.loadOweGroupSettings.mockResolvedValue(
      loaded({ group: { ...GROUP, created_by: "u-2" } }),
    );

    const html = await render();

    expect(html).toContain("🏠 Casa");
    expect(html).not.toContain('maxLength="80"');
    expect(html).not.toContain("Insert emoji");
    expect(html).not.toContain("Import from Splitwise");
    // Categories stay visible to every active member.
    expect(html).toContain("Comida");
  });

  it("answers a readable 404 for a malformed or unreadable group", async () => {
    await expect(render("not-a-uuid")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadOweGroupSettings).not.toHaveBeenCalled();

    mocks.loadOweGroupSettings.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("does not render the settings when there is no session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(render()).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.loadOweGroupSettings).not.toHaveBeenCalled();
  });
});
