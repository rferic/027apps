import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePanelMock = vi.fn();
const loadAiConnectorsMock = vi.fn();
const loadPanelTimeZoneMock = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/panel/settings/ai",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/lib/panel-guard", () => ({
  requirePanel: (min: string) => requirePanelMock(min),
}));

vi.mock("@/lib/panel-i18n", () => ({
  loadPanelMessages: async () => ({}),
}));

vi.mock("@/lib/panel-settings", () => ({
  loadPanelTimeZone: () => loadPanelTimeZoneMock(),
}));

vi.mock("@/lib/ai-connectors", () => ({
  loadAiConnectors: () => loadAiConnectorsMock(),
}));

vi.mock("@/app/(auth)/actions", () => ({
  signOutAction: "sign-out",
}));

import AiSettingsPage, { instant } from "./page";

beforeEach(() => {
  requirePanelMock.mockReset();
  requirePanelMock.mockResolvedValue({
    user: {
      id: "u1",
      email: "admin@example.com",
      displayName: "Admin",
      role: "admin",
      locale: "en",
      theme: "light",
    },
  });
  loadPanelTimeZoneMock.mockReset();
  loadPanelTimeZoneMock.mockResolvedValue("UTC");
  loadAiConnectorsMock.mockReset();
  loadAiConnectorsMock.mockResolvedValue({ ok: true, connectors: [] });
});

describe("AiSettingsPage", () => {
  it("opts the segment out of the static shell", () => {
    expect(instant).toBe(false);
  });

  it("renders the AI settings page with the connector manager", async () => {
    const html = renderToStaticMarkup(await AiSettingsPage());

    expect(requirePanelMock).toHaveBeenCalledWith("admin");
    expect(html).toContain('<h1 class="text-base font-bold">AI</h1>');
    expect(html).toContain('href="/panel/settings"');
    expect(html).toContain("AI connectors are instance infrastructure");
    expect(html).toContain("New connector");
  });

  it("renders the generic 403 and never loads connectors when denied", async () => {
    requirePanelMock.mockResolvedValue({
      denied: true,
      user: { id: "u9", email: "user@example.com", displayName: "User", role: "user" },
    });

    const html = renderToStaticMarkup(await AiSettingsPage());

    expect(html).toContain("You do not have access to this page.");
    expect(loadAiConnectorsMock).not.toHaveBeenCalled();
  });

  it("shows a load error with a retry link", async () => {
    loadAiConnectorsMock.mockResolvedValue({ ok: false, code: "internal" });

    const html = renderToStaticMarkup(await AiSettingsPage());

    expect(html).toContain("We couldn&#x27;t load the AI connectors.");
    expect(html).toContain('href="/panel/settings/ai"');
    expect(html).toContain("Something went wrong on the server.");
  });
});
