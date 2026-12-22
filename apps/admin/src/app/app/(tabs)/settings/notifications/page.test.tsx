import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAppSessionMock = vi.fn();
const loadNotificationDevicesMock = vi.fn();

vi.mock("@/lib/app/session", () => ({
  requireAppSession: () => requireAppSessionMock(),
}));

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "en",
}));

vi.mock("@/lib/app/settings", () => ({
  loadNotificationDevices: () => loadNotificationDevicesMock(),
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
});

describe("/app/settings/notifications", () => {
  it("shows the preferences that already exist without any web push switch", async () => {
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
    // Read-only: no control that would pretend to enable web push early.
    expect(html).not.toContain("<input");
    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain('role="switch"');
    expect(html).toContain("web push arrives with the installed app");
  });

  it("explains the empty state when no phone is registered", async () => {
    loadNotificationDevicesMock.mockResolvedValue([]);

    const html = renderToStaticMarkup(await AppNotificationsPage());

    expect(html).toContain("No phone is registered for notifications yet.");
    expect(html).not.toContain("<input");
  });
});
