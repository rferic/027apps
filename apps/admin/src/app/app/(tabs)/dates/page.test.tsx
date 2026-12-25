import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventView } from "@027apps/dates/service.js";
import { categoryStyleFor } from "@027apps/dates/catalogue.js";
import { currentMonth } from "@/lib/app/dates-display";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadModuleIcon: vi.fn(),
  loadAppModules: vi.fn(),
  loadDatesUpcoming: vi.fn(),
  loadDatesCalendar: vi.fn(),
  loadDatesGoogleSyncedEventIds: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/dates", () => ({
  loadDatesUpcoming: mocks.loadDatesUpcoming,
  loadDatesCalendar: mocks.loadDatesCalendar,
}));
vi.mock("@/lib/app/dates-google", () => ({
  loadDatesGoogleSyncedEventIds: mocks.loadDatesGoogleSyncedEventIds,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import DatesPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

function event(overrides: Partial<EventView> = {}): EventView {
  return {
    id: "10000000-0000-4000-8000-000000000001",
    title: "Cumple",
    kind: "reminder",
    category: categoryStyleFor("reminder"),
    recurrence: "none",
    allDay: true,
    startsOn: "2026-04-12",
    endsOn: null,
    startsAt: "2026-04-12T07:00:00.000Z",
    endsAt: null,
    tz: "Europe/Madrid",
    notes: null,
    reminders: [],
    participants: [],
    source: null,
    created_by: USER.id,
    last_edited_by: USER.id,
    last_edited_at: "2026-12-20T10:00:00.000Z",
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

function cell(html: string, date: string): string {
  const marker = `data-date="${date}"`;
  const start = html.indexOf(marker);
  if (start < 0) throw new Error(`calendar day ${date} not rendered`);
  const end = html.indexOf("</div>", start);
  return html.slice(start, end);
}

async function render(
  query: { tab?: string; view?: string; month?: string } = {},
): Promise<string> {
  return renderToStaticMarkup(
    await DatesPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadModuleIcon.mockResolvedValue({ color: "fuchsia", svg: null });
  mocks.loadAppModules.mockResolvedValue([
    {
      key: "dates",
      name: "Fechas",
      version: "1.2.0",
      state: "active",
      actions: [],
      color: "fuchsia",
      iconSvg: null,
    },
  ]);
  mocks.loadDatesUpcoming.mockResolvedValue([]);
  mocks.loadDatesCalendar.mockResolvedValue([]);
  mocks.loadDatesGoogleSyncedEventIds.mockResolvedValue([]);
});

describe("/app/dates", () => {
  it("opens on Upcoming with the calendar as the second tab and the create door", async () => {
    mocks.loadDatesUpcoming.mockResolvedValue([
      event({
        id: "10000000-0000-4000-8000-000000000001",
        title: "Family trip",
        allDay: true,
        startsOn: "2026-04-29",
        endsOn: "2026-05-02",
        participants: [{ id: "p1", displayName: "Luis", userId: "u-2", sortOrder: 0 }],
        reminders: [{ value: 2, unit: "days" }],
      }),
      event({
        id: "10000000-0000-4000-8000-000000000002",
        title: "Dinner",
        allDay: false,
        startsOn: null,
        startsAt: "2026-04-12T17:30:00.000Z",
      }),
      event({
        id: "10000000-0000-4000-8000-000000000003",
        title: "Shift",
        allDay: false,
        startsOn: null,
        startsAt: "2026-04-20T22:00:00.000Z",
        endsAt: "2026-04-21T01:00:00.000Z",
        tz: "UTC",
      }),
    ]);

    const html = await render();

    expect(html).toContain("Fechas");
    expect(html).toContain("Upcoming");
    expect(html).toContain("Calendar");
    const month = currentMonth();
    expect(html).toMatch(
      new RegExp(`aria-current="page"[^>]*href="/app/dates\\?month=${month}"[^>]*>Upcoming<`),
    );
    expect(html).toContain(`href="/app/dates?tab=calendar&amp;month=${month}"`);
    expect(html).toContain(`href="/app/dates/new?month=${month}"`);
    expect(html).toContain("New event");
    expect(html).toContain("Family trip");
    expect(html).toContain("All day from Apr 29, 2026 to May 2, 2026");
    expect(html).toContain("Dinner");
    expect(html).toContain("19:30");
    expect(html).toContain("Shift");
    expect(html).toContain("22:00 – 01:00");
    expect(html).toContain("Luis");
    expect(html).toContain("2 days before");
    expect(html).toContain(
      `href="/app/dates/10000000-0000-4000-8000-000000000001?month=${month}"`,
    );
    expect(html).not.toContain('data-date="2026-04-12"');
    expect(html).toContain('data-category-chip="true"');
    expect(html).toContain('data-category-color="graphite"');
    expect(html).toContain('data-category-icon="bell"');
    expect(mocks.loadDatesUpcoming).toHaveBeenCalledWith(USER);
    expect(mocks.loadDatesCalendar).not.toHaveBeenCalled();
  });

  it("shows the empty state when nothing is coming up", async () => {
    const html = await render();
    expect(html).toContain("No upcoming events.");
    expect(html).not.toContain("app-dates-card");
  });

  it("marks events synced to Google Calendar with a small indicator", async () => {
    const syncedId = "10000000-0000-4000-8000-000000000001";
    const otherId = "10000000-0000-4000-8000-000000000002";
    mocks.loadDatesUpcoming.mockResolvedValue([
      event({ id: syncedId, title: "Synced event" }),
      event({ id: otherId, title: "Local event" }),
    ]);
    mocks.loadDatesGoogleSyncedEventIds.mockResolvedValue([syncedId]);

    const html = await render();
    expect(html).toContain('data-google-synced="true"');
    expect(html).toContain("Google Calendar");
    const syncedCard = html.slice(html.indexOf("Synced event") - 600, html.indexOf("Synced event"));
    const localCard = html.slice(html.indexOf("Local event") - 600, html.indexOf("Local event"));
    expect(syncedCard).toContain("app-dates-card-google");
    expect(localCard).not.toContain("app-dates-card-google");
  });

  it("paints ranges and all-day events on every occupied day of the calendar", async () => {
    const events = [
      event({
        id: "10000000-0000-4000-8000-000000000001",
        title: "Family trip",
        allDay: true,
        startsOn: "2026-04-29",
        endsOn: "2026-05-02",
        startsAt: "2026-04-29T07:00:00.000Z",
      }),
      event({
        id: "10000000-0000-4000-8000-000000000002",
        title: "Work shift",
        allDay: false,
        startsOn: null,
        startsAt: "2026-04-20T22:00:00.000Z",
        endsAt: "2026-04-21T01:00:00.000Z",
        tz: "UTC",
      }),
      event({
        id: "10000000-0000-4000-8000-000000000003",
        title: "Ana's birthday",
        kind: "birthday",
        recurrence: "yearly",
        allDay: true,
        startsOn: "1985-04-12",
        startsAt: "1985-04-12T07:00:00.000Z",
      }),
    ];
    mocks.loadDatesCalendar.mockResolvedValue(events);

    const april = await render({ tab: "calendar", month: "2026-04" });

    expect(april).toContain("April 2026");
    expect(april).toContain('href="/app/dates?tab=calendar&amp;month=2026-03"');
    expect(april).toContain('href="/app/dates?tab=calendar&amp;month=2026-05"');
    expect(april).toMatch(
      /aria-current="page"[^>]*href="\/app\/dates\?tab=calendar&amp;month=2026-04"[^>]*>Calendar</,
    );
    expect(april).toContain('href="/app/dates?month=2026-04"');
    expect(april).toContain(
      `href="/app/dates?tab=calendar&amp;month=${currentMonth()}"`,
    );
    expect(april).toContain(">Today</a>");
    expect(april).toContain('aria-live="polite"');
    expect(cell(april, "2026-04-29")).toContain("Family trip");
    expect(cell(april, "2026-04-30")).toContain("Family trip");
    expect(cell(april, "2026-04-28")).not.toContain("Family trip");
    expect(cell(april, "2026-04-20")).toContain("Work shift");
    expect(cell(april, "2026-04-21")).toContain("Work shift");
    expect(cell(april, "2026-04-22")).not.toContain("Work shift");
    expect(cell(april, "2026-04-12")).toContain("Ana&#x27;s birthday");
    expect(cell(april, "2026-04-29")).toContain('data-event-kind="reminder"');
    expect(april).toContain('data-calendar-legend="true"');
    expect(april).toContain("data-category-chip");
    expect(april).toContain("Birthday");
    expect(april).toContain("Reminder");
    expect(april).toContain(
      'href="/app/dates/10000000-0000-4000-8000-000000000001?tab=calendar&amp;month=2026-04"',
    );
    expect(mocks.loadDatesCalendar).toHaveBeenCalledWith(USER, "2026-04");

    const may = await render({ tab: "calendar", month: "2026-05" });
    expect(cell(may, "2026-05-01")).toContain("Family trip");
    expect(cell(may, "2026-05-02")).toContain("Family trip");
    expect(cell(may, "2026-05-03")).not.toContain("Family trip");
  });

  it("accepts the calendar view alias", async () => {
    const html = await render({ view: "calendar", month: "2026-04" });
    expect(html).toContain("April 2026");
    expect(mocks.loadDatesCalendar).toHaveBeenCalledWith(USER, "2026-04");
  });

  it("keeps the calendar month in the tab links and the retry link on failure", async () => {
    mocks.loadDatesCalendar.mockRejectedValue(new Error("db down"));
    const html = await render({ tab: "calendar", month: "2026-04" });
    expect(html).toContain('href="/app/dates?tab=calendar&amp;month=2026-04"');
    expect(html).toContain('href="/app/dates?month=2026-04"');
    expect(html).toContain('href="/app/dates/new?tab=calendar&amp;month=2026-04"');
    expect(html).toContain("Try again");
  });

  it("answers 404 when the caller has no access to the module", async () => {
    mocks.loadDatesUpcoming.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("does not load anything without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.loadDatesUpcoming).not.toHaveBeenCalled();
    expect(mocks.loadDatesCalendar).not.toHaveBeenCalled();
  });
});
