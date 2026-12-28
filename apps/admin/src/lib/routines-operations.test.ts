import { beforeEach, describe, expect, it, vi } from "vitest";
import { RoutinesDomainError } from "@027apps/routines/domain/errors.js";
import type { RoutineDetailView } from "@027apps/routines/service.js";

const mocks = vi.hoisted(() => ({
  addParticipantCase: vi.fn(),
  correctOccurrenceCase: vi.fn(),
  createRoutineCase: vi.fn(),
  dismissOccurrenceCase: vi.fn(),
  getRoutineCase: vi.fn(),
  participantCandidatesCase: vi.fn(),
  removeParticipantCase: vi.fn(),
  resolveOccurrenceCase: vi.fn(),
  setPreferencesCase: vi.fn(),
  snoozeOccurrenceCase: vi.fn(),
  updateRoutineCase: vi.fn(),
}));

vi.mock("@/lib/routines-cases", () => mocks);

import {
  correctOccurrenceFromForm,
  createRoutineFromForm,
  dismissOccurrenceFromForm,
  resolveOccurrenceFromForm,
  snoozeOccurrenceFromForm,
  updateRoutineFromForm,
} from "./routines-operations";

const OWNER = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";
const THIRD = "55555555-5555-4555-8555-555555555555";
const ROUTINE_ID = "11111111-1111-4111-8111-111111111111";
const DEPS = { db: {} as never, routines: {} as never };

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) for (const item of value) data.append(key, item);
    else data.set(key, value);
  }
  return data;
}

function routine(overrides: Partial<RoutineDetailView> = {}): RoutineDetailView {
  return {
    id: ROUTINE_ID,
    title: "Baby medicine",
    category: "baby",
    times: ["09:00"],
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
    participants: [
      { userId: OWNER, displayName: "Ana", isCreator: true, alarmMode: "inherit", courtesyPush: true },
      { userId: OTHER, displayName: "Luis", isCreator: false, alarmMode: "inherit", courtesyPush: true },
    ],
    myPreference: { alarmMode: "inherit", courtesyPush: true },
    createdBy: OWNER,
    lastEditedBy: OWNER,
    lastEditedAt: "2026-12-28T08:00:00.000Z",
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-28T08:00:00.000Z",
    nextOccurrence: null,
    today: { total: 1, done: 0, skipped: 0, missed: 0, pending: 1 },
    ...overrides,
  };
}

const validCreate = {
  title: "Baby medicine",
  times: ["09:00", "21:00"],
  weekdays_form: "1",
  weekdays: ["1", "2"],
  startDate: "2026-12-28",
  category: "baby",
};

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.createRoutineCase.mockResolvedValue({ routine: routine() });
  mocks.updateRoutineCase.mockResolvedValue({ routine: routine() });
  mocks.getRoutineCase.mockResolvedValue({ routine: routine() });
  mocks.participantCandidatesCase.mockResolvedValue({
    candidates: [
      { id: OTHER, displayName: "Luis" },
      { id: THIRD, displayName: "Marta" },
    ],
  });
  mocks.addParticipantCase.mockResolvedValue({ routine: routine() });
  mocks.removeParticipantCase.mockResolvedValue({ routine: routine() });
  mocks.setPreferencesCase.mockResolvedValue({ routine: routine() });
  mocks.resolveOccurrenceCase.mockResolvedValue({ occurrence: {} });
  mocks.correctOccurrenceCase.mockResolvedValue({ occurrence: {} });
  mocks.snoozeOccurrenceCase.mockResolvedValue({ occurrence: {}, my: {}, remaining: 2 });
  mocks.dismissOccurrenceCase.mockResolvedValue({ occurrence: {}, my: {} });
});

