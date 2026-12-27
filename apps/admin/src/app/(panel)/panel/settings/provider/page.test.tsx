import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePanelMock = vi.fn();
const loadProviderConsumptionMock = vi.fn();
const loadPanelTimeZoneMock = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/panel/settings/provider",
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

vi.mock("@/lib/provider-consumption", () => ({
  loadProviderConsumption: () => loadProviderConsumptionMock(),
}));

vi.mock("@/app/(auth)/actions", () => ({
  signOutAction: "sign-out",
}));

import ProviderSettingsPage, { instant } from "./page";

beforeEach(() => {
  requirePanelMock.mockReset();
  requirePanelMock.mockResolvedValue({
    user: {
      id: "root-1",
      email: "root@example.com",
      displayName: "Root",
      role: "super_admin",
      locale: "en",
      theme: "light",
    },
  });
  loadPanelTimeZoneMock.mockReset();
  loadPanelTimeZoneMock.mockResolvedValue("UTC");
  loadProviderConsumptionMock.mockReset();
  loadProviderConsumptionMock.mockResolvedValue({
    ok: true,
    view: {
      provider: "vercel",
      writable: true,
      credentials: null,
      state: "unconfigured",
      readAt: null,
      currency: null,
      charges: [],
      metrics: [],
      errorCode: null,
    },
  });
});

describe("ProviderSettingsPage", () => {
  it("opts the segment out of the static shell", () => {
    expect(instant).toBe(false);
  });

  it("renders the section for a super_admin", async () => {
    const html = renderToStaticMarkup(await ProviderSettingsPage());

    expect(requirePanelMock).toHaveBeenCalledWith("super_admin");
    expect(html).toContain('<h1 class="text-base font-bold">Provider usage</h1>');
    expect(html).toContain('href="/panel/settings"');
    expect(html).toContain("Only a super admin sees this section.");
    expect(html).toContain("No credentials yet");
  });

  it("renders the generic 403 and never loads data when the role is denied", async () => {
    requirePanelMock.mockResolvedValue({
      denied: true,
      user: { id: "u9", email: "admin@example.com", displayName: "Admin", role: "admin" },
    });

    const html = renderToStaticMarkup(await ProviderSettingsPage());

    expect(html).toContain("You do not have access to this page.");
    expect(loadProviderConsumptionMock).not.toHaveBeenCalled();
  });

  it("shows a load error with a retry link", async () => {
    loadProviderConsumptionMock.mockResolvedValue({ ok: false, code: "internal" });

    const html = renderToStaticMarkup(await ProviderSettingsPage());

    expect(html).toContain("We couldn&#x27;t load provider consumption.");
    expect(html).toContain('href="/panel/settings/provider"');
    expect(html).toContain("Something went wrong on the server.");
  });
});
