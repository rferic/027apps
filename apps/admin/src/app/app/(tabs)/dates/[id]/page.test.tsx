import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventView } from "@027apps/dates/service.js";
import { categoryStyleFor } from "@027apps/dates/catalogue.js";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadModuleIcon: vi.fn(),
  loadDatesEventDetail: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/dates", () => ({ loadDatesEventDetail: mocks.loadDatesEventDetail }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/components/app/dates/detail-actions", () => ({
  DatesDetailActions: (props: {
    eventId: string;
    editHref: string;
    isCreator: boolean;
    isParticipant: boolean;
    labels: { edit: string; delete: string; leave: string };
  }) =>
    `ACTIONS|creator=${props.isCreator}|participant=${props.isParticipant}|edit=${props.editHref}|event=${props.eventId}|${props.labels.edit}|${props.labels.delete}|${props.labels.leave}`,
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

async function render(user = USER): Promise<string> {
  mocks.requireAppSession.mockResolvedValue(user);
  return renderToStaticMarkup(
    await DateDetailPage({ params: Promise.resolve({ id: EVENT_ID }) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.loadModuleIcon.mockResolvedValue({ color: "fuchsia", svg: null });
  mocks.loadDatesEventDetail.mockResolvedValue({ event: event(), editorName: "Luis" });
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
      `ACTIONS|creator=true|participant=false|edit=/app/dates/${EVENT_ID}/edit|event=${EVENT_ID}|Edit|Delete event|Leave event`,
    );
    expect(mocks.loadDatesEventDetail).toHaveBeenCalledWith(USER, EVENT_ID);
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
        source: { moduleKey: "documents", recordId: "doc-42", field: "expires_on" },
        participants: [],
        reminders: [],
        notes: null,
      }),
      editorName: null,
    });

    const html = await render();

    expect(html).toContain("Passport");
    expect(html).toContain("Managed by Documents");
    expect(html).toContain("All day on Apr 12, 2026");
    expect(html).toContain("Reference: documents / doc-42 / expires_on");
    expect(html).toContain('href="/app/documents"');
    expect(html).toContain("Open Documents");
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
});
