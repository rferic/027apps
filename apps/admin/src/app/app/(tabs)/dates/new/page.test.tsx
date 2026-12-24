import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadModuleIcon: vi.fn(),
  loadAppModules: vi.fn(),
  loadDatesCreateContext: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/dates", () => ({ loadDatesCreateContext: mocks.loadDatesCreateContext }));
vi.mock("@/app/app/dates/actions", () => ({
  createEventAction: vi.fn(),
  updateEventAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import NewDatePage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

function context() {
  return {
    settings: {
      tz: "Europe/Madrid",
      maxReminders: 5,
      defaultReminderValue: 1,
      defaultReminderUnit: "days" as const,
    },
    event: null,
    candidates: [
      { id: "u-1", displayName: "Ana" },
      { id: "u-2", displayName: "Luis" },
    ],
    isCreator: true,
  };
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
  mocks.loadDatesCreateContext.mockResolvedValue(context());
});

async function render(query?: { tab?: string; month?: string }): Promise<string> {
  return renderToStaticMarkup(
    await NewDatePage(query ? { searchParams: Promise.resolve(query) } : {}),
  );
}

describe("/app/dates/new", () => {
  it("renders the form with the three time shapes, reminders and accessible candidates", async () => {
    const html = await render();

    expect(html).toContain("New event");
    expect(html).toContain('href="/app/dates"');
    expect(html).toContain('name="kind"');
    expect(html).toContain('name="title"');
    expect(html).toContain('name="timeShape"');
    expect(html).toContain('value="all_day"');
    expect(html).toContain('value="timed"');
    expect(html).toContain('value="range"');
    expect(html).toContain('name="startsOn"');
    expect(html).toContain('name="endsOn"');
    expect(html).toContain('name="reminder_value"');
    expect(html).toContain('name="participant_free"');
    expect(html).toContain('role="combobox"');
    expect(html).toContain('placeholder="Search people…"');
    expect(html).toContain("People with access");
    expect(html).toContain("Add guest");
    expect(html).not.toContain('name="participant_user"');
    expect(html).toContain("Create event");
    expect(html).not.toContain('name="event"');
    expect(mocks.loadDatesCreateContext).toHaveBeenCalledWith(USER);
  });

  it("preserves the list context in back, cancel and hidden context fields", async () => {
    const html = await render({ tab: "calendar", month: "2026-04" });
    expect(html).toContain('href="/app/dates?tab=calendar&amp;month=2026-04"');
    expect(html).toContain('name="return_tab" value="calendar"');
    expect(html).toContain('name="return_month" value="2026-04"');
  });

  it("answers a readable 404 without module access", async () => {
    mocks.loadDatesCreateContext.mockResolvedValue(null);
    await expect(NewDatePage()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("does not load the form without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));
    await expect(NewDatePage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.loadDatesCreateContext).not.toHaveBeenCalled();
  });
});
