import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventView } from "@027apps/dates/service.js";
import { categoryStyleFor } from "@027apps/dates/catalogue.js";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadModuleIcon: vi.fn(),
  loadDatesEventDetail: vi.fn(),
  loadDatesEventGoogleContext: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/dates", () => ({ loadDatesEventDetail: mocks.loadDatesEventDetail }));
vi.mock("@/lib/app/dates-google", () => ({
  loadDatesEventGoogleContext: mocks.loadDatesEventGoogleContext,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/components/app/dates/detail-actions", () => ({
  DatesDetailActions: (props: {
    eventId: string;
    editHref: string;
    contextFields?: Record<string, string>;
    isCreator: boolean;
    isParticipant: boolean;
    labels: { edit: string; delete: string; leave: string };
  }) =>
    `ACTIONS|creator=${props.isCreator}|participant=${props.isParticipant}|edit=${props.editHref}|event=${props.eventId}|context=${props.contextFields?.return_tab ?? ""}:${props.contextFields?.return_month ?? ""}|${props.labels.edit}|${props.labels.delete}|${props.labels.leave}`,
}));

import DateDetailPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const PARTICIPANT = { ...USER, id: "u-2" };
const EVENT_ID = "10000000-0000-4000-8000-000000000010";

function event(overrides: Partial<EventView> = {}): EventView {
  return {
    id: EVENT_ID,
    title: "Cumple de Luis",
    kind: "birthday",
    category: categoryStyleFor("birthday"),
    recurrence: "yearly",
    allDay: true,
    startsOn: "2026-04-12",
    endsOn: null,
    startsAt: "2026-04-12T07:00:00.000Z",
    endsAt: null,
    tz: "Europe/Madrid",
    notes: "Bring cake",
    reminders: [
      { value: 1, unit: "days" },
      { value: 3, unit: "hours" },
    ],
    participants: [
      { id: "p1", displayName: "Luis", userId: "u-2", sortOrder: 0 },
      { id: "p2", displayName: "Abuela", userId: null, sortOrder: 1 },
    ],
    source: null,
    created_by: USER.id,
    last_edited_by: "u-2",
    last_edited_at: "2026-04-01T10:00:00.000Z",
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

async function render(
  user = USER,
  query: Record<string, string> = {},
): Promise<string> {
  mocks.requireAppSession.mockResolvedValue(user);
  return renderToStaticMarkup(
    await DateDetailPage({
      params: Promise.resolve({ id: EVENT_ID }),
      searchParams: Promise.resolve(query),
    }),
  );
}

function googleContext(
  overrides: Partial<{
    configured: boolean;
    connection: Record<string, unknown> | null;
    calendars: Array<Record<string, unknown>>;
    calendarError: string | null;
    sync: Record<string, unknown>;
  }> = {},
) {
  return {
    configured: true,
    connection: null,
    calendars: [],
    calendarError: null,
    sync: {
      selected: false,
      calendarId: null,
      calendarSummary: null,
      googleEventId: null,
      status: "not_selected",
      lastError: null,
      lastSyncedAt: null,
    },
    ...overrides,
  };
}

const CONNECTION = {
  googleAccountEmail: "ana@example.com",
  calendarId: "ana@example.com",
  calendarSummary: "Ana",
  status: "connected",
  lastSyncAt: null,
  lastError: null,
};

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.loadModuleIcon.mockResolvedValue({ color: "fuchsia", svg: null });
  mocks.loadDatesEventDetail.mockResolvedValue({ event: event(), editorName: "Luis" });
  mocks.loadDatesEventGoogleContext.mockResolvedValue(googleContext());
});

