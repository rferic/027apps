import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAppSessionMock = vi.fn();
const loadAppDevicesMock = vi.fn();

vi.mock("@/lib/app/session", () => ({
  requireAppSession: () => requireAppSessionMock(),
}));

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "en",
}));

vi.mock("@/lib/app/settings", () => ({
  loadAppDevices: () => loadAppDevicesMock(),
}));

vi.mock("../settings-action-button", () => ({
  SettingsActionButton: ({ label }: { label: string }) => (
    <button type="button">{label}</button>
  ),
}));

import AppDevicesPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

function device(id: string, revokedAt: string | null) {
  return {
    id,
    user_id: "u-1",
    platform: "android" as const,
    push_token: id,
    push_enabled: true,
    last_seen_at: "2026-12-07T10:00:00.000Z",
    revoked_at: revokedAt,
    created_at: "2026-12-01T10:00:00.000Z",
  };
}

beforeEach(() => {
  requireAppSessionMock.mockReset();
  requireAppSessionMock.mockResolvedValue(USER);
  loadAppDevicesMock.mockReset();
});

describe("/app/settings/devices", () => {
  it("lists the active phones and the way to expel the other sessions", async () => {
    loadAppDevicesMock.mockResolvedValue([
      device("d-1", null),
      device("d-2", "2026-12-05T10:00:00.000Z"),
    ]);

    const html = renderToStaticMarkup(await AppDevicesPage());

    expect(html).toContain("Devices");
    expect(html).toContain("Sessions");
    expect(html).toContain("This browser");
    expect(html).toContain("Sign out other sessions");
    expect(html).toContain("Android");
    expect(html).toContain("Remove");
    expect(html).toContain("Last used");
    // A revoked device is not offered again.
    expect((html.match(/>Remove<\/button>/g) ?? []).length).toBe(1);
  });

  it("labels a browser subscription as Web", async () => {
    loadAppDevicesMock.mockResolvedValue([
      { ...device("d-web", null), platform: "web" as const, push_token: "{}" },
    ]);

    const html = renderToStaticMarkup(await AppDevicesPage());

    expect(html).toContain("Web");
    expect(html).toContain("Remove");
  });

  it("keeps the section honest when there is no push device", async () => {
    loadAppDevicesMock.mockResolvedValue([]);

    const html = renderToStaticMarkup(await AppDevicesPage());

    expect(html).toContain("No devices are registered for notifications yet.");
    expect(html).toContain("Sign out other sessions");
    expect(html).not.toContain("Remove");
  });
});
