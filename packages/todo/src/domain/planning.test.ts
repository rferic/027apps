import { describe, expect, it } from "vitest";
import { nextPlanning, type Planning } from "./tasks";

/**
 * The pure rules of the four dates (spec 2026-11-29 §2.1, §2.3): what a patch
 * leaves behind, and which change re-arms the notice. No database: the domain
 * decides this before any SQL runs.
 */

const NONE: Planning = { plannedOn: null, plannedTime: null, dueOn: null, dueTime: null };
const PLANNED: Planning = {
  plannedOn: "2026-12-03",
  plannedTime: "18:00",
  dueOn: null,
  dueTime: null,
};

describe("nextPlanning", () => {
  it("keeps the dates a patch does not mention", () => {
    const { planning, planningChanged, dueChanged } = nextPlanning(PLANNED, {});
    expect(planning).toEqual(PLANNED);
    expect(planningChanged).toBe(false);
    expect(dueChanged).toBe(false);
  });

  it("clearing the day clears its time", () => {
    // Emptying the date in the app sends planned_on: null and nothing else.
    const { planning, planningChanged } = nextPlanning(PLANNED, { plannedOn: null });
    expect(planning).toEqual(NONE);
    expect(planningChanged).toBe(true);
  });

  it("refuses a time for a day that is not there", () => {
    expect(() => nextPlanning(NONE, { plannedTime: "09:00" })).toThrow(/needs its date/);
    expect(() => nextPlanning(NONE, { dueTime: "09:00" })).toThrow(/needs its date/);
    expect(() => nextPlanning(PLANNED, { plannedOn: null, plannedTime: "09:00" })).toThrow(
      /needs its date/,
    );
  });

  it("moves the plan and the deadline independently", () => {
    const { planning, planningChanged, dueChanged } = nextPlanning(PLANNED, {
      dueOn: "2026-12-10",
      dueTime: "09:00",
    });
    expect(planning).toEqual({
      plannedOn: "2026-12-03",
      plannedTime: "18:00",
      dueOn: "2026-12-10",
      dueTime: "09:00",
    });
    expect(planningChanged).toBe(false);
    expect(dueChanged).toBe(true);
  });

  it("re-arms only the pair that really changed", () => {
    expect(nextPlanning(PLANNED, { plannedTime: "18:00" }).planningChanged).toBe(false);
    expect(nextPlanning(PLANNED, { plannedTime: "19:00" }).planningChanged).toBe(true);
    // A plan and a deadline can share an instant; that is the dedupe's problem.
    const same = nextPlanning(PLANNED, { dueOn: "2026-12-03", dueTime: "18:00" });
    expect(same.dueChanged).toBe(true);
  });

  it("refuses a time or a day that is not what the database accepts", () => {
    expect(() => nextPlanning(NONE, { plannedOn: "2026-02-31" })).toThrow(/YYYY-MM-DD/);
    expect(() => nextPlanning(NONE, { plannedOn: "3/12/2026" })).toThrow(/YYYY-MM-DD/);
    expect(() => nextPlanning(NONE, { plannedOn: "2026-12-03", plannedTime: "24:00" })).toThrow(
      /HH:MM/,
    );
  });
});
