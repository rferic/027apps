import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import type {
  HistoryEntryView,
  OccurrenceView,
  RoutineDetailView,
} from "@027apps/routines/service.js";

const OWNER = "33333333-3333-4333-8333-333333333333";
const PARTICIPANT = "44444444-4444-4444-8444-444444444444";
const ROUTINE_ID = "11111111-1111-4111-8111-111111111111";

const mocks = vi.hoisted(() => ({
  repo: {} as Record<string, unknown>,
  todayOccurrences: vi.fn(),
  getRoutineDetail: vi.fn(),
  routineHistory: vi.fn(),
  participantCandidates: vi.fn(),
  listRoutines: vi.fn(),
}));

vi.mock("@027apps/routines/service.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@027apps/routines/service.js")>();
  return {
    ...actual,
    createPostgresRoutinesRepository: () => mocks.repo,
    todayOccurrences: mocks.todayOccurrences,
    getRoutineDetail: mocks.getRoutineDetail,
    routineHistory: mocks.routineHistory,
    participantCandidates: mocks.participantCandidates,
    listRoutines: mocks.listRoutines,
  };
});

import RoutinesTodayPage from "@027apps/routines/admin/today/page";
import RoutinesAllPage from "@027apps/routines/admin/all/page";

const actions = {
  create: vi.fn(async () => undefined),
  update: vi.fn(async () => undefined),
  remove: vi.fn(async () => undefined),
  leave: vi.fn(async () => undefined),
  pause: vi.fn(async () => undefined),
  resume: vi.fn(async () => undefined),
  resolve: vi.fn(async () => undefined),
  correct: vi.fn(async () => undefined),
  snooze: vi.fn(async () => undefined),
  dismiss: vi.fn(async () => undefined),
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
    weekdays: [1, 2, 3, 4, 5],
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
      {
        userId: OWNER,
        displayName: "Ana",
        isCreator: true,
        alarmMode: "inherit",
        courtesyPush: true,
      },
      {
        userId: PARTICIPANT,
        displayName: "Luis",
        isCreator: false,
        alarmMode: "inherit",
        courtesyPush: true,
      },
    ],
    myPreference: { alarmMode: "inherit", courtesyPush: true },
    createdBy: OWNER,
    lastEditedBy: OWNER,
    lastEditedAt: "2026-12-28T08:00:00.000Z",
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-28T08:00:00.000Z",
    nextOccurrence: { date: "2026-12-28", time: "21:00", scheduledAt: "2026-12-28T20:00:00.000Z" },
    today: { total: 2, done: 1, skipped: 0, missed: 0, pending: 1 },
    ...overrides,
  };
}

function historyEntry(overrides: Partial<HistoryEntryView> = {}): HistoryEntryView {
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

function context(
  userId = OWNER,
  searchParams: Record<string, string | string[] | undefined> = {},
): ModulePageContext {
  return {
    moduleKey: "routines",
    caller: { kind: "session", userId, role: "user" },
    db: {
      query: vi.fn(async () => ({ rows: [{ display_name: "Ana" }] })),
    } as unknown as ModulePageContext["db"],
    locale: "en",
    messages: {},
    searchParams,
  };
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    if (typeof mock === "function" && "mockReset" in mock) mock.mockReset();
  }
  mocks.repo = {
    readSettings: vi.fn(async () => ({
      defaultAlarmMode: "full_screen",
      snoozeMinutes: 10,
      snoozeMax: 3,
      missedAfterMinutes: 60,
      maxTimesPerRoutine: 12,
    })),
    profileTimezone: vi.fn(async () => "Europe/Madrid"),
    instanceTimezone: vi.fn(async () => "Europe/Madrid"),
  };
  mocks.todayOccurrences.mockResolvedValue({ date: "2026-12-28", occurrences: [] });
  mocks.getRoutineDetail.mockResolvedValue(routine());
  mocks.routineHistory.mockResolvedValue({
    history: [historyEntry()],
    nextCursor: null,
  });
  mocks.participantCandidates.mockResolvedValue({
    candidates: [{ id: PARTICIPANT, displayName: "Luis" }],
  });
  mocks.listRoutines.mockResolvedValue([routine()]);
});

