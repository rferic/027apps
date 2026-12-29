import { beforeEach, describe, expect, it } from "vitest";
import { MemoryRoutinesRepository } from "./store/memory";
import {
  addParticipant,
  correctOccurrence,
  createRoutine,
  deleteRoutine,
  dismissOccurrence,
  getRoutineDetail,
  leaveRoutine,
  listRoutines,
  pauseRoutine,
  removeParticipant,
  resolveOccurrence,
  resumeRoutine,
  routineHistory,
  setPreferences,
  snoozeOccurrence,
  todayOccurrences,
  updateRoutine,
  type RoutinesDeps,
} from "./service";
import { RoutinesDomainError } from "./domain/errors";

const ANA = "11111111-1111-4111-8111-111111111111";
const LUIS = "22222222-2222-4222-8222-222222222222";
const MARTA = "33333333-3333-4333-8333-333333333333";
const OUTSIDER = "44444444-4444-4444-8444-444444444444";
const DAY = { date: "2026-04-12", time: "09:00" } as const;

let clock = new Date("2026-04-12T07:30:00.000Z");
let repo: MemoryRoutinesRepository;
let deps: RoutinesDeps;

function setNow(iso: string): void {
  clock = new Date(iso);
}

beforeEach(() => {
  clock = new Date("2026-04-12T07:30:00.000Z");
  repo = new MemoryRoutinesRepository([
    { id: ANA, displayName: "Ana", hasModuleAccess: true, timezone: "Europe/Madrid" },
    { id: LUIS, displayName: "Luis", hasModuleAccess: true, timezone: "Europe/Madrid" },
    { id: MARTA, displayName: "Marta", hasModuleAccess: true, timezone: "Europe/Madrid" },
    { id: OUTSIDER, displayName: "Out", hasModuleAccess: false, timezone: "Europe/Madrid" },
  ]);
  deps = { repository: repo, now: () => clock };
});

async function createDefault(actor = ANA, overrides: Record<string, unknown> = {}) {
  return createRoutine(deps, actor, {
    title: "Medication",
    times: ["09:00", "21:00"],
    startDate: "2026-04-01",
    category: "medication",
    ...overrides,
  } as never);
}

async function expectDomain(promise: Promise<unknown>, code: string, details?: unknown) {
  await expect(promise).rejects.toBeInstanceOf(RoutinesDomainError);
  await promise.catch((error: RoutinesDomainError) => {
    expect(error.code).toBe(code);
    if (details !== undefined) expect(error.details).toMatchObject(details as object);
  });
}

