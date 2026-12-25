import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventView } from "@027apps/dates/service.js";
import { categoryStyleFor } from "@027apps/dates/catalogue.js";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadModuleIcon: vi.fn(),
  loadAppModules: vi.fn(),
  loadDatesEditContext: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/dates", () => ({ loadDatesEditContext: mocks.loadDatesEditContext }));
vi.mock("@/app/app/dates/actions", () => ({
  createEventAction: vi.fn(),
  updateEventAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import EditDatePage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const EVENT_ID = "10000000-0000-4000-8000-000000000020";

function event(overrides: Partial<EventView> = {}): EventView {
  return {
    id: EVENT_ID,
    title: "Family trip",
    kind: "reminder",
    category: categoryStyleFor("reminder"),
    recurrence: "none",
    allDay: true,
    startsOn: "2026-04-29",
    endsOn: "2026-05-02",
    startsAt: "2026-04-29T07:00:00.000Z",
    endsAt: null,
    tz: "Europe/Madrid",
    notes: "Pack",
    reminders: [{ value: 2, unit: "days" }],
    participants: [{ id: "p1", displayName: "Luis", userId: "u-2", sortOrder: 0 }],
    source: null,
    created_by: USER.id,
    last_edited_by: USER.id,
    last_edited_at: "2026-12-20T10:00:00.000Z",
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

function context(overrides: {
  event?: EventView;
  isCreator?: boolean;
  candidates?: Array<{ id: string; displayName: string }>;
} = {}) {
  return {
    settings: {
      tz: "Europe/Madrid",
      maxReminders: 5,
      defaultReminderValue: 1,
      defaultReminderUnit: "days" as const,
    },
    event: overrides.event ?? event(),
    candidates: overrides.candidates ?? [
      { id: "u-1", displayName: "Ana" },
      { id: "u-2", displayName: "Luis" },
    ],
    isCreator: overrides.isCreator ?? true,
  };
}

async function render(
  id = EVENT_ID,
  query: { tab?: string; month?: string } | undefined = undefined,
): Promise<string> {
  return renderToStaticMarkup(
    await EditDatePage({
      params: Promise.resolve({ id }),
      ...(query ? { searchParams: Promise.resolve(query) } : {}),
    }),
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
      version: "1.2.0",
      state: "active",
      actions: [],
      color: "fuchsia",
      iconSvg: null,
    },
  ]);
  mocks.loadDatesEditContext.mockResolvedValue(context());
});

describe("/app/dates/[id]/edit", () => {
  it("prefills the event and its creator participant selector", async () => {
    const html = await render();

    expect(html).toContain("Edit event");
    expect(html).toContain(`href="/app/dates/${EVENT_ID}"`);
    expect(html).toContain('name="event"');
    expect(html).toContain(`value="${EVENT_ID}"`);
    expect(html).toContain('value="Family trip"');
    expect(html).toContain('value="2026-04-29"');
    expect(html).toContain('value="2026-05-02"');
    expect(html).toContain('value="2"');
    expect(html).toContain("Pack");
    expect(html).toContain('name="timeShape"');
    expect(html).toContain('name="participant_user"');
    expect(html).toMatch(/name="participant_user" value="u-2"/);
    expect(html).toContain("Luis");
    expect(html).toContain("Save event");
    expect(html).toContain('name="kind"');
    expect(html).toMatch(/name="kind" checked="" value="reminder"/);
    expect(html).toContain('value="trip"');
    expect(html).toContain('value="paperwork"');
    expect(mocks.loadDatesEditContext).toHaveBeenCalledWith(USER, EVENT_ID);
  });

  it("preserves the list context in back, cancel and hidden context fields", async () => {
    const html = await render(EVENT_ID, { tab: "calendar", month: "2026-04" });
    expect(html).toContain(
      `href="/app/dates/${EVENT_ID}?tab=calendar&amp;month=2026-04"`,
    );
    expect(html).toContain('name="return_tab" value="calendar"');
    expect(html).toContain('name="return_month" value="2026-04"');
  });

  it("locks the date of a source and hides participant controls from a non-creator", async () => {
    mocks.loadDatesEditContext.mockResolvedValue(
      context({
        event: event({
          title: "Passport",
          kind: "source",
          allDay: true,
          startsOn: "2026-04-12",
          endsOn: null,
          source: { moduleKey: "papers", recordId: "doc-42", field: "expires_on" },
          created_by: "u-9",
        }),
        isCreator: false,
        candidates: [],
      }),
    );

    const html = await render();

    expect(html).toContain("Passport");
    expect(html).toContain("All day on Apr 12, 2026");
    expect(html).toContain("Managed by Papers");
    expect(html).toContain("Reference: papers / doc-42 / expires_on");
    expect(html).toContain('href="/app/papers"');
    expect(html).toContain('name="title"');
    expect(html).toContain('name="reminder_value"');
    expect(html).not.toContain('name="timeShape"');
    expect(html).not.toContain('name="startsOn"');
    expect(html).not.toContain('name="startsDate"');
    expect(html).not.toContain('name="participant_user"');
    expect(html).toContain("Luis");
    expect(html).toContain("Only the creator can manage participants.");
  });

  it("answers a readable 404 for an unknown event or a malformed id", async () => {
    mocks.loadDatesEditContext.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");

    mocks.loadDatesEditContext.mockClear();
    mocks.requireAppSession.mockResolvedValue(USER);
    await expect(render("not-a-uuid")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadDatesEditContext).not.toHaveBeenCalled();
  });

  it("does not load the event without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.loadDatesEditContext).not.toHaveBeenCalled();
  });
});
