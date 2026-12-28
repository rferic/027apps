import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoutineDetailView } from "@027apps/routines/service.js";

const ROUTINE_ID = "11111111-1111-4111-8111-111111111111";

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
vi.mock("@/app/app/routines/actions", () => ({ updateRoutineAction: vi.fn(async () => undefined) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import EditRoutinePage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

function routine(overrides: Partial<RoutineDetailView> = {}): RoutineDetailView {
  return {
    id: ROUTINE_ID,
    title: "Baby medicine",
    category: "baby",
    times: ["09:00"],
    weekdays: [1, 2, 3],
    startDate: "2026-12-01",
    endDate: "2027-01-01",
    tz: "Europe/Madrid",
    defaultAlarmMode: "notification",
    soundEnabled: false,
    vibrateEnabled: true,
    notes: "After food",
    pausedAt: null,
    state: "active",
    participants: [
      { userId: "u-1", displayName: "Ana", isCreator: true, alarmMode: "inherit", courtesyPush: true },
      { userId: "u-2", displayName: "Luis", isCreator: false, alarmMode: "inherit", courtesyPush: true },
    ],
    myPreference: { alarmMode: "notification", courtesyPush: false },
    createdBy: "u-1",
    lastEditedBy: "u-1",
    lastEditedAt: "2026-12-28T08:00:00.000Z",
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-28T08:00:00.000Z",
    nextOccurrence: null,
    today: { total: 1, done: 0, skipped: 0, missed: 0, pending: 1 },
    ...overrides,
  };
}

function context(overrides: Record<string, unknown> = {}) {
  return {
    routine: routine(),
    candidates: [{ id: "u-2", displayName: "Luis" }],
    canManageParticipants: true,
    maxTimes: 12,
    defaultAlarmMode: "full_screen",
    today: "2026-12-28",
    timezone: "Europe/Madrid",
    ...overrides,
  };
}

async function render(query: Record<string, string> = {}): Promise<string> {
  return renderToStaticMarkup(
    await EditRoutinePage({
      params: Promise.resolve({ id: ROUTINE_ID }),
      searchParams: Promise.resolve(query),
    }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadModuleIcon.mockResolvedValue({ color: "amber", svg: null });
  mocks.loadAppModules.mockResolvedValue([
    { key: "routines", name: "Routines", version: "1.0.0", state: "active", actions: [], color: "amber", iconSvg: null },
  ]);
  mocks.loadRoutineFormContext.mockResolvedValue(context());
});

describe("/app/routines/[id]/edit", () => {
  it("prefills the routine and lets the creator manage participants", async () => {
    const html = await render();
    expect(html).toContain("Edit routine");
    expect(html).toContain("Save routine");
    expect(html).toContain('value="Baby medicine"');
    expect(html).toContain('value="notification" selected=""');
    expect(html).toContain('value="2027-01-01"');
    expect(html).toContain('role="combobox"');
    expect(html).toContain("Ana");
  });

  it("hides the participant controls for a non-creator", async () => {
    mocks.loadRoutineFormContext.mockResolvedValue(
      context({ candidates: [], canManageParticipants: false }),
    );
    const html = await render();
    expect(html).not.toContain('role="combobox"');
    expect(html).toContain("Only the creator can manage participants.");
  });

  it("shows the update error code from the URL", async () => {
    const html = await render({ error: "validation_failed" });
    expect(html).toContain('data-code="validation_failed"');
  });

  it("returns 404 when the routine is not accessible", async () => {
    mocks.loadRoutineFormContext.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
