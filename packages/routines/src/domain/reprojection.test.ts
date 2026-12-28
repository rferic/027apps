import { describe, expect, it } from "vitest";
import type { OccurrenceRecord, OccurrenceStatus, RoutineDefinition } from "../types";
import { scheduledInstant } from "./scheduled-instant";
import { planPause, planReprojection, planResume } from "./reprojection";

const NOW = "2026-04-12T07:30:00.000Z"; // 09:30 local in Madrid, today = 2026-04-12
const TZ = "Europe/Madrid";

function routine(overrides: Partial<RoutineDefinition> = {}): RoutineDefinition {
  return {
    id: "routine-1",
    title: "Medication",
    times: ["09:00", "21:00"],
    weekdays: [1, 2, 3, 4, 5, 6, 7],
    startDate: "2026-04-01",
    endDate: null,
    category: "medication",
    notes: null,
    defaultAlarmMode: "full_screen",
    soundEnabled: true,
    vibrateEnabled: true,
    tz: TZ,
    pausedAt: null,
    ...overrides,
  };
}

function occurrence(
  id: string,
  date: string,
  time: string,
  state: OccurrenceStatus = "pending",
): OccurrenceRecord {
  const resolved = state !== "pending";
  return {
    id,
    routineId: "routine-1",
    date,
    time,
    scheduledAt: scheduledInstant(date, time, TZ),
    state,
    resolvedBy: resolved && state !== "missed" ? "user-ana" : null,
    resolvedAt: resolved ? `${date}T10:00:00.000Z` : null,
    takeNotifiedAt: null,
  };
}

describe("planReprojection on edit", () => {
  it("deletes obsolete pending takes, keeps matching ones and creates today's future times", () => {
    const existing = [
      occurrence("p9", "2026-04-12", "09:00"),
      occurrence("p12", "2026-04-12", "12:00"),
      occurrence("p21", "2026-04-12", "21:00"),
    ];
    const next = routine({ times: ["09:00", "13:00", "21:00"] });
    const plan = planReprojection(next, existing, NOW);
    expect(plan.delete.map((row) => row.id)).toEqual(["p12"]);
    expect(plan.keep.map((row) => row.id)).toEqual(["p9", "p21"]);
    expect(plan.create).toEqual([
      {
        routineId: "routine-1",
        date: "2026-04-12",
        time: "13:00",
        scheduledAt: "2026-04-12T11:00:00.000Z",
      },
    ]);
  });

  it("never creates today's times already in the past", () => {
    const plan = planReprojection(
      routine({ times: ["09:15", "21:00"] }),
      [occurrence("p9", "2026-04-12", "09:00"), occurrence("p21", "2026-04-12", "21:00")],
      NOW,
    );
    expect(plan.delete.map((row) => row.id)).toEqual(["p9"]);
    expect(plan.keep.map((row) => row.id)).toEqual(["p21"]);
    expect(plan.create).toEqual([]);
  });

  it("never touches resolved takes or any take before today", () => {
    const existing = [
      occurrence("done9", "2026-04-12", "09:00", "done"),
      occurrence("skip12", "2026-04-12", "12:00", "skipped"),
      occurrence("miss21", "2026-04-12", "21:00", "missed"),
      occurrence("past", "2026-04-11", "09:00", "pending"),
    ];
    const plan = planReprojection(routine({ times: ["10:00"] }), existing, NOW);
    expect(plan.delete).toEqual([]);
    expect(plan.keep.map((row) => row.id)).toEqual(["done9", "skip12", "miss21", "past"]);
    expect(plan.create).toEqual([
      {
        routineId: "routine-1",
        date: "2026-04-12",
        time: "10:00",
        scheduledAt: "2026-04-12T08:00:00.000Z",
      },
    ]);
  });

  it("changing 09:00 to 09:30 leaves the resolved 09:00 untouched and creates a new identity", () => {
    const resolved = occurrence("done9", "2026-04-12", "09:00", "done");
    const now = "2026-04-12T07:15:00.000Z"; // 09:15 local, so 09:30 is future
    const plan = planReprojection(routine({ times: ["09:30"] }), [resolved], now);
    expect(plan.delete).toEqual([]);
    expect(plan.keep).toEqual([resolved]);
    expect(plan.create).toEqual([
      {
        routineId: "routine-1",
        date: "2026-04-12",
        time: "09:30",
        scheduledAt: "2026-04-12T07:30:00.000Z",
      },
    ]);
    // The pending old identity is removed and the new one is created.
    const pendingOld = occurrence("p9", "2026-04-12", "09:00");
    const pendingPlan = planReprojection(routine({ times: ["09:30"] }), [pendingOld], now);
    expect(pendingPlan.delete.map((row) => row.id)).toEqual(["p9"]);
    expect(pendingPlan.create.map((row) => row.time)).toEqual(["09:30"]);
  });

  it("does not create a duplicate when the identity already exists", () => {
    const existing = [
      occurrence("done9", "2026-04-12", "09:00", "done"),
      occurrence("p21", "2026-04-12", "21:00"),
    ];
    const plan = planReprojection(routine(), existing, NOW);
    expect(plan.create).toEqual([]);
    expect(plan.keep.map((row) => row.id)).toEqual(["done9", "p21"]);
    expect(plan.delete).toEqual([]);
  });

  it("deletes pending takes beyond a shortened end_date and keeps resolved ones", () => {
    const existing = [
      occurrence("today", "2026-04-12", "21:00"),
      occurrence("inside", "2026-04-15", "09:00"),
      occurrence("after", "2026-04-25", "09:00"),
      occurrence("edge", "2026-04-21", "09:00"),
      occurrence("resolvedAfter", "2026-04-25", "09:00", "done"),
    ];
    const plan = planReprojection(routine({ endDate: "2026-04-20" }), existing, NOW);
    expect(plan.delete.map((row) => row.id)).toEqual(["after", "edge"]);
    expect(plan.keep.map((row) => row.id)).toEqual(["today", "inside", "resolvedAfter"]);
    expect(plan.create).toEqual([]);
  });

  it("extending end_date only materializes today, never future days", () => {
    const plan = planReprojection(
      routine({ endDate: null }),
      [occurrence("today", "2026-04-12", "21:00")],
      NOW,
    );
    expect(plan.create).toEqual([]);
    const empty = planReprojection(routine({ endDate: null }), [], NOW);
    expect(empty.create.map((row) => row.date)).toEqual(["2026-04-12"]);
    expect(empty.create.map((row) => row.time)).toEqual(["21:00"]);
  });

  it("deletes today's pending and future weekdays when a weekday is removed", () => {
    const existing = [
      occurrence("todaySun", "2026-04-12", "21:00"),
      occurrence("monday", "2026-04-13", "09:00"),
      occurrence("nextSun", "2026-04-19", "09:00"),
    ];
    const plan = planReprojection(
      routine({ weekdays: [1, 2, 3, 4, 5, 6] }),
      existing,
      NOW,
    );
    expect(plan.delete.map((row) => row.id)).toEqual(["todaySun", "nextSun"]);
    expect(plan.keep.map((row) => row.id)).toEqual(["monday"]);
    expect(plan.create).toEqual([]);
  });

  it("does not delete pending takes of days that still match the new definition", () => {
    const existing = [occurrence("futureMon", "2026-04-13", "09:00")];
    const plan = planReprojection(routine({ times: ["09:00", "13:00"] }), existing, NOW);
    expect(plan.delete).toEqual([]);
    expect(plan.keep.map((row) => row.id)).toEqual(["futureMon"]);
    // Today's future times are still created for the rest of today.
    expect(plan.create.map((row) => row.time)).toEqual(["13:00"]);
  });

  it("deletes pending takes today and after when start_date moves to the future", () => {
    const existing = [
      occurrence("today", "2026-04-12", "21:00"),
      occurrence("future", "2026-04-13", "09:00"),
    ];
    const plan = planReprojection(routine({ startDate: "2026-04-20" }), existing, NOW);
    expect(plan.delete.map((row) => row.id)).toEqual(["today", "future"]);
    expect(plan.create).toEqual([]);
  });

  it("a paused edit deletes pending takes from today onward and creates nothing", () => {
    const existing = [
      occurrence("done", "2026-04-12", "09:00", "done"),
      occurrence("today", "2026-04-12", "21:00"),
      occurrence("future", "2026-04-13", "09:00"),
      occurrence("yesterday", "2026-04-11", "21:00"),
    ];
    const plan = planReprojection(
      routine({ pausedAt: "2026-04-12T07:00:00.000Z" }),
      existing,
      NOW,
    );
    expect(plan.delete.map((row) => row.id)).toEqual(["today", "future"]);
    expect(plan.keep.map((row) => row.id)).toEqual(["done", "yesterday"]);
    expect(plan.create).toEqual([]);
  });

  it("determines today in the routine timezone, not UTC", () => {
    const existing = [occurrence("oldToday", "2026-04-12", "21:00")];
    // 23:30Z on 11 April is 01:30 on 12 April in Madrid; today is the 12th.
    const plan = planReprojection(
      routine({ times: ["13:00"] }),
      existing,
      "2026-04-11T23:30:00.000Z",
    );
    expect(plan.delete.map((row) => row.id)).toEqual(["oldToday"]);
    expect(plan.create).toEqual([
      {
        routineId: "routine-1",
        date: "2026-04-12",
        time: "13:00",
        scheduledAt: "2026-04-12T11:00:00.000Z",
      },
    ]);
  });

  it("is deterministic and independent of participant changes", () => {
    const existing = [occurrence("p21", "2026-04-12", "21:00")];
    const first = planReprojection(routine(), existing, NOW);
    const second = planReprojection(routine(), existing, NOW);
    expect(second).toEqual(first);
  });
});

