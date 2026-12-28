import { describe, expect, it } from "vitest";
import type { RoutineDefinition, RoutineInput, RoutineSettings } from "../types";
import { RoutinesDomainError } from "./errors";
import { validateRoutineDefinition, validateRoutineInput } from "./validation";

function input(overrides: Partial<RoutineInput> = {}): RoutineInput {
  return {
    title: "Medication",
    times: ["09:00", "21:00"],
    weekdays: [1, 2, 3, 4, 5, 6, 7],
    startDate: "2026-04-12",
    endDate: null,
    category: "medication",
    notes: null,
    defaultAlarmMode: "full_screen",
    soundEnabled: true,
    vibrateEnabled: true,
    ...overrides,
  };
}

function rejected(run: () => unknown, field?: string): RoutinesDomainError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(RoutinesDomainError);
    const domainError = error as RoutinesDomainError;
    expect(domainError.code).toBe("validation_failed");
    if (field) expect(domainError.details?.field, domainError.message).toBe(field);
    return domainError;
  }
  throw new Error("expected a validation error");
}

const DAY_TIMES = Array.from(
  { length: 24 },
  (_, hour) => `${String(hour).padStart(2, "0")}:00`,
);

describe("validateRoutineInput", () => {
  it("accepts a complete valid routine and trims title and notes", () => {
    const parsed = validateRoutineInput(
      input({ title: "  Morning pills  ", notes: "  after breakfast  ", endDate: "2026-04-12" }),
    );
    expect(parsed).toEqual({
      title: "Morning pills",
      times: ["09:00", "21:00"],
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      startDate: "2026-04-12",
      endDate: "2026-04-12",
      category: "medication",
      notes: "after breakfast",
      defaultAlarmMode: "full_screen",
      soundEnabled: true,
      vibrateEnabled: true,
    });
  });

  it("accepts every category in the closed catalogue", () => {
    for (const category of [
      "medication",
      "baby",
      "hygiene",
      "home",
      "food",
      "exercise",
      "pets",
      "other",
    ] as const) {
      expect(validateRoutineInput(input({ category })).category).toBe(category);
      rejected(() => validateRoutineInput(input({ category: "custom" as never })), "category");
    }
  });

  it("validates the title length and type", () => {
    expect(validateRoutineInput(input({ title: "a".repeat(120) })).title).toHaveLength(120);
    rejected(() => validateRoutineInput(input({ title: "a".repeat(121) })), "title");
    rejected(() => validateRoutineInput(input({ title: "   " })), "title");
    rejected(() => validateRoutineInput(input({ title: 42 as never })), "title");
  });

  it("validates times: one to the max, unique, exact HH:MM minutes", () => {
    expect(validateRoutineInput(input({ times: ["00:00", "23:59"] })).times).toEqual([
      "00:00",
      "23:59",
    ]);
    rejected(() => validateRoutineInput(input({ times: [] })), "times");
    rejected(() => validateRoutineInput(input({ times: "09:00" as never })), "times");
    rejected(() => validateRoutineInput(input({ times: ["09:00", "09:00"] })), "times");
    for (const bad of ["9:00", "09:0", "24:00", "23:60", "09:00:00", " 09:00", "-1:00", "09.00"]) {
      rejected(() => validateRoutineInput(input({ times: [bad] })), "times");
    }
    rejected(() => validateRoutineInput(input({ times: DAY_TIMES.slice(0, 12).concat("09:30") })), "times");
    expect(validateRoutineInput(input({ times: DAY_TIMES.slice(0, 12) })).times).toHaveLength(12);
  });

  it("honours max_times_per_routine from settings up to 24", () => {
    const narrow = { ...defaultSettings(), maxTimesPerRoutine: 2 };
    rejected(() => validateRoutineInput(input({ times: ["08:00", "09:00", "10:00"] }), narrow), "times");
    expect(validateRoutineInput(input({ times: ["08:00", "09:00"] }), narrow).times).toHaveLength(2);
    const wide = { ...defaultSettings(), maxTimesPerRoutine: 24 };
    expect(validateRoutineInput(input({ times: DAY_TIMES }), wide).times).toHaveLength(24);
    rejected(() => validateRoutineInput(input({ times: DAY_TIMES.slice(0, 20) }), narrow), "times");
    rejected(
      () => validateRoutineInput(input(), { ...defaultSettings(), maxTimesPerRoutine: 25 }),
      "maxTimesPerRoutine",
    );
  });

  it("validates weekdays: non-empty, unique, integers 1..7", () => {
    expect(validateRoutineInput(input({ weekdays: [7, 1] })).weekdays).toEqual([7, 1]);
    rejected(() => validateRoutineInput(input({ weekdays: [] })), "weekdays");
    rejected(() => validateRoutineInput(input({ weekdays: [1, 1] })), "weekdays");
    for (const bad of [0, 8, -1, 1.5, NaN]) {
      rejected(() => validateRoutineInput(input({ weekdays: [bad] })), "weekdays");
    }
    rejected(() => validateRoutineInput(input({ weekdays: "1,2" as never })), "weekdays");
    rejected(() => validateRoutineInput(input({ weekdays: ["1" as never] })), "weekdays");
  });

  it("validates startDate, endDate and the inclusive range rule", () => {
    rejected(() => validateRoutineInput(input({ startDate: "2026-02-29" })), "startDate");
    rejected(() => validateRoutineInput(input({ startDate: "2026-4-12" })), "startDate");
    rejected(() => validateRoutineInput(input({ startDate: "not-a-date" })), "startDate");
    rejected(
      () => validateRoutineInput(input({ startDate: "2026-04-12", endDate: "2026-04-11" })),
      "endDate",
    );
    rejected(() => validateRoutineInput(input({ endDate: "2026-02-30" })), "endDate");
    expect(
      validateRoutineInput(input({ startDate: "2026-04-12", endDate: "2026-04-12" })).endDate,
    ).toBe("2026-04-12");
    expect(validateRoutineInput(input({ endDate: null })).endDate).toBeNull();
  });

  it("validates notes: null or 1..2000 characters", () => {
    expect(validateRoutineInput(input({ notes: "a".repeat(2000) })).notes).toHaveLength(2000);
    rejected(() => validateRoutineInput(input({ notes: "a".repeat(2001) })), "notes");
    rejected(() => validateRoutineInput(input({ notes: "" })), "notes");
    rejected(() => validateRoutineInput(input({ notes: "   " })), "notes");
    rejected(() => validateRoutineInput(input({ notes: 123 as never })), "notes");
    expect(validateRoutineInput(input({ notes: null })).notes).toBeNull();
  });

  it("validates alarm mode and booleans", () => {
    for (const mode of ["full_screen", "notification", "none"] as const) {
      expect(validateRoutineInput(input({ defaultAlarmMode: mode })).defaultAlarmMode).toBe(mode);
    }
    rejected(() => validateRoutineInput(input({ defaultAlarmMode: "alarm" as never })), "defaultAlarmMode");
    rejected(() => validateRoutineInput(input({ soundEnabled: "yes" as never })), "soundEnabled");
    rejected(() => validateRoutineInput(input({ vibrateEnabled: 1 as never })), "vibrateEnabled");
  });
});