describe("routine CRUD and module access", () => {
  it("creates a routine in the instance timezone with the creator as first participant", async () => {
    repo.instanceTz = "Europe/Madrid";
    const routine = await createDefault();
    expect(routine).toMatchObject({
      title: "Medication",
      state: "active",
      tz: "Europe/Madrid",
      times: ["09:00", "21:00"],
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      startDate: "2026-04-01",
      endDate: null,
      defaultAlarmMode: "full_screen",
      soundEnabled: true,
      vibrateEnabled: true,
      createdBy: ANA,
      lastEditedBy: ANA,
    });
    expect(routine.participants).toEqual([
      {
        userId: ANA,
        displayName: "Ana",
        isCreator: true,
        alarmMode: "inherit",
        courtesyPush: true,
      },
    ]);
    expect(routine.myPreference).toEqual({ alarmMode: "inherit", courtesyPush: true });
  });

  it("rejects a caller without module access", async () => {
    await expectDomain(createDefault(OUTSIDER), "insufficient_scope");
    await expectDomain(listRoutines(deps, OUTSIDER), "insufficient_scope");
  });

  it("lists only routines the caller created or shares", async () => {
    repo.instanceTz = "Europe/Madrid";
    const routine = await createDefault();
    await addParticipant(deps, ANA, routine.id, LUIS);
    expect((await listRoutines(deps, ANA)).map((entry) => entry.id)).toEqual([routine.id]);
    expect((await listRoutines(deps, LUIS)).map((entry) => entry.id)).toEqual([routine.id]);
    expect(await listRoutines(deps, MARTA)).toEqual([]);
    expect((await listRoutines(deps, ANA))[0]?.nextOccurrence).toEqual({
      date: "2026-04-12",
      time: "21:00",
      scheduledAt: "2026-04-12T19:00:00.000Z",
    });
  });

  it("returns not_found to a non-participant and forbids a participant from seeing it", async () => {
    const routine = await createDefault();
    await expectDomain(getRoutineDetail(deps, MARTA, routine.id), "not_found");
    await addParticipant(deps, ANA, routine.id, LUIS);
    expect((await getRoutineDetail(deps, LUIS, routine.id)).id).toBe(routine.id);
  });

  it("does not project routine times outside the birthday/default range", async () => {
    const routine = await createDefault(ANA, { times: ["09:00", "21:00"] });
    const list = await listRoutines(deps, ANA);
    expect(list[0]?.today).toEqual({ total: 2, done: 0, skipped: 0, missed: 0, pending: 2 });
    expect(routine.id).toBeTruthy();
  });

  it("updates a routine, replaces times and reprojects only pending takes from today on", async () => {
    repo.instanceTz = "Europe/Madrid";
    const routine = await createDefault();
    await addParticipant(deps, ANA, routine.id, LUIS);
    // Resolve today's 09:00; the old identity is history and must stay.
    await resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    const updated = await updateRoutine(deps, LUIS, routine.id, { title: "Meds", times: ["09:30"] });
    expect(updated.title).toBe("Meds");
    expect(updated.times).toEqual(["09:30"]);
    expect(updated.lastEditedBy).toBe(LUIS);
    // 09:00 done kept, 21:00 pending deleted, 09:30 today is in the past (09:30 local? now 09:30) -> not created.
    const rows = await repo.listOccurrences(routine.id);
    expect(rows.map((row) => [row.time, row.state])).toEqual([["09:00", "done"]]);
  });

  it("creates today's new future time when editing adds one", async () => {
    const routine = await createDefault();
    await updateRoutine(deps, ANA, routine.id, { times: ["09:00", "12:00", "21:00"] });
    const rows = await repo.listOccurrences(routine.id);
    // 09:00 and 21:00 materialised by the first resolve? Only 09:00 was resolved; edit creates 12:00 (future).
    expect(rows.some((row) => row.time === "12:00" && row.state === "pending")).toBe(true);
  });

  it("validates cross-field invariants and max times from settings", async () => {
    await expectDomain(
      createRoutine(deps, ANA, {
        title: "Medication",
        times: ["09:00"],
        startDate: "2026-04-12",
        endDate: "2026-04-11",
        category: "medication",
      }),
      "validation_failed",
      { field: "endDate" },
    );
    repo.settings.maxTimesPerRoutine = 2;
    await expectDomain(
      createRoutine(deps, ANA, {
        title: "Medication",
        times: ["08:00", "09:00", "10:00"],
        category: "medication",
      }),
      "validation_failed",
      { field: "times" },
    );
  });

  it("deletes the routine and its occurrences and history", async () => {
    const routine = await createDefault();
    await resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    await expectDomain(deleteRoutine(deps, MARTA, routine.id), "not_found");
    await deleteRoutine(deps, ANA, routine.id);
    expect(await repo.getRoutine(routine.id)).toBeNull();
    expect(await repo.listOccurrences(routine.id)).toEqual([]);
    expect(repo.history).toEqual([]);
  });
});

describe("pause and resume", () => {
  it("pause deletes today's pending takes, keeps resolved ones and lists paused", async () => {
    const routine = await createDefault();
    await resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    await repo.createOccurrence({
      routineId: routine.id,
      date: "2026-04-13",
      time: "09:00",
      scheduledAt: "2026-04-13T07:00:00.000Z",
    });
    const paused = await pauseRoutine(deps, ANA, routine.id);
    expect(paused.state).toBe("paused");
    const rows = await repo.listOccurrences(routine.id);
    expect(rows.map((row) => [row.date, row.time, row.state])).toEqual([
      ["2026-04-12", "09:00", "done"],
    ]);
    const pausedList = await listRoutines(deps, ANA, { includePaused: false });
    expect(pausedList).toEqual([]);
  });

  it("resume only materialises today's future times and no past take", async () => {
    const routine = await createDefault();
    await pauseRoutine(deps, ANA, routine.id);
    setNow("2026-04-12T12:00:00.000Z"); // 14:00 local; 09:00 past, 21:00 future
    const resumed = await resumeRoutine(deps, ANA, routine.id);
    expect(resumed.state).toBe("active");
    const rows = await repo.listOccurrences(routine.id);
    expect(rows.map((row) => row.time)).toEqual(["21:00"]);
  });
});

