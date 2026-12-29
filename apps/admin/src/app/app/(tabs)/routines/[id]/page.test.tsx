import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryEntryView, RoutineDetailView } from "@027apps/routines/service.js";

const OWNER = "u-1";
const PARTICIPANT = "u-2";
const ROUTINE_ID = "11111111-1111-4111-8111-111111111111";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadModuleIcon: vi.fn(),
  loadAppModules: vi.fn(),
  loadRoutineDetail: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/routines", () => ({ loadRoutineDetail: mocks.loadRoutineDetail }));
vi.mock("@/app/app/routines/actions", () => ({
  correctOccurrenceAction: vi.fn(async () => undefined),
  deleteRoutineAction: vi.fn(async () => undefined),
  leaveRoutineAction: vi.fn(async () => undefined),
  pauseRoutineAction: vi.fn(async () => undefined),
  resumeRoutineAction: vi.fn(async () => undefined),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import RoutineDetailPage from "./page";

const USER = {
  id: OWNER,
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
    times: ["09:00", "21:00"],
    weekdays: [1, 2, 3, 4, 5, 6, 7],
    startDate: "2026-12-01",
    endDate: null,
    tz: "Europe/Madrid",
    defaultAlarmMode: "full_screen",
    soundEnabled: true,
    vibrateEnabled: true,
    notes: "After food",
    pausedAt: null,
    state: "active",
    participants: [
      { userId: OWNER, displayName: "Ana", isCreator: true, alarmMode: "inherit", courtesyPush: true },
      { userId: PARTICIPANT, displayName: "Luis", isCreator: false, alarmMode: "inherit", courtesyPush: true },
    ],
    myPreference: { alarmMode: "inherit", courtesyPush: true },
    createdBy: OWNER,
    lastEditedBy: OWNER,
    lastEditedAt: "2026-12-28T08:00:00.000Z",
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-28T08:00:00.000Z",
    nextOccurrence: null,
    today: { total: 2, done: 1, skipped: 0, missed: 0, pending: 1 },
    ...overrides,
  };
}

function history(overrides: Partial<HistoryEntryView> = {}): HistoryEntryView {
  return {
    id: "h-1",
    routine_id: ROUTINE_ID,
    occurrence_id: "occ-1",
    occurrence_date: "2026-12-28",
    scheduled_time: "09:00",
    from_state: null,
    to_state: "done",
    actor_id: PARTICIPANT,
    actor_name: "Luis",
    source: "manual",
    note: null,
    created_at: "2026-12-28T08:05:00.000Z",
    ...overrides,
  };
}

async function render(
  user = USER,
  query: Record<string, string> = {},
  detail: { routine: RoutineDetailView; history: HistoryEntryView[]; timezone: string; settings: Record<string, unknown> } | null = {
    routine: routine(),
    history: [history()],
    timezone: "Europe/Madrid",
    settings: {
      defaultAlarmMode: "full_screen",
      snoozeMinutes: 10,
      snoozeMax: 3,
      missedAfterMinutes: 60,
      maxTimesPerRoutine: 12,
    },
  },
): Promise<string> {
  mocks.requireAppSession.mockResolvedValue(user);
  mocks.loadRoutineDetail.mockResolvedValue(detail);
  return renderToStaticMarkup(
    await RoutineDetailPage({
      params: Promise.resolve({ id: ROUTINE_ID }),
      searchParams: Promise.resolve(query),
    }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.loadModuleIcon.mockResolvedValue({ color: "amber", svg: null });
  mocks.loadAppModules.mockResolvedValue([
    { key: "routines", name: "Routines", version: "1.0.0", state: "active", actions: [], color: "amber", iconSvg: null },
  ]);
});

describe("/app/routines/[id]", () => {
  it("shows the routine, its meta, history and creator actions", async () => {
    const html = await render();
    expect(html).toContain("Baby medicine");
    expect(html).toContain("Baby &amp; care");
    expect(html).toContain("After food");
    expect(html).toContain("Ana, Luis");
    expect(html).toContain("History");
    expect(html).toContain("Pending → Done");
    expect(html).toContain("Luis");
    expect(html).toContain("Correct to Not done");
    expect(html).toContain('href="/app/routines/11111111-1111-4111-8111-111111111111/edit"');
    expect(html).toContain("Pause");
    expect(html).toContain("Delete routine");
    expect(html).toContain('data-code="owner_cannot_leave"');
    expect(html).toContain('aria-disabled="true"');
  });

  it("lets a participant leave and hides the creator's warning", async () => {
    const html = await render(
      { ...USER, id: PARTICIPANT },
      {},
      {
        routine: routine(),
        history: [history()],
        timezone: "Europe/Madrid",
        settings: {
          defaultAlarmMode: "full_screen",
          snoozeMinutes: 10,
          snoozeMax: 3,
          missedAfterMinutes: 60,
          maxTimesPerRoutine: 12,
        },
      },
    );
    expect(html).not.toContain('data-code="owner_cannot_leave"');
    expect(html).toContain('name="return_to" value="/app/routines"');
  });

  it("confirms a correction from the history with an optional note", async () => {
    const html = await render(USER, {
      correct: "skipped",
      date: "2026-12-28",
      time: "09:00",
    });
    expect(html).toContain('data-correction-form="true"');
    expect(html).toContain("It was marked as Done; mark it as Not done?");
    expect(html).toContain('name="note"');
  });

  it("returns 404 when the routine is unknown or foreign", async () => {
    await expect(render(USER, {}, null)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("resumes a paused routine", async () => {
    const html = await render(USER, {}, {
      routine: routine({ pausedAt: "2026-12-27T10:00:00.000Z", state: "paused" }),
      history: [],
      timezone: "Europe/Madrid",
      settings: {
        defaultAlarmMode: "full_screen",
        snoozeMinutes: 10,
        snoozeMax: 3,
        missedAfterMinutes: 60,
        maxTimesPerRoutine: 12,
      },
    });
    expect(html).toContain("Resume");
    expect(html).toContain("No history yet.");
  });
});