function defaultSettings(): RoutineSettings {
  return {
    defaultAlarmMode: "full_screen",
    snoozeMinutes: 10,
    snoozeMax: 3,
    missedAfterMinutes: 60,
    maxTimesPerRoutine: 12,
  };
}

describe("validateRoutineDefinition", () => {
  const routine: RoutineDefinition = {
    id: "routine-1",
    ...input(),
    tz: "Europe/Madrid",
    pausedAt: null,
  };

  it("validates the stored timezone and pause instant", () => {
    const parsed = validateRoutineDefinition({ ...routine, pausedAt: "2026-04-12T07:00:00Z" });
    expect(parsed.tz).toBe("Europe/Madrid");
    expect(parsed.pausedAt).toBe("2026-04-12T07:00:00.000Z");
    rejected(() => validateRoutineDefinition({ ...routine, tz: "Mars/Olympus" }), "tz");
    rejected(() => validateRoutineDefinition({ ...routine, tz: "+02:00" }), "tz");
    rejected(() => validateRoutineDefinition({ ...routine, pausedAt: "yesterday" }), "pausedAt");
    rejected(() => validateRoutineDefinition({ ...routine, id: " " }), "id");
    rejected(() => validateRoutineDefinition({ ...routine, title: "" }), "title");
  });
});