describe("Routines Today panel page", () => {
  it("renders the summary, sections, category chip and take actions", async () => {
    mocks.todayOccurrences.mockResolvedValue({
      date: "2026-12-28",
      occurrences: [
        occurrence({
          time: "08:00",
          scheduled_at: "2026-12-28T07:00:00.000Z",
          state: "done",
          resolved_by: PARTICIPANT,
          resolved_by_name: "Luis",
          resolved_at: "2026-12-28T07:02:00.000Z",
          occurrence_id: "occ-1",
        }),
        occurrence({
          routine_id: "55555555-5555-4555-8555-555555555555",
          title: "Morning walk",
          category: "exercise",
          time: "08:00",
          scheduled_at: "2020-01-01T07:00:00.000Z",
        }),
        occurrence({
          routine_id: "22222222-2222-4222-8222-222222222222",
          title: "Laundry",
          category: "home",
          time: "21:00",
          scheduled_at: "2099-01-01T20:00:00.000Z",
        }),
        occurrence({
          routine_id: "44444444-4444-4444-8444-444444444445",
          title: "Walk dog",
          category: "pets",
          time: "07:00",
          scheduled_at: "2026-12-28T06:00:00.000Z",
          state: "missed",
          resolved_at: "2026-12-28T07:00:00.000Z",
        }),
      ],
    });
    const html = renderToStaticMarkup(
      await RoutinesTodayPage({ context: context(), actions }),
    );

    expect(html).toContain("Today");
    expect(html).toContain("New routine");
    expect(html).toContain('href="/panel/routines/all"');
    expect(html).toContain("1 of 4 done");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain("Now");
    expect(html).toContain("Morning walk");
    expect(html).toContain("Later");
    expect(html).toContain("Missed");
    expect(html).toContain("Done");
    expect(html).toContain("Vitamin D");
    expect(html).toContain('data-category-color="sky"');
    expect(html).toContain('data-category-icon="pill"');
    expect(html).toContain("Marked by Luis at");
    expect(html).toContain("Mark done");
    expect(html).toContain("Not done");
    expect(html).toContain("Snooze");
    expect(html).toContain("Dismiss");
    expect(html).toContain("Correct to");
    // The closed take shows who closed it and no direct mark buttons.
    const closedStart = html.indexOf('data-occurrence-state="done"');
    const closed = html.slice(closedStart, html.indexOf("</article>", closedStart));
    expect(closed).toContain("Marked by Luis");
    expect(closed).not.toContain(">Mark done<");
    expect(html).toContain("Snoozes: 0 of 3");
  });

  it("asks for explicit confirmation, with an optional note, before correcting a take", async () => {
    mocks.todayOccurrences.mockResolvedValue({
      date: "2026-12-28",
      occurrences: [
        occurrence({
          state: "done",
          resolved_by: OWNER,
          resolved_by_name: "Ana",
          resolved_at: "2026-12-28T08:05:00.000Z",
          occurrence_id: "occ-1",
        }),
      ],
    });
    const html = renderToStaticMarkup(
      await RoutinesTodayPage({
        context: context(OWNER, {
          routine: ROUTINE_ID,
          correct: "skipped",
          date: "2026-12-28",
          time: "09:00",
        }),
        actions,
      }),
    );
    expect(html).toContain('data-correction-form="true"');
    expect(html).toContain("It was marked as Done; mark it as Not done?");
    expect(html).toContain('name="note"');
    expect(html).toContain('name="state" value="skipped"');
    expect(html).toContain("Save correction");
  });

  it("renders the routine detail with history, pause and delete for the creator", async () => {
    const html = renderToStaticMarkup(
      await RoutinesTodayPage({
        context: context(OWNER, { routine: ROUTINE_ID }),
        actions,
      }),
    );
    expect(html).toContain("Baby medicine");
    expect(html).toContain("Pause");
    expect(html).toContain("Delete routine");
    expect(html).toContain("Edit");
    expect(html).toContain("History");
    expect(html).toContain("Luis");
    expect(html).toContain("Pending → Done");
    expect(html).toContain("Ana, Luis");
    expect(html).toContain('data-code="owner_cannot_leave"');
    expect(html).not.toContain("Only the creator can manage participants.");
  });

  it("lets a participant leave and never shows participant controls outside the creator", async () => {
    const detail = renderToStaticMarkup(
      await RoutinesTodayPage({
        context: context(PARTICIPANT, { routine: ROUTINE_ID }),
        actions,
      }),
    );
    expect(detail).toContain("Leave routine");
    expect(detail).toContain("Only the creator can manage participants.");
    expect(detail).not.toContain('data-code="owner_cannot_leave"');

    const edit = renderToStaticMarkup(
      await RoutinesTodayPage({
        context: context(PARTICIPANT, { routine: ROUTINE_ID, edit: "1" }),
        actions,
      }),
    );
    expect(edit).toContain('data-routine-form="true"');
    expect(edit).not.toContain('role="combobox"');
    expect(edit).toContain("Only the creator can manage participants.");
    expect(mocks.participantCandidates).not.toHaveBeenCalled();
  });

  it("shows the creator's participant picker and the full edit form", async () => {
    const html = renderToStaticMarkup(
      await RoutinesTodayPage({
        context: context(OWNER, { routine: ROUTINE_ID, edit: "1" }),
        actions,
      }),
    );
    expect(html).toContain('role="combobox"');
    expect(html).toContain('name="participant_user"');
    expect(html).toContain('name="times"');
    expect(html).toContain('name="weekdays"');
    expect(html).toContain('name="category"');
    expect(html).toContain('name="endDate"');
    expect(html).toContain('name="myAlarmMode"');
    expect(html).toContain("Save routine");
    expect(mocks.participantCandidates).toHaveBeenCalledWith(
      expect.anything(),
      OWNER,
      {},
    );
  });

  it("opens the new-routine form with the create action", async () => {
    const html = renderToStaticMarkup(
      await RoutinesTodayPage({
        context: context(OWNER, { new: "1" }),
        actions,
      }),
    );
    expect(html).toContain("New routine");
    expect(html).toContain("Create routine");
    expect(html).toContain('role="combobox"');
    expect(html).toContain('name="startDate"');
    expect(html).toContain('name="soundEnabled"');
  });

  it("explains when the caller has no access to the module", async () => {
    const { RoutinesDomainError } = await import("@027apps/routines/domain/errors.js");
    mocks.todayOccurrences.mockRejectedValue(
      new RoutinesDomainError("insufficient_scope", "no access"),
    );
    const html = renderToStaticMarkup(
      await RoutinesTodayPage({ context: context(), actions }),
    );
    expect(html).toContain('data-code="insufficient_scope"');
    expect(html).toContain("You do not have access to Routines.");
  });
});