describe("createRoutineFromForm", () => {
  it("creates the routine and adds only selected people with module access", async () => {
    const result = await createRoutineFromForm(
      DEPS,
      OWNER,
      form({ ...validCreate, participants_form: "1", participant_user: [OWNER, OTHER] }),
    );
    expect(result.ok).toBe(true);
    expect(mocks.createRoutineCase).toHaveBeenCalledWith(
      DEPS,
      expect.objectContaining({
        userId: OWNER,
        body: expect.objectContaining({ title: "Baby medicine", times: ["09:00", "21:00"] }),
      }),
    );
    expect(mocks.addParticipantCase).toHaveBeenCalledTimes(1);
    expect(mocks.addParticipantCase).toHaveBeenCalledWith(DEPS, {
      userId: OWNER,
      routineId: ROUTINE_ID,
      targetUserId: OTHER,
    });
  });

  it("refuses a selected person without module access before creating", async () => {
    const result = await createRoutineFromForm(
      DEPS,
      OWNER,
      form({
        ...validCreate,
        participants_form: "1",
        participant_user: [OTHER, "66666666-6666-4666-8666-666666666666"],
      }),
    );
    expect(result).toEqual({ ok: false, error: "validation_failed" });
    expect(mocks.createRoutineCase).not.toHaveBeenCalled();
  });

  it("returns validation_failed for invalid fields and maps domain errors", async () => {
    expect(
      await createRoutineFromForm(DEPS, OWNER, form({ ...validCreate, weekdays_form: "1", weekdays: [] })),
    ).toEqual({ ok: false, error: "validation_failed" });
    mocks.createRoutineCase.mockRejectedValue(new RoutinesDomainError("validation_failed", "too many"));
    expect(await createRoutineFromForm(DEPS, OWNER, form(validCreate))).toEqual({
      ok: false,
      error: "validation_failed",
    });
  });
});