describe("planPause and planResume", () => {
  it("pause deletes today's and future pending takes and keeps resolved history", () => {
    const existing = [
      occurrence("done", "2026-04-12", "09:00", "done"),
      occurrence("p21", "2026-04-12", "21:00"),
      occurrence("pTomorrow", "2026-04-13", "09:00"),
    ];
    const plan = planPause(routine(), existing, NOW);
    expect(plan.delete.map((row) => row.id)).toEqual(["p21", "pTomorrow"]);
    expect(plan.keep.map((row) => row.id)).toEqual(["done"]);
    expect(plan.create).toEqual([]);
  });

  it("resume only generates today's future times and never today's past hours", () => {
    const paused = routine({ pausedAt: "2026-04-12T07:00:00.000Z" });
    const plan = planResume(paused, [], NOW);
    expect(plan.create.map((row) => row.time)).toEqual(["21:00"]);
    expect(plan.create.every((row) => row.date === "2026-04-12")).toBe(true);
    // Future days are left for the tick job when they dawn.
    expect(plan.create.some((row) => row.date === "2026-04-13")).toBe(false);
  });

  it("resume keeps already resolved takes and existing matching pending takes", () => {
    const paused = routine({ pausedAt: "2026-04-12T07:00:00.000Z" });
    const existing = [
      occurrence("done9", "2026-04-12", "09:00", "done"),
      occurrence("p21", "2026-04-12", "21:00"),
    ];
    const plan = planResume(paused, existing, NOW);
    expect(plan.delete).toEqual([]);
    expect(plan.keep.map((row) => row.id)).toEqual(["done9", "p21"]);
    expect(plan.create).toEqual([]);
  });
});