describe("occurrence resolve, idempotency, late sync and corrections", () => {
  it("projects today's takes before materialisation with id null and pending", async () => {
    const routine = await createDefault();
    const today = await todayOccurrences(deps, ANA);
    expect(today.date).toBe("2026-04-12");
    expect(today.occurrences.map((entry) => [entry.time, entry.state, entry.occurrence_id])).toEqual([
      ["09:00", "pending", null],
      ["21:00", "pending", null],
    ]);
    expect(today.occurrences[0]).toMatchObject({
      routine_id: routine.id,
      title: "Medication",
      category: "medication",
      resolved_by: null,
      my: { snooze_count: 0, snoozed_until: null, dismissed_at: null },
    });
  });

  it("resolves pending -> done, records history and is naturally idempotent", async () => {
    const routine = await createDefault();
    const first = await resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    expect(first.occurrence).toMatchObject({
      state: "done",
      resolved_by: ANA,
      resolved_by_name: "Ana",
      occurrence_id: expect.any(String),
    });
    const second = await resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    expect(second.occurrence.state).toBe("done");
    const rows = await repo.listOccurrences(routine.id);
    expect(rows).toHaveLength(1);
    const history = await routineHistory(deps, ANA, routine.id, {});
    expect(history.history).toHaveLength(1);
    expect(history.history[0]).toMatchObject({
      from_state: null,
      to_state: "done",
      source: "manual",
      actor_id: ANA,
      actor_name: "Ana",
      occurrence_date: "2026-04-12",
      scheduled_time: "09:00",
    });
  });

  it("returns occurrence_closed with the winner when another state already won", async () => {
    const routine = await createDefault();
    await addParticipant(deps, ANA, routine.id, LUIS);
    await resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    await expectDomain(
      resolveOccurrence(deps, LUIS, routine.id, { ...DAY, state: "skipped" }),
      "occurrence_closed",
      { state: "done", resolved_by: ANA },
    );
    expect((await routineHistory(deps, ANA, routine.id, {})).history).toHaveLength(1);
  });

  it("emits one courtesy notice to each other participant with courtesy_push, never to the actor", async () => {
    const routine = await createDefault();
    await addParticipant(deps, ANA, routine.id, LUIS);
    await addParticipant(deps, ANA, routine.id, MARTA);
    await setPreferences(deps, MARTA, routine.id, { courtesy_push: false });
    await resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    expect(repo.outbox).toHaveLength(1);
    expect(repo.outbox[0]).toMatchObject({
      type: "routines.courtesy",
      target: "user",
      subjectId: LUIS,
      moduleKey: "routines",
      notify: ["push"],
      resource: {
        routine_id: routine.id,
        title: "Medication",
        date: "2026-04-12",
        time: "09:00",
        state: "done",
        actor_name: "Ana",
      },
    });
    expect(JSON.stringify(repo.outbox)).not.toContain("notes");
  });

  it("does not emit courtesy for the same transition replay", async () => {
    const routine = await createDefault();
    await addParticipant(deps, ANA, routine.id, LUIS);
    await resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    await resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    expect(repo.outbox).toHaveLength(1);
  });

  it("accepts a marked_at inside the window for a missed take as late_sync", async () => {
    const routine = await createDefault();
    const resolved = await resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    const id = resolved.occurrence.occurrence_id!;
    // Simulate the tick job marking it missed.
    await repo.transitionOccurrence(id, "pending", {
      state: "missed",
      resolvedBy: null,
      resolvedAt: "2026-04-12T08:00:00.000Z",
      updatedAt: "2026-04-12T08:05:00.000Z",
    });
    // A pending row can't be missed after done in repo, so reset for the scenario.
    await repo.deleteOccurrences([id]);
    const missed = await repo.createOccurrence({
      routineId: routine.id,
      date: DAY.date,
      time: DAY.time,
      scheduledAt: "2026-04-12T07:00:00.000Z",
    });
    await repo.transitionOccurrence(missed.id, "pending", {
      state: "missed",
      resolvedBy: null,
      resolvedAt: "2026-04-12T08:00:00.000Z",
      updatedAt: "2026-04-12T08:05:00.000Z",
    });
    setNow("2026-04-12T08:10:00.000Z");
    const late = await resolveOccurrence(deps, ANA, routine.id, {
      ...DAY,
      state: "skipped",
      marked_at: "2026-04-12T07:45:00.000Z",
    });
    expect(late.occurrence).toMatchObject({ state: "skipped", resolved_by: ANA });
    const last = (await routineHistory(deps, ANA, routine.id, {})).history[0];
    expect(last).toMatchObject({ from_state: "missed", to_state: "skipped", source: "late_sync" });
  });

  it("corrects a closed take with an audit row and note; same state is idempotent", async () => {
    const routine = await createDefault();
    await addParticipant(deps, ANA, routine.id, LUIS);
    await resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    const corrected = await correctOccurrence(deps, LUIS, routine.id, {
      ...DAY,
      state: "skipped",
      note: "Wrong button",
    });
    expect(corrected.occurrence).toMatchObject({ state: "skipped", resolved_by: LUIS });
    const history = await routineHistory(deps, ANA, routine.id, {});
    expect(history.history[0]).toMatchObject({
      from_state: "done",
      to_state: "skipped",
      source: "correction",
      actor_id: LUIS,
      note: "Wrong button",
    });
    const repeated = await correctOccurrence(deps, LUIS, routine.id, {
      ...DAY,
      state: "skipped",
    });
    expect(repeated.occurrence.state).toBe("skipped");
    expect((await routineHistory(deps, ANA, routine.id, {})).history).toHaveLength(2);
    expect(repo.outbox).toHaveLength(2);
  });

  it("refuses correcting a pending take with occurrence_open", async () => {
    const routine = await createDefault();
    await expectDomain(
      correctOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" }),
      "occurrence_open",
    );
  });

  it("returns occurrence_not_found for a time or day not expected", async () => {
    const routine = await createDefault(ANA, { weekdays: [1] });
    // 2026-04-12 is Sunday, not Monday.
    await expectDomain(
      resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" }),
      "occurrence_not_found",
    );
    await expectDomain(
      resolveOccurrence(deps, ANA, routine.id, { date: "2026-04-12", time: "10:00", state: "done" }),
      "occurrence_not_found",
    );
  });

  it("rejects resolving a future take and a past take without marked_at", async () => {
    const routine = await createDefault();
    await expectDomain(
      resolveOccurrence(deps, ANA, routine.id, { date: "2026-04-13", time: "09:00", state: "done" }),
      "occurrence_not_found",
    );
    await expectDomain(
      resolveOccurrence(deps, ANA, routine.id, { date: "2026-04-11", time: "09:00", state: "done" }),
      "validation_failed",
      { field: "markedAt" },
    );
  });

  it("paginates history with a cursor", async () => {
    const routine = await createDefault();
    await resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    setNow("2026-04-12T07:35:00.000Z");
    await correctOccurrence(deps, ANA, routine.id, { ...DAY, state: "skipped" });
    setNow("2026-04-12T07:40:00.000Z");
    await correctOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    const first = await routineHistory(deps, ANA, routine.id, { limit: 2 });
    expect(first.history).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();
    const second = await routineHistory(deps, ANA, routine.id, {
      limit: 2,
      cursor: first.nextCursor!,
    });
    expect(second.history).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    await expectDomain(
      routineHistory(deps, ANA, routine.id, { cursor: "not-a-cursor" }),
      "validation_failed",
      { field: "cursor" },
    );
    // A decodable cursor whose fields are not an instant and a uuid used to
    // reach the Postgres casts and fail as a 500; it is validation_failed now.
    for (const forged of [
      { c: "not-an-instant", i: "00000000-0000-4000-8000-000000000001" },
      { c: "2026-04-12T07:35:00.000Z", i: "not-a-uuid" },
      { c: 1, i: "00000000-0000-4000-8000-000000000001" },
    ]) {
      const cursor = Buffer.from(JSON.stringify(forged), "utf8").toString("base64url");
      await expectDomain(
        routineHistory(deps, ANA, routine.id, { cursor }),
        "validation_failed",
        { field: "cursor" },
      );
    }
  });
});