describe("/app/dates/[id]", () => {
  it("shows the event, participants, reminders, notes, last edit and audience actions", async () => {
    const html = await render();

    expect(html).toContain("Cumple de Luis");
    expect(html).toContain("Birthday");
    expect(html).toContain("All day on Apr 12, 2026");
    expect(html).toContain("Luis");
    expect(html).toContain("Abuela");
    expect(html).toContain("1 day before");
    expect(html).toContain("3 hours before");
    expect(html).toContain("Bring cake");
    expect(html).toContain("Last edited by Luis on");
    expect(html).toContain("2026");
    expect(html).toContain(
      `ACTIONS|creator=true|participant=false|edit=/app/dates/${EVENT_ID}/edit|event=${EVENT_ID}|context=:|Edit|Delete event|Leave event`,
    );
    expect(mocks.loadDatesEventDetail).toHaveBeenCalledWith(USER, EVENT_ID);
  });

  it("keeps the calendar month and tab on back, edit and action fields", async () => {
    const html = await render(USER, { tab: "calendar", month: "2026-04" });
    expect(html).toContain('href="/app/dates?tab=calendar&amp;month=2026-04"');
    expect(html).toContain(
      `edit=/app/dates/${EVENT_ID}/edit?tab=calendar&amp;month=2026-04`,
    );
    expect(html).toContain("context=calendar:2026-04");
  });

  it("marks a participant as able to leave while the creator is not", async () => {
    mocks.loadDatesEventDetail.mockResolvedValue({
      event: event({
        title: "Shared dinner",
        kind: "reminder",
        recurrence: "none",
        allDay: false,
        startsOn: null,
        startsAt: "2026-04-12T17:30:00.000Z",
        created_by: "u-9",
      }),
      editorName: "Luis",
    });

    const html = await render(PARTICIPANT);

    expect(html).toContain("Shared dinner");
    expect(html).toContain("19:30");
    expect(html).toContain("creator=false|participant=true");
  });

  it("shows a source projection with its locked date, origin reference and link", async () => {
    mocks.loadDatesEventDetail.mockResolvedValue({
      event: event({
        title: "Passport",
        kind: "source",
        recurrence: "none",
        allDay: true,
        startsOn: "2026-04-12",
        source: { moduleKey: "papers", recordId: "doc-42", field: "expires_on" },
        participants: [],
        reminders: [],
        notes: null,
      }),
      editorName: null,
    });

    const html = await render();

    expect(html).toContain("Passport");
    expect(html).toContain("Managed by Papers");
    expect(html).toContain("All day on Apr 12, 2026");
    expect(html).toContain("Reference: papers / doc-42 / expires_on");
    expect(html).toContain('href="/app/papers"');
    expect(html).toContain("Open Papers");
    expect(html).toContain("Last edited on");
    expect(html).toContain("No participants.");
    expect(html).toContain("No reminders.");
  });

  it("answers a readable 404 for an unknown event or a malformed id", async () => {
    mocks.loadDatesEventDetail.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");

    mocks.loadDatesEventDetail.mockClear();
    mocks.requireAppSession.mockResolvedValue(USER);
    await expect(
      DateDetailPage({ params: Promise.resolve({ id: "not-a-uuid" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadDatesEventDetail).not.toHaveBeenCalled();
  });

  it("does not load the event without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));
    await expect(
      DateDetailPage({ params: Promise.resolve({ id: EVENT_ID }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.loadDatesEventDetail).not.toHaveBeenCalled();
  });

  it("shows the Google Calendar section with a connect link when not connected", async () => {
    mocks.loadDatesEventGoogleContext.mockResolvedValue(googleContext());
    const html = await render();
    expect(html).toContain("Google Calendar");
    expect(html).toContain(
      "Connect your Google account to sync this event to a calendar you choose.",
    );
    expect(html).toContain('href="/app/dates/google"');
    expect(html).toContain("Connect Google Calendar");
    expect(html).toMatch(/<a(?=[^>]*app-dates-google-action)(?=[^>]*href="\/app\/dates\/google")[^>]*>[\s\S]*?Connect Google Calendar[\s\S]*?<\/a>/);
    expect(html).toContain('data-google-calendar-logo="true"');
    expect(html).toContain('fill="var(--brand-google-blue)"');
    expect(html).not.toContain("app-btn app-btn--primary");
    expect(html).not.toContain("Sync with Google Calendar");
  });

  it("shows the calendar chooser with the connection default when connected and not selected", async () => {
    mocks.loadDatesEventGoogleContext.mockResolvedValue(
      googleContext({
        connection: CONNECTION,
        calendars: [
          { id: "ana@example.com", summary: "Ana", primary: true, accessRole: "owner" },
          { id: "family@group.calendar.google.com", summary: "Family", primary: false, accessRole: "writer" },
        ],
      }),
    );
    const html = await render();
    expect(html).toContain("Sync with Google Calendar");
    expect(html).toMatch(/<summary class="app-dates-google-action">[\s\S]*?Sync with Google Calendar[\s\S]*?<\/summary>/);
    expect(html).toContain('data-google-calendar-logo="true"');
    expect(html).not.toContain('app-btn app-btn--primary">Sync with Google Calendar');
    expect(html).toContain('name="calendarId"');
    expect(html).toContain("Ana (Primary)");
    expect(html).toContain("Family");
    expect(html).toContain("Sync event");
    expect(html).toContain(`name="event" value="${EVENT_ID}"`);
    expect(html).toMatch(/<option value="ana@example.com" selected="">/);
  });

  it("shows the synced calendar, change calendar and stop syncing actions", async () => {
    mocks.loadDatesEventGoogleContext.mockResolvedValue(
      googleContext({
        connection: CONNECTION,
        calendars: [
          { id: "ana@example.com", summary: "Ana", primary: true, accessRole: "owner" },
          { id: "family@group.calendar.google.com", summary: "Family", primary: false, accessRole: "writer" },
        ],
        sync: {
          selected: true,
          calendarId: "family@group.calendar.google.com",
          calendarSummary: "Family",
          googleEventId: "google-1",
          status: "synced",
          lastError: null,
          lastSyncedAt: "2026-12-22T10:00:00.000Z",
        },
      }),
    );
    const html = await render(USER, { google: "ok", code: "google_synced" });
    expect(html).toContain("In Google Calendar");
    expect(html).toContain("Family");
    expect(html).toContain('data-google-event-card="true"');
    expect(html).toContain('data-google-calendar-logo="true"');
    expect(html).toContain("ana@example.com");
    expect(html).toContain("Last sync");
    expect(html).toContain("Dec 22, 2026");
    expect(html).toContain("Event synced with Google Calendar.");
    expect(html).toContain("Change calendar");
    expect(html).toContain("Save calendar");
    expect(html).toContain("Stop syncing");
    expect(html).toContain('class="app-btn app-btn--danger-soft"');
    expect(html).toMatch(/<option value="family@group.calendar.google.com" selected="">/);
    expect(html).not.toContain("Sync with Google Calendar");
  });

  it("shows pending, error and needs-reauth states for a selected event", async () => {
    mocks.loadDatesEventGoogleContext.mockResolvedValue(
      googleContext({
        connection: CONNECTION,
        sync: {
          selected: true,
          calendarId: "primary",
          calendarSummary: null,
          googleEventId: null,
          status: "pending",
          lastError: null,
          lastSyncedAt: null,
        },
      }),
    );
    const pending = await render();
    expect(pending).toContain('data-google-event-card="true"');
    expect(pending).toContain("Waiting for the next Google Calendar sync.");

    mocks.loadDatesEventGoogleContext.mockResolvedValue(
      googleContext({
        connection: CONNECTION,
        sync: {
          selected: true,
          calendarId: "primary",
          calendarSummary: null,
          googleEventId: null,
          status: "error",
          lastError: "google_error_500",
          lastSyncedAt: null,
        },
      }),
    );
    const failed = await render();
    expect(failed).toContain("google_error_500");

    mocks.loadDatesEventGoogleContext.mockResolvedValue(
      googleContext({
        connection: { ...CONNECTION, status: "needs_reauth" },
        sync: {
          selected: true,
          calendarId: "primary",
          calendarSummary: null,
          googleEventId: "google-1",
          status: "needs_reauth",
          lastError: "reauth_required",
          lastSyncedAt: null,
        },
      }),
    );
    const reauth = await render();
    expect(reauth).toContain(
      "Google access expired. Reconnect Google Calendar to keep syncing.",
    );
    expect(reauth).toContain("Reconnect Google Calendar");
    expect(reauth).toMatch(/<a(?=[^>]*app-dates-google-action)(?=[^>]*href="\/app\/dates\/google")[^>]*>[\s\S]*?Reconnect Google Calendar[\s\S]*?<\/a>/);
    expect(reauth).toContain('data-google-calendar-logo="true"');
    expect(reauth).toContain('role="alert"');
    expect(reauth).not.toContain("Change calendar");
  });

  it("shows the neutral unavailable message when Google Calendar is not configured", async () => {
    mocks.loadDatesEventGoogleContext.mockResolvedValue(
      googleContext({ configured: false }),
    );
    const html = await render();
    expect(html).toContain("Google Calendar is not available on this instance.");
    expect(html).not.toContain("Ask a super admin");
    expect(html).not.toContain("Open Google Calendar settings");
  });
});
