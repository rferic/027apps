import { describe, expect, it } from "vitest";
import {
  appendQuery,
  parseCorrectOccurrenceForm,
  parseCreateRoutineForm,
  parseOccurrenceActionForm,
  parseResolveOccurrenceForm,
  parseRoutinePreferences,
  parseUpdateRoutineForm,
  participantIds,
  safeReturnTo,
} from "./routines-form";

const USER = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) for (const item of value) data.append(key, item);
    else data.set(key, value);
  }
  return data;
}

describe("parseCreateRoutineForm", () => {
  it("parses a complete routine with the API schemas", () => {
    const result = parseCreateRoutineForm(
      form({
        title: "  Baby medicine  ",
        times: ["09:00", "21:00"],
        weekdays_form: "1",
        weekdays: ["1", "3", "5"],
        startDate: "2026-12-28",
        endDate: "",
        category: "baby",
        notes: "  after food ",
        defaultAlarmMode: "notification",
        soundEnabled: ["0", "1"],
        vibrateEnabled: ["0"],
      }),
    );
    expect(result).toEqual({
      ok: true,
      body: {
        title: "Baby medicine",
        times: ["09:00", "21:00"],
        weekdays: [1, 3, 5],
        startDate: "2026-12-28",
        endDate: null,
        category: "baby",
        notes: "after food",
        defaultAlarmMode: "notification",
        soundEnabled: true,
        vibrateEnabled: false,
      },
    });
  });

  it("rejects empty times, empty weekdays, bad categories and inverted dates", () => {
    const base = { title: "Routine", times: ["09:00"], category: "other" };
    expect(parseCreateRoutineForm(form({ ...base, times: [] })).ok).toBe(false);
    expect(
      parseCreateRoutineForm(form({ ...base, weekdays_form: "1", weekdays: [] })).ok,
    ).toBe(false);
    expect(parseCreateRoutineForm(form({ ...base, category: "custom" })).ok).toBe(false);
    expect(
      parseCreateRoutineForm(
        form({ ...base, startDate: "2026-12-28", endDate: "2026-12-27" }),
      ).ok,
    ).toBe(false);
    expect(parseCreateRoutineForm(form({ ...base, times: ["09:00", "09:00"] })).ok).toBe(false);
    expect(parseCreateRoutineForm(form({ ...base, title: "" })).ok).toBe(false);
    expect(parseCreateRoutineForm(form({ ...base, times: ["9:00"] })).ok).toBe(false);
  });

  it("keeps weekdays optional when the form does not send the marker (quick add)", () => {
    const result = parseCreateRoutineForm(
      form({ title: "Quick", times: ["09:00"], category: "other" }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.body).not.toHaveProperty("weekdays");
  });
});

describe("parseUpdateRoutineForm", () => {
  it("accepts a partial patch and rejects an empty one", () => {
    expect(parseUpdateRoutineForm(form({ title: "Renamed" })).ok).toBe(true);
    expect(parseUpdateRoutineForm(form({})).ok).toBe(false);
  });

  it("rejects an end date before the start date", () => {
    expect(
      parseUpdateRoutineForm(
        form({ startDate: "2026-12-28", endDate: "2026-12-01" }),
      ).ok,
    ).toBe(false);
  });
});

describe("parseRoutinePreferences", () => {
  it("reads the caller's alarm mode and courtesy toggle", () => {
    expect(
      parseRoutinePreferences(form({ myAlarmMode: "none", courtesyPush: ["0", "1"] })),
    ).toEqual({ ok: true, body: { alarm_mode: "none", courtesy_push: true } });
    expect(parseRoutinePreferences(form({ myAlarmMode: "inherit", courtesyPush: ["0"] }))).toEqual({
      ok: true,
      body: { alarm_mode: "inherit", courtesy_push: false },
    });
    expect(parseRoutinePreferences(form({ myAlarmMode: "loud" })).ok).toBe(false);
    expect(parseRoutinePreferences(form({})).ok).toBe(false);
  });
});

describe("occurrence form parsers", () => {
  it("validates resolve, correct and personal actions", () => {
    expect(
      parseResolveOccurrenceForm(
        form({ date: "2026-12-28", time: "09:00", state: "done" }),
      ),
    ).toEqual({ ok: true, body: { date: "2026-12-28", time: "09:00", state: "done" } });
    expect(
      parseResolveOccurrenceForm(form({ date: "2026-12-28", time: "09:00", state: "missed" })).ok,
    ).toBe(false);
    expect(
      parseCorrectOccurrenceForm(
        form({ date: "2026-12-28", time: "09:00", state: "skipped", note: "  " }),
      ),
    ).toEqual({
      ok: true,
      body: { date: "2026-12-28", time: "09:00", state: "skipped", note: null },
    });
    expect(
      parseCorrectOccurrenceForm(
        form({ date: "2026-12-28", time: "09:00", state: "done", note: "x".repeat(281) }),
      ).ok,
    ).toBe(false);
    expect(
      parseOccurrenceActionForm(form({ date: "2026-12-28", time: "09:00" })).ok,
    ).toBe(true);
    expect(parseOccurrenceActionForm(form({ date: "bad", time: "09:00" })).ok).toBe(false);
  });
});

describe("participantIds", () => {
  it("filters malformed ids and removes duplicates", () => {
    expect(participantIds(form({ participant_user: [USER, OTHER, USER, "nope", ""] }))).toEqual([
      USER,
      OTHER,
    ]);
  });
});

describe("safeReturnTo", () => {
  it("keeps same-module paths and refuses anything else", () => {
    expect(safeReturnTo("/panel/routines?routine=1&edit=1", "/panel/routines", "/panel/routines")).toBe(
      "/panel/routines?routine=1&edit=1",
    );
    expect(safeReturnTo("/panel/routines/all", "/panel/routines", "/panel/routines")).toBe(
      "/panel/routines/all",
    );
    expect(safeReturnTo("/app/routines?date=2026-12-28", "/app/routines", "/app/routines")).toBe(
      "/app/routines?date=2026-12-28",
    );
    expect(safeReturnTo("/app/routines", "/panel/routines", "/panel/routines")).toBe(
      "/panel/routines",
    );
    expect(safeReturnTo("https://evil.example/app/routines", "/app/routines", "/app/routines")).toBe(
      "/app/routines",
    );
    expect(safeReturnTo("//evil.example/app/routines", "/app/routines", "/app/routines")).toBe(
      "/app/routines",
    );
    expect(safeReturnTo("/app/routines/../panel", "/app/routines", "/app/routines")).toBe(
      "/app/routines",
    );
    expect(safeReturnTo("/app/routines\\evil", "/app/routines", "/app/routines")).toBe(
      "/app/routines",
    );
    expect(safeReturnTo(undefined, "/app/routines", "/app/routines")).toBe("/app/routines");
  });
});

describe("appendQuery", () => {
  it("adds the right separator and encodes values", () => {
    expect(appendQuery("/app/routines", "ok", "marked")).toBe("/app/routines?ok=marked");
    expect(appendQuery("/app/routines?tab=routines", "error", "validation_failed")).toBe(
      "/app/routines?tab=routines&error=validation_failed",
    );
  });
});