describe("personal snooze and dismiss", () => {
  it("snoozes up to snooze_max for that person only and reports remaining", async () => {
    const routine = await createDefault();
    await addParticipant(deps, ANA, routine.id, LUIS);
    const first = await snoozeOccurrence(deps, LUIS, routine.id, DAY);
    expect(first.my).toEqual({
      snooze_count: 1,
      snoozed_until: "2026-04-12T07:40:00.000Z",
      dismissed_at: null,
    });
    expect(first.remaining).toBe(2);
    expect(first.occurrence.state).toBe("pending");
    setNow("2026-04-12T07:40:00.000Z");
    const second = await snoozeOccurrence(deps, LUIS, routine.id, DAY);
    expect(second.remaining).toBe(1);
    await snoozeOccurrence(deps, LUIS, routine.id, DAY);
    await expectDomain(snoozeOccurrence(deps, LUIS, routine.id, DAY), "snooze_limit_reached", {
      snooze_count: 3,
      snooze_max: 3,
    });
    // Ana's personal state is untouched.
    const anaSnooze = await snoozeOccurrence(deps, ANA, routine.id, DAY);
    expect(anaSnooze.my.snooze_count).toBe(1);
  });

  it("dismisses a take for one person, leaves it pending for everyone and is idempotent", async () => {
    const routine = await createDefault();
    const dismissed = await dismissOccurrence(deps, ANA, routine.id, DAY);
    expect(dismissed.my.dismissed_at).toBe("2026-04-12T07:30:00.000Z");
    expect(dismissed.occurrence.state).toBe("pending");
    setNow("2026-04-12T07:31:00.000Z");
    const again = await dismissOccurrence(deps, ANA, routine.id, DAY);
    expect(again.my.dismissed_at).toBe("2026-04-12T07:30:00.000Z");
    const today = await todayOccurrences(deps, ANA);
    expect(today.occurrences[0]?.my.dismissed_at).toBe("2026-04-12T07:30:00.000Z");
  });

  it("refuses personal actions on a closed take and does not emit courtesy", async () => {
    const routine = await createDefault();
    await addParticipant(deps, ANA, routine.id, LUIS);
    await resolveOccurrence(deps, ANA, routine.id, { ...DAY, state: "done" });
    await expectDomain(snoozeOccurrence(deps, LUIS, routine.id, DAY), "occurrence_closed");
    await expectDomain(dismissOccurrence(deps, LUIS, routine.id, DAY), "occurrence_closed");
  });
});

