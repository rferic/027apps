import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadModuleIcon: vi.fn(),
  loadAppModules: vi.fn(),
  loadRoutineFormContext: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/routines", () => ({ loadRoutineFormContext: mocks.loadRoutineFormContext }));
vi.mock("@/app/app/routines/actions", () => ({ createRoutineAction: vi.fn(async () => undefined) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import NewRoutinePage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadModuleIcon.mockResolvedValue({ color: "amber", svg: null });
  mocks.loadAppModules.mockResolvedValue([
    { key: "routines", name: "Routines", version: "1.0.0", state: "active", actions: [], color: "amber", iconSvg: null },
  ]);
  mocks.loadRoutineFormContext.mockResolvedValue({
    routine: null,
    candidates: [{ id: "u-2", displayName: "Luis" }],
    canManageParticipants: true,
    maxTimes: 12,
    defaultAlarmMode: "full_screen",
    today: "2026-12-28",
    timezone: "Europe/Madrid",
  });
});

describe("/app/routines/new", () => {
  it("renders the create form with times, weekdays, category, alarm and people", async () => {
    const html = renderToStaticMarkup(await NewRoutinePage());
    expect(html).toContain("New routine");
    expect(html).toContain("Create routine");
    expect(html).toContain('data-routine-form="true"');
    expect(html).toContain('name="times"');
    expect(html).toContain('name="weekdays"');
    expect(html).toContain('name="category"');
    expect(html).toContain('name="defaultAlarmMode"');
    expect(html).toContain('name="startDate" value="2026-12-28"');
    expect(html).toContain('role="combobox"');
  });

  it("returns 404 without module access", async () => {
    mocks.loadRoutineFormContext.mockResolvedValue(null);
    await expect(NewRoutinePage()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