describe("updateRoutineFromForm", () => {
  it("updates fields, diffs participants (creator locked) and applies preferences", async () => {
    const result = await updateRoutineFromForm(
      DEPS,
      OWNER,
      ROUTINE_ID,
      form({
        title: "Renamed",
        times: ["10:00"],
        weekdays_form: "1",
        weekdays: ["1"],
        startDate: "2026-12-28",
        endDate: "",
        category: "baby",
        notes: "",
        defaultAlarmMode: "notification",
        soundEnabled: ["0", "1"],
        vibrateEnabled: ["0"],
        participants_form: "1",
        participant_user: [OWNER, THIRD],
        preferences_form: "1",
        myAlarmMode: "none",
        courtesyPush: ["0"],
      }),
    );
    expect(result.ok).toBe(true);
    expect(mocks.updateRoutineCase).toHaveBeenCalledWith(
      DEPS,
      expect.objectContaining({
        userId: OWNER,
        routineId: ROUTINE_ID,
        body: expect.objectContaining({
          title: "Renamed",
          times: ["10:00"],
          weekdays: [1],
          endDate: null,
          notes: null,
          soundEnabled: true,
          vibrateEnabled: false,
        }),
      }),
    );
    expect(mocks.removeParticipantCase).toHaveBeenCalledWith(DEPS, {
      userId: OWNER,
      routineId: ROUTINE_ID,
      targetUserId: OTHER,
    });
    expect(mocks.addParticipantCase).toHaveBeenCalledWith(DEPS, {
      userId: OWNER,
      routineId: ROUTINE_ID,
      targetUserId: THIRD,
    });
    expect(mocks.setPreferencesCase).toHaveBeenCalledWith(DEPS, {
      userId: OWNER,
      routineId: ROUTINE_ID,
      body: { alarm_mode: "none", courtesy_push: false },
    });
  });

  it("never removes the creator even if the submitted list omits them", async () => {
    await updateRoutineFromForm(
      DEPS,
      OWNER,
      ROUTINE_ID,
      form({
        title: "Renamed",
        participants_form: "1",
        participant_user: [THIRD],
      }),
    );
    expect(mocks.removeParticipantCase).toHaveBeenCalledTimes(1);
    expect(mocks.removeParticipantCase).toHaveBeenCalledWith(DEPS, {
      userId: OWNER,
      routineId: ROUTINE_ID,
      targetUserId: OTHER,
    });
  });

  it("does not touch participants or preferences when those forms were not sent", async () => {
    const result = await updateRoutineFromForm(DEPS, OWNER, ROUTINE_ID, form({ title: "Only title" }));
    expect(result.ok).toBe(true);
    expect(mocks.removeParticipantCase).not.toHaveBeenCalled();
    expect(mocks.addParticipantCase).not.toHaveBeenCalled();
    expect(mocks.setPreferencesCase).not.toHaveBeenCalled();
  });

  it("refuses participant changes from someone who is not the creator", async () => {
    mocks.getRoutineCase.mockResolvedValue({
      routine: routine({ createdBy: OTHER }),
    });
    const result = await updateRoutineFromForm(
      DEPS,
      OWNER,
      ROUTINE_ID,
      form({ title: "Renamed", participants_form: "1", participant_user: [OWNER, OTHER] }),
    );
    expect(result).toEqual({ ok: false, error: "forbidden" });
    expect(mocks.updateRoutineCase).not.toHaveBeenCalled();
  });

  it("rejects an added person without access and maps domain errors", async () => {
    const result = await updateRoutineFromForm(
      DEPS,
      OWNER,
      ROUTINE_ID,
      form({
        title: "Renamed",
        participants_form: "1",
        participant_user: [OWNER, OTHER, "66666666-6666-4666-8666-666666666666"],
      }),
    );
    expect(result).toEqual({ ok: false, error: "validation_failed" });
    expect(mocks.updateRoutineCase).not.toHaveBeenCalled();

    mocks.getRoutineCase.mockRejectedValue(new RoutinesDomainError("not_found", "gone"));
    expect(await updateRoutineFromForm(DEPS, OWNER, ROUTINE_ID, form({ title: "x" }))).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

describe("occurrence operations", () => {
  it("calls the shared cases with the parsed bodies", async () => {
    expect(
      await resolveOccurrenceFromForm(
        DEPS,
        OWNER,
        ROUTINE_ID,
        form({ date: "2026-12-28", time: "09:00", state: "done" }),
      ),
    ).toEqual({ ok: true, value: { occurrence: {} } });
    expect(mocks.resolveOccurrenceCase).toHaveBeenCalledWith(DEPS, {
      userId: OWNER,
      routineId: ROUTINE_ID,
      body: { date: "2026-12-28", time: "09:00", state: "done" },
    });

    await correctOccurrenceFromForm(
      DEPS,
      OWNER,
      ROUTINE_ID,
      form({ date: "2026-12-28", time: "09:00", state: "missed", note: "gone" }),
    );
    expect(mocks.correctOccurrenceCase).toHaveBeenCalledWith(DEPS, {
      userId: OWNER,
      routineId: ROUTINE_ID,
      body: { date: "2026-12-28", time: "09:00", state: "missed", note: "gone" },
    });

    await snoozeOccurrenceFromForm(DEPS, OWNER, ROUTINE_ID, form({ date: "2026-12-28", time: "09:00" }));
    expect(mocks.snoozeOccurrenceCase).toHaveBeenCalled();
    await dismissOccurrenceFromForm(DEPS, OWNER, ROUTINE_ID, form({ date: "2026-12-28", time: "09:00" }));
    expect(mocks.dismissOccurrenceCase).toHaveBeenCalled();
  });

  it("returns the domain code on refusal and validation_failed on bad input", async () => {
    mocks.resolveOccurrenceCase.mockRejectedValue(
      new RoutinesDomainError("occurrence_closed", "closed"),
    );
    expect(
      await resolveOccurrenceFromForm(
        DEPS,
        OWNER,
        ROUTINE_ID,
        form({ date: "2026-12-28", time: "09:00", state: "skipped" }),
      ),
    ).toEqual({ ok: false, error: "occurrence_closed" });
    expect(
      await resolveOccurrenceFromForm(DEPS, OWNER, ROUTINE_ID, form({ date: "2026-12-28", time: "09:00" })),
    ).toEqual({ ok: false, error: "validation_failed" });
    expect(
      await correctOccurrenceFromForm(DEPS, OWNER, ROUTINE_ID, form({ date: "2026-12-28", time: "09:00", state: "pending" })),
    ).toEqual({ ok: false, error: "validation_failed" });
  });
});
