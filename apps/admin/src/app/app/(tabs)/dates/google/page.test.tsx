import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadDatesGooglePage: vi.fn(),
  loadModuleIcon: vi.fn(),
  loadAppModules: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/dates-google", () => ({ loadDatesGooglePage: mocks.loadDatesGooglePage }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/profile", () => ({
  loadProfileTimezone: async () => "Europe/Madrid",
}));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound, useSearchParams: () => new URLSearchParams() }));

import DatesGooglePage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

function render(query: Record<string, string> = {}): Promise<string> {
  return DatesGooglePage({ searchParams: Promise.resolve(query) }).then((element) =>
    renderToStaticMarkup(element),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadModuleIcon.mockResolvedValue({ color: "fuchsia", svg: null });
  mocks.loadAppModules.mockResolvedValue([
    {
      key: "dates",
      name: "Dates",
      version: "1.5.0",
      state: "active",
      actions: [],
      color: "fuchsia",
      iconSvg: null,
    },
  ]);
  mocks.loadDatesGooglePage.mockResolvedValue({
    configured: true,
    connection: null,
    calendars: [],
    calendarError: null,
    selectionCount: 0,
  });
});

describe("/app/dates/google", () => {
  it("shows the connect button when configured via deployment env without panel settings", async () => {
    const html = await render();
    expect(html).toContain("Google Calendar");
    expect(html).toContain("Connect Google Calendar");
    expect(html).toContain('href="/app/dates"');
    expect(html).not.toContain("Sync now");
    expect(html).not.toContain("Authorized redirect URI");
    expect(html).not.toContain("Register this exact redirect URI");
  });

  it("shows a neutral unavailable message without pointing users to panel settings", async () => {
    mocks.loadDatesGooglePage.mockResolvedValue({
      configured: false,
      connection: null,
      calendars: [],
      calendarError: null,
      selectionCount: 0,
    });
    const html = await render();
    expect(html).toContain("Google Calendar is not available on this instance.");
    expect(html).not.toContain("Ask a super admin");
    expect(html).not.toContain("add the OAuth client in Settings");
    expect(html).not.toContain("Authorized redirect URI");
    expect(html).not.toContain("Connect Google Calendar");
  });

  it("shows account, calendar, last sync, error, calendar selector and sync/disconnect actions", async () => {
    mocks.loadDatesGooglePage.mockResolvedValue({
      configured: true,
      connection: {
        googleAccountEmail: "ana@example.com",
        calendarId: "family@group.calendar.google.com",
        calendarSummary: "Family",
        status: "connected",
        lastSyncAt: "2026-12-22T10:00:00.000Z",
        lastError: "google_error_500",
      },
      calendars: [
        { id: "ana@example.com", summary: "Ana", primary: true, accessRole: "owner" },
        { id: "family@group.calendar.google.com", summary: "Family", primary: false, accessRole: "writer" },
      ],
      calendarError: null,
      selectionCount: 3,
    });
    const html = await render({ google: "ok", code: "synced" });
    expect(html).toContain("ana@example.com");
    expect(html).toContain("Family");
    expect(html).toContain("Connected");
    expect(html).toContain("Last sync");
    // The profile timezone (Europe/Madrid) adds the local hour and minutes.
    expect(html).toContain("Dec 22, 2026, 11:00");
    expect(html).not.toContain("Dec 22, 2026, 10:00");
    expect(html).toContain("Last error: google_error_500");
    expect(html).toContain('name="calendarId"');
    expect(html).toContain("Ana (Primary)");
    expect(html).toContain("Change default calendar?");
    expect(html.indexOf("data-google-calendar-warning")).toBeGreaterThan(-1);
    expect(html.indexOf("data-google-calendar-warning")).toBeLessThan(
      html.indexOf('name="calendarId"'),
    );
    expect(html).toContain("Save calendar");
    expect(html).toContain("Sync now");
    expect(html).toContain("Disconnect Google Calendar");
    expect(html).toContain("Disconnect Google Calendar?");
    expect(html).toContain(
      "Your synced events stay in Dates, and sync stops until you connect again.",
    );
    expect(html).toContain("Sync finished.");
    expect(html).toContain("Default calendar");
    expect(html).toContain(
      "The default calendar for newly selected events and Google→Dates import.",
    );
    expect(html).toContain("Events synced to Google: 3");
    expect(html).toContain(
      "Choose events to sync from each event: open an event and use Google Calendar to select it and its calendar.",
    );
    expect(html).toContain("Only events you select are synced.");
  });

  it("shows the needs-reauth alert and reconnect button", async () => {
    mocks.loadDatesGooglePage.mockResolvedValue({
      configured: true,
      connection: {
        googleAccountEmail: "ana@example.com",
        calendarId: "primary",
        calendarSummary: null,
        status: "needs_reauth",
        lastSyncAt: null,
        lastError: "reauth_required",
      },
      calendars: [],
      calendarError: null,
      selectionCount: 0,
    });
    const html = await render({ google: "error", code: "needs_reauth" });
    expect(html).toContain("Google access expired. Reconnect Google Calendar to keep syncing.");
    expect(html).toContain("Reconnect Google Calendar");
    expect(html).toContain("Needs reconnecting");
    expect(html).toContain("Never");
    expect(html).toContain('role="alert"');
  });

  it("returns notFound without dates access", async () => {
    mocks.loadDatesGooglePage.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
