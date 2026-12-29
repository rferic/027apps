import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OccurrenceView, RoutineDetailView } from "@027apps/routines/service.js";

const ROUTINE_ID = "11111111-1111-4111-8111-111111111111";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadModuleIcon: vi.fn(),
  loadAppModules: vi.fn(),
  loadRoutinesToday: vi.fn(),
  loadRoutinesList: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/icons", () => ({ loadModuleIcon: mocks.loadModuleIcon }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/routines", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/app/routines")>();
  return {
    ...actual,
    loadRoutinesToday: mocks.loadRoutinesToday,
    loadRoutinesList: mocks.loadRoutinesList,
  };
});
vi.mock("@/app/app/routines/actions", () => ({
  correctOccurrenceAction: vi.fn(async () => undefined),
  resolveOccurrenceAction: vi.fn(async () => undefined),
  snoozeOccurrenceAction: vi.fn(async () => undefined),
  dismissOccurrenceAction: vi.fn(async () => undefined),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import RoutinesPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

function occurrence(overrides: Partial<OccurrenceView> = {}): OccurrenceView {
  return {
    routine_id: ROUTINE_ID,
    title: "Vitamin D",
    category: "medication",
    date: "2026-12-28",
    time: "09:00",
    scheduled_at: "2026-12-28T08:00:00.000Z",
    state: "pending",
    occurrence_id: null,
    resolved_by: null,
    resolved_by_name: null,
    resolved_at: null,
    my: { snooze_count: 0, snoozed_until: null, dismissed_at: null },
    ...overrides,
  };
}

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
    notes: null,
    pausedAt: null,
    state: "active",
    participants: [],
    myPreference: { alarmMode: "inherit", courtesyPush: true },
    createdBy: USER.id,
    lastEditedBy: USER.id,
    lastEditedAt: null,
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-01T08:00:00.000Z",
    nextOccurrence: null,
    today: { total: 2, done: 1, skipped: 0, missed: 0, pending: 1 },
    ...overrides,
  };
}

function data(occurrences: OccurrenceView[]) {
  return {
    date: "2026-12-28",
    occurrences,
    timezone: "Europe/Madrid",
    settings: {
      defaultAlarmMode: "full_screen",
      snoozeMinutes: 10,
      snoozeMax: 3,
      missedAfterMinutes: 60,
      maxTimesPerRoutine: 12,
    },
    nowMs: Date.parse("2026-12-28T10:00:00.000Z"),
  };
}

async function render(query: Record<string, string> = {}): Promise<string> {
  return renderToStaticMarkup(
    await RoutinesPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadModuleIcon.mockResolvedValue({ color: "amber", svg: null });
  mocks.loadAppModules.mockResolvedValue([
    { key: "routines", name: "Routines", version: "1.0.0", state: "active", actions: [], color: "amber", iconSvg: null },
  ]);
  mocks.loadRoutinesToday.mockResolvedValue(data([]));
  mocks.loadRoutinesList.mockResolvedValue([]);
});

describe("/app/routines", () => {
  it("shows today's sections, progress, actions and the best-effort push notice", async () => {
    mocks.loadRoutinesToday.mockResolvedValue(
      data([
        occurrence({
          routine_id: "22222222-2222-4222-8222-222222222222",
          title: "Morning walk",
          category: "exercise",
          time: "08:00",
          scheduled_at: "2026-12-28T07:00:00.000Z",
        }),
        occurrence({
          state: "done",
          resolved_by: USER.id,
          resolved_by_name: "Ana",
          resolved_at: "2026-12-28T08:05:00.000Z",
          occurrence_id: "occ-1",
        }),
        occurrence({
          routine_id: "33333333-3333-4333-8333-333333333333",
          title: "Laundry",
          category: "home",
          time: "21:00",
          scheduled_at: "2026-12-28T20:00:00.000Z",
        }),
      ]),
    );

    const html = await render();

    expect(html).toContain("Routines");
    expect(html).toContain('href="/app/routines"');
    expect(html).toContain('href="/app/routines?tab=routines"');
    expect(html).toContain('href="/app/routines/new"');
    expect(html).toContain("1 of 3 done");
    expect(html).toContain("Now");
    expect(html).toContain("Later");
    expect(html).toContain("Done");
    expect(html).toContain("Morning walk");
    expect(html).toContain("Mark done");
    expect(html).toContain("Snooze");
    expect(html).toContain("Dismiss");
    expect(html).toContain("Marked by Ana at");
    expect(html).toContain("Medication &amp; health");
    expect(html).toContain('data-category-icon="pill"');
    expect(html).toContain('data-category-color="sky"');
    expect(html).toContain('data-routines-push-note="true"');
    expect(html).toContain("Notifications on this device are best-effort.");
    expect(html).toContain('href="/app/settings/notifications"');
  });

  it("highlights the routine opened by a push deep link", async () => {
    mocks.loadRoutinesToday.mockResolvedValue(
      data([occurrence({ ...occurrence(), routine_id: ROUTINE_ID })]),
    );
    const html = await render({ routine: ROUTINE_ID, date: "2026-12-28" });
    expect(html).toContain('data-highlight="true"');
    expect(mocks.loadRoutinesToday).toHaveBeenCalledWith(USER, "2026-12-28");
  });

  it("confirms a correction with its reason before applying it", async () => {
    mocks.loadRoutinesToday.mockResolvedValue(
      data([
        occurrence({
          state: "done",
          resolved_by_name: "Ana",
          resolved_at: "2026-12-28T08:05:00.000Z",
          occurrence_id: "occ-1",
        }),
      ]),
    );
    const html = await render({
      routine: ROUTINE_ID,
      correct: "skipped",
      date: "2026-12-28",
      time: "09:00",
    });
    expect(html).toContain('data-correction-form="true"');
    expect(html).toContain("It was marked as Done; mark it as Not done?");
    expect(html).toContain('name="note"');
  });

  it("lists the routines on the second tab and links each one to its detail", async () => {
    mocks.loadRoutinesList.mockResolvedValue([routine()]);
    const html = await render({ tab: "routines" });
    expect(html).toContain("Baby medicine");
    expect(html).toContain(`href="/app/routines/${ROUTINE_ID}"`);
    expect(html).not.toContain('data-routines-push-note="true"');
  });

  it("shows the empty routines state", async () => {
    const html = await render({ tab: "routines" });
    expect(html).toContain("No routines yet.");
  });

  it("returns 404 when the caller has no access to the module", async () => {
    mocks.loadRoutinesToday.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
