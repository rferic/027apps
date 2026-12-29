import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoutinesDomainError } from "@027apps/routines/domain/errors.js";
import type { RoutineDetailView } from "@027apps/routines/service.js";

const mocks = vi.hoisted(() => ({
  moduleScopesForCaller: vi.fn(),
  getInfra: vi.fn(),
  routinesRepositoryFromDb: vi.fn(),
  todayOccurrences: vi.fn(),
  listRoutines: vi.fn(),
  getRoutineDetail: vi.fn(),
  routineHistory: vi.fn(),
  participantCandidates: vi.fn(),
}));

vi.mock("@027apps/core/modules/service.js", () => ({
  moduleScopesForCaller: mocks.moduleScopesForCaller,
}));
vi.mock("@/lib/api/door", () => ({ getInfra: mocks.getInfra }));
vi.mock("@/lib/routines", () => ({ routinesRepositoryFromDb: mocks.routinesRepositoryFromDb }));
vi.mock("@027apps/routines/service.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@027apps/routines/service.js")>();
  return {
    ...actual,
    todayOccurrences: mocks.todayOccurrences,
    listRoutines: mocks.listRoutines,
    getRoutineDetail: mocks.getRoutineDetail,
    routineHistory: mocks.routineHistory,
    participantCandidates: mocks.participantCandidates,
  };
});

import {
  hasRoutinesAccess,
  loadRoutineDetail,
  loadRoutineFormContext,
  loadRoutinesList,
  loadRoutinesToday,
  resolveTodayDate,
} from "./routines";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const ROUTINE_ID = "11111111-1111-4111-8111-111111111111";
const SETTINGS = {
  defaultAlarmMode: "full_screen",
  snoozeMinutes: 10,
  snoozeMax: 3,
  missedAfterMinutes: 60,
  maxTimesPerRoutine: 12,
};

function routine(overrides: Partial<RoutineDetailView> = {}): RoutineDetailView {
  return {
    id: ROUTINE_ID,
    title: "Baby medicine",
    category: "baby",
    times: ["09:00"],
    weekdays: [1],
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
    today: { total: 1, done: 0, skipped: 0, missed: 0, pending: 1 },
    ...overrides,
  };
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.moduleScopesForCaller.mockResolvedValue(["routines:read", "routines:read_write"]);
  mocks.getInfra.mockResolvedValue({ settingsDeps: { db: {} } });
  mocks.routinesRepositoryFromDb.mockReturnValue({
    readSettings: vi.fn(async () => SETTINGS),
    profileTimezone: vi.fn(async () => "Europe/Madrid"),
    instanceTimezone: vi.fn(async () => "UTC"),
  });
  mocks.todayOccurrences.mockResolvedValue({ date: "2026-12-28", occurrences: [] });
  mocks.listRoutines.mockResolvedValue([routine()]);
  mocks.getRoutineDetail.mockResolvedValue(routine());
  mocks.routineHistory.mockResolvedValue({ history: [], nextCursor: null });
  mocks.participantCandidates.mockResolvedValue({ candidates: [{ id: "u-2", displayName: "Luis" }] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("routines access", () => {
  it("asks the module scopes for the caller's session", async () => {
    await expect(hasRoutinesAccess(USER)).resolves.toBe(true);
    expect(mocks.moduleScopesForCaller).toHaveBeenCalledWith(
      expect.objectContaining({ db: {} }),
      { kind: "session", userId: "u-1", role: "user" },
      "routines",
    );
    mocks.moduleScopesForCaller.mockResolvedValue(null);
    await expect(hasRoutinesAccess(USER)).resolves.toBe(false);
  });

  it("accepts only real calendar dates from the query", () => {
    expect(resolveTodayDate("2026-12-28")).toBe("2026-12-28");
    expect(resolveTodayDate("2026-02-31")).toBeUndefined();
    expect(resolveTodayDate("2026-13-01")).toBeUndefined();
    expect(resolveTodayDate("../x")).toBeUndefined();
    expect(resolveTodayDate(undefined)).toBeUndefined();
  });
});

describe("routines data loaders", () => {
  it("returns null without access before reading anything", async () => {
    mocks.moduleScopesForCaller.mockResolvedValue(null);
    await expect(loadRoutinesToday(USER)).resolves.toBeNull();
    await expect(loadRoutinesList(USER)).resolves.toBeNull();
    await expect(loadRoutineDetail(USER, ROUTINE_ID)).resolves.toBeNull();
    await expect(loadRoutineFormContext(USER)).resolves.toBeNull();
    expect(mocks.todayOccurrences).not.toHaveBeenCalled();
  });

  it("loads today's takes with settings, the caller's zone and the request clock", async () => {
    const result = await loadRoutinesToday(USER, "2026-12-28");
    expect(result).toMatchObject({
      date: "2026-12-28",
      occurrences: [],
      timezone: "Europe/Madrid",
      settings: SETTINGS,
    });
    expect(typeof result?.nowMs).toBe("number");
    expect(mocks.todayOccurrences).toHaveBeenCalledWith(expect.anything(), USER.id, {
      date: "2026-12-28",
    });
    await loadRoutinesToday(USER, "not-a-date");
    expect(mocks.todayOccurrences).toHaveBeenLastCalledWith(expect.anything(), USER.id, {});
  });

  it("loads a routine detail with its history and hides not-found as null", async () => {
    const detail = await loadRoutineDetail(USER, ROUTINE_ID);
    expect(detail).toMatchObject({ routine: { id: ROUTINE_ID }, history: [] });
    mocks.getRoutineDetail.mockRejectedValue(new RoutinesDomainError("not_found", "gone"));
    await expect(loadRoutineDetail(USER, ROUTINE_ID)).resolves.toBeNull();
    mocks.getRoutineDetail.mockRejectedValue(new Error("boom"));
    await expect(loadRoutineDetail(USER, ROUTINE_ID)).rejects.toThrow("boom");
  });

  it("gives candidates only to the creator on edit and to everyone on create", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-28T10:00:00.000Z"));

    const creator = await loadRoutineFormContext(USER, ROUTINE_ID);
    expect(creator?.canManageParticipants).toBe(true);
    expect(creator?.candidates).toHaveLength(1);
    expect(creator?.today).toBe("2026-12-28");

    mocks.participantCandidates.mockClear();
    mocks.getRoutineDetail.mockResolvedValue(routine({ createdBy: "u-9" }));
    const member = await loadRoutineFormContext(USER, ROUTINE_ID);
    expect(member?.canManageParticipants).toBe(false);
    expect(member?.candidates).toEqual([]);
    expect(mocks.participantCandidates).not.toHaveBeenCalled();

    const created = await loadRoutineFormContext(USER);
    expect(created?.routine).toBeNull();
    expect(created?.canManageParticipants).toBe(true);
    expect(mocks.participantCandidates).toHaveBeenCalled();
  });
});