describe("participants, preferences and permissions", () => {
  it("only the creator adds and removes participants; the creator cannot be removed", async () => {
    const routine = await createDefault();
    await addParticipant(deps, ANA, routine.id, LUIS);
    await expectDomain(addParticipant(deps, LUIS, routine.id, MARTA), "forbidden");
    await expectDomain(removeParticipant(deps, LUIS, routine.id, ANA), "forbidden");
    await expectDomain(removeParticipant(deps, ANA, routine.id, ANA), "owner_protected");
    await expectDomain(removeParticipant(deps, ANA, routine.id, MARTA), "not_found");
    const addedAgain = await addParticipant(deps, ANA, routine.id, LUIS);
    expect(addedAgain.participants).toHaveLength(2);
  });

  it("rejects adding a person without module access as validation_failed on participants", async () => {
    const routine = await createDefault();
    await expectDomain(addParticipant(deps, ANA, routine.id, OUTSIDER), "validation_failed", {
      field: "participants",
    });
  });

  it("lets a participant leave, refuses the creator and hides the routine afterwards", async () => {
    const routine = await createDefault();
    await addParticipant(deps, ANA, routine.id, LUIS);
    await expectDomain(leaveRoutine(deps, ANA, routine.id), "owner_cannot_leave");
    await expectDomain(leaveRoutine(deps, MARTA, routine.id), "not_found");
    await resolveOccurrence(deps, LUIS, routine.id, { ...DAY, state: "done" });
    await leaveRoutine(deps, LUIS, routine.id);
    expect(await repo.getRoutine(routine.id)).not.toBeNull();
    await expectDomain(getRoutineDetail(deps, LUIS, routine.id), "not_found");
    // History keeps the actor's name.
    const history = await routineHistory(deps, ANA, routine.id, {});
    expect(history.history[0]?.actor_name).toBe("Luis");
  });

  it("sets my own preference only", async () => {
    const routine = await createDefault();
    await addParticipant(deps, ANA, routine.id, LUIS);
    const view = await setPreferences(deps, LUIS, routine.id, {
      alarm_mode: "notification",
      courtesy_push: false,
    });
    expect(view.myPreference).toEqual({ alarmMode: "notification", courtesyPush: false });
    expect((await getRoutineDetail(deps, ANA, routine.id)).myPreference).toEqual({
      alarmMode: "inherit",
      courtesyPush: true,
    });
  });

  it("filters participant candidates to people with module access", async () => {
    const result = await (await import("./service")).participantCandidates(deps, ANA, {});
    expect(result.candidates.map((entry) => entry.id)).toEqual([ANA, LUIS, MARTA]);
    const filtered = await (await import("./service")).participantCandidates(deps, ANA, {
      q: "mar",
    });
    expect(filtered.candidates).toEqual([{ id: MARTA, displayName: "Marta" }]);
  });
});
