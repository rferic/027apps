import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAppSessionMock = vi.fn();
const loadNotificationDevicesMock = vi.fn();
const vapiPublicKeyMock = vi.fn();

vi.mock("@/lib/app/session", () => ({
  requireAppSession: () => requireAppSessionMock(),
}));

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "en",
}));

vi.mock("@/lib/app/settings", () => ({
  loadNotificationDevices: () => loadNotificationDevicesMock(),
}));

vi.mock("@/lib/pwa/push-config", () => ({
  webPushPublicKeyFromEnv: () => vapiPublicKeyMock(),
}));

import AppNotificationsPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

const DEVICE = {
  id: "d-1",
  user_id: "u-1",
  platform: "android" as const,
  push_token: "token",
  push_enabled: true,
  last_seen_at: "2026-12-07T10:00:00.000Z",
  revoked_at: null,
  created_at: "2026-12-01T10:00:00.000Z",
};

beforeEach(() => {
  requireAppSessionMock.mockReset();
  requireAppSessionMock.mockResolvedValue(USER);
  loadNotificationDevicesMock.mockReset();
  vapiPublicKeyMock.mockReset();
  vapiPublicKeyMock.mockReturnValue(null);
});

describe("/app/settings/notifications", () => {
  it("shows the existing per-device preferences and the web push control", async () => {
    loadNotificationDevicesMock.mockResolvedValue([
      {
        device: DEVICE,
        groups: [
          {
            module: null,
            types: [
              { key: "invitation.requested", label: "Seat requests", enabled: true },
              { key: "invitation.request_resolved", label: "Answers to my requests", enabled: false },
            ],
          },
          {
            module: { key: "owe-no", name: "OweNo" },
            types: [{ key: "owe_no.movement_created", label: "New expense", enabled: true }],
          },
          {
            module: { key: "finances", name: "Finances" },
            types: [{ key: "finances.statement_missing", label: "Missing statement reminder", enabled: true }],
          },
          {
            module: { key: "dates", name: "Dates" },
            types: [{ key: "dates.reminder", label: "Date reminders", enabled: true }],
          },
        ],
      },
    ]);

    vapiPublicKeyMock.mockReturnValue("BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U");

    const html = renderToStaticMarkup(await AppNotificationsPage());

    expect(html).toContain("Notifications");
    expect(html).toContain("Android");
    expect(html).toContain("General");
    expect(html).toContain("Seat requests");
    expect(html).toContain("Answers to my requests");
    expect(html).toContain("OweNo");
    expect(html).toContain("New expense");
    expect(html).toContain("Finances");
    expect(html).toContain("Missing statement reminder");
    expect(html).toContain("Dates");
    expect(html).toContain("Date reminders");
    expect(html).not.toContain("dates.reminder");
    expect(html).toContain("On");
    expect(html).toContain("Off");
    // The browser subscription is a real control, not a read-only notice.
    expect(html).toContain("This device");
    expect(html).toContain("Enable notifications");
    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain('role="switch"');
    expect(html).not.toContain("web push arrives with the installed app");
  });

  it("says honestly when the server has no VAPID keys configured", async () => {
    loadNotificationDevicesMock.mockResolvedValue([
      {
        device: DEVICE,
        groups: [{ module: null, types: [{ key: "invitation.requested", enabled: true }] }],
      },
    ]);

    const html = renderToStaticMarkup(await AppNotificationsPage());

    expect(html).toContain("Web notifications are not configured on this server.");
    expect(html).not.toContain("Enable notifications");
  });

  it("labels a registered browser as Web and explains the empty state", async () => {
    loadNotificationDevicesMock.mockResolvedValue([]);

    const html = renderToStaticMarkup(await AppNotificationsPage());

    expect(html).toContain("No devices are registered for notifications yet.");
    expect(html).not.toContain("<input");

    loadNotificationDevicesMock.mockResolvedValue([
      {
        device: { ...DEVICE, id: "d-web", platform: "web", push_token: "{}" },
        groups: [{ module: null, types: [{ key: "invitation.requested", enabled: true }] }],
      },
    ]);
    const withWeb = renderToStaticMarkup(await AppNotificationsPage());
    expect(withWeb).toContain("Web");
  });
});