describe("Routines All panel page", () => {
  function routineFixture(): RoutineDetailView[] {
    return [
      routine(),
      routine({
        id: "22222222-2222-4222-8222-222222222222",
        title: "Laundry",
        pausedAt: "2026-12-20T10:00:00.000Z",
        state: "paused",
      }),
      routine({
        id: "33333333-3333-4333-8333-333333333334",
        title: "Old pills",
        endDate: "2026-11-30",
        state: "finished",
      }),
    ];
  }

  it("lists active routines by default with pause, edit, delete and detail links", async () => {
    mocks.listRoutines.mockResolvedValue(routineFixture());
    const html = renderToStaticMarkup(
      await RoutinesAllPage({ context: context(), actions }),
    );
    expect(html).toContain("All routines");
    expect(html).toContain("Baby medicine");
    expect(html).toContain(`href="/panel/routines?routine=${ROUTINE_ID}"`);
    expect(html).toContain("Pause");
    expect(html).toContain("Delete");
    expect(html).not.toContain("Laundry");
    expect(html).not.toContain("Old pills");
  });

  it("filters by state and search query", async () => {
    mocks.listRoutines.mockResolvedValue(routineFixture());
    const paused = renderToStaticMarkup(
      await RoutinesAllPage({ context: context(OWNER, { state: "paused" }), actions }),
    );
    expect(paused).toContain("Laundry");
    expect(paused).toContain("Resume");
    expect(paused).not.toContain("Baby medicine");

    const all = renderToStaticMarkup(
      await RoutinesAllPage({ context: context(OWNER, { state: "all", q: "old" }), actions }),
    );
    expect(all).toContain("Old pills");
    expect(all).not.toContain("Laundry");
  });
});
