import { describe, expect, it } from "vitest";
import type { RoutineDefinition } from "../types";
import { RoutinesDomainError } from "./errors";
import { derivedOccurrenceState, projectDay, routineAppliesOn } from "./projection";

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
    tz: "Europe/Madrid",
    pausedAt: null,
    ...overrides,
  };
}

function rejected(run: () => unknown): RoutinesDomainError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(RoutinesDomainError);
    return error as RoutinesDomainError;
  }
  throw new Error("expected a domain error");
}

describe("routineAppliesOn", () => {
  it("applies inside the inclusive range, on allowed weekdays and while active", () => {
    expect(routineAppliesOn(routine(), "2026-04-12")).toBe(true);
    expect(routineAppliesOn(routine({ startDate: "2026-04-12" }), "2026-04-12")).toBe(true);
    expect(routineAppliesOn(routine({ startDate: "2026-04-13" }), "2026-04-12")).toBe(false);
    expect(routineAppliesOn(routine({ endDate: "2026-04-12" }), "2026-04-12")).toBe(true);
    expect(routineAppliesOn(routine({ endDate: "2026-04-11" }), "2026-04-12")).toBe(false);
    expect(routineAppliesOn(routine({ pausedAt: "2026-04-12T07:00:00.000Z" }), "2026-04-12")).toBe(
      false,
    );
  });

  it("uses ISO-8601 weekdays: Monday 1 … Sunday 7", () => {
    // 2026-04-12 is Sunday (7), 2026-04-13 Monday (1), 2026-04-18 Saturday (6).
    expect(routineAppliesOn(routine({ weekdays: [7] }), "2026-04-12")).toBe(true);
    expect(routineAppliesOn(routine({ weekdays: [7] }), "2026-04-13")).toBe(false);
    expect(routineAppliesOn(routine({ weekdays: [1] }), "2026-04-13")).toBe(true);
    expect(routineAppliesOn(routine({ weekdays: [6] }), "2026-04-18")).toBe(true);
    expect(routineAppliesOn(routine({ weekdays: [6] }), "2026-04-19")).toBe(false);
    for (let weekday = 1; weekday <= 7; weekday += 1) {
      const date = new Date(Date.UTC(2026, 3, 12 + weekday)).toISOString().slice(0, 10);
      expect(routineAppliesOn(routine({ weekdays: [weekday] }), date)).toBe(true);
    }
  });

  it("rejects an invalid calendar date", () => {
    const error = rejected(() => routineAppliesOn(routine(), "2026-02-30"));
    expect(error.code).toBe("validation_failed");
  });
});

describe("projectDay", () => {
  it("projects one take per stored time in order with its UTC instant", () => {
    const takes = projectDay(routine(), "2026-04-12");
    expect(takes).toEqual([
      {
        routineId: "routine-1",
        date: "2026-04-12",
        time: "09:00",
        scheduledAt: "2026-04-12T07:00:00.000Z",
      },
      {
        routineId: "routine-1",
        date: "2026-04-12",
        time: "21:00",
        scheduledAt: "2026-04-12T19:00:00.000Z",
      },
    ]);
  });

  it("keeps the stored time order", () => {
    const takes = projectDay(routine({ times: ["21:00", "09:00"] }), "2026-04-12");
    expect(takes.map((take) => take.time)).toEqual(["21:00", "09:00"]);
  });

  it("returns no takes for paused routines, out-of-range dates or other weekdays", () => {
    expect(projectDay(routine({ pausedAt: "2026-04-12T07:00:00.000Z" }), "2026-04-12")).toEqual([]);
    expect(projectDay(routine(), "2026-03-31")).toEqual([]);
    expect(projectDay(routine({ endDate: "2026-04-30" }), "2026-05-01")).toEqual([]);
    expect(projectDay(routine({ endDate: "2026-04-12" }), "2026-04-13")).toEqual([]);
    expect(projectDay(routine({ weekdays: [1] }), "2026-04-12")).toEqual([]);
  });

  it("includes both range boundaries", () => {
    const bounded = routine({ startDate: "2026-04-12", endDate: "2026-04-12" });
    expect(projectDay(bounded, "2026-04-12")).toHaveLength(2);
    expect(projectDay(bounded, "2026-04-11")).toEqual([]);
    expect(projectDay(bounded, "2026-04-13")).toEqual([]);
  });

  it("applies the DST gap and overlap rules to the projected instant", () => {
    const gap = projectDay(
      routine({ times: ["02:30"], startDate: "2026-03-01", endDate: "2026-03-31" }),
      "2026-03-29",
    );
    expect(gap[0]?.scheduledAt).toBe("2026-03-29T01:00:00.000Z");
    const overlap = projectDay(
      routine({ times: ["02:30"], startDate: "2026-10-01", endDate: "2026-10-31" }),
      "2026-10-25",
    );
    expect(overlap[0]?.scheduledAt).toBe("2026-10-25T00:30:00.000Z");
  });

  it("keeps the frozen routine timezone when another zone is current", () => {
    const madrid = routine({ tz: "Europe/Madrid" });
    const currentInstanceTz = "America/New_York";
    expect(currentInstanceTz).toBe("America/New_York");
    expect(projectDay(madrid, "2026-06-15")[0]?.scheduledAt).toBe("2026-06-15T07:00:00.000Z");
    const newYorkRoutine = routine({ tz: currentInstanceTz });
    expect(projectDay(newYorkRoutine, "2026-06-15")[0]?.scheduledAt).toBe(
      "2026-06-15T13:00:00.000Z",
    );
  });

  it("rejects malformed dates, times and zones", () => {
    expect(rejected(() => projectDay(routine(), "2026-4-12")).code).toBe("validation_failed");
    expect(rejected(() => projectDay(routine({ times: ["9:00"] }), "2026-04-12")).code).toBe(
      "validation_failed",
    );
    expect(rejected(() => projectDay(routine({ tz: "Mars/Olympus" }), "2026-04-12")).code).toBe(
      "validation_failed",
    );
  });
});

describe("derivedOccurrenceState", () => {
  const scheduledAt = "2026-04-12T07:00:00.000Z";

  it("is pending before the deadline and missed at or after it", () => {
    expect(derivedOccurrenceState({ scheduledAt }, "2026-04-12T07:59:59.999Z")).toBe("pending");
    expect(derivedOccurrenceState({ scheduledAt }, "2026-04-12T08:00:00.000Z")).toBe("missed");
    expect(derivedOccurrenceState({ scheduledAt }, "2026-04-12T08:30:00.000Z")).toBe("missed");
  });

  it("honours a custom missed_after_minutes setting", () => {
    const settings = {
      defaultAlarmMode: "full_screen" as const,
      snoozeMinutes: 10,
      snoozeMax: 3,
      missedAfterMinutes: 30,
      maxTimesPerRoutine: 12,
    };
    expect(derivedOccurrenceState({ scheduledAt }, "2026-04-12T07:29:59.000Z", settings)).toBe(
      "pending",
    );
    expect(derivedOccurrenceState({ scheduledAt }, "2026-04-12T07:30:00.000Z", settings)).toBe(
      "missed",
    );
  });

  it("rejects malformed instants", () => {
    expect(rejected(() => derivedOccurrenceState({ scheduledAt }, "not-a-date")).code).toBe(
      "validation_failed",
    );
  });
});
